import os
import unittest

os.environ.setdefault("EXIT_SERVICE_SECRET", "test-only-exit-service-secret-0123456789")

from app.security import Actor


class ActorAccessTests(unittest.TestCase):
    def test_hr_department_access_is_limited_to_hr_permissions(self) -> None:
        actor = Actor(
            user_id="user",
            organization_id="org",
            department_code="HRA",
            permissions=frozenset({"department.tasks.read", "department.tasks.update"}),
            name="HR user",
        )
        self.assertTrue(actor.can("read"))
        self.assertTrue(actor.can("update"))
        self.assertFalse(actor.can("create"))

    def test_other_department_cannot_access_exit_even_with_task_permissions(self) -> None:
        actor = Actor(
            user_id="user",
            organization_id="org",
            department_code="FIN",
            permissions=frozenset({"department.tasks.read", "department.tasks.update"}),
            name="Finance user",
        )
        self.assertFalse(actor.can("read"))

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
