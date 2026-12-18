"""Password hashing and JWT handling for EduSub.

Production must provide EDUSUB_JWT_SECRET_KEY through the runtime environment.
Development uses a process-local random secret when the variable is absent;
tokens from such a process become invalid when it restarts.
"""
import os
import secrets
import warnings
from datetime import datetime, timedelta, timezone
from typing import Optional

from jose import JWTError, jwt
from passlib.context import CryptContext


ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60
JWT_ISSUER = "edusub-api"
JWT_AUDIENCE = "edusub-api"


def _load_signing_key() -> str:
    key = os.environ.get("EDUSUB_JWT_SECRET_KEY", "")
    environment = os.environ.get("EDUSUB_ENV", "development").lower()
    if key:
        if len(key.encode("utf-8")) < 32:
            raise RuntimeError("EDUSUB_JWT_SECRET_KEY must contain at least 32 UTF-8 bytes")
        return key
    if environment != "development":
        raise RuntimeError("EDUSUB_JWT_SECRET_KEY is required outside development")
    warnings.warn(
        "EDUSUB_JWT_SECRET_KEY is unset: using a temporary development-only "
        "JWT key. Sessions will expire on restart. Do not use this mode in production.",
        RuntimeWarning,
        stacklevel=2,
    )
    return secrets.token_urlsafe(48)


SECRET_KEY = _load_signing_key()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    claims = data.copy()
    expires = datetime.now(timezone.utc) + (
        expires_delta if expires_delta is not None
        else timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    claims.update({
        "exp": expires,
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
    })
    return jwt.encode(claims, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM],
            issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
        )
    except JWTError:
        return None
