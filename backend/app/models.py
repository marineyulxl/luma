"""Import table models once to register the shared SQLModel metadata."""

from sqlmodel import SQLModel  # noqa: F401

from app.modules.accounts.models import AuthSession, User  # noqa: F401
from app.modules.ai.models import ChatMessage, ChatThread  # noqa: F401
from app.modules.attachments.models import Attachment, ContentAttachment  # noqa: F401
from app.modules.content.models import (  # noqa: F401
    Content,
    ContentBody,
    ContentRelation,
    ContentSource,
    IndexJob,
    NoteRevision,
)
from app.modules.ingestion.models import (  # noqa: F401
    Conversation,
    ConversationMessage,
    ImportItem,
    ImportJob,
    IngestionRun,
    NormalizedDocument,
    RawAsset,
    Source,
    SourceVersion,
)
from app.modules.items.models import Item  # noqa: F401
from app.modules.organization.models import (  # noqa: F401
    ContentTag,
    Folder,
    Tag,
)
