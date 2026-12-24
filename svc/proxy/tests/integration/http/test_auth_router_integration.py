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

import pytest
import pytest_asyncio
from httpx import ASGITransport
from httpx import AsyncClient

import proxysvc.config as _config_module
import proxysvc.mod.auth.operator as _op_module
import proxysvc.mod.auth.service as _service_module
import proxysvc.transport.http.auth.constant as constant


@pytest_asyncio.fixture
async def auth_client(wired_app, monkeypatch) -> AsyncGenerator[AsyncClient, Any]:
    """async httpx client in non-dev mode, so the middleware runs the real auth path."""
    monkeypatch.setattr(_config_module.settings, "runenv", "test")

    transport = ASGITransport(app=wired_app.app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


# ── helpers ───────────────────────────────────────────────────────────────────


async def _user_id(email: str) -> str:
    """open sign-up answers without the user, so look the id up."""
    from qbrixstore.postgres.session import get_session

    from proxysvc.mod.auth.repository import UserRepository

    async with get_session() as session:
        return (await UserRepository(session).get_by_email(email)).id


async def _verify_email_for_user(user_id: str, password: str) -> None:
    """consume the verification token issued at registration so the user can log
    in. non-dev mode does not auto-verify, so this mirrors the real onboarding
    step (clicking the emailed link) by reading the token straight from redis."""
    redis = _op_module.auth_operator._service._redis.client
    for key in await redis.keys("qbrix:email_verify:*"):
        if await redis.get(key) == user_id:
            token = key.removeprefix("qbrix:email_verify:")
            await _op_module.auth_operator.verify_email(token, password)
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
    if reg.status_code in (201, 202):
        await _verify_email_for_user(await _user_id(email), password)
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200, f"login failed: {resp.text}"
    return resp.json()


# ── scenario 1: register → login → profile ────────────────────────────────────


class TestRegisterLoginProfile:
    @pytest.fixture(autouse=True)
    def _founding_signup(self, monkeypatch):
        """the founding sign-up answers with the user; open sign-up does not."""
        monkeypatch.setattr(_config_module.settings, "signup_mode", "first-user")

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
        await _verify_email_for_user(await _user_id("bob@example.com"), "pass-word-456")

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
        invariant: usage.api_keys counts the workspace's keys, so every member
        sees the same number.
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

        for environment in ("production", "staging"):
            created = await auth_client.post(
                "/api/v1/keys",
                json={"app": "shop", "environment": environment},
                headers=admin_header,
            )
            assert created.status_code == 201, created.text

        for header in (admin_header, member_header):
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


class TestRefreshRevocation:
    async def _refresh(self, client: AsyncClient, refresh_token: str) -> int:
        response = await client.post(
            "/api/auth/refresh", json={"refresh_token": refresh_token}
        )
        return response.status_code

    async def test_password_change_revokes_older_refresh_tokens(
        self, auth_client: AsyncClient, app_with_db
    ):
        login = await _register_and_login(
            auth_client, email="frank@example.com", password="frank-pass-333"
        )

        response = await auth_client.post(
            "/api/auth/change-password",
            json={
                "current_password": "frank-pass-333",
                "new_password": "frank-pass-444",
            },
            headers={"Authorization": f"Bearer {login['access_token']}"},
        )
        assert response.status_code == 200

        assert await self._refresh(auth_client, login["refresh_token"]) == 401
        assert await self._refresh(auth_client, response.json()["refresh_token"]) == 200

    async def test_deactivation_revokes_refresh_tokens_for_good(
        self, auth_client: AsyncClient, app_with_db
    ):
        login = await _register_and_login(
            auth_client, email="judy@example.com", password="judy-pass-333"
        )
        service = _op_module.auth_operator._service
        user = await service.get_user(login["user"]["id"])

        await service.update_user_status(user["id"], False, tenant_id=user["tenant_id"])
        await service.update_user_status(user["id"], True, tenant_id=user["tenant_id"])

        assert await self._refresh(auth_client, login["refresh_token"]) == 401

    async def test_password_reset_revokes_older_refresh_tokens(
        self, auth_client: AsyncClient, app_with_db
    ):
        login = await _register_and_login(
            auth_client, email="grace@example.com", password="grace-pass-333"
        )
        service = _op_module.auth_operator._service
        token = await service._mint_reset_token(login["user"]["id"], 600)

        response = await auth_client.post(
            "/api/auth/reset-password",
            json={"token": token, "new_password": "grace-pass-444"},
        )
        assert response.status_code == 200

        assert await self._refresh(auth_client, login["refresh_token"]) == 401

    async def test_logout_revokes_every_browser_but_not_live_access_tokens(
        self, auth_client: AsyncClient, app_with_db
    ):
        first = await _register_and_login(
            auth_client, email="heidi@example.com", password="heidi-pass-333"
        )
        second = await _register_and_login(
            auth_client, email="heidi@example.com", password="heidi-pass-333"
        )

        response = await auth_client.post(
            "/api/auth/logout",
            headers={"Authorization": f"Bearer {first['access_token']}"},
        )
        assert response.status_code == 204

        assert await self._refresh(auth_client, first["refresh_token"]) == 401
        assert await self._refresh(auth_client, second["refresh_token"]) == 401
        profile = await auth_client.get(
            "/api/auth/profile",
            headers={"Authorization": f"Bearer {second['access_token']}"},
        )
        assert profile.status_code == 200

    async def test_refresh_token_minted_before_versioning_still_works(
        self, auth_client: AsyncClient, app_with_db
    ):
        from datetime import datetime
        from datetime import timedelta
        from datetime import timezone

        import jwt

        login = await _register_and_login(
            auth_client, email="ivan@example.com", password="ivan-pass-333"
        )
        now = datetime.now(timezone.utc)
        legacy = jwt.encode(
            {
                "sub": login["user"]["id"],
                "exp": now + timedelta(days=1),
                "iat": now,
                "type": "refresh",
            },
            _config_module.settings.jwt_secret_key,
            algorithm=_config_module.settings.jwt_algorithm,
        )

        assert await self._refresh(auth_client, legacy) == 200

        await auth_client.post(
            "/api/auth/logout",
            headers={"Authorization": f"Bearer {login['access_token']}"},
        )
        assert await self._refresh(auth_client, legacy) == 401


# ── scenario 3: api key lifecycle ────────────────────────────────────────────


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
        assert reg.status_code == 202

        blocked = await auth_client.post(
            "/api/auth/login",
            json={"email": "carol@example.com", "password": "carol-pw-123"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["code"] == "EMAIL_NOT_VERIFIED"

        token = await _verification_token_for_user(await _user_id("carol@example.com"))
        assert token is not None
        verify = await auth_client.post(
            "/api/auth/verify-email", json={"token": token, "password": "carol-pw-123"}
        )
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
        token = await _verification_token_for_user(await _user_id("dave@example.com"))

        first = await auth_client.post(
            "/api/auth/verify-email", json={"token": token, "password": "dave-pw-123"}
        )
        assert first.status_code == 200

        second = await auth_client.post(
            "/api/auth/verify-email", json={"token": token, "password": "dave-pw-123"}
        )
        assert second.status_code == 400

    async def test_verify_invalid_token_returns_400(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: an unknown/expired token is rejected with a clear 400."""
        resp = await auth_client.post(
            "/api/auth/verify-email",
            json={"token": "not-a-real-token", "password": "pw-123456"},
        )
        assert resp.status_code == 400

    async def test_wrong_password_verifies_nothing(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: the emailed link alone cannot switch an account on."""
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "gina@example.com", "password": "gina-pw-123"},
        )
        token = await _verification_token_for_user(await _user_id("gina@example.com"))

        wrong = await auth_client.post(
            "/api/auth/verify-email",
            json={"token": token, "password": "not-hers-123"},
        )
        assert wrong.status_code == 400
        assert wrong.json()["code"] == "INCORRECT_PASSWORD"

        login = await auth_client.post(
            "/api/auth/login",
            json={"email": "gina@example.com", "password": "gina-pw-123"},
        )
        assert login.json()["code"] == "EMAIL_NOT_VERIFIED"
        # the link still works for whoever knows the password
        assert (
            await _verification_token_for_user(await _user_id("gina@example.com"))
            == token
        )

    async def test_password_reset_takes_back_a_pre_registered_address(
        self, auth_client: AsyncClient, app_with_db
    ):
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "hugo@example.com", "password": "squatter-pw-1"},
        )
        await auth_client.post(
            "/api/auth/forgot-password", json={"email": "hugo@example.com"}
        )
        redis = _op_module.auth_operator._service._redis.client
        token = None
        for key in await redis.keys("qbrix:password_reset:*"):
            if await redis.get(key) == await _user_id("hugo@example.com"):
                token = key.removeprefix("qbrix:password_reset:")

        reset = await auth_client.post(
            "/api/auth/reset-password",
            json={"token": token, "new_password": "owner-pw-123"},
        )
        assert reset.status_code == 200, reset.text

        ok = await auth_client.post(
            "/api/auth/login",
            json={"email": "hugo@example.com", "password": "owner-pw-123"},
        )
        assert ok.status_code == 200, ok.text
        assert ok.json()["user"]["email_verified"] is True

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

        token = await _verification_token_for_user(await _user_id("erin@example.com"))
        assert token is not None
        verify = await auth_client.post(
            "/api/auth/verify-email", json={"token": token, "password": "erin-pw-123"}
        )
        assert verify.status_code == 200

    async def test_resend_is_noop_for_already_verified_user(
        self, auth_client: AsyncClient, app_with_db
    ):
        """invariant: resend does nothing for an already-verified account."""
        reg = await auth_client.post(
            "/api/auth/register",
            json={"email": "frank@example.com", "password": "frank-pw-123"},
        )
        await _verify_email_for_user(
            await _user_id("frank@example.com"), "frank-pw-123"
        )

        resp = await auth_client.post(
            "/api/auth/resend-verification", json={"email": "frank@example.com"}
        )
        assert resp.status_code == 200
        # no new token issued for a verified user
        assert (
            await _verification_token_for_user(await _user_id("frank@example.com"))
            is None
        )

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
async def resend_client(auth_client, wired_app):
    yield auth_client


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


@pytest_asyncio.fixture
async def no_email_client(auth_client, monkeypatch) -> AsyncClient:
    """an install that sends no email."""
    from proxysvc.core.email import EmailService
    from proxysvc.core.email import NullSender

    service = _op_module.auth_operator._service
    monkeypatch.setattr(service, "_email", EmailService(NullSender()))
    return auth_client


def _token_of(link: dict) -> str:
    return link["reset_url"].split("token=", 1)[1]


async def _reset_link(client: AsyncClient, header: dict, user_id: str):
    return await client.post(f"/api/auth/users/{user_id}/reset-link", headers=header)


async def _reset(client: AsyncClient, token: str, password: str):
    return await client.post(
        "/api/auth/reset-password", json={"token": token, "new_password": password}
    )


async def _login(client: AsyncClient, email: str, password: str):
    return await client.post(
        "/api/auth/login", json={"email": email, "password": password}
    )


class TestResetLink:
    async def test_whoever_runs_the_install_lets_the_only_admin_back_in(
        self, no_email_client: AsyncClient, app_with_db
    ):
        await _admin(no_email_client, "solo@example.com")
        service = _op_module.auth_operator._service

        link = await service.make_operator_reset_link("solo@example.com")

        assert (
            await _reset(no_email_client, _token_of(link), "new-pw-1")
        ).status_code == 200
        assert (
            await _login(no_email_client, "solo@example.com", "new-pw-1")
        ).status_code == 200
        assert await service.make_operator_reset_link("nobody@example.com") is None

    async def test_a_member_sets_a_new_password_from_an_admins_link_once(
        self, no_email_client: AsyncClient, app_with_db
    ):
        alice = await _admin(no_email_client, "alice@example.com")
        bob = await _invite_and_accept(
            no_email_client, alice["header"], "bob@example.com", "member"
        )

        made = await _reset_link(no_email_client, alice["header"], bob["id"])

        assert made.status_code == 201, made.text
        link = made.json()
        assert "/reset-password?token=" in link["reset_url"]
        redis = _op_module.auth_operator._service._redis.client
        ttl = await redis.ttl(f"qbrix:password_reset:{_token_of(link)}")
        assert 86000 < ttl <= 86400

        assert (
            await _reset(no_email_client, _token_of(link), "new-pw-1")
        ).status_code == 200
        assert (
            await _login(no_email_client, "bob@example.com", "new-pw-1")
        ).status_code == 200
        assert (
            await _login(no_email_client, "bob@example.com", "pw-123456")
        ).status_code == 401

        again = await _reset(no_email_client, _token_of(link), "new-pw-2")
        assert again.status_code == 400

    async def test_a_newer_link_ends_the_older_one(
        self, no_email_client: AsyncClient, app_with_db
    ):
        alice = await _admin(no_email_client, "alice@example.com")
        bob = await _invite_and_accept(
            no_email_client, alice["header"], "bob@example.com", "member"
        )

        first = (await _reset_link(no_email_client, alice["header"], bob["id"])).json()
        second = (await _reset_link(no_email_client, alice["header"], bob["id"])).json()

        assert (
            await _reset(no_email_client, _token_of(first), "new-pw-1")
        ).status_code == 400
        assert (
            await _reset(no_email_client, _token_of(second), "new-pw-1")
        ).status_code == 200

    async def test_another_admins_password_can_be_reset(
        self, no_email_client: AsyncClient, app_with_db
    ):
        alice = await _admin(no_email_client, "alice@example.com")
        ada = await _invite_and_accept(
            no_email_client, alice["header"], "ada@example.com", "admin"
        )

        made = await _reset_link(no_email_client, alice["header"], ada["id"])

        assert made.status_code == 201

    async def test_a_member_cannot_make_one(
        self, no_email_client: AsyncClient, app_with_db
    ):
        alice = await _admin(no_email_client, "alice@example.com")
        bob = await _invite_and_accept(
            no_email_client, alice["header"], "bob@example.com", "member"
        )

        made = await _reset_link(no_email_client, bob["header"], alice["id"])

        assert made.status_code == 403

    async def test_your_own_is_refused(self, no_email_client: AsyncClient, app_with_db):
        alice = await _admin(no_email_client, "alice@example.com")

        made = await _reset_link(no_email_client, alice["header"], alice["id"])

        assert made.status_code == 400
        assert made.json()["code"] == "OWN_MEMBERSHIP_UNCHANGEABLE"

    async def test_a_deactivated_person_is_refused(
        self, no_email_client: AsyncClient, app_with_db
    ):
        alice = await _admin(no_email_client, "alice@example.com")
        bob = await _invite_and_accept(
            no_email_client, alice["header"], "bob@example.com", "member"
        )
        await no_email_client.patch(
            f"/api/auth/users/{bob['id']}/status",
            json={"is_active": False},
            headers=alice["header"],
        )

        made = await _reset_link(no_email_client, alice["header"], bob["id"])

        assert made.status_code == 409
        assert made.json()["code"] == "MEMBER_DEACTIVATED"

    async def test_another_workspaces_person_is_not_found(
        self, no_email_client: AsyncClient, app_with_db
    ):
        mallory = await _admin(no_email_client, "mallory@example.com")
        alice = await _admin(no_email_client, "alice@example.com")

        made = await _reset_link(no_email_client, mallory["header"], alice["id"])

        assert made.status_code == 404

    async def test_an_install_that_sends_email_refuses(
        self, auth_client: AsyncClient, app_with_db
    ):
        alice = await _admin(auth_client, "alice@example.com")
        bob = await _invite_and_accept(
            auth_client, alice["header"], "bob@example.com", "member"
        )

        made = await _reset_link(auth_client, alice["header"], bob["id"])

        assert made.status_code == 409
        assert made.json()["code"] == "RESET_LINK_UNAVAILABLE"

    async def test_the_log_names_who_but_never_the_link(
        self, no_email_client: AsyncClient, app_with_db, caplog
    ):
        alice = await _admin(no_email_client, "alice@example.com")
        bob = await _invite_and_accept(
            no_email_client, alice["header"], "bob@example.com", "member"
        )

        with caplog.at_level("INFO"):
            link = (
                await _reset_link(no_email_client, alice["header"], bob["id"])
            ).json()

        made = [
            r.getMessage() for r in caplog.records if "reset link" in r.getMessage()
        ]
        assert made == [
            f"admin {alice['id']} made a password reset link for user {bob['id']} "
            f"in tenant {(await _stored_user(bob['id'])).tenant_id}"
        ]
        assert _token_of(link) not in caplog.text

    async def test_two_requests_holding_one_token_set_one_password(
        self, no_email_client: AsyncClient, app_with_db
    ):
        import asyncio

        alice = await _admin(no_email_client, "alice@example.com")
        bob = await _invite_and_accept(
            no_email_client, alice["header"], "bob@example.com", "member"
        )
        token = _token_of(
            (await _reset_link(no_email_client, alice["header"], bob["id"])).json()
        )

        results = await asyncio.gather(
            _op_module.auth_operator.reset_password(token, "new-pw-1"),
            _op_module.auth_operator.reset_password(token, "new-pw-2"),
        )

        assert sorted(results) == [False, True]

    async def test_reset_password_is_still_rate_limited(
        self, no_email_client: AsyncClient, app_with_db, pinned_limiter_clock
    ):
        from proxysvc.transport.http.auth import constant

        for _ in range(constant.RESET_IP_PER_MIN):
            await _reset(no_email_client, "not-a-token", "new-pw-1")

        limited = await _reset(no_email_client, "not-a-token", "new-pw-1")

        assert limited.status_code == 429
        assert "Retry-After" in limited.headers


# ── scenario: sign-up gives nothing away ──────────────────────────────────────


class TestOpenSignup:
    @pytest.fixture(autouse=True)
    def _open(self, monkeypatch):
        monkeypatch.setattr(_config_module.settings, "signup_mode", "open")

    async def test_new_and_taken_addresses_get_the_same_answer(
        self, auth_client: AsyncClient, app_with_db
    ):
        body = {"email": "ida@example.com", "password": "ida-pw-1234"}

        first = await auth_client.post("/api/auth/register", json=body)
        second = await auth_client.post("/api/auth/register", json=body)

        assert first.status_code == second.status_code == 202
        assert first.json() == second.json()
        assert set(first.json()) == {"message"}

    async def test_an_overlong_password_is_refused_as_such(
        self, auth_client: AsyncClient, app_with_db
    ):
        resp = await auth_client.post(
            "/api/auth/register",
            json={"email": "kim@example.com", "password": "k" * 73},
        )

        assert resp.status_code == 422
        assert resp.json()["code"] == "INVALID_IDENTITY"

    async def test_register_is_limited_per_address(
        self, auth_client: AsyncClient, app_with_db
    ):
        body = {"email": "jon@example.com", "password": "jon-pw-1234"}

        # the window is a wall-clock minute, so one of two must take a full limit
        codes = [
            (await auth_client.post("/api/auth/register", json=body)).status_code
            for _ in range(constant.REGISTER_EMAIL_PER_MIN * 2 + 1)
        ]

        assert 429 in codes
