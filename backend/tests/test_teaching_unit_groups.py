"""Regression tests for new multi-lesson groups and school boundaries."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from main import app
from core.security import create_access_token
from database import get_db
from models.user import User, Role
from models.school import School
from models.subject import Subject
from models.request import SubstituteRequest
from models.application import Application
from models.group_application import GroupApplication, GroupApplicationUnit
from models.verification import TeacherVerification, VerifiedQualification, VerificationStatus
from models.teaching_unit import AssignmentGroup, TeachingUnit
from services.teaching_unit_migrations import apply_teaching_units_v1, TABLES, VERSION


def token(identifier):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(identifier)})}


@pytest.fixture
def groups_api():
    engine = create_engine("sqlite://", poolclass=StaticPool,
                           connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as db:
        a, b = School(name="North School", city="Basel"), School(name="South School", city="Bern")
        db.add_all([a, b])
        db.flush()
        admin_a = User(full_name="Admin A", email="aa@school.test", hashed_password="x",
                       role=Role.ADMIN, school_id=a.id, is_approved=True)
        admin_b = User(full_name="Admin B", email="bb@school.test", hashed_password="x",
                       role=Role.ADMIN, school_id=b.id, is_approved=True)
        teacher = User(full_name="Teacher", email="teacher@school.test", hashed_password="x",
                       role=Role.TEACHER, is_approved=True)
        math = Subject(name="Mathematics", level="primary", grades="1-6")
        kg = Subject(name="Movement", level="kg", grades="KG")
        db.add_all([admin_a, admin_b, teacher, math, kg])
        db.commit()
        ids = {"a": admin_a.id, "b": admin_b.id, "teacher": teacher.id,
               "math": math.id, "kg": kg.id}

    def db_override():
        with Session(engine) as db:
            yield db
    app.dependency_overrides[get_db] = db_override
    client = TestClient(app)
    try:
        yield client, engine, ids
    finally:
        client.close()
        app.dependency_overrides.clear()
        engine.dispose()


def group_payload(ids):
    future = (date.today() + timedelta(days=8)).isoformat()
    return {
        "title": "Three morning lessons",
        "note": "Demo group",
        "units": [
            {"date": future, "grade_level": "3a", "subject_id": ids["math"],
             "start_time": "08:00", "end_time": "08:45"},
            {"date": future, "grade_level": "3a", "subject_id": ids["math"],
             "start_time": "09:00", "end_time": "09:45"},
            {"date": future, "grade_level": "KG1", "subject_id": ids["kg"],
             "start_time": "10:00", "end_time": "10:45"},
        ],
    }


def test_create_group_is_atomic_and_visible_to_own_school_and_teachers(groups_api):
    client, engine, ids = groups_api
    posted = client.post("/api/v1/assignment-groups/", headers=token(ids["a"]),
                         json=group_payload(ids))
    assert posted.status_code == 201, posted.text
    data = posted.json()
    assert data["status"] == "open"
    assert len(data["units"]) == 3
    assert [u["position"] for u in data["units"]] == [1, 2, 3]
    assert data["school_name"] == "North School"
    assert len(client.get("/api/v1/assignment-groups/", headers=token(ids["a"])).json()) == 1
    assert client.get("/api/v1/assignment-groups/", headers=token(ids["b"])).json() == []
    assert client.get("/api/v1/assignment-groups/open", headers=token(ids["teacher"])).status_code == 200
    assert len(client.get("/api/v1/assignment-groups/open", headers=token(ids["teacher"])).json()) == 1
    assert client.get(f"/api/v1/assignment-groups/{data['id']}", headers=token(ids["b"])).status_code == 404
    assert client.post("/api/v1/assignment-groups/", headers=token(ids["teacher"]),
                       json=group_payload(ids)).status_code == 403
    assert client.get("/api/v1/assignment-groups/").status_code == 401
    with Session(engine) as db:
        assert len(db.exec(select(TeachingUnit)).all()) == 3
        assert db.exec(select(SubstituteRequest)).all() == []
        assert db.exec(select(Application)).all() == []


@pytest.mark.parametrize("change", ["overlap", "inverted", "mismatched_stage", "missing_time", "past", "empty"])
def test_invalid_groups_leave_no_group_or_units(groups_api, change):
    client, engine, ids = groups_api
    payload = group_payload(ids)
    if change == "overlap":
        payload["units"][1]["start_time"] = "08:30"
    elif change == "inverted":
        payload["units"][0]["end_time"] = "07:30"
    elif change == "mismatched_stage":
        payload["units"][0]["subject_id"] = ids["kg"]
    elif change == "missing_time":
        del payload["units"][0]["end_time"]
    elif change == "past":
        payload["units"][0]["date"] = "2000-01-01"
    elif change == "empty":
        payload["units"] = []
    response = client.post("/api/v1/assignment-groups/", headers=token(ids["a"]), json=payload)
    assert response.status_code == 422, response.text
    with Session(engine) as db:
        assert db.exec(select(AssignmentGroup)).all() == []
        assert db.exec(select(TeachingUnit)).all() == []


def test_school_can_close_group_and_teacher_no_longer_sees_it(groups_api):
    client, _, ids = groups_api
    created = client.post("/api/v1/assignment-groups/", headers=token(ids["a"]),
                          json=group_payload(ids)).json()
    path = f"/api/v1/assignment-groups/{created['id']}/close"
    assert client.patch(path, headers=token(ids["b"])).status_code == 404
    closed = client.patch(path, headers=token(ids["a"]))
    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "closed"
    assert all(unit["status"] == "closed" for unit in closed.json()["units"])
    assert client.patch(path, headers=token(ids["a"])).status_code == 409
    assert client.get("/api/v1/assignment-groups/open",
                      headers=token(ids["teacher"])).json() == []


def test_unit_migration_preserves_existing_single_request_and_is_idempotent(tmp_path):
    from models.verification import TeacherOnboarding
    from services.schema_migrations import TABLES as VERIFICATION_TABLES
    engine = create_engine("sqlite:///" + str(tmp_path / "existing.db"))
    from services.group_application_migrations import TABLES as GROUP_APPLICATION_TABLES
    excluded = set(TABLES) | set(VERIFICATION_TABLES) | set(GROUP_APPLICATION_TABLES) | {TeacherOnboarding.__table__}
    SQLModel.metadata.create_all(engine, tables=[
        table for table in SQLModel.metadata.sorted_tables if table not in excluded
    ])
    with engine.begin() as connection:
        connection.execute(text(
            "INSERT INTO school (name, city, is_active) VALUES ('Demo School', 'Basel', 1)"
        ))
        connection.execute(text(
            "INSERT INTO user (full_name,email,hashed_password,role,is_approved,created_at,school_id) "
            "VALUES ('Existing Admin','existing@test.invalid','x','admin',1,CURRENT_TIMESTAMP,1)"
        ))
        connection.execute(text(
            "INSERT INTO subject (name,level,grades) VALUES ('Math','primary','1-6')"
        ))
        connection.execute(text(
            "INSERT INTO substituterequest "
            "(date,grade_level,subject_id,status,created_by,school_id,created_at) "
            "VALUES ('2099-12-01','3a',1,'open',1,1,CURRENT_TIMESTAMP)"
        ))
    apply_teaching_units_v1(engine)
    apply_teaching_units_v1(engine)
    with engine.connect() as connection:
        assert connection.execute(text(
            "SELECT COUNT(*) FROM schema_migrations WHERE version=:version"
        ), {"version": VERSION}).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM substituterequest")).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM teachingunit")).scalar_one() == 0
    engine.dispose()


def grant_scope(engine, ids, *, subjects=None, status=VerificationStatus.VERIFIED):
    with Session(engine) as db:
        db.add(TeacherVerification(user_id=ids["teacher"], status=status))
        for subject_id, level in (subjects if subjects is not None else [(ids["math"], "primary")]):
            db.add(VerifiedQualification(
                teacher_id=ids["teacher"], subject_id=subject_id,
                school_level=level, verified_by=ids["a"],
            ))
        db.commit()


def create_demo_group(client, ids):
    response = client.post("/api/v1/assignment-groups/", headers=token(ids["a"]),
                           json=group_payload(ids))
    assert response.status_code == 201, response.text
    return response.json()


def test_partial_application_saves_only_selected_verified_lessons(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    chosen = [unit["id"] for unit in group["units"][:2]]
    response = client.post(f"/api/v1/assignment-groups/{group['id']}/apply",
                           json={"unit_ids": chosen}, headers=token(ids["teacher"]))
    assert response.status_code == 201, response.text
    assert response.json()["unit_ids"] == chosen
    assert response.json()["status"] == "pending"
    mine = client.get("/api/v1/assignment-groups/applications/my", headers=token(ids["teacher"]))
    assert mine.status_code == 200, mine.text
    assert mine.json()[0]["unit_ids"] == chosen
    school = client.get("/api/v1/assignment-groups/applications/school", headers=token(ids["a"]))
    assert school.status_code == 200, school.text
    assert school.json()[0]["unit_ids"] == chosen
    assert school.json()[0]["teacher_name"] == "Teacher"
    assert client.get("/api/v1/assignment-groups/applications/school",
                      headers=token(ids["b"])).json() == []
    with Session(engine) as db:
        assert len(db.exec(select(GroupApplication)).all()) == 1
        assert len(db.exec(select(GroupApplicationUnit)).all()) == 2
        assert all(unit.status == "open" for unit in db.exec(select(TeachingUnit)).all())
        assert db.exec(select(Application)).all() == []


@pytest.mark.parametrize("choice", [
    "empty", "duplicate", "unqualified", "foreign_group", "unknown_unit",
])
def test_invalid_partial_applications_are_atomic(groups_api, choice):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    other = create_demo_group(client, ids)
    grant_scope(engine, ids)
    first = group["units"][0]["id"]
    choices = {
        "empty": [],
        "duplicate": [first, first],
        "unqualified": [first, group["units"][2]["id"]],
        "foreign_group": [first, other["units"][0]["id"]],
        "unknown_unit": [first, 999999],
    }
    response = client.post(f"/api/v1/assignment-groups/{group['id']}/apply",
                           json={"unit_ids": choices[choice]}, headers=token(ids["teacher"]))
    assert response.status_code in (403, 422), response.text
    with Session(engine) as db:
        assert db.exec(select(GroupApplication)).all() == []
        assert db.exec(select(GroupApplicationUnit)).all() == []


def test_legacy_teacher_without_verified_scopes_cannot_apply_to_v2_group(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    response = client.post(f"/api/v1/assignment-groups/{group['id']}/apply",
                           json={"unit_ids": [group["units"][0]["id"]]},
                           headers=token(ids["teacher"]))
    assert response.status_code == 403, response.text
    with Session(engine) as db:
        assert db.exec(select(GroupApplication)).all() == []


def test_double_application_and_closed_group_rejected(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    url = f"/api/v1/assignment-groups/{group['id']}/apply"
    chosen = {"unit_ids": [group["units"][0]["id"]]}
    assert client.post(url, json=chosen, headers=token(ids["teacher"])).status_code == 201
    duplicate = client.post(url, json=chosen, headers=token(ids["teacher"]))
    assert duplicate.status_code == 409, duplicate.text
    assert client.patch(f"/api/v1/assignment-groups/{group['id']}/close",
                        headers=token(ids["a"])).status_code == 200
    closed = client.post(url, json=chosen, headers=token(ids["teacher"]))
    assert closed.status_code == 409, closed.text


def test_application_requires_verified_status_and_teacher_role(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids, status=VerificationStatus.PENDING_REVIEW)
    url = f"/api/v1/assignment-groups/{group['id']}/apply"
    selected = {"unit_ids": [group["units"][0]["id"]]}
    assert client.post(url, json=selected, headers=token(ids["teacher"])).status_code == 403
    assert client.post(url, json=selected, headers=token(ids["a"])).status_code == 403
    assert client.post(url, json=selected).status_code == 401


def test_applications_migration_is_idempotent_and_preserves_existing_groups(tmp_path):
    from services.group_application_migrations import (
        apply_group_applications_v1, TABLES as APPLICATION_TABLES, VERSION as APP_VERSION,
    )
    from services.schema_migrations import TABLES as VERIFICATION_TABLES
    from models.verification import TeacherOnboarding
    engine = create_engine("sqlite:///" + str(tmp_path / "group-applications.db"))
    excluded = set(APPLICATION_TABLES) | set(VERIFICATION_TABLES) | {TeacherOnboarding.__table__}
    SQLModel.metadata.create_all(engine, tables=[
        table for table in SQLModel.metadata.sorted_tables if table not in excluded
    ])
    apply_group_applications_v1(engine)
    apply_group_applications_v1(engine)
    with engine.connect() as connection:
        assert connection.execute(text(
            "SELECT COUNT(*) FROM schema_migrations WHERE version=:version"
        ), {"version": APP_VERSION}).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM groupapplication")).scalar_one() == 0
    engine.dispose()
