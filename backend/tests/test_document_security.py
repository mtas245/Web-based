"""Security regressions for private qualification documents.

All documents are fake test bytes, written into pytest's temporary directory.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from main import app
from database import get_db
from core.security import create_access_token
from models.user import User, Role
from services import document_service


@pytest.fixture
def document_api(tmp_path, monkeypatch):
    monkeypatch.setattr(document_service, "PRIVATE_DOCUMENT_DIR", tmp_path / "private")
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        reviewer = User(
            full_name="Reviewer", email="reviewer@example.test",
            hashed_password="unused", role=Role.PLATFORM_ADMIN, is_approved=True,
        )
        school_admin = User(
            full_name="School admin", email="schooladmin@example.test",
            hashed_password="unused", role=Role.ADMIN, is_approved=True,
        )
        other_teacher = User(
            full_name="Other teacher", email="other@example.test",
            hashed_password="unused", role=Role.TEACHER, is_approved=False,
        )
        db.add_all([reviewer, school_admin, other_teacher])
        db.commit()
        for user in [reviewer, school_admin, other_teacher]:
            db.refresh(user)
        ids = {"reviewer": reviewer.id, "school_admin": school_admin.id,
               "other_teacher": other_teacher.id}

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    client = TestClient(app)
    try:
        yield client, engine, tmp_path / "private", ids
    finally:
        app.dependency_overrides.clear()
        client.close()
        engine.dispose()


def register(client, email, *, files=None):
    return client.post(
        "/api/v1/auth/register",
        data={
            "full_name": "Example Teacher", "email": email,
            "phone": "+41000000000", "password": "TestPassword123!",
        },
        files=files or [],
    )


def auth_for(user_id):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id)})}


def pdf_file(name="proof.pdf", content=b"%PDF-1.4\n1 0 obj\nendobj\n%%EOF\n"):
    return [("documents", (name, content, "application/pdf"))]


def test_document_owner_and_platform_reviewer_only(document_api):
    client, _, private_dir, ids = document_api
    registered = register(client, "owner@example.test", files=pdf_file())
    assert registered.status_code == 201, registered.text
    owner_id = registered.json()["id"]
    mine = client.get("/api/v1/auth/me", headers=auth_for(owner_id))
    assert mine.status_code == 200, mine.text
    identifiers = mine.json()["document_ids"]
    assert len(identifiers) == 1
    identifier = identifiers[0]
    assert identifier != "proof.pdf"
    assert identifier.endswith(".pdf")
    assert "/" not in identifier and "\\" not in identifier
    assert (private_dir / identifier).exists()

    path = f"/api/v1/auth/documents/{owner_id}/{identifier}"
    permitted = client.get(path, headers=auth_for(owner_id))
    assert permitted.status_code == 200
    assert permitted.content.startswith(b"%PDF-")
    assert permitted.headers["cache-control"] == "no-store"
    assert client.get(path, headers=auth_for(ids["reviewer"])).status_code == 200
    reviewer_profile = client.get(f"/api/v1/teachers/{owner_id}", headers=auth_for(ids["reviewer"]))
    assert reviewer_profile.status_code == 200
    assert reviewer_profile.json()["document_ids"] == [identifier]
    assert "documents_path" not in reviewer_profile.json()
    own_profile = client.get("/api/v1/profile/", headers=auth_for(owner_id))
    assert own_profile.status_code == 200
    assert "documents_path" not in own_profile.json()
    assert client.get(path, headers=auth_for(ids["school_admin"])).status_code == 403
    assert client.get(path, headers=auth_for(ids["other_teacher"])).status_code == 403
    assert client.get(path).status_code == 401
    assert client.get("/uploads/documents/" + identifier).status_code == 404
    assert client.get(
        f"/api/v1/auth/documents/{owner_id}/{'0'*32}.pdf",
        headers=auth_for(owner_id),
    ).status_code == 404


@pytest.mark.parametrize(
    "file",
    [
        ("proof.txt", b"not a document", "text/plain"),
        ("proof.pdf", b"<script>alert(1)</script>", "application/pdf"),
        ("proof.pdf", b"%PDF-1.4", "image/png"),
        ("proof.pdf", b"", "application/pdf"),
    ],
)
def test_invalid_documents_leave_no_account_or_file(document_api, file):
    client, engine, private_dir, _ = document_api
    response = register(
        client, "rejected@example.test", files=[("documents", file)]
    )
    assert response.status_code == 422, response.text
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "rejected@example.test")).first() is None
    assert not private_dir.exists() or not list(private_dir.iterdir())


def test_oversized_document_rejected_without_persistence(document_api):
    client, engine, private_dir, _ = document_api
    too_large = b"%PDF-" + b"x" * document_service.MAX_DOCUMENT_BYTES
    response = register(
        client, "large@example.test", files=pdf_file(content=too_large)
    )
    assert response.status_code == 413, response.text
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "large@example.test")).first() is None
    assert not private_dir.exists() or not list(private_dir.iterdir())


def test_storage_failure_rolls_back_registration(document_api, monkeypatch):
    client, engine, _, _ = document_api
    def fail_save(_):
        raise OSError("simulated private storage failure")

    monkeypatch.setattr(document_service, "save_documents", fail_save)
    # TestClient defaults to surfacing server exceptions.
    with pytest.raises(OSError, match="simulated"):
        register(client, "failure@example.test", files=pdf_file())
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "failure@example.test")).first() is None


def test_document_limit_rejected_without_creating_account(document_api):
    client, engine, _, _ = document_api
    response = register(
        client, "many@example.test",
        files=pdf_file("one.pdf") + pdf_file("two.pdf")
        + pdf_file("three.pdf") + pdf_file("four.pdf"),
    )
    assert response.status_code == 422, response.text
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "many@example.test")).first() is None


def test_legacy_rejection_removes_private_documents(document_api):
    client, _, private_dir, ids = document_api
    registered = register(client, "reject@example.test", files=pdf_file())
    assert registered.status_code == 201, registered.text
    teacher_id = registered.json()["id"]
    mine = client.get("/api/v1/auth/me", headers=auth_for(teacher_id)).json()
    private_path = private_dir / mine["document_ids"][0]
    assert private_path.exists()
    response = client.delete(
        f"/api/v1/teachers/{teacher_id}/reject", headers=auth_for(ids["reviewer"])
    )
    assert response.status_code == 204, response.text
    assert not private_path.exists()
