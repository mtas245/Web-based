"""Guided registration saves evidence, preferences, and a pending review atomically."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, Session, create_engine, select

from main import app
from database import get_db
from core.security import create_access_token
from models.user import User, Role
from models.subject import Subject, UserSubject
from models.verification import TeacherVerification, TeacherOnboarding, VerificationStatus
from services import document_service


@pytest.fixture
def guided_api(tmp_path, monkeypatch):
    monkeypatch.setattr(document_service, "PRIVATE_DOCUMENT_DIR", tmp_path / "private")
    engine = create_engine("sqlite://", poolclass=StaticPool,
                           connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        subject = Subject(name="Math", level="primary", grades="1-6")
        reviewer = User(full_name="Reviewer", email="review@example.test",
                        hashed_password="unused", role=Role.PLATFORM_ADMIN, is_approved=True)
        db.add_all([subject, reviewer])
        db.commit()
        db.refresh(subject)
        db.refresh(reviewer)
        ids = {"subject": subject.id, "reviewer": reviewer.id}

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    client = TestClient(app)
    try:
        yield client, engine, ids, tmp_path / "private"
    finally:
        app.dependency_overrides.clear()
        client.close()
        engine.dispose()


def guided_form(subject_id, **override):
    data = {
        "full_name": "Guided Teacher", "email": "guided@example.test",
        "phone": "+41000000000", "password": "Passwort123!",
        "teacher_type": "qualified_teacher", "institution": "Training School",
        "program_name": "Primary teaching diploma", "years_experience": "2",
        "subjects": str(subject_id), "teaching_notes": "Only a preference",
    }
    data.update(override)
    return data


def submit(client, ids, data=None, files=None):
    return client.post(
        "/api/v1/auth/register-guided",
        data=data if data is not None else guided_form(ids["subject"]),
        files=files if files is not None else [
            ("documents", ("mock.pdf", b"%PDF-1.4\nsynthetic", "application/pdf"))
        ],
    )


def token(user_id):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id)})}


def test_guided_registration_creates_pending_review_and_unverified_preferences(guided_api):
    client, engine, ids, private_dir = guided_api
    catalog = client.get("/api/v1/auth/registration-subjects")
    assert catalog.status_code == 200
    assert any(entry["id"] == ids["subject"] for entry in catalog.json())

    response = submit(client, ids)
    assert response.status_code == 201, response.text
    assert response.json()["is_approved"] is False
    teacher_id = response.json()["id"]
    with Session(engine) as db:
        teacher = db.get(User, teacher_id)
        assert teacher.is_approved is False
        assert db.get(TeacherVerification, teacher_id).status == VerificationStatus.PENDING_REVIEW
        assert db.get(TeacherVerification, teacher_id).submitted_at is not None
        education = db.get(TeacherOnboarding, teacher_id)
        assert education.institution == "Training School"
        assert education.years_experience == 2
        assert db.exec(select(UserSubject).where(UserSubject.user_id == teacher_id)).first() is not None
        assert len(list(private_dir.iterdir())) == 1

    pending = client.get("/api/v1/verification/pending", headers=token(ids["reviewer"]))
    assert pending.status_code == 200, pending.text
    assert pending.json()[0]["education"]["program_name"] == "Primary teaching diploma"
    assert pending.json()[0]["preferred_subject_ids"] == [ids["subject"]]
    assert pending.json()[0]["verified_scopes"] == []


@pytest.mark.parametrize("changes", [
    {"subjects": "999999"},
    {"subjects": "1,1"},
    {"teacher_type": "student"},
    {"years_experience": "-1"},
    {"program_name": ""},
    {"password": "weak"},
])
def test_invalid_guided_registration_does_not_create_account(guided_api, changes):
    client, engine, ids, private_dir = guided_api
    # Duplicate case remains invalid regardless of actual subject ID.
    if changes.get("subjects") == "1,1":
        changes = {"subjects": f"{ids['subject']},{ids['subject']}"}
    response = submit(client, ids, data=guided_form(ids["subject"], **changes))
    assert response.status_code == 422, response.text
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "guided@example.test")).first() is None
    assert not private_dir.exists() or not list(private_dir.iterdir())


def test_student_guided_registration_persists_semester(guided_api):
    client, engine, ids, _ = guided_api
    response = submit(client, ids, data=guided_form(
        ids["subject"], teacher_type="student", study_semester="3",
    ))
    assert response.status_code == 201, response.text
    with Session(engine) as db:
        info = db.get(TeacherOnboarding, response.json()["id"])
        assert info.study_semester == 3


def test_missing_evidence_rejected_without_account(guided_api):
    client, engine, ids, _ = guided_api
    # Forged content is rejected by the backend, not just the wizard.
    response = submit(client, ids, files=[
        ("documents", ("fake.pdf", b"not a PDF", "application/pdf"))
    ])
    assert response.status_code == 422, response.text
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "guided@example.test")).first() is None


def test_guided_registration_storage_failure_rolls_back(guided_api, monkeypatch):
    client, engine, ids, _ = guided_api
    def broken_storage(_):
        raise OSError("test storage unavailable")

    monkeypatch.setattr(document_service, "save_documents", broken_storage)
    with pytest.raises(OSError, match="test storage"):
        submit(client, ids)
    with Session(engine) as db:
        assert db.exec(select(User).where(User.email == "guided@example.test")).first() is None
        assert db.exec(select(TeacherOnboarding)).all() == []
