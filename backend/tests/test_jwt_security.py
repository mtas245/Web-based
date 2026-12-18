"""Regression checks for JWT signing-key configuration and claim validation."""
from datetime import datetime, timedelta, timezone

import pytest
from jose import jwt

from core import security


def test_jwt_round_trip_has_expected_issuer_audience_and_expiry(monkeypatch):
    monkeypatch.setenv("EDUSUB_JWT_SECRET_KEY", "testing-key-" + "z" * 48)
    monkeypatch.setenv("EDUSUB_ENV", "development")
    key = security._load_signing_key()
    monkeypatch.setattr(security, "SECRET_KEY", key)
    token = security.create_access_token({"sub": "17"}, timedelta(minutes=5))
    decoded = security.decode_token(token)
    assert decoded is not None
    assert decoded["sub"] == "17"
    assert decoded["iss"] == security.JWT_ISSUER
    assert decoded["aud"] == security.JWT_AUDIENCE
    assert "exp" in decoded


def test_decoder_rejects_wrong_audience_and_expired_token():
    incorrect_audience = jwt.encode(
        {"sub": "17", "iss": security.JWT_ISSUER, "aud": "another-api",
         "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        security.SECRET_KEY, algorithm=security.ALGORITHM,
    )
    expired = jwt.encode(
        {"sub": "17", "iss": security.JWT_ISSUER, "aud": security.JWT_AUDIENCE,
         "exp": datetime.now(timezone.utc) - timedelta(seconds=1)},
        security.SECRET_KEY, algorithm=security.ALGORITHM,
    )
    assert security.decode_token(incorrect_audience) is None
    assert security.decode_token(expired) is None


def test_production_requires_explicit_strong_key(monkeypatch):
    monkeypatch.setenv("EDUSUB_ENV", "production")
    monkeypatch.delenv("EDUSUB_JWT_SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="required outside development"):
        security._load_signing_key()

    monkeypatch.setenv("EDUSUB_JWT_SECRET_KEY", "too-short")
    with pytest.raises(RuntimeError, match="at least 32"):
        security._load_signing_key()


def test_development_key_is_random_when_not_configured(monkeypatch):
    monkeypatch.setenv("EDUSUB_ENV", "development")
    monkeypatch.delenv("EDUSUB_JWT_SECRET_KEY", raising=False)
    with pytest.warns(RuntimeWarning, match="temporary development-only"):
        first = security._load_signing_key()
    with pytest.warns(RuntimeWarning, match="temporary development-only"):
        second = security._load_signing_key()
    assert first != second
    assert len(first) >= 32
