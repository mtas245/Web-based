# EduSub v2 – JWT configuration (security foundation)

The signing key is **never committed**. Configure it through the runtime environment.

## Local development

From the `backend/` directory the existing command still works:

```powershell
python -m uvicorn main:app --reload
```

When `EDUSUB_JWT_SECRET_KEY` is absent and `EDUSUB_ENV` is `development` (the default), EduSub generates a **random process-local key** and emits a warning. This is only for local development. Restarting the backend invalidates previous tokens, requiring another sign-in. With auto-reload, expect this after each reload.

For a stable key during local development, generate one and set the environment variable **without committing its value**:

```powershell
$env:EDUSUB_ENV = "development"
$env:EDUSUB_JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(48))"
python -m uvicorn main:app --reload
```

## Deployment

Set `EDUSUB_ENV=production` and supply `EDUSUB_JWT_SECRET_KEY` via a secret manager or deployment environment. The key must be at least 32 UTF-8 bytes. If it is missing or too short, startup fails rather than falling back to a known signing key.

Do not store secrets in `.env.example`, commit them, or include them in logs and screenshots. Rotating the key invalidates previously issued JWTs.

Tokens now include a fixed issuer (`edusub-api`), audience (`edusub-api`) and expiry. JWT validation checks all three. Tokens issued by the earlier implementation are intentionally invalid after this change; sign in again. The default token lifetime is 60 minutes.

## Security limits and next checks

This is an initial hardening step, **not** the completed security migration. Existing frontend JWT storage in `sessionStorage` can be exposed by XSS. Signed-out JWTs are not revoked server-side until expiry; a copied token remains usable during its lifetime unless account access is denied separately. Backend authorization, account suspension, file-upload hardening and integration tests must be completed before real identities or credential documents are used.

Run the regression suite with `cd backend; python -m pytest -q`, including `tests/test_jwt_security.py`. A separate test result must be recorded from an environment with dependencies installed; adding tests alone does not prove they pass.
