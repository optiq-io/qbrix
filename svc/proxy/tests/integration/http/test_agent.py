"""integration tests for the workspace's agents.

invariants verified:
  an admin creates, renames, re-describes, re-owns and removes an agent; a
  member, a viewer and an api key are refused. every write adds one event with
  who and when, and none is a change. the owner must be an active member of
  the workspace and a name is unique among agents not removed. an agent's
  change is stored with its kind, its owner and its id, undoes like any other,
  and history reads the owner as who and the agent beside it; an approved
  waiting change re-runs as the agent. the principal carries the owner's role
  as it is now, and is refused while the agent is removed or its owner is
  deactivated. a removed agent still has its name in history.
"""

from __future__ import annotations

from dataclasses import replace

import pytest
import pytest_asyncio
from sqlalchemy import func
from sqlalchemy import select

import proxysvc.config
from qbrixstore.postgres.models import Agent
from qbrixstore.postgres.models import Change
from qbrixstore.postgres.models import Tenant
from qbrixstore.postgres.models import User
from qbrixstore.postgres.session import get_session

from proxysvc.core.actor import Actor
from proxysvc.core.error import AgentNotFoundError
from proxysvc.core.error import AgentUnavailableError
from proxysvc.mod.auth import operator
from proxysvc.mod.auth.scope import ROLE_SCOPES
from proxysvc.mod.change.proposal import Waiting
from proxysvc.transport.mcp.tool import _require

from svc.proxy.tests.integration.http.conftest import as_tenant

TENANT = "dev-tenant"
OTHER_TENANT = "other-tenant"
ADA = "user-ada"
BEN = "user-ben"
VERA = "user-vera"
GONE = "user-gone"
STRANGER = "user-stranger"

PURCHASE = {
    "name": "purchase",
    "semantic": "a completed checkout",
    "type": "conversion",
    "window_seconds": 172800,
}
OPTIONS = [
    {"name": "Control", "config": {"text": "Buy now"}},
    {"name": "Urgency", "config": {"text": "Only today"}},
]


@pytest_asyncio.fixture
async def api(wired_app, client):
    app = wired_app.app
    async with get_session() as session:
        session.add(Tenant(id=TENANT, name="Acme", slug="acme"))
        session.add(Tenant(id=OTHER_TENANT, name="Other", slug="other"))
        for user_id, name, role, tenant, active in (
            (ADA, "Ada", "admin", TENANT, True),
            (BEN, "Ben", "member", TENANT, True),
            (VERA, "Vera", "viewer", TENANT, True),
            (GONE, "Gone", "member", TENANT, False),
            (STRANGER, "Stranger", "member", OTHER_TENANT, True),
        ):
            session.add(
                User(
                    id=user_id,
                    tenant_id=tenant,
                    email=f"{user_id}@example.com",
                    password_hash="x",
                    name=name,
                    role=role,
                    is_active=active,
                )
            )
    with as_tenant(app, tenant_id=TENANT, user_id=ADA, role="admin"):
        yield client


async def _create(api, name="optiq", owner=BEN, description="ships work") -> dict:
    resp = await api.post(
        "/api/v1/agents",
        json={"name": name, "description": description, "owner_id": owner},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _events(api, agent_id: str) -> list[dict]:
    resp = await api.get(f"/api/v1/agents/{agent_id}/events")
    assert resp.status_code == 200, resp.text
    return resp.json()["events"]


async def _changes() -> int:
    async with get_session() as session:
        count = await session.execute(select(func.count()).select_from(Change))
        return count.scalar_one()


async def _set_owner_state(user_id: str, *, active: bool | None = None, role=None):
    async with get_session() as session:
        user = await session.get(User, user_id)
        if active is not None:
            user.is_active = active
        if role is not None:
            user.role = role


async def _live_loop(api) -> dict:
    resp = await api.post("/api/v1/metrics", json=PURCHASE)
    assert resp.status_code == 201, resp.text
    resp = await api.post(
        "/api/v1/loops",
        json={"name": "Pricing page CTA", "metric": "purchase", "options": OPTIONS},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def _acting(created: dict, **kwargs) -> Actor:
    return Actor.agent(
        created["owner"]["id"],
        agent_id=created["id"],
        agent_name=created["name"],
        **kwargs,
    )


class TestManage:
    async def test_creates_with_its_owner(self, api):
        created = await _create(api)

        assert created["name"] == "optiq"
        assert created["description"] == "ships work"
        assert created["owner"] == {"id": BEN, "name": "Ben", "active": True}
        assert created["created_by"] == {"id": ADA, "name": "Ada"}
        async with get_session() as session:
            agent = await session.get(Agent, created["id"])
        assert agent.tenant_id == TENANT
        assert agent.removed_at is None

    async def test_lists_and_gets_with_the_owners_state(self, api):
        first = await _create(api)
        await _create(api, name="scout", owner=ADA)
        await _set_owner_state(BEN, active=False)

        listed = (await api.get("/api/v1/agents")).json()["agents"]
        got = (await api.get(f"/api/v1/agents/{first['id']}")).json()

        assert [a["name"] for a in listed] == ["optiq", "scout"]
        assert listed[0]["owner"]["active"] is False
        assert got["owner"] == {"id": BEN, "name": "Ben", "active": False}

    async def test_renames_and_describes(self, api):
        created = await _create(api)

        resp = await api.patch(
            f"/api/v1/agents/{created['id']}",
            json={"name": "  optiq2 ", "description": "does more"},
        )

        assert resp.status_code == 200, resp.text
        assert resp.json()["name"] == "optiq2"
        assert resp.json()["description"] == "does more"

    async def test_changes_the_owner(self, api):
        created = await _create(api)

        resp = await api.post(
            f"/api/v1/agents/{created['id']}/owner", json={"owner_id": ADA}
        )

        assert resp.status_code == 200, resp.text
        assert resp.json()["owner"]["id"] == ADA

    async def test_removes_softly(self, api):
        created = await _create(api)

        resp = await api.delete(f"/api/v1/agents/{created['id']}")

        assert resp.status_code == 204
        assert (await api.get("/api/v1/agents")).json()["agents"] == []
        assert (await api.get(f"/api/v1/agents/{created['id']}")).status_code == 404
        async with get_session() as session:
            agent = await session.get(Agent, created["id"])
        assert agent.removed_at is not None
        assert agent.name == "optiq"

    @pytest.mark.parametrize("name", ["   ", "x" * 65])
    async def test_refuses_a_name_out_of_bounds(self, api, name):
        resp = await api.post(
            "/api/v1/agents", json={"name": name, "owner_id": BEN, "description": ""}
        )

        assert resp.status_code == 422
        assert resp.json()["code"] == "INVALID_AGENT_NAME"

    async def test_a_name_is_unique_until_its_agent_is_removed(self, api):
        first = await _create(api)
        other = await _create(api, name="scout")

        taken = await api.post(
            "/api/v1/agents", json={"name": "optiq", "owner_id": BEN}
        )
        renamed = await api.patch(
            f"/api/v1/agents/{other['id']}", json={"name": "optiq"}
        )
        await api.delete(f"/api/v1/agents/{first['id']}")
        again = await api.post(
            "/api/v1/agents", json={"name": "optiq", "owner_id": BEN}
        )

        assert (taken.status_code, renamed.status_code) == (409, 409)
        assert taken.json()["code"] == "AGENT_NAME_TAKEN"
        assert again.status_code == 201

    @pytest.mark.parametrize("owner", [GONE, STRANGER, "nobody"])
    async def test_the_owner_is_an_active_member_of_the_workspace(self, api, owner):
        created = await _create(api)

        made = await api.post("/api/v1/agents", json={"name": "x", "owner_id": owner})
        moved = await api.post(
            f"/api/v1/agents/{created['id']}/owner", json={"owner_id": owner}
        )

        assert (made.status_code, moved.status_code) == (422, 422)
        assert moved.json()["code"] == "INVALID_AGENT_OWNER"
        got = (await api.get(f"/api/v1/agents/{created['id']}")).json()
        assert got["owner"]["id"] == BEN

    async def test_another_workspaces_agent_is_not_found(self, wired_app, api):
        created = await _create(api)

        with as_tenant(
            wired_app.app, tenant_id=OTHER_TENANT, user_id=STRANGER, role="admin"
        ):
            calls = [
                await api.get(f"/api/v1/agents/{created['id']}"),
                await api.patch(f"/api/v1/agents/{created['id']}", json={"name": "x"}),
                await api.delete(f"/api/v1/agents/{created['id']}"),
                await api.get(f"/api/v1/agents/{created['id']}/events"),
            ]
            listed = (await api.get("/api/v1/agents")).json()["agents"]

        assert [c.status_code for c in calls] == [404] * 4
        assert listed == []


class TestEvents:
    async def test_each_write_adds_one_event(self, api):
        created = await _create(api)
        await api.patch(f"/api/v1/agents/{created['id']}", json={"name": "optiq2"})
        await api.patch(
            f"/api/v1/agents/{created['id']}", json={"description": "other"}
        )
        await api.post(f"/api/v1/agents/{created['id']}/owner", json={"owner_id": ADA})
        await api.delete(f"/api/v1/agents/{created['id']}")

        events = await _events(api, created["id"])

        assert [e["what"] for e in events] == [
            "removed",
            "owner_changed",
            "described",
            "renamed",
            "created",
        ]
        assert {e["by"]["id"] for e in events} == {ADA}
        assert events[0]["by"]["name"] == "Ada"
        assert all(e["at"] for e in events)
        by_what = {e["what"]: e["detail"] for e in events}
        assert by_what["renamed"] == {"before": "optiq", "after": "optiq2"}
        assert by_what["owner_changed"] == {"before": BEN, "after": ADA}

    async def test_a_patch_of_both_adds_two_and_of_nothing_changed_adds_none(self, api):
        created = await _create(api)

        first = await api.patch(
            f"/api/v1/agents/{created['id']}",
            json={"name": "optiq2", "description": "other"},
        )
        again = await api.patch(
            f"/api/v1/agents/{created['id']}",
            json={"name": "optiq2", "description": "other"},
        )
        assert again.json()["updated_at"] == first.json()["updated_at"]

        events = await _events(api, created["id"])
        assert sorted(e["what"] for e in events) == [
            "created",
            "described",
            "renamed",
        ]

    async def test_a_refused_write_adds_nothing(self, api):
        created = await _create(api)

        await api.post(f"/api/v1/agents/{created['id']}/owner", json={"owner_id": GONE})

        assert [e["what"] for e in await _events(api, created["id"])] == ["created"]

    async def test_the_record_outlives_the_agent(self, api):
        created = await _create(api)
        await api.delete(f"/api/v1/agents/{created['id']}")

        assert [e["what"] for e in await _events(api, created["id"])] == [
            "removed",
            "created",
        ]


class TestRoles:
    @pytest.mark.parametrize("role", ["member", "viewer"])
    async def test_nothing_is_open_below_an_admin(self, wired_app, api, role):
        created = await _create(api)
        path = f"/api/v1/agents/{created['id']}"

        with as_tenant(wired_app.app, tenant_id=TENANT, user_id=BEN, role=role):
            calls = [
                await api.get("/api/v1/agents"),
                await api.get(path),
                await api.post("/api/v1/agents", json={"name": "x", "owner_id": BEN}),
                await api.patch(path, json={"name": "x"}),
                await api.post(f"{path}/owner", json={"owner_id": ADA}),
                await api.delete(path),
                await api.get(f"{path}/events"),
            ]

        assert [c.status_code for c in calls] == [403] * 7
        got = (await api.get(path)).json()
        assert got["name"] == "optiq"
        assert got["owner"]["id"] == BEN

    async def test_an_api_key_is_refused(self, wired_app, api, monkeypatch):
        created = await _create(api)
        path = f"/api/v1/agents/{created['id']}"
        secret = await _key()
        app = wired_app.app
        saved = dict(app.dependency_overrides)
        app.dependency_overrides.clear()
        monkeypatch.setattr(proxysvc.config.settings, "runenv", "prod")
        headers = {"X-API-Key": secret}
        try:
            calls = [
                await api.get("/api/v1/agents", headers=headers),
                await api.get(path, headers=headers),
                await api.post(
                    "/api/v1/agents",
                    json={"name": "x", "owner_id": BEN},
                    headers=headers,
                ),
                await api.patch(path, json={"name": "x"}, headers=headers),
                await api.post(
                    f"{path}/owner", json={"owner_id": ADA}, headers=headers
                ),
                await api.delete(path, headers=headers),
                await api.get(f"{path}/events", headers=headers),
            ]
        finally:
            app.dependency_overrides.update(saved)

        assert [c.status_code for c in calls] == [403] * 7
        async with get_session() as session:
            agent = await session.get(Agent, created["id"])
        assert (agent.name, agent.owner_id, agent.removed_at) == ("optiq", BEN, None)


async def _key() -> str:
    from proxysvc.mod.auth.service import mint_api_key
    from qbrixstore.postgres.models import APIKey

    plain, key_hash = mint_api_key()
    async with get_session() as session:
        session.add(
            APIKey(
                tenant_id=TENANT,
                key_hash=key_hash,
                app="shop",
                environment="production",
                created_by_id=ADA,
            )
        )
    assert await operator.auth_operator.validate_api_key(plain) is not None
    return plain


class TestNotAChange:
    async def test_managing_an_agent_records_no_change(self, api):
        created = await _create(api)
        path = f"/api/v1/agents/{created['id']}"
        await api.patch(path, json={"name": "optiq2", "description": "x"})
        await api.post(f"{path}/owner", json={"owner_id": ADA})
        await api.delete(path)

        assert await _changes() == 0


class TestActing:
    async def test_an_agents_change_is_stored_with_its_owner_and_id(
        self, wired_app, api
    ):
        created = await _create(api)
        loop = await _live_loop(api)

        made = await wired_app.svc.act(
            TENANT,
            "loop.launch",
            loop["id"],
            {},
            actor=_acting(created),
            reason="ready",
        )

        async with get_session() as session:
            row = await session.get(Change, made.change["id"])
        assert row.actor_kind == "agent"
        assert row.actor_user_id == BEN
        assert row.agent_id == created["id"]
        assert row.connection_id is None
        assert row.status == "applied"

    async def test_history_shows_the_owner_and_the_agent(self, wired_app, api):
        created = await _create(api)
        loop = await _live_loop(api)
        made = await wired_app.svc.act(
            TENANT, "loop.launch", loop["id"], {}, actor=_acting(created)
        )

        entry = (await api.get(f"/api/v1/changes/{made.change['id']}")).json()
        history = (await api.get(f"/api/v1/loops/{loop['key']}/history")).json()
        latest = (await api.get(f"/api/v1/loops/{loop['key']}")).json()

        assert entry["who"] == {"kind": "agent", "user_id": BEN, "name": "Ben"}
        assert entry["agent"] == {"id": created["id"], "name": "optiq"}
        assert entry["via"] is None
        assert history["entries"][0]["agent"] == entry["agent"]
        assert latest["latest_change"]["agent"] == entry["agent"]
        [actor] = [p for p in entry["pieces"] if p["kind"] == "actor"]
        assert (actor["actor"]["kind"], actor["actor"]["name"]) == ("agent", "optiq")
        assert actor["actor"]["owner"] == "Ben"

    async def test_a_members_change_has_no_agent(self, api):
        await _live_loop(api)

        [entry] = (await api.get("/api/v1/changes")).json()["changes"][:1]

        assert entry["agent"] is None

    async def test_an_agents_change_undoes(self, wired_app, api):
        created = await _create(api)
        loop = await _live_loop(api)
        made = await wired_app.svc.act(
            TENANT,
            "loop.rename",
            loop["id"],
            {"name": "Renamed"},
            actor=_acting(created),
        )

        resp = await api.post(f"/api/v1/changes/{made.change['id']}/undo")

        assert resp.status_code == 200, resp.text
        assert (await api.get(f"/api/v1/loops/{loop['key']}")).json()["name"] == (
            "Pricing page CTA"
        )

    async def test_the_who_filter_and_counts_take_agent(self, wired_app, api):
        created = await _create(api)
        loop = await _live_loop(api)
        await wired_app.svc.act(
            TENANT, "loop.launch", loop["id"], {}, actor=_acting(created)
        )

        only = (await api.get("/api/v1/changes", params={"who": "agent"})).json()
        counts = (await api.get("/api/v1/changes/counts")).json()

        assert [c["kind"] for c in only["changes"]] == ["loop.launch"]
        assert counts["who"]["agent"] == 1

    async def test_the_summary_groups_an_agents_changes(self, wired_app, api):
        created = await _create(api)
        loop = await _live_loop(api)
        await wired_app.svc.act(
            TENANT, "loop.launch", loop["id"], {}, actor=_acting(created)
        )

        resp = await api.get("/api/v1/summary")

        assert resp.status_code == 200, resp.text
        groups = [g for item in resp.json()["loops"] for g in item["changes"]]
        agents = [g for g in groups if g["who"]["kind"] == "agent"]
        assert [g["agent"] for g in agents] == [{"id": created["id"], "name": "optiq"}]
        assert agents[0]["who"]["name"] == "Ben"

    async def test_an_approved_waiting_change_re_runs_as_the_agent(
        self, wired_app, api
    ):
        created = await _create(api)
        loop = await _live_loop(api)
        waiting = await wired_app.svc.act(
            TENANT,
            "loop.launch",
            loop["id"],
            {},
            actor=replace(_acting(created), level="ask"),
            reason="it is ready",
        )
        assert isinstance(waiting, Waiting)

        with as_tenant(wired_app.app, tenant_id=TENANT, user_id=BEN, role="member"):
            resp = await api.post(f"/api/v1/changes/{waiting.change['id']}/approve")

        assert resp.status_code == 200, resp.text
        entry = resp.json()
        assert entry["status"] == "applied"
        assert entry["who"]["kind"] == "agent"
        assert entry["agent"] == {"id": created["id"], "name": "optiq"}
        assert entry["via"] is None
        assert entry["decision"]["who"]["user_id"] == BEN
        async with get_session() as session:
            row = await session.get(Change, waiting.change["id"])
        assert (row.actor_kind, row.agent_id, row.connection_id) == (
            "agent",
            created["id"],
            None,
        )

    async def test_a_removed_agent_keeps_its_name_in_history(self, wired_app, api):
        created = await _create(api)
        loop = await _live_loop(api)
        made = await wired_app.svc.act(
            TENANT, "loop.launch", loop["id"], {}, actor=_acting(created)
        )
        await api.delete(f"/api/v1/agents/{created['id']}")

        entry = (await api.get(f"/api/v1/changes/{made.change['id']}")).json()

        assert entry["agent"] == {"id": created["id"], "name": "optiq"}
        assert entry["who"]["name"] == "Ben"

    async def test_history_reads_a_rename_not_the_name_it_acted_under(
        self, wired_app, api
    ):
        created = await _create(api)
        loop = await _live_loop(api)
        made = await wired_app.svc.act(
            TENANT, "loop.launch", loop["id"], {}, actor=_acting(created)
        )
        await api.patch(f"/api/v1/agents/{created['id']}", json={"name": "optiq2"})

        entry = (await api.get(f"/api/v1/changes/{made.change['id']}")).json()

        assert entry["agent"]["name"] == "optiq2"


class TestPrincipal:
    async def test_carries_the_owners_role_as_it_is_now(self, wired_app, api):
        created = await _create(api)
        agents = wired_app.svc.agents

        principal = await agents.principal(TENANT, created["id"], "req-1")
        assert principal.role == "member"
        assert principal.tenant_id == TENANT
        assert principal.actor == Actor.agent(
            BEN, agent_id=created["id"], agent_name="optiq", request_id="req-1"
        )
        assert principal.level("loop.launch") == "ask"

        await _set_owner_state(BEN, role="admin")
        assert (await agents.principal(TENANT, created["id"])).role == "admin"

    async def test_a_viewer_owner_is_refused_a_write(self, wired_app, api):
        created = await _create(api, owner=VERA)

        principal = await wired_app.svc.agents.principal(TENANT, created["id"])

        assert principal.role == "viewer"
        with pytest.raises(Exception) as refused:
            _require(principal, "loop:write", "change loops")
        assert "Your role can't change loops" in str(refused.value)
        assert "loop:write" not in ROLE_SCOPES["viewer"]
        _require(principal, "loop:read", "read loops")

    async def test_refused_while_the_owner_is_deactivated(self, wired_app, api):
        created = await _create(api)
        agents = wired_app.svc.agents

        await _set_owner_state(BEN, active=False)
        with pytest.raises(AgentUnavailableError):
            await agents.principal(TENANT, created["id"])

        await _set_owner_state(BEN, active=True)
        assert (await agents.principal(TENANT, created["id"])).role == "member"

    async def test_refused_when_removed(self, wired_app, api):
        created = await _create(api)
        await api.delete(f"/api/v1/agents/{created['id']}")

        with pytest.raises(AgentUnavailableError):
            await wired_app.svc.agents.principal(TENANT, created["id"])

    async def test_its_owner_can_delete_their_account(
        self, wired_app, api, enforce_foreign_keys
    ):
        created = await _create(api)

        async with get_session() as session:
            await session.delete(await session.get(User, BEN))

        with pytest.raises(AgentUnavailableError):
            await wired_app.svc.agents.principal(TENANT, created["id"])
        found = (await api.get(f"/api/v1/agents/{created['id']}")).json()
        assert found["owner"] == {"id": BEN, "name": "former member", "active": False}

    async def test_an_unknown_agent_is_not_found(self, wired_app, api):
        created = await _create(api)

        with pytest.raises(AgentNotFoundError):
            await wired_app.svc.agents.principal(OTHER_TENANT, created["id"])
        with pytest.raises(AgentNotFoundError):
            await wired_app.svc.agents.principal(TENANT, "nope")
