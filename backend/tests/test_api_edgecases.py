import os
from pathlib import Path
import unittest


os.environ["DATABASE_URL"] = "sqlite:///./edgecases_test.db"
os.environ["JWT_SECRET"] = "edgecase-suite-secret"
os.environ["GEMINI_API_KEY"] = ""

test_database_path = Path("edgecases_test.db")
if test_database_path.exists():
    test_database_path.unlink()

from fastapi.testclient import TestClient
from jose import jwt

from app.database import engine
from app.main import app, initialize_database


class APIEdgeCaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client_context = TestClient(app)
        cls.client = cls.client_context.__enter__()
        response = cls.client.post("/api/auth/demo")
        if response.status_code != 200:
            raise RuntimeError(f"Unable to get demo token: {response.text}")
        cls.demo_token = response.json()["access_token"]
        cls.demo_headers = {"Authorization": f"Bearer {cls.demo_token}"}
        cls._email_number = 0

    @classmethod
    def tearDownClass(cls) -> None:
        cls.client_context.__exit__(None, None, None)
        engine.dispose()
        if test_database_path.exists():
            test_database_path.unlink()

    @classmethod
    def new_user(cls, password: str = "testpass123") -> tuple[str, str]:
        cls._email_number += 1
        email = f"edgecase{cls._email_number}@student.app"
        response = cls.client.post(
            "/api/auth/register",
            json={"email": email, "password": password},
        )
        if response.status_code != 201:
            raise AssertionError(f"User setup failed: {response.text}")
        return email, response.json()["access_token"]

    def test_01_health_endpoint_is_available(self) -> None:
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_02_demo_account_is_seeded_once_with_five_tasks(self) -> None:
        initial = self.client.get("/api/tasks", headers=self.demo_headers)
        self.assertEqual(initial.status_code, 200)
        self.assertEqual(len(initial.json()), 5)
        initialize_database()
        repeated = self.client.get("/api/tasks", headers=self.demo_headers)
        self.assertEqual(len(repeated.json()), 5)

    def test_03_missing_malformed_and_expired_tokens_are_rejected(self) -> None:
        self.assertEqual(self.client.get("/api/tasks").status_code, 401)
        malformed = self.client.get(
            "/api/tasks",
            headers={"Authorization": "Bearer not-a-jwt"},
        )
        self.assertEqual(malformed.status_code, 401)
        expired_token = jwt.encode(
            {"sub": "1", "exp": 1},
            os.environ["JWT_SECRET"],
            algorithm="HS256",
        )
        expired = self.client.get(
            "/api/tasks",
            headers={"Authorization": f"Bearer {expired_token}"},
        )
        self.assertEqual(expired.status_code, 401)

    def test_04_registration_normalizes_email_and_rejects_duplicates(self) -> None:
        email = "duplicate@student.app"
        payload = {"email": email.upper(), "password": "validpass123"}
        first = self.client.post("/api/auth/register", json=payload)
        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.json()["email"], email)
        duplicate = self.client.post(
            "/api/auth/register",
            json={"email": email, "password": "validpass123"},
        )
        self.assertEqual(duplicate.status_code, 409)

    def test_05_invalid_login_credentials_are_rejected(self) -> None:
        response = self.client.post(
            "/api/auth/login",
            json={"email": "demo@student.app", "password": "wrongpass"},
        )
        self.assertEqual(response.status_code, 401)

    def test_06_registration_rejects_bad_email_and_short_password(self) -> None:
        invalid_email = self.client.post(
            "/api/auth/register",
            json={"email": "not-an-email", "password": "validpass123"},
        )
        short_password = self.client.post(
            "/api/auth/register",
            json={"email": "shortpass@student.app", "password": "123"},
        )
        self.assertEqual(invalid_email.status_code, 422)
        self.assertEqual(short_password.status_code, 422)

    def test_07_task_create_rejects_invalid_fields(self) -> None:
        bad_priority = self.client.post(
            "/api/tasks",
            headers=self.demo_headers,
            json={"title": "Invalid priority", "priority": "urgent"},
        )
        empty_title = self.client.post(
            "/api/tasks",
            headers=self.demo_headers,
            json={"title": ""},
        )
        invalid_estimate = self.client.post(
            "/api/tasks",
            headers=self.demo_headers,
            json={"title": "Too short estimate", "estimated_minutes": 2},
        )
        self.assertEqual(bad_priority.status_code, 422)
        self.assertEqual(empty_title.status_code, 422)
        self.assertEqual(invalid_estimate.status_code, 422)

    def test_08_task_crud_works_and_foreign_tasks_are_hidden(self) -> None:
        created = self.client.post(
            "/api/tasks",
            headers=self.demo_headers,
            json={"title": "CRUD edge case", "subject": "Testing"},
        )
        self.assertEqual(created.status_code, 201)
        task_id = created.json()["id"]
        updated = self.client.patch(
            f"/api/tasks/{task_id}",
            headers=self.demo_headers,
            json={"is_complete": True},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertTrue(updated.json()["is_complete"])

        _, other_token = self.new_user()
        other_headers = {"Authorization": f"Bearer {other_token}"}
        hidden_task = self.client.patch(
            f"/api/tasks/{task_id}",
            headers=other_headers,
            json={"title": "Unauthorized edit"},
        )
        hidden_delete = self.client.delete(
            f"/api/tasks/{task_id}",
            headers=other_headers,
        )
        self.assertEqual(hidden_task.status_code, 404)
        self.assertEqual(hidden_delete.status_code, 404)

        deleted = self.client.delete(f"/api/tasks/{task_id}", headers=self.demo_headers)
        repeated_delete = self.client.delete(
            f"/api/tasks/{task_id}",
            headers=self.demo_headers,
        )
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(repeated_delete.status_code, 404)

    def test_09_batch_task_count_bounds_are_enforced(self) -> None:
        empty_batch = self.client.post(
            "/api/tasks/batch",
            headers=self.demo_headers,
            json={"tasks": []},
        )
        too_many = self.client.post(
            "/api/tasks/batch",
            headers=self.demo_headers,
            json={"tasks": [{"title": f"Task {index}"} for index in range(13)]},
        )
        self.assertEqual(empty_batch.status_code, 422)
        self.assertEqual(too_many.status_code, 422)

    def test_10_quick_add_validation_and_missing_ai_key(self) -> None:
        invalid = self.client.post(
            "/api/tasks/quick-add",
            headers=self.demo_headers,
            json={"text": "x", "local_datetime": "today"},
        )
        unavailable = self.client.post(
            "/api/tasks/quick-add",
            headers=self.demo_headers,
            json={
                "text": "Submit the database assignment tomorrow",
                "local_datetime": "2026-12-13T12:00+05:30",
            },
        )
        self.assertEqual(invalid.status_code, 422)
        self.assertEqual(unavailable.status_code, 503)
        self.assertIn("GEMINI_API_KEY", unavailable.json()["detail"])

    def test_11_breakdown_validates_input_and_reports_missing_ai_key(self) -> None:
        invalid = self.client.post(
            "/api/tasks/breakdown",
            headers=self.demo_headers,
            json={"goal": "x"},
        )
        unavailable = self.client.post(
            "/api/tasks/breakdown",
            headers=self.demo_headers,
            json={"goal": "Prepare for an operating systems midterm"},
        )
        self.assertEqual(invalid.status_code, 422)
        self.assertEqual(unavailable.status_code, 503)

    def test_12_study_aid_checks_task_ownership_and_ai_configuration(self) -> None:
        tasks = self.client.get("/api/tasks", headers=self.demo_headers).json()
        unavailable = self.client.post(
            f"/api/tasks/{tasks[0]['id']}/study-aid",
            headers=self.demo_headers,
        )
        unknown = self.client.post(
            "/api/tasks/999999/study-aid",
            headers=self.demo_headers,
        )
        self.assertEqual(unavailable.status_code, 503)
        self.assertEqual(unknown.status_code, 404)

    def test_13_schedule_rejects_invalid_window_and_empty_task_list(self) -> None:
        _, empty_user_token = self.new_user()
        empty_headers = {"Authorization": f"Bearer {empty_user_token}"}
        no_tasks = self.client.post(
            "/api/schedule/generate",
            headers=empty_headers,
            json={
                "available_hours": 2,
                "start_time": "18:00",
                "fell_behind": False,
                "local_datetime": "2026-12-13T12:00+05:30",
            },
        )
        invalid_hours = self.client.post(
            "/api/schedule/generate",
            headers=self.demo_headers,
            json={
                "available_hours": 0,
                "start_time": "18:00",
                "local_datetime": "2026-12-13T12:00+05:30",
            },
        )
        invalid_time = self.client.post(
            "/api/schedule/generate",
            headers=self.demo_headers,
            json={
                "available_hours": 2,
                "start_time": "6pm",
                "local_datetime": "2026-12-13T12:00+05:30",
            },
        )
        self.assertEqual(no_tasks.status_code, 422)
        self.assertEqual(invalid_hours.status_code, 422)
        self.assertEqual(invalid_time.status_code, 422)

    def test_14_schedule_with_pending_tasks_reports_missing_ai_key(self) -> None:
        response = self.client.post(
            "/api/schedule/generate",
            headers=self.demo_headers,
            json={
                "available_hours": 2,
                "start_time": "18:00",
                "local_datetime": "2026-12-13T12:00+05:30",
            },
        )
        self.assertEqual(response.status_code, 503)

    def test_15_long_passwords_are_supported(self) -> None:
        email, token = self.new_user(password="p" * 100)
        login = self.client.post(
            "/api/auth/login",
            json={"email": email, "password": "p" * 100},
        )
        self.assertEqual(login.status_code, 200)
        self.assertTrue(token)


if __name__ == "__main__":
    unittest.main(verbosity=2)
