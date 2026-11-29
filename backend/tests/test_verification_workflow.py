"""Integration tests for the first EduSub v2 verification workflow slice."""
import pytest
from datetime import date, timedelta
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine, select
from sqlalchemy.pool import StaticPool

from main import app
from database import get_db
from core.security import create_access_token
from models.user import User, Role
from models.subject import Subject
from models.request import SubstituteRequest
from services import request_service
from models.verification import (
    AccountStatus, TeacherVerification, VerificationReview,
    VerificationStatus, VerifiedQualification, QualificationStatus,
)
from services import document_service


def auth(user_id):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id)})}


@pytest.fixture
def verification_api(tmp_path, monkeypatch):
    monkeypatch.setattr(document_service, "PRIVATE_DOCUMENT_DIR", tmp_path / "documents")
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        teacher = User(full_name="Teacher", email="teacher@exam.test",
                       hashed_password="unused", role=Role.TEACHER, is_approved=False)
        other = User(full_name="Other", email="other@exam.test",
                     hashed_password="unused", role=Role.TEACHER, is_approved=False)
        reviewer = User(full_name="Reviewer", email="reviewer@exam.test",
                        hashed_password="unused", role=Role.PLATFORM_ADMIN, is_approved=True)
        school_admin = User(full_name="Admin", email="admin@exam.test",
                            hashed_password="unused", role=Role.ADMIN, is_approved=True)
        subject = Subject(name="Mathematics", level="primary", grades="1-6")
        db.add_all([teacher, other, reviewer, school_admin, subject])
        db.commit()
        ids = {n: obj.id for n, obj in [
            ("teacher", teacher), ("other", other), ("reviewer", reviewer),
            ("school_admin", school_admin), ("subject", subject),
        ]}

    def test_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = test_db
    client = TestClient(app)
    try:
        yield client, engine, ids
    finally:
        client.close()
        app.dependency_overrides.clear()
        engine.dispose()


def submit_with_proof(client, ids, teacher_key="teacher"):
    token = auth(ids[teacher_key])
    response = client.post("/api/v1/verification/me/documents", headers=token,
                           files=[("documents", ("diploma.pdf", b"%PDF-1.4\nexample", "application/pdf"))])
    assert response.status_code == 201, response.text
    response = client.post("/api/v1/verification/me/submit", headers=token,
                           json={"teacher_type": "qualified_teacher"})
    assert response.status_code == 200, response.text
    return response


def test_pending_submission_needs_proof_and_reviewer(verification_api):
    client, db_engine, ids = verification_api
    teacher = auth(ids["teacher"])
    assert client.get("/api/v1/verification/me", headers=teacher).json()["verification_status"] == "draft"
    missing = client.post("/api/v1/verification/me/submit", headers=teacher,
                          json={"teacher_type": "qualified_teacher"})
    assert missing.status_code == 422
    submitted = submit_with_proof(client, ids)
    assert submitted.json()["verification_status"] == "pending_review"
    assert submitted.json()["verified_scopes"] == []
    assert client.get("/api/v1/verification/pending", headers=teacher).status_code == 403
    assert client.get("/api/v1/verification/pending", headers=auth(ids["school_admin"])).status_code == 403
    assert client.get("/api/v1/verification/pending", headers=auth(ids["reviewer"])).status_code == 200
    assert client.post(f"/api/v1/verification/{ids['teacher']}/review", headers=teacher,
                       json={"decision": "verified", "scopes": [
                           {"subject_id": ids["subject"], "school_level": "primary"}
                       ]}).status_code == 403
    with Session(db_engine) as db:
        assert db.get(TeacherVerification, ids["teacher"]).status == VerificationStatus.PENDING_REVIEW


def test_verified_scopes_are_reviewed_not_self_claimed(verification_api):
    client, engine, ids = verification_api
    submit_with_proof(client, ids)
    reviewer = auth(ids["reviewer"])
    endpoint = f"/api/v1/verification/{ids['teacher']}/review"
    wrong_level = client.post(endpoint, headers=reviewer, json={
        "decision": "verified",
        "scopes": [{"subject_id": ids["subject"], "school_level": "kg"}],
    })
    assert wrong_level.status_code == 422
    assert client.post(endpoint, headers=reviewer, json={
        "decision": "verified", "scopes": [],
    }).status_code == 422
    approved = client.post(endpoint, headers=reviewer, json={
        "decision": "verified",
        "scopes": [{"subject_id": ids["subject"], "school_level": "primary"}],
        "note": "Reviewed fake evidence for testing",
    })
    assert approved.status_code == 200, approved.text
    assert approved.json()["verification_status"] == "verified"
    assert approved.json()["verified_scopes"] == [
        {"subject_id": ids["subject"], "school_level": "primary"}
    ]
    with Session(engine) as db:
        assert db.get(User, ids["teacher"]).is_approved is True
        assert len(db.exec(select(VerificationReview)).all()) == 1
        scopes = db.exec(select(VerifiedQualification)).all()
        assert len(scopes) == 1
        assert scopes[0].status == QualificationStatus.VERIFIED


def test_changes_requested_and_resubmitted_with_audit(verification_api):
    client, engine, ids = verification_api
    submit_with_proof(client, ids)
    endpoint = f"/api/v1/verification/{ids['teacher']}/review"
    reviewer = auth(ids["reviewer"])
    incomplete = client.post(endpoint, headers=reviewer,
                             json={"decision": "changes_requested"})
    assert incomplete.status_code == 422
    changed = client.post(endpoint, headers=reviewer,
                          json={"decision": "changes_requested", "note": "Provide clearer proof"})
    assert changed.status_code == 200
    assert changed.json()["review_message"] == "Provide clearer proof"
    again = client.post("/api/v1/verification/me/submit", headers=auth(ids["teacher"]),
                        json={"teacher_type": "qualified_teacher"})
    assert again.status_code == 200
    assert again.json()["verification_status"] == "pending_review"
    with Session(engine) as db:
        assert len(db.exec(select(VerificationReview)).all()) == 1


def test_suspension_blocks_existing_tokens_and_submission(verification_api):
    client, engine, ids = verification_api
    submit_with_proof(client, ids)
    suspended = client.patch(
        f"/api/v1/verification/accounts/{ids['teacher']}/status",
        headers=auth(ids["reviewer"]), json={"status": "suspended"},
    )
    assert suspended.status_code == 200
    assert suspended.json()["account_status"] == "suspended"
    assert client.get("/api/v1/auth/me", headers=auth(ids["teacher"])).status_code == 403
    assert client.get("/api/v1/verification/me", headers=auth(ids["teacher"])).status_code == 403
    assert client.get("/api/v1/auth/me", headers=auth(ids["other"])).status_code == 200
    assert client.patch(
        f"/api/v1/verification/accounts/{ids['reviewer']}/status",
        headers=auth(ids["reviewer"]), json={"status": "suspended"},
    ).status_code == 403
    reactivated = client.patch(
        f"/api/v1/verification/accounts/{ids['teacher']}/status",
        headers=auth(ids["reviewer"]), json={"status": "active"},
    )
    assert reactivated.status_code == 200
    assert client.get("/api/v1/auth/me", headers=auth(ids["teacher"])).status_code == 200


def test_application_rejects_unverified_subject_scope(verification_api):
    client, engine, ids = verification_api
    submit_with_proof(client, ids)
    reviewer = auth(ids["reviewer"])
    approved = client.post(
        f"/api/v1/verification/{ids['teacher']}/review",
        headers=reviewer,
        json={
            "decision": "verified",
            "scopes": [{"subject_id": ids["subject"], "school_level": "primary"}],
        },
    )
    assert approved.status_code == 200, approved.text
    with Session(engine) as db:
        other_subject = Subject(name="German", level="primary", grades="1-6")
        db.add(other_subject)
        db.flush()
        allowed = SubstituteRequest(
            date=date.today() + timedelta(days=7),
            grade_level="3a", subject_id=ids["subject"], time_slot="09:00-10:00",
            created_by=ids["school_admin"],
        )
        blocked = SubstituteRequest(
            date=date.today() + timedelta(days=7),
            grade_level="3a", subject_id=other_subject.id, time_slot="11:00-12:00",
            created_by=ids["school_admin"],
        )
        db.add_all([allowed, blocked])
        db.commit()
        db.refresh(allowed)
        db.refresh(blocked)
        assert request_service.apply_for_request(allowed.id, ids["teacher"], db).id is not None
        from fastapi import HTTPException
        with pytest.raises(HTTPException) as exc:
            request_service.apply_for_request(blocked.id, ids["teacher"], db)
        assert exc.value.status_code == 403
