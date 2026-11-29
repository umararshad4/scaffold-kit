{{TEST_IMPORTS}}


@contextmanager
def test_database():
{{DATABASE_FIXTURE}}


class TaskTests(unittest.TestCase):
    def test_contract_and_validation(self):
        with TestClient(app) as client:
            paths = client.get("/openapi.json").json()["paths"]
            self.assertIn("/api/tasks", paths)
            self.assertIn("/api/health", paths)
            self.assertEqual(client.post("/api/tasks", json={"title": " "}).status_code, 422)
            self.assertEqual(client.put("/api/tasks/invalid-id", json={"title": "Test"}).status_code, 422)

{{PG_SKIP}}    def test_validated_task_lifecycle(self):
        with test_database(), TestClient(app) as client:
            created = client.post("/api/tasks", json={"title": " Ship "})
            self.assertEqual(created.status_code, 201)
            self.assertEqual(created.json()["title"], "Ship")
            path = "/api/tasks/" + created.json()["id"]
            with TestClient(app) as second_client:
                updated = second_client.put(path, json={"title": "Ship", "done": True})
                self.assertEqual(updated.status_code, 200)
                self.assertTrue(updated.json()["done"])
                self.assertIn(created.json()["id"], [task["id"] for task in second_client.get("/api/tasks").json()])
            self.assertEqual(client.delete(path).status_code, 204)
            self.assertEqual(client.delete(path).status_code, 404)
            self.assertEqual(client.put(path, json={"title": "Gone"}).status_code, 404)
