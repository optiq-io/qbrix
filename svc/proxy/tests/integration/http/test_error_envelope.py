"""http integration tests for the {code, detail, context} error envelope.

invariants verified:
  - a body, query or path that doesn't parse answers 422 INVALID_REQUEST with
    loc, msg and type only, so what the caller sent never comes back
  - an unknown route and a wrong method answer in the envelope
  - an unexpected error in the auth middleware answers INTERNAL_ERROR
"""

from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from httpx import ASGITransport
from httpx import AsyncClient
from starlette.exceptions import HTTPException

import proxysvc.config as _config_module
import proxysvc.mod.auth.operator as _op_module


@pytest_asyncio.fixture
async def api(wired_app) -> AsyncClient:
    transport = ASGITransport(app=wired_app.app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


def _errors(response) -> list[dict]:
    assert response.status_code == 422, response.text
    body = response.json()
    assert set(body) == {"code", "detail", "context"}
    assert body["code"] == "INVALID_REQUEST"
    errors = body["context"]["errors"]
    for error in errors:
        assert set(error) == {"loc", "msg", "type"}
    return errors


class TestInvalidRequest:
    async def test_missing_fields(self, api):
        response = await api.post("/api/v1/keys", json={})

        assert _errors(response) == [
            {"loc": ["body", "app"], "msg": "Field required", "type": "missing"},
            {
                "loc": ["body", "environment"],
                "msg": "Field required",
                "type": "missing",
            },
        ]
        assert response.json()["detail"] == (
            "app: Field required; environment: Field required"
        )

    async def test_wrong_type(self, api):
        response = await api.post(
            "/api/v1/keys", json={"app": 5, "environment": "prod"}
        )

        assert _errors(response)[0]["loc"] == ["body", "app"]
        assert response.json()["detail"].startswith("app: ")

    async def test_malformed_json(self, api):
        response = await api.post(
            "/api/v1/keys",
            content=b'{"app": ',
            headers={"Content-Type": "application/json"},
        )

        assert _errors(response)[0]["type"] == "json_invalid"
        assert response.json()["detail"].endswith("JSON decode error")

    async def test_bad_query_value_keeps_query_in_detail(self, api):
        response = await api.get("/api/v1/changes", params={"limit": "many"})

        assert _errors(response)[0]["loc"] == ["query", "limit"]
        assert response.json()["detail"].startswith("query.limit: ")

    async def test_bad_path_literal(self, api):
        response = await api.put("/api/v1/pins/cycle/abc")

        assert _errors(response)[0]["loc"] == ["path", "kind"]
        assert response.json()["detail"].startswith("path.kind: ")

    async def test_value_error_prefix_is_stripped(self, api):
        response = await api.put("/api/v1/connections/abc/levels", json={})

        error = _errors(response)[0]
        assert error["msg"] == "send either levels or defaults: true"
        assert response.json()["detail"] == error["msg"]

    @pytest.mark.parametrize(
        "body",
        [
            {"password": "hunter2-secret"},
            {"email": "ana@example.com", "password": ["hunter2-secret"]},
        ],
    )
    async def test_a_password_never_comes_back(self, api, body):
        response = await api.post("/api/auth/login", json=body)

        assert _errors(response)
        assert "hunter2-secret" not in response.text


class TestRouting:
    async def test_unknown_route(self, api):
        response = await api.get("/api/v1/nothing")

        assert response.status_code == 404
        assert response.json() == {"code": "NOT_FOUND", "detail": "resource not found"}

    async def test_wrong_method_keeps_allow(self, api):
        response = await api.delete("/api/v1/select")

        assert response.status_code == 405
        assert response.json() == {
            "code": "METHOD_NOT_ALLOWED",
            "detail": "method not allowed",
        }
        assert response.headers["Allow"] == "POST"

    @pytest.mark.parametrize(
        ("status", "code"),
        [(415, "BAD_REQUEST"), (499, "BAD_REQUEST"), (502, "INTERNAL_ERROR")],
    )
    async def test_an_unmapped_status_is_kept(self, wired_app, status, code):
        from proxysvc.transport.http.app import handle_http_exception

        response = await handle_http_exception(
            AsyncMock(), HTTPException(status, "no thanks")
        )

        assert response.status_code == status
        assert response.body == f'{{"code":"{code}","detail":"no thanks"}}'.encode()


class TestMiddlewareFailure:
    async def test_an_unexpected_error_is_internal_error(self, api, monkeypatch):
        monkeypatch.setattr(_config_module.settings, "runenv", "test")
        monkeypatch.setattr(
            _op_module.auth_operator,
            "validate_api_key",
            AsyncMock(side_effect=RuntimeError("redis is gone")),
        )

        response = await api.get("/api/v1/keys", headers={"X-API-Key": "optiq_x"})

        assert response.status_code == 500
        assert response.json() == {
            "code": "INTERNAL_ERROR",
            "detail": "internal server error",
        }
