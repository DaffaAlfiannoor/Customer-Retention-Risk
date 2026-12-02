"""Unit and integration tests for the Gymnasyum Pulse Flask API."""

from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402


class CustomerApiTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp_dir = Path(tempfile.mkdtemp(prefix="gymnasyum_test_"))
        cls.seed_db = cls.tmp_dir / "seeded.db"
        # Seed once for the test class, then copy for per-test isolation.
        create_app(cls.seed_db, seed_if_empty=True)

    @classmethod
    def tearDownClass(cls) -> None:
        shutil.rmtree(cls.tmp_dir, ignore_errors=True)

    def setUp(self) -> None:
        self.test_db = self.tmp_dir / f"{self._testMethodName}.db"
        shutil.copy2(self.seed_db, self.test_db)
        self.app = create_app(self.test_db, seed_if_empty=False)
        self.client = self.app.test_client()

    def test_seeded_dataset_matches_expected_shape(self) -> None:
        resp = self.client.get("/api/dataset")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["meta"]["totalCustomers"], 3000)
        self.assertEqual(len(data["customers"]), 3000)
        self.assertEqual(len(data["coaches"]), 30)

        cust_001 = next(c for c in data["customers"] if c["id"] == "CUST-00001")
        self.assertAlmostEqual(cust_001["probability"], 0.900, places=3)
        self.assertEqual(cust_001["risk"], "At risk")
        self.assertIn("inboundContactCount", cust_001)
        self.assertIn("Logistic Regression", data["meta"]["modelName"])
        self.assertGreater(data["meta"]["modelMetrics"].get("PR-AUC", 0), 0.7)

    def test_next_id_and_preview_score(self) -> None:
        next_resp = self.client.get("/api/customers/next-id")
        self.assertEqual(next_resp.status_code, 200)
        self.assertEqual(next_resp.get_json()["nextId"], "CUST-03001")

        preview_resp = self.client.post("/api/customers/preview-score", json={
            "packageType": "Monthly",
            "coachId": "COACH-003",
            "personalTraining": False,
            "preferredVisitsPerWeek": 3,
            "attendedSessions": 6,
            "missedSessions": 14,
            "recentAttendanceRate": 0.2,
            "maxConsecutiveAbsences": 6,
            "daysSinceLastVisit": 18,
            "packageUsageRatio": 0.25,
            "daysToPackageExpiry": 5,
            "renewalCount": 0,
            "rescheduleCount": 4,
            "adminContactCount": 4,
            "noResponseCount": 3,
        })
        self.assertEqual(preview_resp.status_code, 200)
        preview = preview_resp.get_json()
        self.assertGreaterEqual(preview["probability"], 0.75)
        self.assertEqual(preview["risk"], "At risk")
        self.assertGreaterEqual(preview["ruleScore"], 6)
        self.assertAlmostEqual(preview["derived"]["attendanceRate"], 0.3, places=3)
        self.assertEqual(
            preview["derived"]["inboundContactCount"] + preview["derived"]["outboundContactCount"],
            4,
        )

    def test_create_update_followup_and_delete_lifecycle(self) -> None:
        create_resp = self.client.post("/api/customers", json={
            "packageType": "Monthly",
            "coachId": "COACH-005",
            "personalTraining": True,
            "preferredVisitsPerWeek": 3,
            "attendedSessions": 6,
            "missedSessions": 14,
            "recentAttendanceRate": 0.2,
            "maxConsecutiveAbsences": 5,
            "daysSinceLastVisit": 16,
            "packageUsageRatio": 0.25,
            "daysToPackageExpiry": 5,
            "renewalCount": 0,
            "rescheduleCount": 3,
            "adminContactCount": 4,
            "noResponseCount": 2,
        })
        self.assertEqual(create_resp.status_code, 201)
        created = create_resp.get_json()["customer"]
        cid = created["id"]
        self.assertEqual(cid, "CUST-03001")
        self.assertEqual(created["source"], "manual")
        self.assertEqual(created["risk"], "At risk")

        # Duplicate ID rejected with 409
        dup_resp = self.client.post("/api/customers", json={"id": cid, "packageType": "Monthly", "coachId": "COACH-005"})
        self.assertEqual(dup_resp.status_code, 409)

        # Persist follow-up draft and reviewed state
        fu_resp = self.client.put(f"/api/follow-ups/{cid}", json={"draft": "Halo, yuk latihan lagi!", "reviewed": True})
        self.assertEqual(fu_resp.status_code, 200)

        dataset_after_create = self.client.get("/api/dataset").get_json()
        self.assertEqual(dataset_after_create["meta"]["totalCustomers"], 3001)
        self.assertEqual(dataset_after_create["drafts"][cid], "Halo, yuk latihan lagi!")
        self.assertTrue(dataset_after_create["reviewed"][cid])

        # Update to healthy metrics -> risk score drops
        update_resp = self.client.put(f"/api/customers/{cid}", json={
            "packageType": "Annual",
            "coachId": "COACH-005",
            "personalTraining": True,
            "preferredVisitsPerWeek": 3,
            "attendedSessions": 30,
            "missedSessions": 2,
            "recentAttendanceRate": 0.95,
            "maxConsecutiveAbsences": 0,
            "daysSinceLastVisit": 1,
            "packageUsageRatio": 0.78,
            "daysToPackageExpiry": 24,
            "renewalCount": 2,
            "rescheduleCount": 0,
            "adminContactCount": 0,
            "noResponseCount": 0,
        })
        self.assertEqual(update_resp.status_code, 200)
        updated = update_resp.get_json()["customer"]
        self.assertLess(updated["probability"], created["probability"])
        self.assertEqual(updated["risk"], "Active")
        self.assertEqual(updated["ruleScore"], 0)

        # Delete cascades follow-up row
        del_resp = self.client.delete(f"/api/customers/{cid}")
        self.assertEqual(del_resp.status_code, 200)

        dataset_after_delete = self.client.get("/api/dataset").get_json()
        self.assertEqual(dataset_after_delete["meta"]["totalCustomers"], 3000)
        self.assertNotIn(cid, dataset_after_delete["drafts"])
        self.assertNotIn(cid, dataset_after_delete["reviewed"])

    def test_validation_rejects_invalid_inputs(self) -> None:
        resp = self.client.post("/api/customers", json={
            "packageType": "Weekly",
            "coachId": "COACH-001",
        })
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.get_json()["field"], "packageType")

        resp2 = self.client.post("/api/customers", json={
            "packageType": "Monthly",
            "coachId": "COACH-001",
            "adminContactCount": 1,
            "noResponseCount": 3,
        })
        self.assertEqual(resp2.status_code, 400)
        self.assertEqual(resp2.get_json()["field"], "noResponseCount")


if __name__ == "__main__":
    unittest.main()
