import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Optional

from sqlmodel import Field, Relationship

from app.core.time import get_datetime_utc
from app.modules.items.schemas import ItemBase

if TYPE_CHECKING:
    from app.modules.accounts.models import User


class Item(ItemBase, table=True):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    created_at: datetime | None = Field(default_factory=get_datetime_utc)
    owner_id: uuid.UUID = Field(
        foreign_key="user.id", nullable=False, ondelete="CASCADE"
    )
    # SQLModel needs the explicit forward reference across model modules.
    owner: Optional[User] = Relationship(back_populates="items")  # noqa: UP045
