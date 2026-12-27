from __future__ import annotations

import hashlib
import json
from base64 import urlsafe_b64decode, urlsafe_b64encode
from datetime import datetime
from unicodedata import normalize
from uuid import UUID

from sqlalchemy import tuple_
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from app.api.schemas import ApiError
from app.core.db import is_reference_violation
from app.core.time import get_datetime_utc
from app.modules.accounts.models import User
from app.modules.attachments.models import Attachment
from app.modules.organization.models import Folder
from app.modules.organization.schemas import (
    BuiltinIcon,
    DirectoryIcon,
    EmojiIcon,
    FolderCreate,
    FolderDetail,
    FolderPage,
    FolderPatch,
    ImageIcon,
)


def fail(
    status: int, code: str, message: str, updated_at: datetime | None = None
) -> ApiError:
    return ApiError(status, code, message, updated_at=updated_at)


def folder_for(
    db: Session, owner: UUID, folder_id: UUID, *, lock: bool = False
) -> Folder:
    stmt = select(Folder).where(Folder.owner_id == owner, Folder.id == folder_id)
    row = db.exec(stmt.with_for_update() if lock else stmt).first()
    if row is None:
        raise fail(404, "not_found", "文件夹不存在")
    return row


def lock_owner(db: Session, owner: UUID) -> None:
    # 串行处理同一账号的文件夹变更和笔记移动。
    db.exec(select(User.id).where(User.id == owner).with_for_update()).one()


def name_key(name: str) -> str:
    return normalize("NFKC", name.strip()).casefold()


def icon_for(row: Folder) -> DirectoryIcon | None:
    if row.icon_kind == "image" and row.icon_attachment_id is not None:
        return ImageIcon(kind="image", attachment_id=row.icon_attachment_id)
    if row.icon_kind == "emoji" and row.icon_value is not None:
        return EmojiIcon(kind="emoji", value=row.icon_value)
    if row.icon_kind == "builtin" and row.icon_value is not None:
        return BuiltinIcon(kind="builtin", value=row.icon_value)
    return None


def set_icon(db: Session, row: Folder, icon: DirectoryIcon | None) -> None:
    attachment_id = icon.attachment_id if isinstance(icon, ImageIcon) else None
    if attachment_id is not None:
        valid = db.exec(
            select(Attachment.id).where(
                Attachment.id == attachment_id,
                Attachment.owner_id == row.owner_id,
                Attachment.status == "ready",
                col(Attachment.mime_type).in_(
                    ("image/png", "image/jpeg", "image/webp")
                ),
            )
        ).first()
        if valid is None:
            raise fail(409, "reference_conflict", "图片附件不可用")
    row.icon_kind = icon.kind if icon else None
    row.icon_attachment_id = attachment_id
    row.icon_value = icon.value if isinstance(icon, (EmojiIcon, BuiltinIcon)) else None


def folder_detail(row: Folder) -> FolderDetail:
    return FolderDetail(
        id=row.id,
        description=row.description,
        parent_id=row.parent_id,
        name=row.name,
        icon=icon_for(row),
        sort_order=row.sort_order,
        updated_at=row.updated_at,
    )


def read_cursor(cursor: str, scope: str) -> tuple[int, UUID]:
    try:
        stored_scope, position, row_id = json.loads(urlsafe_b64decode(cursor))
        if (
            stored_scope != scope
            or type(position) is not int
            or not 0 <= position < 2**31
        ):
            raise ValueError
        return position, UUID(row_id)
    except ValueError, TypeError, AttributeError, OverflowError:
        raise fail(422, "invalid_cursor", "分页游标无效") from None


def next_cursor(rows: list[Folder], limit: int, scope: str) -> str | None:
    if len(rows) <= limit:
        return None
    last = rows[limit - 1]
    return urlsafe_b64encode(
        json.dumps([scope, last.sort_order, str(last.id)]).encode()
    ).decode()


def list_folders(
    db: Session, owner: UUID, limit: int, cursor: str | None
) -> FolderPage:
    scope = f"folders:{owner}"
    stmt = select(Folder).where(Folder.owner_id == owner)
    if cursor is not None:
        stmt = stmt.where(
            tuple_(col(Folder.sort_order), col(Folder.id)) > read_cursor(cursor, scope)
        )
    rows = list(
        db.exec(
            stmt.order_by(col(Folder.sort_order), col(Folder.id)).limit(limit + 1)
        ).all()
    )
    return FolderPage(
        items=[folder_detail(row) for row in rows[:limit]],
        next_cursor=next_cursor(rows, limit, scope),
    )


def commit(db: Session, *, deleting: bool = False) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        state = getattr(error.orig, "sqlstate", None)
        if state == "23505":
            raise fail(409, "name_conflict", "同一范围内已存在该名称") from None
        if is_reference_violation(error):
            code = "directory_not_empty" if deleting else "reference_conflict"
            raise fail(
                409, code, "文件夹仍有引用" if deleting else "引用对象不可用"
            ) from None
        raise


def create_digest(body: FolderCreate) -> str:
    payload = body.model_dump(mode="json", exclude={"request_id"})
    payload["name"] = body.name.strip()
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def create_folder(
    db: Session,
    owner: UUID,
    body: FolderCreate,
    *,
    persist: bool = True,
) -> tuple[Folder, bool]:
    """创建文件夹并返回文件夹和新建标记。相同请求重试时返回已有文件夹及 False。"""

    lock_owner(db, owner)
    digest = create_digest(body)
    existing = db.exec(
        select(Folder).where(
            Folder.owner_id == owner, Folder.create_request_id == body.request_id
        )
    ).first()
    if existing is not None:
        if existing.create_request_hash != digest:
            raise fail(409, "idempotency_conflict", "请求编号已用于其他创建请求")
        return existing, False
    if body.parent_id is not None:
        folder_for(db, owner, body.parent_id)
    last = db.exec(
        select(func.max(col(Folder.sort_order))).where(
            Folder.owner_id == owner,
            Folder.parent_id == body.parent_id,
        )
    ).one()
    now = get_datetime_utc()
    row = Folder(
        created_at=now,
        updated_at=now,
        owner_id=owner,
        description=body.description,
        parent_id=body.parent_id,
        name=body.name.strip(),
        name_key=name_key(body.name),
        sort_order=0 if last is None else last + 1,
        create_request_id=body.request_id,
        create_request_hash=digest,
    )
    set_icon(db, row, body.icon)
    db.add(row)
    if persist:
        commit(db)
        db.refresh(row)
    else:
        db.flush()
    return row, True


def check_timestamp(row: Folder, expected: datetime) -> None:
    if row.updated_at != expected:
        raise fail(
            409, "timestamp_conflict", "文件夹已被修改，请重新读取", row.updated_at
        )


def folder_siblings(db: Session, row: Folder, parent_id: UUID | None) -> list[Folder]:
    return list(
        db.exec(
            select(Folder)
            .where(
                Folder.owner_id == row.owner_id,
                Folder.parent_id == parent_id,
                Folder.id != row.id,
            )
            .order_by(col(Folder.sort_order), col(Folder.id))
        ).all()
    )


def validate_folder_parent(db: Session, row: Folder, parent_id: UUID | None) -> None:
    """沿目标父级向上检查，拒绝跨账号引用和会形成环路的移动。"""

    visited = {row.id}
    while parent_id is not None:
        if parent_id in visited:
            raise fail(422, "validation_error", "不能将文件夹移动到自身或后代下")
        visited.add(parent_id)
        parent = db.exec(
            select(Folder).where(
                Folder.id == parent_id,
                Folder.owner_id == row.owner_id,
            )
        ).first()
        if parent is None:
            raise fail(409, "reference_conflict", "父文件夹不可用")
        parent_id = parent.parent_id


def move_folder(
    db: Session, row: Folder, body: FolderPatch, updated_at: datetime
) -> None:
    """校验目标同级顺序，再调整父级及受影响的兄弟节点位置。"""

    old_parent_id = row.parent_id
    fields = body.model_fields_set
    parent_id = body.parent_id if "parent_id" in fields else old_parent_id
    validate_folder_parent(db, row, parent_id)
    target = folder_siblings(db, row, parent_id)
    if [sibling.id for sibling in target] != body.expected_target_order:
        raise fail(409, "order_conflict", "目标文件夹列表已变更，请重新读取")

    groups = [target]
    if parent_id != old_parent_id:
        groups.append(folder_siblings(db, row, old_parent_id))

    position = body.sort_order if "sort_order" in fields else len(target)
    target.insert(position, row)
    row.parent_id = parent_id
    for siblings in groups:
        for index, sibling in enumerate(siblings):
            if sibling.sort_order != index:
                sibling.sort_order = index
                sibling.updated_at = updated_at


def update_directory(db: Session, row: Folder, body: FolderPatch) -> None:
    """校验已锁定文件夹的更新时间，并保存请求中明确提交的字段。"""

    check_timestamp(row, body.expected_updated_at)
    fields = body.model_fields_set
    updated_at = get_datetime_utc()
    if "expected_target_order" in fields:
        move_folder(db, row, body, updated_at)
    if "icon" in fields:
        # 移动和图标变更一起提交，附件查询时先不写入待保存的文件夹变动。
        with db.no_autoflush:
            set_icon(db, row, body.icon)
    if "name" in fields:
        row.name = body.name.strip()
        row.name_key = name_key(body.name)
    if "description" in fields:
        row.description = body.description
    row.updated_at = updated_at
    db.add(row)
    commit(db)
    db.refresh(row)


def delete_directory(db: Session, row: Folder, expected: datetime) -> None:
    """删除更新时间匹配的已锁定文件夹。仍有子级或记录引用时抛出冲突错误。"""

    check_timestamp(row, expected)
    db.delete(row)
    commit(db, deleting=True)
