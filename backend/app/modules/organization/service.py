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
from app.modules.content.models import Content
from app.modules.organization.models import Category, Space
from app.modules.organization.schemas import (
    BuiltinIcon,
    CategoryCreate,
    CategoryDetail,
    CategoryPage,
    CategoryPatch,
    DirectoryIcon,
    EmojiIcon,
    ImageIcon,
    OrderRequest,
    SpaceCreate,
    SpaceDetail,
    SpacePage,
    SpacePatch,
)


def fail(
    status: int, code: str, message: str, updated_at: datetime | None = None
) -> ApiError:
    return ApiError(status, code, message, updated_at=updated_at)


def space_for(db: Session, owner: UUID, space_id: UUID, *, lock: bool = False) -> Space:
    stmt = select(Space).where(Space.owner_id == owner, Space.id == space_id)
    row = db.exec(stmt.with_for_update() if lock else stmt).first()
    if row is None:
        raise fail(404, "not_found", "空间不存在")
    return row


def category_for(
    db: Session, owner: UUID, category_id: UUID, *, lock: bool = False
) -> Category:
    stmt = select(Category).where(
        Category.owner_id == owner, Category.id == category_id
    )
    row = db.exec(stmt.with_for_update() if lock else stmt).first()
    if row is None:
        raise fail(404, "not_found", "分类不存在")
    return row


def lock_owner(db: Session, owner: UUID) -> None:
    # 串行处理同一账号的目录创建、空间排序和空间删除。
    db.exec(select(User.id).where(User.id == owner).with_for_update()).one()


def lock_category_in_space(db: Session, owner: UUID, category_id: UUID) -> Category:
    """先锁空间，再读取并锁定分类，和同空间的目录写入保持一致。"""

    space_id = db.exec(
        select(Category.space_id).where(
            Category.owner_id == owner, Category.id == category_id
        )
    ).first()
    if space_id is None:
        raise fail(404, "not_found", "分类不存在")
    space_for(db, owner, space_id, lock=True)
    return category_for(db, owner, category_id, lock=True)


def name_key(name: str) -> str:
    return normalize("NFKC", name.strip()).casefold()


def icon_for(row: Space | Category) -> DirectoryIcon | None:
    if row.icon_kind == "image" and row.icon_attachment_id is not None:
        return ImageIcon(kind="image", attachment_id=row.icon_attachment_id)
    if row.icon_kind == "emoji" and row.icon_value is not None:
        return EmojiIcon(kind="emoji", value=row.icon_value)
    if row.icon_kind == "builtin" and row.icon_value is not None:
        return BuiltinIcon(kind="builtin", value=row.icon_value)
    return None


def set_icon(db: Session, row: Space | Category, icon: DirectoryIcon | None) -> None:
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


def category_detail(row: Category) -> CategoryDetail:
    return CategoryDetail(
        id=row.id,
        space_id=row.space_id,
        parent_id=row.parent_id,
        name=row.name,
        icon=icon_for(row),
        sort_order=row.sort_order,
        updated_at=row.updated_at,
    )


def space_details(db: Session, owner: UUID, rows: list[Space]) -> list[SpaceDetail]:
    ids = [row.id for row in rows]
    if not ids:
        return []
    category_counts = dict(
        db.exec(
            select(Category.space_id, func.count())
            .where(
                Category.owner_id == owner,
                col(Category.space_id).in_(ids),
            )
            .group_by(col(Category.space_id))
        ).all()
    )
    content_counts = dict(
        db.exec(
            select(Content.space_id, func.count())
            .where(
                Content.owner_id == owner,
                col(Content.space_id).in_(ids),
                col(Content.deleted_at).is_(None),
            )
            .group_by(col(Content.space_id))
        ).all()
    )
    return [
        SpaceDetail(
            id=row.id,
            name=row.name,
            description=row.description,
            icon=icon_for(row),
            sort_order=row.sort_order,
            updated_at=row.updated_at,
            content_count=content_counts.get(row.id, 0),
            category_count=category_counts.get(row.id, 0),
        )
        for row in rows
    ]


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


def next_cursor(
    rows: list[Space] | list[Category], limit: int, scope: str
) -> str | None:
    if len(rows) <= limit:
        return None
    last = rows[limit - 1]
    return urlsafe_b64encode(
        json.dumps([scope, last.sort_order, str(last.id)]).encode()
    ).decode()


def list_spaces(db: Session, owner: UUID, limit: int, cursor: str | None) -> SpacePage:
    scope = f"spaces:{owner}"
    stmt = select(Space).where(Space.owner_id == owner)
    if cursor is not None:
        stmt = stmt.where(
            tuple_(col(Space.sort_order), col(Space.id)) > read_cursor(cursor, scope)
        )
    rows = list(
        db.exec(
            stmt.order_by(col(Space.sort_order), col(Space.id)).limit(limit + 1)
        ).all()
    )
    return SpacePage(
        items=space_details(db, owner, rows[:limit]),
        next_cursor=next_cursor(rows, limit, scope),
    )


def list_categories(
    db: Session, owner: UUID, space_id: UUID, limit: int, cursor: str | None
) -> CategoryPage:
    space_for(db, owner, space_id)
    scope = f"categories:{owner}:{space_id}"
    stmt = select(Category).where(
        Category.owner_id == owner, Category.space_id == space_id
    )
    if cursor is not None:
        stmt = stmt.where(
            tuple_(col(Category.sort_order), col(Category.id))
            > read_cursor(cursor, scope)
        )
    rows = list(
        db.exec(
            stmt.order_by(col(Category.sort_order), col(Category.id)).limit(limit + 1)
        ).all()
    )
    return CategoryPage(
        items=[category_detail(row) for row in rows[:limit]],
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
                409, code, "目录仍有引用" if deleting else "引用对象不可用"
            ) from None
        raise


def create_digest(
    body: SpaceCreate | CategoryCreate, space_id: UUID | None = None
) -> str:
    payload = body.model_dump(mode="json", exclude={"request_id"})
    payload["name"] = body.name.strip()
    payload["space_id"] = str(space_id) if space_id else None
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def reorder_spaces(db: Session, owner: UUID, body: OrderRequest) -> None:
    """按调用方读到的完整顺序校验并保存新顺序。旧顺序失效时抛出冲突错误。"""

    # 先锁账号，让排序与空间创建、删除依次执行。
    lock_owner(db, owner)
    spaces = db.exec(
        select(Space)
        .where(Space.owner_id == owner)
        .order_by(col(Space.sort_order), col(Space.id))
        .with_for_update()
    ).all()
    if [space.id for space in spaces] != body.expected_order:
        raise fail(409, "order_conflict", "空间列表已变更，请重新读取")

    if body.ordered_ids == body.expected_order:
        return

    by_id = {space.id: space for space in spaces}
    updated_at = get_datetime_utc()
    for position, space_id in enumerate(body.ordered_ids):
        space = by_id[space_id]
        if space.sort_order != position:
            space.sort_order = position
            space.updated_at = updated_at
    commit(db)


def create_space(
    db: Session, owner: UUID, body: SpaceCreate, *, persist: bool = True
) -> tuple[Space, bool]:
    """创建空间并返回空间和新建标记。相同请求重试时返回已有空间及 False。"""

    lock_owner(db, owner)
    digest = create_digest(body)
    # 保存成功但客户端没收到响应时，可以用同一个请求编号取回已创建的空间。
    existing = db.exec(
        select(Space).where(
            Space.owner_id == owner, Space.create_request_id == body.request_id
        )
    ).first()
    if existing is not None:
        if existing.create_request_hash != digest:
            raise fail(409, "idempotency_conflict", "请求编号已用于其他创建请求")
        return existing, False
    last = db.exec(
        select(func.max(col(Space.sort_order))).where(Space.owner_id == owner)
    ).one()
    now = get_datetime_utc()
    row = Space(
        created_at=now,
        updated_at=now,
        owner_id=owner,
        name=body.name.strip(),
        name_key=name_key(body.name),
        description=body.description,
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


def create_category(
    db: Session,
    owner: UUID,
    space_id: UUID,
    body: CategoryCreate,
    *,
    persist: bool = True,
) -> tuple[Category, bool]:
    """创建分类并返回分类和新建标记。相同请求重试时返回已有分类及 False。"""

    lock_owner(db, owner)
    # 锁住空间，避免检查父分类和写入新分类之间有目录被删除。
    space_for(db, owner, space_id, lock=True)
    digest = create_digest(body, space_id)
    existing = db.exec(
        select(Category).where(
            Category.owner_id == owner, Category.create_request_id == body.request_id
        )
    ).first()
    if existing is not None:
        if existing.create_request_hash != digest:
            raise fail(409, "idempotency_conflict", "请求编号已用于其他创建请求")
        return existing, False
    if (
        body.parent_id is not None
        and category_for(db, owner, body.parent_id).space_id != space_id
    ):
        raise fail(409, "reference_conflict", "父分类必须属于当前空间")
    last = db.exec(
        select(func.max(col(Category.sort_order))).where(
            Category.owner_id == owner,
            Category.space_id == space_id,
            Category.parent_id == body.parent_id,
        )
    ).one()
    now = get_datetime_utc()
    row = Category(
        created_at=now,
        updated_at=now,
        owner_id=owner,
        space_id=space_id,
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


def check_timestamp(row: Space | Category, expected: datetime) -> None:
    if row.updated_at != expected:
        raise fail(
            409, "timestamp_conflict", "目录已被修改，请重新读取", row.updated_at
        )


def category_siblings(
    db: Session, row: Category, parent_id: UUID | None
) -> list[Category]:
    return list(
        db.exec(
            select(Category)
            .where(
                Category.owner_id == row.owner_id,
                Category.space_id == row.space_id,
                Category.parent_id == parent_id,
                Category.id != row.id,
            )
            .order_by(col(Category.sort_order), col(Category.id))
        ).all()
    )


def validate_category_parent(
    db: Session, row: Category, parent_id: UUID | None
) -> None:
    """沿目标父级向上检查，拒绝跨空间引用和会形成环路的移动。"""

    visited = {row.id}
    while parent_id is not None:
        if parent_id in visited:
            raise fail(422, "validation_error", "不能将分类移动到自身或后代下")
        visited.add(parent_id)
        parent = db.exec(
            select(Category).where(
                Category.id == parent_id,
                Category.owner_id == row.owner_id,
                Category.space_id == row.space_id,
            )
        ).first()
        if parent is None:
            raise fail(409, "reference_conflict", "父分类必须属于当前空间")
        parent_id = parent.parent_id


def move_category(
    db: Session, row: Category, body: CategoryPatch, updated_at: datetime
) -> None:
    """校验目标同级顺序，再调整父级及受影响的兄弟节点位置。"""

    old_parent_id = row.parent_id
    fields = body.model_fields_set
    parent_id = body.parent_id if "parent_id" in fields else old_parent_id
    validate_category_parent(db, row, parent_id)
    target = category_siblings(db, row, parent_id)
    if [sibling.id for sibling in target] != body.expected_target_order:
        raise fail(409, "order_conflict", "目标分类列表已变更，请重新读取")

    groups = [target]
    if parent_id != old_parent_id:
        groups.append(category_siblings(db, row, old_parent_id))

    position = body.sort_order if "sort_order" in fields else len(target)
    target.insert(position, row)
    row.parent_id = parent_id
    for siblings in groups:
        for index, sibling in enumerate(siblings):
            if sibling.sort_order != index:
                sibling.sort_order = index
                sibling.updated_at = updated_at


def update_directory(
    db: Session, row: Space | Category, body: SpacePatch | CategoryPatch
) -> None:
    """校验已锁定目录的更新时间，并保存请求中明确提交的字段。"""

    check_timestamp(row, body.expected_updated_at)
    fields = body.model_fields_set
    updated_at = get_datetime_utc()
    if (
        isinstance(row, Category)
        and isinstance(body, CategoryPatch)
        and "expected_target_order" in fields
    ):
        move_category(db, row, body, updated_at)
    if "icon" in fields:
        # 移动和图标变更一起提交，附件查询时先不写入待保存的目录变动。
        with db.no_autoflush:
            set_icon(db, row, body.icon)
    if "name" in fields:
        row.name = body.name.strip()
        row.name_key = name_key(body.name)
    if (
        isinstance(row, Space)
        and isinstance(body, SpacePatch)
        and "description" in fields
    ):
        row.description = body.description
    row.updated_at = updated_at
    db.add(row)
    commit(db)
    db.refresh(row)


def delete_directory(db: Session, row: Space | Category, expected: datetime) -> None:
    """删除更新时间匹配的已锁定目录。仍有子级或记录引用时抛出冲突错误。"""

    check_timestamp(row, expected)
    db.delete(row)
    commit(db, deleting=True)
