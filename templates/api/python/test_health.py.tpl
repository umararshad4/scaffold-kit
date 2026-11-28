{{OS_IMPORT}}import unittest
{{PATCH_IMPORT}}
from fastapi.testclient import TestClient

from main import app


class StatusTests(unittest.TestCase):
    def test_health(self):
        with TestClient(app) as client:
            response = client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["x-content-type-options"], "nosniff")
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(response.json(), {"status": "ok", "framework": "fastapi"})

    def test_readiness(self):
{{READINESS_TEST}}
