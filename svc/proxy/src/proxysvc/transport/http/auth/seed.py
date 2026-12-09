import logging
from datetime import datetime
from datetime import timezone

import bcrypt
from qbrixstore.postgres.session import get_session
from qbrixstore.postgres.models import Tenant, User as UserModel

from proxysvc.config import settings
from proxysvc.core.actor import Actor
from proxysvc.mod.auth import operator
from proxysvc.mod.key.service import KeyService
from proxysvc.mod.auth.constant import (
    DEV_KEY_APP,
    DEV_KEY_ENVIRONMENT,
    DEV_USER_ID,
    DEV_TENANT_ID,
    DEV_TENANT_NAME,
    DEV_TENANT_SLUG,
    DEV_USER_EMAIL,
    DEV_USER_PASSWORD,
    DEV_USER_NAME,
    DEV_USER_ROLE,
    DEV_USER_PLAN,
)

logger = logging.getLogger(__name__)


async def _ensure_dev_tenant() -> str:
    """ensure dev tenant exists and return its id."""
    async with get_session() as session:
        from sqlalchemy import select

        result = await session.execute(select(Tenant).where(Tenant.id == DEV_TENANT_ID))
        tenant = result.scalar_one_or_none()

        if tenant:
            logger.info(f"dev tenant already exists: {DEV_TENANT_ID}")
            return tenant.id

        tenant = Tenant(
            id=DEV_TENANT_ID,
            name=DEV_TENANT_NAME,
            slug=DEV_TENANT_SLUG,
            plan_tier=DEV_USER_PLAN.value,
        )
        session.add(tenant)
        await session.flush()
        logger.info(f"created dev tenant: {DEV_TENANT_ID}")
        return tenant.id


async def _ensure_dev_user(tenant_id: str) -> None:
    """ensure the dev user exists, with the id dev mode signs everyone in as."""
    if await operator.auth_operator.get_user_by_email(DEV_USER_EMAIL):
        logger.info(f"dev user already exists: {DEV_USER_EMAIL}")
        return

    password_hash = bcrypt.hashpw(
        DEV_USER_PASSWORD.encode("utf-8"), bcrypt.gensalt()
    ).decode("utf-8")
    async with get_session() as session:
        session.add(
            UserModel(
                id=DEV_USER_ID,
                email=DEV_USER_EMAIL,
                password_hash=password_hash,
                tenant_id=tenant_id,
                name=DEV_USER_NAME,
                role=DEV_USER_ROLE.value,
                email_verified=True,
                email_verified_at=datetime.now(timezone.utc),
            )
        )
        await session.flush()
    logger.info(f"created dev user: {DEV_USER_EMAIL} (id: {DEV_USER_ID})")


async def _ensure_dev_key(keys: KeyService) -> str | None:
    """the dev workspace's key; returns its secret only when it was just made."""
    if await keys.list(DEV_TENANT_ID):
        logger.info("dev workspace already has a key")
        return None
    key = await keys.create(
        DEV_TENANT_ID,
        app=DEV_KEY_APP,
        environment=DEV_KEY_ENVIRONMENT,
        actor=Actor.member(DEV_USER_ID),
    )
    return key["secret"]


async def seed_dev_user(keys: KeyService) -> None:
    """seed the dev workspace, its admin and a key. only runs when RUNENV=dev."""
    if settings.runenv != "dev":
        logger.warning("seed_dev_user called but RUNENV is not 'dev', skipping seed")
        return

    try:
        tenant_id = await _ensure_dev_tenant()
        await _ensure_dev_user(tenant_id)
        secret = await _ensure_dev_key(keys)
    except Exception:
        logger.error("failed to seed dev user", exc_info=True)
        raise

    if secret:
        logger.info("=" * 80)  # noqa
        logger.info("dev mode: use these credentials to test authentication:")
        logger.info(f"  email: {DEV_USER_EMAIL}")
        logger.info(f"  password: {DEV_USER_PASSWORD}")
        logger.info(f"  key: {secret}")
        logger.info("=" * 80)
