# EduSub v2 deployment (single-origin Docker)

This deployment uses a single FastAPI process to serve the React/Vite production build and the REST API on the **same origin**. It preserves the existing SQLModel + SQLite implementation, private qualification-document access rules and existing local Vite workflow.

## Prerequisites

- Docker Engine / Docker Desktop with Compose v2
- A **persistent** data volume (the provided Compose file creates `edusub_data`)
- A secure reverse proxy or hosting platform providing **HTTPS** before public exposure
- **Demo-only fictional users and documents** for public coursework deployments; do not upload actual personal data or real certificates.

## Run the local Docker smoke test

1. From the repository root, generate a **new** long random secret without posting it to chat or committing it:

   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

2. Create an untracked `.env` file in the repository root with `EDUSUB_JWT_SECRET_KEY=<the-generated-secret>`. Keep this value private.
3. Run:

   ```powershell
   docker compose up --build -d
   docker compose ps
   docker compose logs --tail=80 edusub
   ```

4. Open `http://localhost:8000/` (React) and `http://localhost:8000/docs` (Swagger).
   `http://localhost:8000/health` should return `{"status":"ok"}`.
5. Stop without deleting persistent data using `docker compose down` (do **not** add `-v`).

### Bootstrap demo accounts

The persistent database starts empty, except the default school created by the app. Seed demo subjects and create fictional accounts **within the container**, not in your existing Windows SQLite database. Examples:

```powershell
docker compose exec edusub python scripts/create_local_admin.py
docker compose exec edusub python scripts/seed_demo_schools.py
```

The admin creation script assumes the working directory is `backend/` and will work in this container. Consult script help/contents before running any other fixtures. Use fictional credentials only.

## Storage and backups

`EDUSUB_DATA_DIR=/data` keeps `/data/edusub.db`, `/data/documents/` (private qualifications), and `/data/profile_pictures/` together on the Compose volume. The documents directory is **not** mounted as public static files. Only the authenticated document API returns files after role checks.

Back up the database and the two upload directories as one coherent set. If users can write during the backup, use SQLite's online backup mechanism or stop writes to ensure consistency. Protect backup copies and keep them outside the public web root.

The default local development path `backend/edusub.db` remains unchanged when `EDUSUB_DATA_DIR` is unset. Do not move or overwrite the existing local database just to test Docker.

## Security and operations

- Set `EDUSUB_ENV=production` and a stable random `EDUSUB_JWT_SECRET_KEY` (at least 32 bytes). Startup intentionally fails without the secret.
- Terminate HTTPS at a trusted reverse proxy. The Compose port 8000 is for local smoke testing; **do not expose it directly to the public Internet without HTTPS and suitable access controls**.
- Keep exactly one backend worker/instance while using local SQLite and the attached volume. Multiple replicas require a more deliberate shared database design.
- Production requests to `/api/v1/*` and the React app share a domain, avoiding cross-site credential issues and frontend API rewrites.
- Never commit `.env`, live SQLite files, `uploads/`, secrets or real identity documents.
- Public deployment should be considered a demonstration, not a security-certified service. Assess registrations, login rate limiting, privacy/retention and public uploads before exposing it broadly.

## Verification

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

On a fresh browser session, manually test all three roles, registration with **dummy** evidence, verification, teaching requests, offers and cancellation, as well as persistence after `docker compose restart edusub`.

## Hosting note

Deploy the `Dockerfile` to a container host that offers **persistent disk mounting**, a stable single container instance, HTTPS and private environment variables. Mount the disk at `/data` and set the same environment variables. Free/stateless web hosting alone is unsuitable for current SQLite + uploads. The repository does not automatically publish the application to any hosting provider.
