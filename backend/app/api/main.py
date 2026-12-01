from fastapi import APIRouter

from app.core.config import settings
from app.modules.accounts import auth_router, development_router
from app.modules.accounts import router as accounts
from app.modules.items import router as items
from app.modules.system import router as system

api_router = APIRouter()
api_router.include_router(auth_router.router)
api_router.include_router(accounts.router)
api_router.include_router(system.router)
api_router.include_router(items.router)

if settings.FASTAPI_ENV == "development":
    api_router.include_router(development_router.router)
