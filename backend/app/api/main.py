from fastapi import APIRouter

from app.core.config import settings
from app.modules.accounts import auth_router, development_router
from app.modules.accounts import router as accounts
from app.modules.attachments import router as attachments
from app.modules.content import router as content
from app.modules.ingestion import markdown
from app.modules.ingestion import router as ingestion
from app.modules.items import router as items
from app.modules.organization import router as organization
from app.modules.organization import tags
from app.modules.system import router as system

api_router = APIRouter()
api_router.include_router(auth_router.router)
api_router.include_router(accounts.router)
api_router.include_router(system.router)
api_router.include_router(items.router)
api_router.include_router(organization.router)
api_router.include_router(tags.router)
api_router.include_router(markdown.router)
api_router.include_router(ingestion.router)
api_router.include_router(attachments.router)

if settings.FASTAPI_ENV == "development":
    from app.modules.ai import router as ai

    api_router.include_router(development_router.router)
    api_router.include_router(ai.router)


api_router.include_router(content.router)
