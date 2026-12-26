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
from app.modules.ingestion.schemas import MarkdownImport, MarkdownResult
from app.modules.organization.models import Category, Space
from app.modules.organization.schemas import CategoryCreate, SpaceCreate
from app.modules.organization.service import (
    create_category,
    create_space,
    lock_owner,
    name_key,
)

router = APIRouter(tags=["ingestion"])


def directories(
    db: Session, owner: UUID, names: list[str]
) -> tuple[UUID | None, UUID | None]:
    if not names:
        return None, None
    root = names[0]
    space = db.exec(
        select(Space).where(Space.owner_id == owner, Space.name_key == name_key(root))
    ).first()
    if space is None:
        space, _ = create_space(
            db, owner, SpaceCreate(name=root, request_id=uuid4()), persist=False
        )
    parent = None
    for name in names[1:]:
        category = db.exec(
            select(Category).where(
                Category.owner_id == owner,
                Category.space_id == space.id,
                Category.parent_id == parent,
                Category.name_key == name_key(name),
            )
        ).first()
        if category is None:
            category, _ = create_category(
                db,
                owner,
                space.id,
                CategoryCreate(request_id=uuid4(), name=name, parent_id=parent),
                persist=False,
            )
        parent = category.id
    return space.id, parent


@router.post("/imports/markdown", operation_id="import_markdown")
def import_markdown(
    db: SessionDep, user: CurrentUser, body: MarkdownImport
) -> MarkdownResult:
    parts = body.path.split("/")
    if (
        len(parts) > 64
        or any(
            not x.strip() or x.strip() in {".", ".."} or "\\" in x or "\0" in x
            for x in parts
        )
        or not parts[-1].lower().endswith((".md", ".markdown"))
        or len(body.source.encode()) > 2_000_000
        or "\0" in body.source
        or "\0" in body.title
    ):
        raise ApiError(422, "invalid_file", "Markdown 文件名或内容无效")
    owner = user.id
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
    key = f"markdown:{body.batch_id}"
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
    space, category = directories(db, owner, parts[:-1])
    note = create(
        db,
        owner,
        ContentCreate(
            request_id=uuid4(),
            space_id=space,
            category_id=category,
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
        metadata_json={"path": body.path, "markdown": body.source},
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
