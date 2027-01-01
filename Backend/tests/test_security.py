import os
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException
from starlette.requests import Request

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("JWT_SECRET", "directdoor-ci-test-secret-at-least-32-chars")
os.environ.setdefault("APP_ORIGINS", "http://127.0.0.1:8000,http://localhost:8000")

import main  # noqa: E402
import security  # noqa: E402


def _make_request(headers: dict[str, str]) -> Request:
    raw_headers = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in headers.items()]
    return Request({"type": "http", "method": "POST", "path": "/test", "headers": raw_headers})


class SecurityAndApiTests(unittest.TestCase):
    def test_password_hash_and_verify(self):
        pw_hash = security.hash_password("TestPass123!")
        self.assertNotEqual(pw_hash, "TestPass123!")
        self.assertTrue(security.verify_password("TestPass123!", pw_hash))
        self.assertFalse(security.verify_password("WrongPass!", pw_hash))
        self.assertFalse(security.verify_password("TestPass123!", None))

    def test_hash_token_sha256(self):
        digest = security.hash_token("sample-opaque-token")
        self.assertEqual(len(digest), 64)
        self.assertEqual(digest, security.hash_token("sample-opaque-token"))
        self.assertNotEqual(digest, security.hash_token("other-opaque-token"))

    def test_refresh_and_reset_token_generation(self):
        raw_r, hash_r, exp_r = security.generate_refresh_token()
        raw_p, hash_p, exp_p = security.generate_password_reset_token()
        now_utc = datetime.now(timezone.utc).replace(tzinfo=None)

        self.assertEqual(security.hash_token(raw_r), hash_r)
        self.assertEqual(security.hash_token(raw_p), hash_p)
        self.assertNotEqual(raw_r, raw_p)
        self.assertGreater(exp_r, now_utc)
        self.assertGreater(exp_p, now_utc)

    def test_access_token_roundtrip_and_tamper_rejected(self):
        token = security.create_access_token(user_id=42, role="tenant", token_version=3)
        payload = security.decode_access_token(token)
        self.assertEqual(payload["sub"], "42")
        self.assertEqual(payload["role"], "tenant")
        self.assertEqual(payload["ver"], 3)

        with self.assertRaises(HTTPException) as ctx:
            security.decode_access_token(token[:-2] + "xx")
        self.assertEqual(ctx.exception.status_code, 401)

    def test_csrf_origin_check(self):
        security.verify_csrf_origin(_make_request({"Origin": "http://127.0.0.1:8000"}))
        security.verify_csrf_origin(_make_request({"Referer": "http://localhost:8000/Pages/login.html"}))

        with self.assertRaises(HTTPException) as bad_origin:
            security.verify_csrf_origin(_make_request({"Origin": "https://evil.example"}))
        self.assertEqual(bad_origin.exception.status_code, 403)

        with self.assertRaises(HTTPException) as missing:
            security.verify_csrf_origin(_make_request({}))
        self.assertEqual(missing.exception.status_code, 403)

    def test_health_and_core_routes_registered(self):
        self.assertEqual(main.health(), {"status": "ok"})
        paths = main.app.openapi()["paths"]
        for expected in (
            "/api/health",
            "/auth/register",
            "/auth/login",
            "/auth/google",
            "/auth/forgot-password",
            "/auth/reset-password",
            "/api/properties",
            "/api/plans",
        ):
            self.assertIn(expected, paths)


if __name__ == "__main__":
    unittest.main()
