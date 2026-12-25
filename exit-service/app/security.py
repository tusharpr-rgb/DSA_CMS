import os
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Any

import jwt
from fastapi import Depends, HTTPException, Request, status

SERVICE_SECRET = os.environ.get("EXIT_SERVICE_SECRET", "")
if len(SERVICE_SECRET) < 32:
    raise RuntimeError("EXIT_SERVICE_SECRET must contain at least 32 characters.")


@dataclass(frozen=True)
class Actor:
    user_id: str
    organization_id: str
    department_code: str
    permissions: frozenset[str]
    name: str
    role_key: str = ""
    exit_access: bool = False

    @property
    def is_exit_admin(self) -> bool:
        if self.is_platform_admin:
            return True
        department = self.department_code.upper()
        return department in {"HRA", "DSA"} and self.role_key in {"department_head", "department_admin", "super_admin", "director"}

    @property
    def is_platform_admin(self) -> bool:
        if "platform.manage" in self.permissions:
            return True
        # DSA department head/admin (DSA Super Admin) has full Exit Process control.
        return self.department_code.upper() == "DSA" and self.role_key in {"department_head", "department_admin", "super_admin", "director"}

    def can(self, action: str) -> bool:
        if self.is_platform_admin or self.exit_access:
            return True
        department = self.department_code.upper()
        # Every active HR & Administration user can use Exit Process, as in Docket.
        if department == "HRA":
            return True
        if department == "DSA":
            return any(
                permission in self.permissions
                for permission in (f"hr.tasks.{action}", f"department.tasks.{action}")
            )
        return False


def decode_actor(token: str) -> Actor:
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            SERVICE_SECRET,
            algorithms=["HS256"],
            issuer="dsa-cmas",
            audience="dsa-exit-service",
            options={"require": ["exp", "iat", "sub", "organizationId", "departmentCode", "permissions"]},
        )
    except jwt.PyJWTError as error:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "A valid DSA session is required.") from error

    permissions = claims.get("permissions")
    if not isinstance(permissions, list) or not all(isinstance(item, str) for item in permissions):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The DSA session is invalid.")
    user_id = claims.get("sub")
    organization_id = claims.get("organizationId")
    department_code = claims.get("departmentCode") or ""
    if not all(isinstance(item, str) and item for item in (user_id, organization_id)):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "The DSA session is invalid.")
    return Actor(
        user_id=user_id,
        organization_id=organization_id,
        department_code=str(department_code),
        permissions=frozenset(permissions),
        name=str(claims.get("name", "DSA user"))[:160],
        role_key=str(claims.get("roleKey", "")),
        exit_access=bool(claims.get("exitAccess", False)),
    )


def require_actor(action: str):
    async def dependency(request: Request) -> Actor:
        authorization = request.headers.get("authorization", "")
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
        actor = decode_actor(token)
        if not actor.can(action):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Only HR and DSA Super Admin may use Exit Process.")
        return actor

    return dependency


class AttemptLimiter:
    def __init__(self, max_attempts: int = 20, window_seconds: int = 900) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._attempts: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        attempts = self._attempts[key]
        while attempts and now - attempts[0] > self.window_seconds:
            attempts.popleft()
        if len(attempts) >= self.max_attempts:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Try again later.")
        attempts.append(now)


public_limiter = AttemptLimiter()
