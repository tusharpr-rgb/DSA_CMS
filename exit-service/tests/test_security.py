import os
import unittest

os.environ.setdefault("EXIT_SERVICE_SECRET", "test-only-exit-service-secret-0123456789")

from app.security import Actor


class ActorAccessTests(unittest.TestCase):
    def test_every_hr_department_user_has_full_exit_access(self) -> None:
        actor = Actor(
            user_id="user",
            organization_id="org",
            department_code="HRA",
            permissions=frozenset(),
            name="HR user",
        )
        self.assertTrue(actor.can("read"))
        self.assertTrue(actor.can("create"))
        self.assertTrue(actor.can("update"))

    def test_other_department_cannot_access_exit_even_with_task_permissions(self) -> None:
        actor = Actor(
            user_id="user",
            organization_id="org",
            department_code="FIN",
            permissions=frozenset({"department.tasks.read", "department.tasks.update"}),
            name="Finance user",
        )
        self.assertFalse(actor.can("read"))
        self.assertFalse(actor.can("create"))

    def test_delegated_access_claim_allows_other_department_user(self) -> None:
        actor = Actor(
            user_id="user",
            organization_id="org",
            department_code="FIN",
            permissions=frozenset(),
            name="Delegated user",
            exit_access=True,
        )
        self.assertTrue(actor.can("read"))
        self.assertTrue(actor.can("update"))

    def test_platform_admin_has_exit_access(self) -> None:
        actor = Actor(
            user_id="user",
            organization_id="org",
            department_code="DSA",
            permissions=frozenset({"platform.manage"}),
            name="DSA Super Admin",
        )
        self.assertTrue(actor.can("read"))
        self.assertTrue(actor.can("update"))


if __name__ == "__main__":
    unittest.main()
