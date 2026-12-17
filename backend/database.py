from sqlmodel import SQLModel, create_engine, Session, select
from sqlalchemy import inspect, text
from pathlib import Path
import os

# Preserve the existing relative SQLite path locally; deploy onto a durable volume.
_DATA_DIR = os.environ.get("EDUSUB_DATA_DIR")
if _DATA_DIR:
    data_dir = Path(_DATA_DIR).expanduser().resolve()
    data_dir.mkdir(parents=True, exist_ok=True)
    DATABASE_URL = f"sqlite:///{(data_dir / 'edusub.db').as_posix()}"
else:
    DATABASE_URL = "sqlite:///./edusub.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})


def create_db_and_tables():
    # Register models before metadata.create_all(), including the new School entity.
    import models.school  # noqa: F401
    import models.user  # noqa: F401
    import models.subject  # noqa: F401
    import models.request  # noqa: F401
    import models.application  # noqa: F401
    import models.verification  # noqa: F401
    import models.teaching_unit  # noqa: F401
    import models.group_application  # noqa: F401
    import models.group_offer  # noqa: F401
    from services.schema_migrations import apply_verification_v1, TABLES
    from services.onboarding_migrations import apply_onboarding_v1
    from models.verification import TeacherOnboarding
    from services.teaching_unit_migrations import apply_teaching_units_v1, TABLES as TEACHING_UNIT_TABLES
    from services.group_application_migrations import apply_group_applications_v1, TABLES as GROUP_APP_TABLES
    from services.group_offer_migrations import apply_group_offers_v1, TABLES as GROUP_OFFER_TABLES
    from services.group_offer_history_migrations import apply_group_offer_history_v1, TABLES as GROUP_OFFER_HISTORY_TABLES
    from services.accepted_assignment_cancellation_migrations import apply_accepted_assignment_cancellation_v1, TABLES as ASSIGNMENT_CANCELLATION_TABLES

    # Create existing tables first, then apply a tracked, non-destructive v2 upgrade.
    verification_tables = set(TABLES) | {TeacherOnboarding.__table__} | set(TEACHING_UNIT_TABLES) | set(GROUP_APP_TABLES) | set(GROUP_OFFER_TABLES) | set(GROUP_OFFER_HISTORY_TABLES) | set(ASSIGNMENT_CANCELLATION_TABLES)
    SQLModel.metadata.create_all(
        engine, tables=[t for t in SQLModel.metadata.sorted_tables if t not in verification_tables]
    )
    apply_verification_v1(engine)
    apply_onboarding_v1(engine)
    apply_teaching_units_v1(engine)
    apply_group_applications_v1(engine)
    apply_group_offers_v1(engine)
    apply_group_offer_history_v1(engine)
    apply_accepted_assignment_cancellation_v1(engine)
    # Backward-compatible migration for existing local SQLite installations.
    # SQLite ADD COLUMN cannot introduce a populated NOT NULL foreign key directly.
    with engine.begin() as connection:
        for table in ("user", "substituterequest"):
            columns = {col["name"] for col in inspect(connection).get_columns(table)}
            if "school_id" not in columns:
                connection.execute(text(f"ALTER TABLE {table} ADD COLUMN school_id INTEGER REFERENCES school(id)"))

    from models.school import School
    from models.user import User, Role
    from models.request import SubstituteRequest
    with Session(engine) as session:
        default = session.exec(select(School).where(School.name == "Primarschule Volta")).first()
        if default is None:
            default = School(name="Primarschule Volta", city="Basel")
            session.add(default)
            session.flush()
        for admin in session.exec(select(User).where(User.role == Role.ADMIN, User.school_id == None)).all():
            admin.school_id = default.id
            session.add(admin)
        for request in session.exec(select(SubstituteRequest).where(SubstituteRequest.school_id == None)).all():
            request.school_id = default.id
            session.add(request)
        session.commit()


def get_db():
    with Session(engine) as session:
        yield session
