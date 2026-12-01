import logging

from sqlmodel import Session

from app.core.db import engine
from app.modules.accounts.service import initialize_superuser

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def init() -> None:
    with Session(engine) as session:
        initialize_superuser(session)


def main() -> None:
    logger.info("Creating initial data")
    init()
    logger.info("Initial data created")


if __name__ == "__main__":
    main()
