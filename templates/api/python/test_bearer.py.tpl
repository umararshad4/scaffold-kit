import os
import secrets
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from main import app


class BearerTests(unittest.TestCase):
    def test_private_route_requires_configured_token(self):
        token = secrets.token_urlsafe(32)
        with patch.dict(os.environ, {"APP_API_TOKEN": token}), TestClient(app) as client:
            for headers in [{}, {"Authorization": "Bearer invalid"}, {"Authorization": "Basic " + token}]:
                response = client.get("/api/private", headers=headers)
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.headers["www-authenticate"], "Bearer")
                self.assertEqual(response.json(), {"error": "unauthorized"})
            response = client.get("/api/private", headers={"Authorization": "Bearer " + token})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {"status": "authorized"})

    def test_missing_server_token_leaves_route_closed(self):
        with patch.dict(os.environ, {"APP_API_TOKEN": ""}), TestClient(app) as client:
            response = client.get("/api/private", headers={"Authorization": "Bearer anything"})
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.headers["www-authenticate"], "Bearer")
