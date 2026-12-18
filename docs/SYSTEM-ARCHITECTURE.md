# EduSub v2 — System Architecture (HS26)

> **Current architecture reference.** Verified against the code in the group repository `uAhmet1907/Web-based` on 18 December 2026. This is a logical overview, not a deployment-network security audit.

## Component and request flow

```mermaid
flowchart TB
    Browser["Browser / User<br/>Teacher · School Admin · Platform Admin"]
    React["React 18 + Vite 5<br/>Role-specific UI and validation"]
    API["FastAPI REST API<br/>/api/v1/* · OpenAPI /docs"]
    Auth["JWT authentication<br/>Role and school authorization"]
    Service["Service layer<br/>Business rules and transactions"]
    ORM["SQLModel / SQLAlchemy<br/>Models, sessions, migrations"]
    SQLite[("SQLite database<br/>Persistent business records")]
    Private[("Private document storage<br/>Qualification evidence")]
    Images["Profile pictures<br/>Public static files"]
    Browser --> React
    React -->|"HTTP requests · JSON · bearer token"| API
    API --> Auth
    Auth --> Service
    Service --> ORM
    ORM --> SQLite
    Service -->|"Authorized download/upload"| Private
    React -->|"Display profile image"| Images
```

**Request responsibility:** React presents workflows and feedback. FastAPI routes expose and validate HTTP contracts; JWT dependencies check identity, role and school ownership. Services implement eligibility, offer state transitions, version checks, overlap checks, transaction commit/rollback, and confirmed-assignment cancellation. SQLModel maintains relational records in SQLite.

## Local development and deployment

```mermaid
flowchart LR
    subgraph Dev["Local development"]
        DevBrowser["Browser :5173"]
        Vite["Vite development server"]
        FastAPI["FastAPI :8000"]
        DevDB[("Local SQLite DB")]
        DevBrowser --> Vite
        Vite -->|"API calls"| FastAPI
        FastAPI --> DevDB
    end
    subgraph Deploy["Docker / Railway demonstration"]
        User["Browser via HTTPS"]
        Host["Single FastAPI container<br/>compiled React + /api/v1"]
        Volume[("Persistent /data<br/>SQLite · documents · pictures")]
        User --> Host
        Host --> Volume
    end
```

The Docker image builds React in a Node stage, then runs one Python/FastAPI worker serving the compiled frontend and API from the same origin. The `EDUSUB_DATA_DIR=/data` volume stores the SQLite file and uploads. This arrangement intentionally uses a **single worker** with SQLite; it should not be mistaken for a horizontally scalable deployment.

## Design decisions and trade-offs

| Decision | Rationale and limitation |
| --- | --- |
| React/Vite separate from FastAPI | Distinct presentation/API boundary; the API can be exercised independently in Swagger. |
| Routers + schemas + services + models | Clear responsibilities; business rules are not enforced by the UI alone. |
| JWT and role/school checks | Teacher, school administrator and platform administrator have distinct permissions; school records are scoped on the backend. |
| SQLModel with SQLite | Relational persistence and reproducible coursework setup; single-worker deployment required. |
| Additive migration ledger | Preserves original single-request records while incrementally adding verification and lesson-group workflows. |
| Private qualification evidence | Uploaded qualification documents are not exposed via public static-file routes; authenticated access is checked server-side. |
| Public demo with fictional users | Coursework showcase only; no claim of production privacy/security certification. |

## Core workflows

1. **Teacher verification:** teacher registers and uploads fictional evidence → platform administrator reviews and issues subject/school-level qualification scopes.
2. **Partial lesson assignment:** school administrator creates teaching group and lessons → teacher selects a subset → school issues subset offer → teacher accepts → service checks state, qualification and schedule overlap → database records confirmed placements.
3. **Controlled cancellation:** school administrator enters a reason for a wholly future accepted assignment → service checks permissions and state → reopens eligible lessons and stores a separate audit record.
4. **Legacy request workflow:** substitute requests and applications still exist independently of the teaching-group workflow.

## Related source and evidence

- [FastAPI application entrypoint](../backend/main.py)
- [Authorization dependencies](../backend/core/dependencies.py)
- [Group offer service](../backend/services/group_offer_service.py)
- [Database initialization and migrations](../backend/database.py)
- [Deployment instructions](DEPLOYMENT.md)
- [Frontend decisions](FRONTEND-DECISIONS.md)
- [Data model](DATA-MODEL.md)
