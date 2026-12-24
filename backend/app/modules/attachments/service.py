import logging
import os
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from PIL import Image
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from app.api.schemas import ApiError
from app.core.config import settings
from app.core.db import is_reference_violation
from app.core.time import get_datetime_utc
from app.modules.accounts.models import User
from app.modules.attachments.models import Attachment, ContentAttachment

logger = logging.getLogger(__name__)
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 4096 * 4096
IMAGE_FORMATS = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}
IMAGE_MEDIA_TYPES = frozenset(IMAGE_FORMATS.values())


def validate_image(data: bytes) -> str:
    """根据图片内容确定媒体类型，并检查编码和解码尺寸。"""

    if len(data) > MAX_IMAGE_BYTES:
        raise ApiError(413, "payload_too_large", "图片大小不能超过 5 MiB")
    try:
        with Image.open(BytesIO(data), formats=list(IMAGE_FORMATS)) as image:
            mime_type = IMAGE_FORMATS[image.format or ""]
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise ApiError(413, "payload_too_large", "图片像素数超过上限")
            image.verify()
        with Image.open(BytesIO(data), formats=list(IMAGE_FORMATS)) as image:
            image.load()
    except Image.DecompressionBombError as exc:
        raise ApiError(413, "payload_too_large", "图片像素数超过上限") from exc
    except (OSError, SyntaxError, ValueError) as exc:
        raise ApiError(
            415, "unsupported_media_type", "请选择有效的 PNG、JPEG 或 WebP 图片"
        ) from exc
    return mime_type


def image_path(storage_key: str) -> Path:
    # 存储键由服务端生成，老版本或其他类型的附件键无法被解释成文件路径。
    if len(storage_key) != 32 or any(
        char not in "0123456789abcdef" for char in storage_key
    ):
        raise ApiError(404, "not_found", "附件不可用")
    return settings.ATTACHMENT_STORAGE_DIR / storage_key


def write_image(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False) as temporary:
        staging = Path(temporary.name)
        try:
            temporary.write(data)
            temporary.flush()
            os.fsync(temporary.fileno())
            temporary.close()
            staging.replace(path)
        finally:
            temporary.close()
            staging.unlink(missing_ok=True)


def save_image(
    db: Session, owner_id: UUID, request_id: UUID, filename: str, data: bytes
) -> tuple[Attachment, bool]:
    """保存已校验的图片。相同账号用相同请求编号重传同一文件时复用附件。"""

    mime_type = validate_image(data)
    digest = sha256(data).hexdigest()
    attachment_id = uuid5(NAMESPACE_URL, f"luma:attachment:{owner_id}:{request_id}")
    # 同账号的并发重试先串行查重。图片校验在获取数据库锁之前完成。
    db.exec(select(User.id).where(User.id == owner_id).with_for_update()).one()
    existing = db.exec(
        select(Attachment)
        .where(Attachment.id == attachment_id, Attachment.owner_id == owner_id)
        .with_for_update()
    ).first()
    if existing is not None:
        if existing.sha256 != digest:
            raise ApiError(409, "idempotency_conflict", "请求编号已用于上传其他文件")
        path = image_path(existing.storage_key)
        if not path.is_file():
            write_image(path, data)
        return existing, False

    now = get_datetime_utc()
    original_name = filename.replace("\\", "/").rsplit("/", 1)[-1].replace("\x00", "")
    row = Attachment(
        id=attachment_id,
        owner_id=owner_id,
        storage_key=uuid4().hex,
        original_name=original_name[:255] or "image",
        mime_type=mime_type,
        byte_size=len(data),
        sha256=digest,
        status="ready",
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    db.flush()
    write_image(image_path(row.storage_key), data)
    db.commit()
    db.refresh(row)
    return row, True


def image_for(
    db: Session, owner_id: UUID, attachment_id: UUID, *, reading: bool
) -> Attachment:
    row = db.exec(
        select(Attachment)
        .where(
            Attachment.id == attachment_id,
            Attachment.owner_id == owner_id,
            Attachment.status == "ready",
            col(Attachment.mime_type).in_(IMAGE_MEDIA_TYPES),
        )
        .with_for_update(read=reading)
    ).first()
    if row is None:
        raise ApiError(404, "not_found", "附件不存在")
    return row


def read_image(db: Session, owner_id: UUID, attachment_id: UUID) -> tuple[bytes, str]:
    """校验所属账号并读取图片字节。"""

    row = image_for(db, owner_id, attachment_id, reading=True)
    try:
        return image_path(row.storage_key).read_bytes(), row.mime_type
    except FileNotFoundError as exc:
        raise ApiError(404, "not_found", "附件文件不存在") from exc


def stage_image_deletion(db: Session, owner_id: UUID, attachment_id: UUID) -> Path:
    """删除没有记录或目录引用的图片附件。"""

    # 锁住附件，防止检查引用后有新记录插入外键引用。
    row = image_for(db, owner_id, attachment_id, reading=False)
    content_ref = db.exec(
        select(ContentAttachment.attachment_id)
        .where(
            ContentAttachment.owner_id == owner_id,
            ContentAttachment.attachment_id == attachment_id,
        )
        .limit(1)
    ).first()
    if content_ref is not None:
        raise ApiError(409, "reference_conflict", "附件仍被引用")

    path = image_path(row.storage_key)
    db.delete(row)
    return path


def delete_image(db: Session, owner_id: UUID, attachment_id: UUID) -> None:
    path = stage_image_deletion(db, owner_id, attachment_id)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if is_reference_violation(exc):
            raise ApiError(409, "reference_conflict", "附件仍被引用") from exc
        raise

    remove_image_file(path)


def remove_image_file(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Failed to remove attachment file %s", path.name)
