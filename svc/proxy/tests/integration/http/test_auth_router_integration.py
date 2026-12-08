"""http integration tests for auth router with real auth (non-dev mode).

invariants verified:
  scenario 1: register → login → access token works on GET /api/auth/profile
  scenario 2: refresh token issues a new access token that works
  scenario 3: api key lifecycle: create → use → delete → 401
  scenario 4: api key rotation: rotate → old key 401, new key 200
  scenario 5: member role → 403 on PATCH /api/auth/workspace (require_admin_user)

role defaults (confirmed from auth/service.py register_user()):
  - when no tenant_id is provided, a new tenant is auto-created and the
    registering user's role is forced to "admin" regardless of the role field
  - second users can only be "member" role via the invite → accept_invite flow
"""

from __future__ import annotations

from typing import Any, AsyncGenerator

import pytest_asyncio
from httpx import ASGITransport
from httpx import AsyncClient

import proxysvc.config as _config_module
import proxysvc.mod.auth.operator as _op_module
import proxysvc.mod.auth.service as _service_module
from proxysvc.next import next_routes


@pytest_asyncio.fixture
async def auth_client(wired_app, monkeypatch) -> AsyncGenerator[AsyncClient, Any]:
    """async httpx client in non-dev mode, so the middleware runs the real auth path."""
    monkeypatch.setattr(_config_module.settings, "runenv", "test")

    transport = ASGITransport(app=wired_app.app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


# ── helpers ───────────────────────────────────────────────────────────────────


async def _verify_email_for_user(user_id: str) -> None:
    """consume the verification token issued at registration so the user can log
    in. non-dev mode does not auto-verify, so this mirrors the real onboarding
    step (clicking the emailed link) by reading the token straight from redis."""
    redis = _op_module.auth_operator._service._redis.client
    for key in await redis.keys("qbrix:email_verify:*"):
        if await redis.get(key) == user_id:
            token = key.removeprefix("qbrix:email_verify:")
            await _op_module.auth_operator.verify_email(token)
            return


async def _verification_token_for_user(user_id: str) -> str | None:
    """return the pending verification token for a user, read from redis."""
    redis = _op_module.auth_operator._service._redis.client
    for key in await redis.keys("qbrix:email_verify:*"):
        if await redis.get(key) == user_id:
            return key.removeprefix("qbrix:email_verify:")
    return None


async def _set_tenant_tier_for_user(user_id: str, tier: str) -> None:
    """promote a user's tenant the way billing reconciliation does — the tenant
    owns the tier, and both caches holding it have to be dropped."""
    from qbrixstore.postgres.session import get_session

    from proxysvc.mod.auth.repository import TenantRepository

    service = _op_module.auth_operator._service
    user = await service.get_user(user_id)
    tenant_id = user["tenant_id"]

    async with get_session() as session:
        await TenantRepository(session).update_plan_tier(tenant_id, tier)

    service.invalidate_tenant(tenant_id)
    service.entitlements.invalidate(tenant_id)


async def _register_and_login(
    client: AsyncClient,
    email: str,
    password: str,
    name: str | None = None,
) -> dict:
    """register a user, verify their email, and return the LoginResponse dict."""
    reg = await client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "name": name},
    )
    if reg.status_code == 201:
        await _verify_email_for_user(reg.json()["id"])
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200, f"login failed: {resp.text}"
    return resp.json()


# ── scenario 1: register → login → profile ────────────────────────────────────


class TestRegisterLoginProfile:
    async def test_register_returns_201_with_user_shape(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: POST /api/auth/register creates a user and returns 201 with
        the UserResponse shape (id, email, role, plan_tier, is_active, created_at).
        """
        body = {
            "email": "alice@example.com",
            "password": "super-secret-123",
            "name": "Alice",
        }

        response = await auth_client.post("/api/auth/register", json=body)

        assert response.status_code == 201
        data = response.json()
        assert data["email"] == "alice@example.com"
        assert data["name"] == "Alice"
        assert "id" in data
        assert "role" in data
        assert data["is_active"] is True
        # founding user (no tenant_id provided) is forced to admin
        assert data["role"] == "admin"
        # a freshly registered user is unverified until they confirm their email
        assert data["email_verified"] is False

    async def test_register_ignores_self_assigned_plan_tier(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: a plan_tier in the register body never reaches the user
        record. register is unauthenticated, so a self-declared paid tier would
        unlock EE features and bypass the free cap with no subscription behind
        it.
        """
        response = await auth_client.post(
            "/api/auth/register",
            json={
                "email": "escalate@example.com",
                "password": "super-secret-123",
                "plan_tier": "enterprise",
            },
        )

        assert response.status_code == 201
        data = response.json()
        assert data["plan_tier"] == ("free" if data["edition"] == "cloud" else None)

    async def test_register_ignores_self_assigned_role(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: a role in the register body is ignored. the founding user is
        admin because it founds a tenant, not because it asked.
        """
        response = await auth_client.post(
            "/api/auth/register",
            json={
                "email": "viewer-who-asked@example.com",
                "password": "super-secret-123",
                "role": "viewer",
            },
        )

        assert response.status_code == 201
        assert response.json()["role"] == "admin"

    async def test_login_returns_access_and_refresh_tokens(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: POST /api/auth/login returns both access_token and refresh_token
        along with the user payload. token_type must be "bearer".
        """
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "bob@example.com", "password": "pass-word-456"},
        )
        await _verify_email_for_user(reg.json()["id"])

        response = await auth_client.post(
            "/api/auth/login",
            json={"email": "bob@example.com", "password": "pass-word-456"},
        )

        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert data["token_type"] == "bearer"
        assert data["user"]["email"] == "bob@example.com"
        assert data["user"]["email_verified"] is True

    async def test_access_token_grants_profile_access(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: the access_token from /login is accepted by the middleware and
        GET /api/auth/profile returns the authenticated user's data.

        end-to-end JWT path: register → login → use access token → profile.
        """
        login_data = await _register_and_login(
            auth_client,
            email="carol@example.com",
            password="carol-pw-789",
            name="Carol",
        )

        access_token = login_data["access_token"]

        response = await auth_client.get(
            "/api/auth/profile",
            headers={"Authorization": f"Bearer {access_token}"},
        )

        assert response.status_code == 200
        profile = response.json()
        assert profile["email"] == "carol@example.com"
        assert profile["name"] == "Carol"
        assert profile["is_active"] is True
        assert profile["plan_tier"] == (
            "free" if profile["edition"] == "cloud" else None
        )
        # a founding user alone in a fresh tenant: one seat, nothing else used
        assert profile["usage"]["api_keys"] == 0
        assert profile["usage"]["seats"] == 1

    async def test_usage_api_keys_counts_the_whole_workspace(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: usage.api_keys is tenant-wide while GET /auth/api-keys stays
        caller-only.

        two members of one tenant, one key each: the per-user list returns 1 and
        usage.api_keys returns 2.
        """
        admin_login = await _register_and_login(
            auth_client,
            email="owner@example.com",
            password="owner-pw-123",
            name="Owner",
        )
        admin_header = {"Authorization": f"Bearer {admin_login['access_token']}"}

        invite = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "colleague@example.com", "role": "member"},
            headers=admin_header,
        )
        assert invite.status_code == 201, invite.text

        accept = await auth_client.post(
            f"/api/auth/invites/{invite.json()['token']}/accept",
            json={"name": "Colleague", "password": "colleague-pw-1"},
        )
        assert accept.status_code == 201, accept.text

        member_login = await auth_client.post(
            "/api/auth/login",
            json={"email": "colleague@example.com", "password": "colleague-pw-1"},
        )
        assert member_login.status_code == 200, member_login.text
        member_header = {
            "Authorization": f"Bearer {member_login.json()['access_token']}"
        }

        for header in (admin_header, member_header):
            created = await auth_client.post(
                "/api/auth/api-keys", json={"name": "key"}, headers=header
            )
            assert created.status_code == 201, created.text

        for header in (admin_header, member_header):
            listed = await auth_client.get("/api/auth/api-keys", headers=header)
            assert listed.status_code == 200
            assert len(listed.json()) == 1

            profile = await auth_client.get("/api/auth/profile", headers=header)
            assert profile.status_code == 200
            usage = profile.json()["usage"]
            assert usage["api_keys"] == 2
            assert usage["seats"] == 2

    async def test_profile_without_token_returns_401(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: GET /api/auth/profile without auth → 401 (middleware rejects
        before the route runs).
        """
        response = await auth_client.get("/api/auth/profile")

        assert response.status_code == 401


# ── scenario 2: refresh token → new access token works ───────────────────────


class TestRefreshToken:
    async def test_refresh_returns_new_access_token(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: POST /api/auth/refresh with a valid refresh token returns a
        new access_token (token_type "bearer"). the response schema is
        RefreshTokenResponse: {access_token, token_type}.
        """
        login_data = await _register_and_login(
            auth_client,
            email="dave@example.com",
            password="dave-pass-111",
        )

        refresh_token = login_data["refresh_token"]

        response = await auth_client.post(
            "/api/auth/refresh",
            json={"refresh_token": refresh_token},
        )

        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data
        assert data["token_type"] == "bearer"

    async def test_new_access_token_from_refresh_works_on_profile(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: the access_token issued by /refresh is a valid JWT accepted
        by the middleware. GET /api/auth/profile with the new token → 200.

        this verifies the full refresh rotation path produces a usable credential.
        """
        login_data = await _register_and_login(
            auth_client,
            email="eve@example.com",
            password="eve-pass-222",
            name="Eve",
        )

        refresh_response = await auth_client.post(
            "/api/auth/refresh",
            json={"refresh_token": login_data["refresh_token"]},
        )
        assert refresh_response.status_code == 200
        new_access_token = refresh_response.json()["access_token"]

        profile_response = await auth_client.get(
            "/api/auth/profile",
            headers={"Authorization": f"Bearer {new_access_token}"},
        )

        assert profile_response.status_code == 200
        assert profile_response.json()["email"] == "eve@example.com"

    async def test_invalid_refresh_token_returns_401(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: /api/auth/refresh with a bogus token → 401 (InvalidTokenException).
        the route, not the middleware, handles this: /api/auth/refresh is a public path.
        """
        response = await auth_client.post(
            "/api/auth/refresh",
            json={"refresh_token": "not-a-valid-refresh-token"},
        )

        assert response.status_code == 401


# ── scenario 3: api key lifecycle ────────────────────────────────────────────


class TestAPIKeyLifecycle:
    async def test_create_api_key_returns_201_with_optiq_prefix(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: POST /api/auth/api-keys returns 201 and the raw key value
        starts with the "optiq_" prefix defined in API_KEY_PREFIX in mod/auth/service.py.
        """
        login_data = await _register_and_login(
            auth_client,
            email="frank@example.com",
            password="frank-pw-333",
        )
        access_token = login_data["access_token"]

        response = await auth_client.post(
            "/api/auth/api-keys",
            json={"name": "test-key"},
            headers={"Authorization": f"Bearer {access_token}"},
        )

        assert response.status_code == 201
        data = response.json()
        assert "id" in data
        assert data["key"].startswith("optiq_")
        assert data["name"] == "test-key"
        assert data["is_active"] is True

    async def test_active_api_key_authenticates_protected_endpoint(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: a freshly created api key (via X-API-Key header) is accepted
        by the middleware and GET /api/v1/runtime/redis/health returns 200.
        """
        login_data = await _register_and_login(
            auth_client,
            email="grace@example.com",
            password="grace-pw-444",
        )
        access_token = login_data["access_token"]

        key_response = await auth_client.post(
            "/api/auth/api-keys",
            json={"name": "runtime-key"},
            headers={"Authorization": f"Bearer {access_token}"},
        )
        assert key_response.status_code == 201
        raw_key = key_response.json()["key"]

        protected_response = await auth_client.get(
            "/api/v1/runtime/redis/health",
            headers={"X-API-Key": raw_key},
        )

        assert protected_response.status_code == 200

    async def test_deleted_api_key_returns_401_on_subsequent_use(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: after DELETE /api/auth/api-keys/{id}, the deactivated key is
        rejected by the middleware with 401 on subsequent protected endpoint calls.

        lifecycle: create → use (200) → delete → use again (401).
        """
        login_data = await _register_and_login(
            auth_client,
            email="hank@example.com",
            password="hank-pw-555",
        )
        access_token = login_data["access_token"]
        auth_header = {"Authorization": f"Bearer {access_token}"}

        key_response = await auth_client.post(
            "/api/auth/api-keys",
            json={"name": "lifecycle-key"},
            headers=auth_header,
        )
        assert key_response.status_code == 201
        key_data = key_response.json()
        raw_key = key_data["key"]
        key_id = key_data["id"]

        # confirm the key works before deletion
        pre_delete = await auth_client.get(
            "/api/v1/runtime/redis/health",
            headers={"X-API-Key": raw_key},
        )
        assert pre_delete.status_code == 200

        # delete the key
        delete_response = await auth_client.delete(
            f"/api/auth/api-keys/{key_id}",
            headers=auth_header,
        )
        assert delete_response.status_code == 200

        # use deactivated key → must be rejected
        post_delete = await auth_client.get(
            "/api/v1/runtime/redis/health",
            headers={"X-API-Key": raw_key},
        )
        assert post_delete.status_code == 401


# ── scenario 4: api key rotation ─────────────────────────────────────────────


class TestAPIKeyRotation:
    async def test_rotation_returns_new_key_with_optiq_prefix(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: POST /api/auth/api-keys/{id}/rotate returns 200 with a new
        raw key (starts with "optiq_") and the same key id.
        """
        login_data = await _register_and_login(
            auth_client,
            email="iris@example.com",
            password="iris-pw-666",
        )
        access_token = login_data["access_token"]
        auth_header = {"Authorization": f"Bearer {access_token}"}

        key_response = await auth_client.post(
            "/api/auth/api-keys",
            json={"name": "rotate-me"},
            headers=auth_header,
        )
        assert key_response.status_code == 201
        key_id = key_response.json()["id"]

        rotate_response = await auth_client.post(
            f"/api/auth/api-keys/{key_id}/rotate",
            headers=auth_header,
        )

        assert rotate_response.status_code == 200
        rotated = rotate_response.json()
        assert rotated["id"] == key_id
        assert rotated["key"].startswith("optiq_")
        assert rotated["key"] != key_response.json()["key"]

    async def test_old_key_rejected_after_rotation(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: after rotation, the original key is no longer valid.
        GET /api/v1/runtime/redis/health with old key → 401.
        """
        login_data = await _register_and_login(
            auth_client,
            email="jake@example.com",
            password="jake-pw-777",
        )
        access_token = login_data["access_token"]
        auth_header = {"Authorization": f"Bearer {access_token}"}

        key_response = await auth_client.post(
            "/api/auth/api-keys",
            json={"name": "rotate-old"},
            headers=auth_header,
        )
        assert key_response.status_code == 201
        old_key = key_response.json()["key"]
        key_id = key_response.json()["id"]

        # confirm old key works before rotation
        pre_rotate = await auth_client.get(
            "/api/v1/runtime/redis/health",
            headers={"X-API-Key": old_key},
        )
        assert pre_rotate.status_code == 200

        # rotate the key
        rotate_response = await auth_client.post(
            f"/api/auth/api-keys/{key_id}/rotate",
            headers=auth_header,
        )
        assert rotate_response.status_code == 200

        # old key must now be rejected
        post_rotate_old = await auth_client.get(
            "/api/v1/runtime/redis/health",
            headers={"X-API-Key": old_key},
        )
        assert post_rotate_old.status_code == 401

    async def test_new_key_works_after_rotation(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: the new key issued by rotation is accepted by the middleware.
        GET /api/v1/runtime/redis/health with new key → 200.
        """
        login_data = await _register_and_login(
            auth_client,
            email="kate@example.com",
            password="kate-pw-888",
        )
        access_token = login_data["access_token"]
        auth_header = {"Authorization": f"Bearer {access_token}"}

        key_response = await auth_client.post(
            "/api/auth/api-keys",
            json={"name": "rotate-new"},
            headers=auth_header,
        )
        assert key_response.status_code == 201
        key_id = key_response.json()["id"]

        rotate_response = await auth_client.post(
            f"/api/auth/api-keys/{key_id}/rotate",
            headers=auth_header,
        )
        assert rotate_response.status_code == 200
        new_key = rotate_response.json()["key"]

        post_rotate_new = await auth_client.get(
            "/api/v1/runtime/redis/health",
            headers={"X-API-Key": new_key},
        )

        assert post_rotate_new.status_code == 200


# ── scenario 5: member role → 403 on PATCH /api/auth/workspace ───────────────


class TestAdminOnlyEndpoint:
    async def test_member_role_blocked_from_workspace_update(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: require_admin_user rejects a "member" role user with 403.

        role acquisition path:
          1. admin registers → becomes admin (founding user rule in register_user)
          2. admin creates an invite for member@example.com with role="member"
          3. member accepts the invite via POST /api/auth/invites/{token}/accept
          4. member logs in and attempts PATCH /api/auth/workspace → 403

        this is the only public-API path to obtain a "member" role without
        touching the db directly, because register_user always forces "admin"
        for new tenants.
        """
        # step 1: register the founding admin
        admin_login = await _register_and_login(
            auth_client,
            email="admin@example.com",
            password="admin-pw-999",
            name="Admin",
        )
        admin_token = admin_login["access_token"]
        admin_header = {"Authorization": f"Bearer {admin_token}"}

        # step 2: admin creates an invite for the member
        invite_response = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "member@example.com", "role": "member"},
            headers=admin_header,
        )
        assert invite_response.status_code == 201, invite_response.text
        invite_token = invite_response.json()["token"]

        # step 3: member accepts invite (public endpoint, no auth required)
        accept_response = await auth_client.post(
            f"/api/auth/invites/{invite_token}/accept",
            json={"name": "Member User", "password": "member-pw-000"},
        )
        assert accept_response.status_code == 201, accept_response.text
        assert accept_response.json()["role"] == "member"

        # step 4: member logs in and gets an access token
        member_login_response = await auth_client.post(
            "/api/auth/login",
            json={"email": "member@example.com", "password": "member-pw-000"},
        )
        assert member_login_response.status_code == 200
        member_token = member_login_response.json()["access_token"]

        # step 5: member attempts PATCH /api/auth/workspace → must be 403
        patch_response = await auth_client.patch(
            "/api/auth/workspace",
            json={"name": "Hijacked Workspace"},
            headers={"Authorization": f"Bearer {member_token}"},
        )

        assert patch_response.status_code == 403
        body = patch_response.json()
        assert "detail" in body

    async def test_admin_role_allowed_on_workspace_update(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: require_admin_user passes for a user with role="admin".
        PATCH /api/auth/workspace by admin → 200.

        this is the positive-case counterpart to the member-403 test above.
        """
        admin_login = await _register_and_login(
            auth_client,
            email="admin2@example.com",
            password="admin2-pw-aaa",
            name="Admin Two",
        )
        admin_token = admin_login["access_token"]

        patch_response = await auth_client.patch(
            "/api/auth/workspace",
            json={"name": "Updated Workspace"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )

        assert patch_response.status_code == 200
        body = patch_response.json()
        assert body["name"] == "Updated Workspace"


# ── scenario 6: email verification ─────────────────────────────────────────────


class TestEmailVerification:
    async def test_login_blocked_until_verified(
        self, auth_client: AsyncClient, app_with_db
    ):
        """
        invariant: a freshly registered user cannot log in until verified; the
        block returns a distinct, machine-readable EMAIL_NOT_VERIFIED error
        rather than the generic bad-credentials message.
        """
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "carol@example.com", "password": "carol-pw-123"},
        )
        assert reg.status_code == 201

        blocked = await auth_client.post(
            "/api/auth/login",
            json={"email": "carol@example.com", "password": "carol-pw-123"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["code"] == "EMAIL_NOT_VERIFIED"

        token = await _verification_token_for_user(reg.json()["id"])
        assert token is not None
        verify = await auth_client.post("/api/auth/verify-email", json={"token": token})
        assert verify.status_code == 200

        ok = await auth_client.post(
            "/api/auth/login",
            json={"email": "carol@example.com", "password": "carol-pw-123"},
        )
        assert ok.status_code == 200
        assert ok.json()["user"]["email_verified"] is True

    async def test_verify_token_is_single_use(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: a verification token works once, then is rejected."""
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "dave@example.com", "password": "dave-pw-123"},
        )
        token = await _verification_token_for_user(reg.json()["id"])

        first = await auth_client.post("/api/auth/verify-email", json={"token": token})
        assert first.status_code == 200

        second = await auth_client.post("/api/auth/verify-email", json={"token": token})
        assert second.status_code == 400

    async def test_verify_invalid_token_returns_400(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: an unknown/expired token is rejected with a clear 400."""
        resp = await auth_client.post(
            "/api/auth/verify-email", json={"token": "not-a-real-token"}
        )
        assert resp.status_code == 400

    async def test_resend_is_enumeration_safe_for_unknown_email(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: resend always returns 200, even for unknown emails."""
        resp = await auth_client.post(
            "/api/auth/resend-verification", json={"email": "nobody@example.com"}
        )
        assert resp.status_code == 200

    async def test_resend_reissues_token_for_unverified_user(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: resend re-issues a usable verification token."""
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "erin@example.com", "password": "erin-pw-123"},
        )

        resp = await auth_client.post(
            "/api/auth/resend-verification", json={"email": "erin@example.com"}
        )
        assert resp.status_code == 200

        token = await _verification_token_for_user(reg.json()["id"])
        assert token is not None
        verify = await auth_client.post("/api/auth/verify-email", json={"token": token})
        assert verify.status_code == 200

    async def test_resend_is_noop_for_already_verified_user(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: resend does nothing for an already-verified account."""
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "frank@example.com", "password": "frank-pw-123"},
        )
        await _verify_email_for_user(reg.json()["id"])

        resp = await auth_client.post(
            "/api/auth/resend-verification", json={"email": "frank@example.com"}
        )
        assert resp.status_code == 200
        # no new token issued for a verified user
        assert await _verification_token_for_user(reg.json()["id"]) is None

    async def test_invite_accepted_user_is_pre_verified(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: invite-accepted users are verified and log in immediately."""
        admin_login = await _register_and_login(
            auth_client,
            email="ivan@example.com",
            password="ivan-pw-123",
            name="Ivan",
        )
        admin_header = {"Authorization": f"Bearer {admin_login['access_token']}"}

        invite = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "wendy@example.com", "role": "member"},
            headers=admin_header,
        )
        assert invite.status_code == 201, invite.text
        invite_token = invite.json()["token"]

        accept = await auth_client.post(
            f"/api/auth/invites/{invite_token}/accept",
            json={"name": "Wendy", "password": "wendy-pw-123"},
        )
        assert accept.status_code == 201
        assert accept.json()["email_verified"] is True

        login = await auth_client.post(
            "/api/auth/login",
            json={"email": "wendy@example.com", "password": "wendy-pw-123"},
        )
        assert login.status_code == 200


# ── scenario 7: member changes stay in the workspace, which keeps an admin ────


async def _admin(client: AsyncClient, email: str) -> dict:
    """register a founding admin of a new workspace on a tier with roles, and
    return its auth header."""
    login = await _register_and_login(client, email=email, password="pw-123456")
    header = {"Authorization": f"Bearer {login['access_token']}"}
    profile = await client.get("/api/auth/profile", headers=header)
    user_id = profile.json()["id"]
    await _set_tenant_tier_for_user(user_id, "enterprise")
    return {"header": header, "id": user_id}


async def _invite_and_accept(
    client: AsyncClient, admin_header: dict, email: str, role: str
) -> dict:
    """invite a user into the admin's workspace, accept, and return its auth header."""
    invite = await client.post(
        "/api/auth/workspace/invites",
        json={"email": email, "role": role},
        headers=admin_header,
    )
    assert invite.status_code == 201, invite.text
    accept = await client.post(
        f"/api/auth/invites/{invite.json()['token']}/accept",
        json={"name": email.split("@")[0], "password": "pw-123456"},
    )
    assert accept.status_code == 201, accept.text
    login = await client.post(
        "/api/auth/login", json={"email": email, "password": "pw-123456"}
    )
    header = {"Authorization": f"Bearer {login.json()['access_token']}"}
    return {"header": header, "id": accept.json()["id"]}


async def _stored_user(user_id: str):
    from qbrixstore.postgres.models import User
    from qbrixstore.postgres.session import get_session

    async with get_session() as session:
        return await session.get(User, user_id)


class TestMemberGuards:
    async def test_role_change_in_another_workspace_is_not_found(
        self, auth_client: AsyncClient, app_with_db
    ):
        mallory = await _admin(auth_client, "mallory@example.com")
        alice = await _admin(auth_client, "alice@example.com")
        bob = await _invite_and_accept(
            auth_client, alice["header"], "bob@example.com", "member"
        )

        response = await auth_client.put(
            f"/api/auth/users/{bob['id']}/role",
            json={"role": "viewer"},
            headers=mallory["header"],
        )

        assert response.status_code == 404
        assert (await _stored_user(bob["id"])).role == "member"

    async def test_status_change_in_another_workspace_is_not_found(
        self, auth_client: AsyncClient, app_with_db
    ):
        mallory = await _admin(auth_client, "mallory@example.com")
        alice = await _admin(auth_client, "alice@example.com")

        response = await auth_client.patch(
            f"/api/auth/users/{alice['id']}/status",
            json={"is_active": False},
            headers=mallory["header"],
        )

        assert response.status_code == 404
        assert (await _stored_user(alice["id"])).is_active is True

    async def test_own_role_cannot_be_changed(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")

        response = await auth_client.put(
            f"/api/auth/users/{alice['id']}/role",
            json={"role": "viewer"},
            headers=alice["header"],
        )

        assert response.status_code == 400
        assert response.json()["code"] == "OWN_MEMBERSHIP_UNCHANGEABLE"
        assert (await _stored_user(alice["id"])).role == "admin"

    async def test_own_status_cannot_be_changed(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")

        response = await auth_client.patch(
            f"/api/auth/users/{alice['id']}/status",
            json={"is_active": False},
            headers=alice["header"],
        )

        assert response.status_code == 400
        assert response.json()["code"] == "OWN_MEMBERSHIP_UNCHANGEABLE"

    async def test_another_members_role_and_status_change(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")
        bob = await _invite_and_accept(
            auth_client, alice["header"], "bob@example.com", "member"
        )

        role = await auth_client.put(
            f"/api/auth/users/{bob['id']}/role",
            json={"role": "viewer"},
            headers=alice["header"],
        )
        status = await auth_client.patch(
            f"/api/auth/users/{bob['id']}/status",
            json={"is_active": False},
            headers=alice["header"],
        )

        assert role.status_code == 200, role.text
        assert status.status_code == 200, status.text
        stored = await _stored_user(bob["id"])
        assert stored.role == "viewer"
        assert stored.is_active is False

    async def test_only_admin_cannot_delete_their_account(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")

        response = await auth_client.request(
            "DELETE",
            "/api/auth/account",
            json={"password": "pw-123456"},
            headers=alice["header"],
        )

        assert response.status_code == 409
        assert response.json()["code"] == "LAST_ADMIN"
        assert await _stored_user(alice["id"]) is not None

    async def test_a_deactivated_admin_does_not_keep_the_workspace(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")
        carol = await _invite_and_accept(
            auth_client, alice["header"], "carol@example.com", "admin"
        )
        deactivate = await auth_client.patch(
            f"/api/auth/users/{carol['id']}/status",
            json={"is_active": False},
            headers=alice["header"],
        )
        assert deactivate.status_code == 200

        response = await auth_client.request(
            "DELETE",
            "/api/auth/account",
            json={"password": "pw-123456"},
            headers=alice["header"],
        )

        assert response.status_code == 409
        assert response.json()["code"] == "LAST_ADMIN"

    async def test_deleting_an_account_keeps_its_invites_and_revokes_pending_ones(
        self, auth_client: AsyncClient, app_with_db, enforce_foreign_keys
    ):
        from sqlalchemy import select

        from qbrixstore.postgres.models import Invite
        from qbrixstore.postgres.session import get_session

        alice = await _admin(auth_client, "alice@example.com")
        await _invite_and_accept(
            auth_client, alice["header"], "carol@example.com", "admin"
        )
        pending = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "dave@example.com", "role": "admin"},
            headers=alice["header"],
        )
        assert pending.status_code == 201
        pending_token = pending.json()["token"]

        response = await auth_client.request(
            "DELETE",
            "/api/auth/account",
            json={"password": "pw-123456"},
            headers=alice["header"],
        )

        assert response.status_code == 200, response.text
        assert await _stored_user(alice["id"]) is None
        async with get_session() as session:
            invites = (await session.execute(select(Invite))).scalars().all()
        assert len(invites) == 2
        assert all(invite.invited_by is None for invite in invites)
        assert sorted(invite.status for invite in invites) == ["accepted", "revoked"]

        accept = await auth_client.post(
            f"/api/auth/invites/{pending_token}/accept",
            json={"name": "Dave", "password": "pw-123456"},
        )
        assert accept.status_code == 400, accept.text
        assert (
            await auth_client.get(f"/api/auth/invites/{pending_token}")
        ).status_code == 404

    async def test_profile_update_refuses_an_email(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")

        for email in ("taken-over@example.com", "not-an-address"):
            response = await auth_client.patch(
                "/api/auth/profile",
                json={"name": "Alice", "email": email},
                headers=alice["header"],
            )
            assert response.status_code == 400
            assert response.json()["code"] == "EMAIL_CHANGE_UNAVAILABLE"

        stored = await _stored_user(alice["id"])
        assert stored.email == "alice@example.com"
        assert stored.name != "Alice"

    async def test_profile_update_changes_the_name(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")

        response = await auth_client.patch(
            "/api/auth/profile", json={"name": "Alice"}, headers=alice["header"]
        )

        assert response.status_code == 200
        assert response.json()["name"] == "Alice"


# ── scenario 8: refusals a signed-in person reads in place ────────────────────


class TestPasswordAndInviteRefusals:
    async def test_wrong_current_password_is_refused_without_ending_the_session(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")

        response = await auth_client.post(
            "/api/auth/change-password",
            json={"current_password": "not-it", "new_password": "pw-654321"},
            headers=alice["header"],
        )

        assert response.status_code == 400
        assert response.json()["code"] == "INCORRECT_PASSWORD"
        login = await auth_client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "pw-123456"},
        )
        assert login.status_code == 200

    async def test_wrong_password_on_delete_account_is_refused(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")
        bob = await _invite_and_accept(
            auth_client, alice["header"], "bob@example.com", "member"
        )

        response = await auth_client.request(
            "DELETE",
            "/api/auth/account",
            json={"password": "not-it"},
            headers=bob["header"],
        )

        assert response.status_code == 400
        assert response.json()["code"] == "INCORRECT_PASSWORD"
        assert await _stored_user(bob["id"]) is not None

    async def test_inviting_a_member_is_refused(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")
        await _invite_and_accept(
            auth_client, alice["header"], "bob@example.com", "member"
        )

        response = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "bob@example.com", "role": "viewer"},
            headers=alice["header"],
        )

        assert response.status_code == 409
        assert response.json()["code"] == "ALREADY_MEMBER"

    async def test_a_second_pending_invite_is_refused(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")
        first = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "dave@example.com", "role": "member"},
            headers=alice["header"],
        )
        assert first.status_code == 201

        response = await auth_client.post(
            "/api/auth/workspace/invites",
            json={"email": "dave@example.com", "role": "admin"},
            headers=alice["header"],
        )

        assert response.status_code == 409
        assert response.json()["code"] == "INVITE_PENDING"


# ── scenario 9: resending an invite replaces it in one step ───────────────────


@pytest_asyncio.fixture
async def resend_client(auth_client, wired_app, next_enabled):
    app = wired_app.app
    routes = list(app.router.routes)
    next_routes(app, _config_module.settings)
    yield auth_client
    app.router.routes[:] = routes


async def _pending(client: AsyncClient, header: dict) -> list[dict]:
    response = await client.get(
        "/api/auth/workspace/invites",
        params={"invite_status": "pending"},
        headers=header,
    )
    assert response.status_code == 200, response.text
    return response.json()["invites"]


async def _invite(client: AsyncClient, header: dict, email: str) -> dict:
    response = await client.post(
        "/api/auth/workspace/invites",
        json={"email": email, "role": "viewer"},
        headers=header,
    )
    assert response.status_code == 201, response.text
    return response.json()


class TestResendInvite:
    async def test_resend_replaces_the_invite_with_a_fresh_link(
        self, resend_client: AsyncClient, app_with_db
    ):
        alice = await _admin(resend_client, "alice@example.com")
        old = await _invite(resend_client, alice["header"], "dave@example.com")

        response = await resend_client.post(
            f"/api/auth/workspace/invites/{old['id']}/resend",
            headers=alice["header"],
        )

        assert response.status_code == 201, response.text
        fresh = response.json()
        assert fresh["id"] != old["id"]
        assert fresh["token"] != old["token"]
        assert fresh["token"] in fresh["invite_url"]
        assert (fresh["email"], fresh["role"]) == ("dave@example.com", "viewer")
        assert [i["id"] for i in await _pending(resend_client, alice["header"])] == [
            fresh["id"]
        ]
        stale = await resend_client.get(f"/api/auth/invites/{old['token']}")
        assert stale.status_code != 200

    async def test_a_refused_resend_keeps_the_old_invite(
        self, resend_client: AsyncClient, app_with_db, monkeypatch
    ):
        monkeypatch.setattr(_service_module, "INVITES_PER_TENANT_PER_DAY", 1)
        alice = await _admin(resend_client, "alice@example.com")
        old = await _invite(resend_client, alice["header"], "dave@example.com")

        response = await resend_client.post(
            f"/api/auth/workspace/invites/{old['id']}/resend",
            headers=alice["header"],
        )

        assert response.status_code == 429
        assert response.json()["code"] == "INVITE_LIMIT_EXCEEDED"
        assert [i["id"] for i in await _pending(resend_client, alice["header"])] == [
            old["id"]
        ]

    async def test_a_revoked_invite_cannot_be_resent(
        self, resend_client: AsyncClient, app_with_db
    ):
        alice = await _admin(resend_client, "alice@example.com")
        old = await _invite(resend_client, alice["header"], "dave@example.com")
        await resend_client.delete(
            f"/api/auth/workspace/invites/{old['id']}", headers=alice["header"]
        )

        response = await resend_client.post(
            f"/api/auth/workspace/invites/{old['id']}/resend",
            headers=alice["header"],
        )

        assert response.status_code == 404

    async def test_another_workspaces_invite_cannot_be_resent(
        self, resend_client: AsyncClient, app_with_db
    ):
        alice = await _admin(resend_client, "alice@example.com")
        old = await _invite(resend_client, alice["header"], "dave@example.com")
        mallory = await _admin(resend_client, "mallory@example.com")

        response = await resend_client.post(
            f"/api/auth/workspace/invites/{old['id']}/resend",
            headers=mallory["header"],
        )

        assert response.status_code == 404
        assert [i["id"] for i in await _pending(resend_client, alice["header"])] == [
            old["id"]
        ]

    async def test_a_member_cannot_resend(
        self, resend_client: AsyncClient, app_with_db
    ):
        alice = await _admin(resend_client, "alice@example.com")
        bob = await _invite_and_accept(
            resend_client, alice["header"], "bob@example.com", "member"
        )
        old = await _invite(resend_client, alice["header"], "dave@example.com")

        response = await resend_client.post(
            f"/api/auth/workspace/invites/{old['id']}/resend",
            headers=bob["header"],
        )

        assert response.status_code == 403
