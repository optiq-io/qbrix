"""integration tests for multi-tenancy isolation."""

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from qbrixstore.postgres.models import Tenant
from qbrixstore.redis.client import RedisClient

from proxysvc.core.actor import Actor
from proxysvc.mod.auth.repository import TenantRepository
from proxysvc.mod.change.repository import ChangeRepository


class TestTenantRepository:
    """tests for tenant repository."""

    @pytest.mark.asyncio
    async def test_create_tenant(self, db_session: AsyncSession):
        repo = TenantRepository(db_session)
        tenant = await repo.create(name="Test Tenant", slug="test-tenant")

        assert tenant.id is not None
        assert tenant.name == "Test Tenant"
        assert tenant.slug == "test-tenant"
        assert tenant.is_active is True

    @pytest.mark.asyncio
    async def test_get_tenant_by_slug(self, db_session: AsyncSession, tenant_a: Tenant):
        repo = TenantRepository(db_session)
        tenant = await repo.get_by_slug("tenant-a")

        assert tenant is not None
        assert tenant.id == "tenant-a"

    @pytest.mark.asyncio
    async def test_list_tenants(
        self, db_session: AsyncSession, tenant_a: Tenant, tenant_b: Tenant
    ):
        repo = TenantRepository(db_session)
        tenants = await repo.list()

        assert len(tenants) == 2


class TestRedisKeyIsolation:
    """tests for redis key isolation patterns."""

    def test_param_key_includes_tenant(self):
        """param key should include tenant_id."""
        key = RedisClient._param_key("tenant-123", "exp-456")
        assert key == "qbrix:tenant:tenant-123:params:exp-456"
        assert "tenant-123" in key

    def test_experiment_key_includes_tenant(self):
        """experiment key should include tenant_id."""
        key = RedisClient._experiment_key("tenant-123", "exp-456")
        assert key == "qbrix:tenant:tenant-123:experiment:exp-456"
        assert "tenant-123" in key

    def test_different_tenants_different_keys(self):
        """different tenants should have different keys for same experiment."""
        key_a = RedisClient._param_key("tenant-a", "exp-123")
        key_b = RedisClient._param_key("tenant-b", "exp-123")

        assert key_a != key_b
        assert "tenant-a" in key_a
        assert "tenant-b" in key_b


class TestChangeTenantIsolation:
    """changes are read only within the tenant that made them."""

    @pytest.mark.asyncio
    async def test_change_get_requires_tenant_match(
        self, db_session: AsyncSession, tenant_a: Tenant, tenant_b: Tenant
    ):
        repo_a = ChangeRepository(db_session, tenant_a.id)
        repo_b = ChangeRepository(db_session, tenant_b.id)
        change = await repo_a.record(
            "loop.create", "loop", "loop-1", Actor.member("user-a"), after={}
        )

        assert await repo_a.get(change.id) is not None
        assert await repo_b.get(change.id) is None

    @pytest.mark.asyncio
    async def test_change_list_filtered_by_tenant(
        self, db_session: AsyncSession, tenant_a: Tenant, tenant_b: Tenant
    ):
        repo_a = ChangeRepository(db_session, tenant_a.id)
        repo_b = ChangeRepository(db_session, tenant_b.id)
        await repo_a.record("loop.create", "loop", "loop-1", Actor.member("user-a"))
        await repo_b.record("loop.create", "loop", "loop-1", Actor.member("user-b"))

        changes_a = await repo_a.list_for("loop", "loop-1")
        changes_b = await repo_b.list_for("loop", "loop-1")

        assert [c.actor_user_id for c in changes_a] == ["user-a"]
        assert [c.actor_user_id for c in changes_b] == ["user-b"]
