"""浏览器用编辑器的 Markdown 语法解析，服务端按文件原子保存目录、来源和笔记。"""

from hashlib import sha256
from uuid import UUID, uuid4

from fastapi import APIRouter
from sqlmodel import Session, col, select

from app.api.deps import CurrentUser, SessionDep
from app.api.schemas import ApiError
from app.core.time import get_datetime_utc
from app.modules.content.models import ContentSource
from app.modules.content.schemas import ContentCreate
from app.modules.content.service import create
from app.modules.ingestion.models import ImportItem, ImportJob, Source, SourceVersion
from app.modules.ingestion.schemas import HtmlImport, MarkdownImport, MarkdownResult
from app.modules.organization.models import Folder
from app.modules.organization.schemas import FolderCreate
from app.modules.organization.service import (
    create_folder,
    lock_owner,
    name_key,
)

router = APIRouter(tags=["ingestion"])


def directories(db: Session, owner: UUID, names: list[str]) -> UUID | None:
    parent = None
    for name in names:
        folder = db.exec(
            select(Folder).where(
                Folder.owner_id == owner,
                Folder.parent_id == parent,
                Folder.name_key == name_key(name),
            )
        ).first()
        if folder is None:
            folder, _ = create_folder(
                db,
                owner,
                FolderCreate(request_id=uuid4(), name=name, parent_id=parent),
                persist=False,
            )
        parent = folder.id
    return parent


@router.post("/imports/markdown", operation_id="import_markdown")
def import_markdown(
    db: SessionDep, user: CurrentUser, body: MarkdownImport
) -> MarkdownResult:
    return import_file(db, user.id, body, "markdown")


@router.post("/imports/html", operation_id="import_html")
def import_html(db: SessionDep, user: CurrentUser, body: HtmlImport) -> MarkdownResult:
    return import_file(db, user.id, body, "html")


def import_file(
    db: Session, owner: UUID, body: MarkdownImport, kind: str
) -> MarkdownResult:
    extensions = (".html", ".htm") if kind == "html" else (".md", ".markdown")
    parts = body.path.split("/")
    if (
        len(parts) > 64
        or any(
            not x.strip() or x.strip() in {".", ".."} or "\\" in x or "\0" in x
            for x in parts
        )
        or not parts[-1].lower().endswith(extensions)
        or len(body.source.encode()) > 2_000_000
        or "\0" in body.source
        or "\0" in body.title
    ):
        raise ApiError(422, "invalid_file", "文件名或内容无效")
    lock_owner(db, owner)
    digest = sha256(body.source.encode()).hexdigest()
    previous = db.exec(
        select(ImportItem).where(
            ImportItem.owner_id == owner,
            ImportItem.item_key == body.path,
            ImportItem.source_hash == digest,
            col(ImportItem.content_id).is_not(None),
        )
    ).first()
    if previous and previous.content_id:
        return MarkdownResult(content_id=previous.content_id, skipped=True)
    now = get_datetime_utc()
    key = f"{kind}:{body.batch_id}"
    job = db.exec(
        select(ImportJob).where(
            ImportJob.owner_id == owner, ImportJob.idempotency_key == key
        )
    ).first()
    if job is None:
        job = ImportJob(
            owner_id=owner,
            kind="file",
            idempotency_key=key,
            status="success",
            created_at=now,
            updated_at=now,
        )
        db.add(job)
        db.flush()
    elif db.exec(
        select(ImportItem.id).where(
            ImportItem.job_id == job.id, ImportItem.item_key == body.path
        )
    ).first():
        raise ApiError(409, "request_conflict", "同批次路径重复")
    job.updated_at = now
    folder = directories(db, owner, parts[:-1])
    note = create(
        db,
        owner,
        ContentCreate(
            request_id=uuid4(),
            folder_id=folder,
            title=body.title.strip() or parts[-1],
            body=body.body,
        ),
        commit=False,
    )
    source = Source(
        owner_id=owner, kind="file", privacy_scope="private", created_at=now
    )
    db.add(source)
    db.flush()
    version = SourceVersion(
        owner_id=owner,
        source_id=source.id,
        revision=1,
        checksum=digest,
        metadata_json={"path": body.path, kind: body.source},
        captured_at=now,
        created_at=now,
    )
    db.add(version)
    db.flush()
    db.add(
        ContentSource(
            owner_id=owner,
            content_id=note.id,
            source_version_id=version.id,
            created_at=now,
            updated_at=now,
        )
    )
    db.add(
        ImportItem(
            owner_id=owner,
            job_id=job.id,
            source_version_id=version.id,
            item_key=body.path,
            source_hash=digest,
            content_id=note.id,
            status="success",
            created_at=now,
            updated_at=now,
        )
    )
    db.commit()
    return MarkdownResult(content_id=note.id, skipped=False)
