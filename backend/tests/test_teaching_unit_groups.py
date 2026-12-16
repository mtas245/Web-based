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
from models.request import SubstituteRequest, RequestStatus
from models.application import Application, ApplicationStatus
from models.group_application import GroupApplication, GroupApplicationUnit
from models.group_offer import GroupOffer, GroupOfferUnit, GroupOfferHistory, TeachingUnitPlacement, OfferStatus
from models.verification import TeacherVerification, VerifiedQualification, VerificationStatus, QualificationStatus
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
    from services.group_offer_migrations import TABLES as GROUP_OFFER_TABLES
    from models.group_offer import GroupOfferHistory
    excluded = set(TABLES) | set(VERIFICATION_TABLES) | set(GROUP_APPLICATION_TABLES) | set(GROUP_OFFER_TABLES) | {TeacherOnboarding.__table__, GroupOfferHistory.__table__}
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
    from services.group_offer_migrations import TABLES as GROUP_OFFER_TABLES
    excluded = set(APPLICATION_TABLES) | set(VERIFICATION_TABLES) | set(GROUP_OFFER_TABLES) | {TeacherOnboarding.__table__, GroupOfferHistory.__table__}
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


# ── Lesson-level offers, acceptance and confirmed placements ───────────────────

def apply_to_demo_group(client, engine, ids, group, teacher_id=None):
    teacher_id = teacher_id or ids["teacher"]
    chosen = [group["units"][0]["id"], group["units"][1]["id"]]
    response = client.post(
        f"/api/v1/assignment-groups/{group['id']}/apply",
        headers=token(teacher_id), json={"unit_ids": chosen},
    )
    assert response.status_code == 201, response.text
    return response.json()


def make_offer(client, ids, app, selected=None, school_admin=None):
    selected = selected if selected is not None else app["unit_ids"]
    response = client.post(
        f"/api/v1/assignment-groups/applications/{app['id']}/offer",
        headers=token(school_admin or ids["a"]),
        json={"unit_ids": selected, "note": "Please confirm."},
    )
    return response


def test_school_offers_subset_and_teacher_accepts_atomically(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    chosen = [app["unit_ids"][0]]
    response = make_offer(client, ids, app, chosen)
    assert response.status_code == 201, response.text
    offered = response.json()
    assert offered["status"] == "offered"
    assert offered["unit_ids"] == chosen
    assert len(offered["units"]) == 1
    assert offered["units"][0]["id"] == chosen[0]
    assert offered["teacher_name"] == "Teacher"
    assert client.get("/api/v1/assignment-groups/offers/school",
                      headers=token(ids["b"])).json() == []
    assert client.get("/api/v1/assignment-groups/offers/my",
                      headers=token(ids["teacher"])).json()[0]["unit_ids"] == chosen

    accepted = client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(ids["teacher"]),
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    with Session(engine) as db:
        placements = db.exec(select(TeachingUnitPlacement)).all()
        assert len(placements) == 1
        assert placements[0].unit_id == chosen[0]
        assert placements[0].teacher_id == ids["teacher"]
        assert db.get(TeachingUnit, chosen[0]).status == "filled"
        assert db.get(TeachingUnit, app["unit_ids"][1]).status == "open"
        assert db.exec(select(Application)).all() == []
    assert client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(ids["teacher"]),
    ).status_code == 409


def test_teacher_can_decline_without_filling_lessons(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    offered = make_offer(client, ids, app).json()
    declined = client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/decline",
        headers=token(ids["teacher"]),
    )
    assert declined.status_code == 200, declined.text
    assert declined.json()["status"] == "declined"
    assert client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(ids["teacher"]),
    ).status_code == 409
    with Session(engine) as db:
        assert db.exec(select(TeachingUnitPlacement)).all() == []
        assert all(unit.status == "open" for unit in db.exec(select(TeachingUnit)).all())


def test_school_cannot_offer_foreign_or_unapplied_lessons(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    outside = group["units"][2]["id"]
    assert make_offer(client, ids, app, [outside]).status_code == 422
    assert make_offer(client, ids, app, [], school_admin=ids["a"]).status_code == 422
    assert make_offer(client, ids, app, [app["unit_ids"][0]], school_admin=ids["b"]).status_code == 404
    assert client.post(
        f"/api/v1/assignment-groups/applications/{app['id']}/offer",
        headers=token(ids["teacher"]), json={"unit_ids": app["unit_ids"]},
    ).status_code == 403
    with Session(engine) as db:
        assert db.exec(select(GroupOffer)).all() == []


def test_teacher_cannot_respond_to_another_persons_offer(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    offered = make_offer(client, ids, app).json()
    with Session(engine) as db:
        stranger = User(full_name="Stranger", email="stranger@example.test",
                        hashed_password="x", role=Role.TEACHER, is_approved=True)
        db.add(stranger)
        db.commit()
        db.refresh(stranger)
        stranger_id = stranger.id
    assert client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(stranger_id),
    ).status_code == 404
    assert client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/decline",
        headers=token(ids["a"]),
    ).status_code == 403
    with Session(engine) as db:
        assert db.get(GroupOffer, offered["id"]).status == OfferStatus.OFFERED


def test_duplicate_offers_for_same_application_rejected(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    assert make_offer(client, ids, app).status_code == 201
    duplicate = make_offer(client, ids, app)
    assert duplicate.status_code == 409, duplicate.text
    with Session(engine) as db:
        assert len(db.exec(select(GroupOffer)).all()) == 1


def test_closed_group_offer_cannot_be_accepted(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    offered = make_offer(client, ids, app).json()
    assert client.patch(
        f"/api/v1/assignment-groups/{group['id']}/close",
        headers=token(ids["a"]),
    ).status_code == 200
    response = client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(ids["teacher"]),
    )
    assert response.status_code == 409, response.text
    with Session(engine) as db:
        assert db.exec(select(TeachingUnitPlacement)).all() == []


def test_revoked_qualification_blocks_acceptance(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    offered = make_offer(client, ids, app).json()
    with Session(engine) as db:
        scope = db.exec(select(VerifiedQualification).where(
            VerifiedQualification.teacher_id == ids["teacher"]
        )).first()
        scope.status = QualificationStatus.REVOKED
        db.add(scope)
        db.commit()
    response = client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(ids["teacher"]),
    )
    assert response.status_code == 403, response.text
    with Session(engine) as db:
        assert db.get(GroupOffer, offered["id"]).status == OfferStatus.OFFERED
        assert db.exec(select(TeachingUnitPlacement)).all() == []


def test_cross_school_confirmed_time_conflict_rejected(groups_api):
    client, engine, ids = groups_api
    first = create_demo_group(client, ids)
    # School B creates matching date/time lesson slots.
    second_response = client.post(
        "/api/v1/assignment-groups/", headers=token(ids["b"]),
        json=group_payload(ids),
    )
    assert second_response.status_code == 201, second_response.text
    second = second_response.json()
    grant_scope(engine, ids)
    app_first = apply_to_demo_group(client, engine, ids, first)
    app_second = apply_to_demo_group(client, engine, ids, second)
    first_offer = make_offer(client, ids, app_first, [app_first["unit_ids"][0]]).json()
    second_offer = make_offer(client, ids, app_second, [app_second["unit_ids"][0]],
                              school_admin=ids["b"]).json()

    accepted = client.post(
        f"/api/v1/assignment-groups/offers/{first_offer['id']}/accept",
        headers=token(ids["teacher"]),
    )
    assert accepted.status_code == 200, accepted.text
    blocked = client.post(
        f"/api/v1/assignment-groups/offers/{second_offer['id']}/accept",
        headers=token(ids["teacher"]),
    )
    assert blocked.status_code == 409, blocked.text
    with Session(engine) as db:
        assert db.get(GroupOffer, second_offer["id"]).status == OfferStatus.OFFERED
        assert len(db.exec(select(TeachingUnitPlacement)).all()) == 1


def test_same_lesson_cannot_be_allocated_to_two_teachers(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    with Session(engine) as db:
        second = User(full_name="Second Teacher", email="second@test.invalid",
                      hashed_password="x", role=Role.TEACHER, is_approved=True)
        db.add(second)
        db.flush()
        second_id = second.id
        db.add(TeacherVerification(user_id=second_id, status=VerificationStatus.VERIFIED))
        db.add(VerifiedQualification(
            teacher_id=second_id, subject_id=ids["math"],
            school_level="primary", verified_by=ids["a"],
        ))
        db.commit()

    first_app = apply_to_demo_group(client, engine, ids, group)
    second_app = apply_to_demo_group(client, engine, ids, group, teacher_id=second_id)
    unit_id = group["units"][0]["id"]
    first_offer = make_offer(client, ids, first_app, [unit_id]).json()
    second_offer = make_offer(client, ids, second_app, [unit_id]).json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{first_offer['id']}/accept",
        headers=token(ids["teacher"]),
    ).status_code == 200
    blocked = client.post(
        f"/api/v1/assignment-groups/offers/{second_offer['id']}/accept",
        headers=token(second_id),
    )
    assert blocked.status_code == 409, blocked.text
    with Session(engine) as db:
        assert len(db.exec(select(TeachingUnitPlacement)).all()) == 1
        assert db.get(GroupOffer, second_offer["id"]).status == OfferStatus.CANCELLED


def test_offer_migration_preserves_legacy_and_is_repeatable(tmp_path):
    from services.group_offer_migrations import apply_group_offers_v1, TABLES as OFFER_TABLES, VERSION as OFFER_VERSION
    from services.schema_migrations import TABLES as VERIFICATION_TABLES
    from models.verification import TeacherOnboarding
    engine = create_engine("sqlite:///" + str(tmp_path / "offers.db"))
    excluded = set(OFFER_TABLES) | set(VERIFICATION_TABLES) | {TeacherOnboarding.__table__, GroupOfferHistory.__table__}
    SQLModel.metadata.create_all(engine, tables=[
        table for table in SQLModel.metadata.sorted_tables if table not in excluded
    ])
    apply_group_offers_v1(engine)
    apply_group_offers_v1(engine)
    with engine.connect() as connection:
        assert connection.execute(text(
            "SELECT COUNT(*) FROM schema_migrations WHERE version=:version"
        ), {"version": OFFER_VERSION}).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM groupoffer")).scalar_one() == 0
        assert connection.execute(text("SELECT COUNT(*) FROM teachingunitplacement")).scalar_one() == 0
    engine.dispose()


def test_offer_acceptance_rejects_legacy_confirmed_time_overlap(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    offered = make_offer(client, ids, app, [app["unit_ids"][0]]).json()
    with Session(engine) as db:
        group_unit = db.get(TeachingUnit, app["unit_ids"][0])
        admin = db.get(User, ids["a"])
        legacy = SubstituteRequest(
            date=group_unit.date, grade_level="3a", subject_id=ids["math"],
            time_slot="08:00-08:45", status=RequestStatus.FILLED, created_by=admin.id,
            school_id=admin.school_id,
        )
        db.add(legacy)
        db.flush()
        db.add(Application(
            request_id=legacy.id, teacher_id=ids["teacher"],
            status=ApplicationStatus.APPROVED,
        ))
        db.commit()
    response = client.post(
        f"/api/v1/assignment-groups/offers/{offered['id']}/accept",
        headers=token(ids["teacher"]),
    )
    assert response.status_code == 409, response.text
    with Session(engine) as db:
        assert db.exec(select(TeachingUnitPlacement)).all() == []
        assert db.get(GroupOffer, offered["id"]).status == OfferStatus.OFFERED


def test_only_offer_owner_can_accept_and_unauthenticated_is_rejected(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    offered = make_offer(client, ids, app).json()
    url = f"/api/v1/assignment-groups/offers/{offered['id']}/accept"
    assert client.post(url).status_code == 401
    assert client.post(url, headers=token(ids["a"])).status_code == 403
    with Session(engine) as db:
        assert db.get(GroupOffer, offered["id"]).status == OfferStatus.OFFERED


def test_school_can_cancel_unaccepted_offer_without_placing_lessons(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    application = apply_to_demo_group(client, engine, ids, group)
    offer_response = make_offer(client, ids, application, [application["unit_ids"][0]])
    assert offer_response.status_code == 201, offer_response.text
    offer = offer_response.json()
    cancel_url = f"/api/v1/assignment-groups/offers/{offer['id']}/cancel"
    canceled = client.post(cancel_url, headers=token(ids["a"]))
    assert canceled.status_code == 200, canceled.text
    assert canceled.json()["status"] == "cancelled"
    assert client.post(cancel_url, headers=token(ids["a"])).status_code == 409
    assert client.post(
        f"/api/v1/assignment-groups/offers/{offer['id']}/accept",
        headers=token(ids["teacher"]),
    ).status_code == 409
    with Session(engine) as db:
        assert db.exec(select(TeachingUnitPlacement)).all() == []
        assert all(unit.status == "open" for unit in db.exec(select(TeachingUnit)).all())


def test_cannot_cancel_foreign_or_accepted_offer(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    application = apply_to_demo_group(client, engine, ids, group)
    offer_resp = make_offer(client, ids, application, [application["unit_ids"][0]])
    assert offer_resp.status_code == 201, offer_resp.text
    offer = offer_resp.json()
    cancel_url = f"/api/v1/assignment-groups/offers/{offer['id']}/cancel"
    assert client.post(cancel_url, headers=token(ids["b"])).status_code == 404
    assert client.post(cancel_url, headers=token(ids["teacher"])).status_code == 403
    assert client.post(cancel_url).status_code == 401
    assert client.post(
        f"/api/v1/assignment-groups/offers/{offer['id']}/accept",
        headers=token(ids["teacher"]),
    ).status_code == 200
    assert client.post(cancel_url, headers=token(ids["a"])).status_code == 409
    with Session(engine) as db:
        assert db.get(GroupOffer, offer["id"]).status == OfferStatus.ACCEPTED
        assert len(db.exec(select(TeachingUnitPlacement)).all()) == 1


def test_offer_cancel_not_usable_for_foreign_school_even_if_offer_missing(groups_api):
    client, _, ids = groups_api
    assert client.post(
        "/api/v1/assignment-groups/offers/999999/cancel",
        headers=token(ids["a"]),
    ).status_code == 404


def test_declined_offer_can_be_replaced_preserving_old_version(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    first_id, second_id = app["unit_ids"]
    first_response = make_offer(client, ids, app, [first_id])
    assert first_response.status_code == 201, first_response.text
    first = first_response.json()
    assert first["version"] == 1
    declined = client.post(
        f"/api/v1/assignment-groups/offers/{first['id']}/decline",
        headers=token(ids["teacher"]),
    )
    assert declined.status_code == 200, declined.text

    reoffered = make_offer(client, ids, app, [second_id])
    assert reoffered.status_code == 201, reoffered.text
    current = reoffered.json()
    assert current["id"] == first["id"]
    assert current["version"] == 2
    assert current["status"] == "offered"
    assert current["unit_ids"] == [second_id]
    assert current["history"][0]["version"] == 1
    assert current["history"][0]["status"] == "declined"
    assert current["history"][0]["unit_ids"] == [first_id]
    assert current["history"][0]["units"][0]["id"] == first_id
    with Session(engine) as db:
        assert len(db.exec(select(GroupOffer)).all()) == 1
        assert len(db.exec(select(GroupOfferHistory)).all()) == 1
        assert len(db.exec(select(GroupOfferUnit)).all()) == 1
    accepted = client.post(
        f"/api/v1/assignment-groups/offers/{first['id']}/accept",
        json={"expected_version": 2}, headers=token(ids["teacher"]),
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    with Session(engine) as db:
        assert db.get(TeachingUnit, first_id).status == "open"
        assert db.get(TeachingUnit, second_id).status == "filled"


def test_old_page_cannot_accept_reoffered_version(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    first = make_offer(client, ids, app, [app["unit_ids"][0]]).json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{first['id']}/decline",
        headers=token(ids["teacher"]),
    ).status_code == 200
    new_offer = make_offer(client, ids, app, [app["unit_ids"][1]]).json()
    assert new_offer["version"] == 2
    path = f"/api/v1/assignment-groups/offers/{first['id']}/accept"
    assert client.post(path, headers=token(ids["teacher"])).status_code == 409
    assert client.post(path, json={"expected_version": 1},
                       headers=token(ids["teacher"])).status_code == 409
    with Session(engine) as db:
        assert db.get(GroupOffer, first["id"]).status == OfferStatus.OFFERED
        assert db.exec(select(TeachingUnitPlacement)).all() == []


def test_cancelled_offer_can_be_reoffered_but_accepted_cannot(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    first = make_offer(client, ids, app, [app["unit_ids"][0]]).json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{first['id']}/cancel",
        headers=token(ids["a"]),
    ).status_code == 200
    second = make_offer(client, ids, app, [app["unit_ids"][1]])
    assert second.status_code == 201, second.text
    current = second.json()
    assert current["history"][0]["status"] == "cancelled"
    assert current["history"][0]["unit_ids"] == [app["unit_ids"][0]]
    assert client.post(
        f"/api/v1/assignment-groups/offers/{current['id']}/accept",
        json={"expected_version": 2}, headers=token(ids["teacher"]),
    ).status_code == 200
    assert make_offer(client, ids, app, [app["unit_ids"][0]]).status_code == 409


def test_reoffer_cannot_extend_original_applied_lessons(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    initial = make_offer(client, ids, app, [app["unit_ids"][0]]).json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{initial['id']}/decline",
        headers=token(ids["teacher"]),
    ).status_code == 200
    unavailable = make_offer(client, ids, app, [group["units"][2]["id"]])
    assert unavailable.status_code == 422
    with Session(engine) as db:
        assert db.get(GroupOffer, initial["id"]).version == 1
        assert db.exec(select(GroupOfferHistory)).all() == []


def test_offer_history_migration_is_repeatable_and_preserves_first_offer(tmp_path):
    from services.group_offer_history_migrations import apply_group_offer_history_v1, VERSION
    from services.group_offer_migrations import TABLES as OFFER_TABLES
    from models.group_offer import GroupOfferHistory
    from sqlalchemy import inspect
    engine = create_engine("sqlite:///" + str(tmp_path / "historical-offers.db"))
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE TABLE groupoffer (id INTEGER PRIMARY KEY, application_id INTEGER NOT NULL,"
            " group_id INTEGER NOT NULL, teacher_id INTEGER NOT NULL,"
            " offered_by INTEGER NOT NULL, status VARCHAR NOT NULL,"
            " note VARCHAR, created_at DATETIME NOT NULL, responded_at DATETIME)"
        ))
        connection.execute(text(
            "INSERT INTO groupoffer VALUES "
            "(3, 21, 4, 8, 9, 'declined', 'old offer', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        ))
    apply_group_offer_history_v1(engine)
    apply_group_offer_history_v1(engine)
    with engine.connect() as connection:
        assert "version" in {col["name"] for col in inspect(connection).get_columns("groupoffer")}
        assert connection.execute(text("SELECT version FROM groupoffer WHERE id=3")).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM groupoffer")).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM schema_migrations WHERE version=:v"),
                                  {"v": VERSION}).scalar_one() == 1
        assert connection.execute(text("SELECT COUNT(*) FROM groupofferhistory")).scalar_one() == 0
    engine.dispose()


def test_repeated_reoffers_keep_all_prior_decisions_in_order(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    app = apply_to_demo_group(client, engine, ids, group)
    first = make_offer(client, ids, app, [app["unit_ids"][0]]).json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{first['id']}/decline",
        headers=token(ids["teacher"]),
    ).status_code == 200
    second_response = make_offer(client, ids, app, [app["unit_ids"][1]])
    assert second_response.status_code == 201, second_response.text
    second = second_response.json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{second['id']}/cancel",
        headers=token(ids["a"]),
    ).status_code == 200
    third_response = make_offer(client, ids, app, [app["unit_ids"][0]])
    assert third_response.status_code == 201, third_response.text
    latest = third_response.json()
    assert latest["version"] == 3
    assert [entry["version"] for entry in latest["history"]] == [1, 2]
    assert [entry["status"] for entry in latest["history"]] == ["declined", "cancelled"]
    assert [entry["unit_ids"] for entry in latest["history"]] == [
        [app["unit_ids"][0]], [app["unit_ids"][1]],
    ]
    mine = client.get("/api/v1/assignment-groups/offers/my", headers=token(ids["teacher"]))
    assert mine.status_code == 200, mine.text
    assert len(mine.json()[0]["history"]) == 2
    with Session(engine) as db:
        assert len(db.exec(select(GroupOfferHistory)).all()) == 2
        assert db.exec(select(TeachingUnitPlacement)).all() == []


def test_reoffer_remains_school_scoped_and_stale_decline_is_rejected(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    application = apply_to_demo_group(client, engine, ids, group)
    original = make_offer(client, ids, application).json()
    assert client.post(
        f"/api/v1/assignment-groups/offers/{original['id']}/cancel",
        headers=token(ids["a"]),
    ).status_code == 200
    unauthorized = make_offer(client, ids, application,
                              [application["unit_ids"][0]], school_admin=ids["b"])
    assert unauthorized.status_code == 404, unauthorized.text
    replacement = make_offer(client, ids, application, [application["unit_ids"][1]])
    assert replacement.status_code == 201, replacement.text
    second_version = replacement.json()
    decline_url = f"/api/v1/assignment-groups/offers/{original['id']}/decline"
    assert client.post(decline_url, json={"expected_version": 1},
                       headers=token(ids["teacher"])).status_code == 409
    assert client.post(decline_url, json={"expected_version": 2},
                       headers=token(ids["teacher"])).status_code == 200
    with Session(engine) as db:
        assert db.get(GroupOffer, original["id"]).status == OfferStatus.DECLINED
        assert db.exec(select(TeachingUnitPlacement)).all() == []


# ── Explicit cancellation of accepted assignments (final workflow) ────────────

def test_school_can_cancel_whole_future_accepted_assignment_with_audit(groups_api):
    from models.group_offer import AcceptedAssignmentCancellation
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    application = apply_to_demo_group(client, engine, ids, group)
    unit_id = application["unit_ids"][0]
    offered = make_offer(client, ids, application, [unit_id]).json()
    offer_id = offered["id"]
    accept_url = f"/api/v1/assignment-groups/offers/{offer_id}/accept"
    assert client.post(accept_url, headers=token(ids["teacher"])).status_code == 200
    cancel_url = f"/api/v1/assignment-groups/offers/{offer_id}/cancel-accepted"
    payload = {"reason": "Teacher reported a scheduling problem"}
    assert client.post(cancel_url, headers=token(ids["b"]), json=payload).status_code == 404
    assert client.post(cancel_url, headers=token(ids["teacher"]), json=payload).status_code == 403
    assert client.post(cancel_url, json=payload).status_code == 401
    assert client.post(cancel_url, headers=token(ids["a"]), json={"reason": "short"}).status_code == 422
    result = client.post(cancel_url, headers=token(ids["a"]), json=payload)
    assert result.status_code == 200, result.text
    data = result.json()
    assert data["status"] == "assignment_cancelled"
    assert data["assignment_cancellation"]["reason"] == payload["reason"]
    assert data["assignment_cancellation"]["unit_ids"] == [unit_id]
    assert client.post(cancel_url, headers=token(ids["a"]), json=payload).status_code == 409
    assert client.post(accept_url, headers=token(ids["teacher"])).status_code == 409
    with Session(engine) as db:
        assert db.get(TeachingUnit, unit_id).status == "open"
        assert db.exec(select(TeachingUnitPlacement)).all() == []
        audits = db.exec(select(AcceptedAssignmentCancellation)).all()
        assert len(audits) == 1
        assert audits[0].cancelled_by == ids["a"]
        assert audits[0].teacher_id == ids["teacher"]
    assert client.get("/api/v1/assignment-groups/offers/my", headers=token(ids["teacher"])).json()[0]["assignment_cancellation"]["reason"] == payload["reason"]
    assert make_offer(client, ids, application, [unit_id]).status_code == 409


def test_cancel_accepted_placement_refuses_inconsistent_or_past_lessons(groups_api):
    client, engine, ids = groups_api
    group = create_demo_group(client, ids)
    grant_scope(engine, ids)
    application = apply_to_demo_group(client, engine, ids, group)
    unit_id = application["unit_ids"][0]
    offer_id = make_offer(client, ids, application, [unit_id]).json()["id"]
    assert client.post(f"/api/v1/assignment-groups/offers/{offer_id}/accept",
                       headers=token(ids["teacher"])).status_code == 200
    with Session(engine) as db:
        unit = db.get(TeachingUnit, unit_id)
        unit.date = date(2000, 1, 1)
        db.add(unit)
        db.commit()
    result = client.post(
        f"/api/v1/assignment-groups/offers/{offer_id}/cancel-accepted",
        headers=token(ids["a"]),
        json={"reason": "This should not cancel an already started lesson"},
    )
    assert result.status_code == 409
    with Session(engine) as db:
        assert db.get(TeachingUnit, unit_id).status == "filled"
        assert len(db.exec(select(TeachingUnitPlacement)).all()) == 1


def test_accepted_assignment_cancellation_migration_is_repeatable(tmp_path):
    from services.accepted_assignment_cancellation_migrations import (
        VERSION as CANCEL_VERSION, apply_accepted_assignment_cancellation_v1,
    )
    engine = create_engine("sqlite:///" + str(tmp_path / "cancellation.db"))
    SQLModel.metadata.create_all(engine)
    apply_accepted_assignment_cancellation_v1(engine)
    apply_accepted_assignment_cancellation_v1(engine)
    with engine.connect() as connection:
        assert connection.execute(text(
            "SELECT COUNT(*) FROM schema_migrations WHERE version=:version"
        ), {"version": CANCEL_VERSION}).scalar_one() == 1
        assert connection.execute(text(
            "SELECT COUNT(*) FROM acceptedassignmentcancellation"
        )).scalar_one() == 0
    engine.dispose()
