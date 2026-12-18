"""DB operations for lesson groups; legacy requests are not modified."""
from datetime import datetime

from fastapi import HTTPException
from sqlmodel import Session, select

from models.school import School
from models.subject import Subject
from models.teaching_unit import AssignmentGroup, TeachingUnit, AssignmentGroupStatus, TeachingUnitStatus
from schemas.teaching_unit import AssignmentGroupCreate, AssignmentGroupRead, TeachingUnitRead


def serialize(db: Session, group: AssignmentGroup) -> AssignmentGroupRead:
    units = db.exec(select(TeachingUnit).where(
        TeachingUnit.group_id == group.id
    ).order_by(TeachingUnit.position)).all()
    school = db.get(School, group.school_id)
    return AssignmentGroupRead(
        id=group.id,
        school_id=group.school_id,
        school_name=school.name if school else None,
        created_by=group.created_by,
        title=group.title,
        note=group.note,
        status=group.status,
        created_at=group.created_at,
        units=[TeachingUnitRead.model_validate(unit, from_attributes=True) for unit in units],
    )


def create_group(db: Session, school_id: int, created_by: int,
                 data: AssignmentGroupCreate) -> AssignmentGroupRead:
    if school_id is None:
        raise HTTPException(403, detail="School assignment required")
    for unit in data.units:
        subject = db.get(Subject, unit.subject_id)
        if subject is None:
            raise HTTPException(422, detail="Unknown teaching subject")
        expected_level = "kg" if unit.grade_level in ("KG1", "KG2") else "primary"
        if subject.level != expected_level:
            raise HTTPException(422, detail="Subject does not match lesson school stage")
        # Do not create lessons that have already begun today.
        if datetime.combine(unit.date, unit.start_time) <= datetime.now():
            raise HTTPException(422, detail="Lesson start must be in the future")

    try:
        group = AssignmentGroup(
            school_id=school_id,
            created_by=created_by,
            title=data.title,
            note=data.note,
            status=AssignmentGroupStatus.OPEN,
        )
        db.add(group)
        db.flush()
        for position, unit in enumerate(data.units, start=1):
            db.add(TeachingUnit(
                group_id=group.id,
                position=position,
                date=unit.date,
                grade_level=unit.grade_level,
                subject_id=unit.subject_id,
                start_time=unit.start_time,
                end_time=unit.end_time,
                note=unit.note,
                status=TeachingUnitStatus.OPEN,
            ))
        db.commit()
        return serialize(db, group)
    except Exception:
        db.rollback()
        raise


def school_groups(db: Session, school_id: int) -> list[AssignmentGroupRead]:
    if school_id is None:
        raise HTTPException(403, detail="School assignment required")
    groups = db.exec(select(AssignmentGroup).where(
        AssignmentGroup.school_id == school_id
    ).order_by(AssignmentGroup.created_at.desc(), AssignmentGroup.id.desc())).all()
    return [serialize(db, group) for group in groups]


def open_groups(db: Session) -> list[AssignmentGroupRead]:
    groups = db.exec(select(AssignmentGroup).where(
        AssignmentGroup.status == AssignmentGroupStatus.OPEN
    ).order_by(AssignmentGroup.created_at.desc(), AssignmentGroup.id.desc())).all()
    now = datetime.now()
    response = []
    for group in groups:
        data = serialize(db, group)
        data.units = [
            unit for unit in data.units
            if unit.status == TeachingUnitStatus.OPEN
            and datetime.combine(unit.date, unit.start_time) > now
        ]
        if data.units:
            response.append(data)
    return response


def get_school_group(db: Session, group_id: int, school_id: int) -> AssignmentGroupRead:
    group = db.get(AssignmentGroup, group_id)
    if group is None or group.school_id != school_id:
        raise HTTPException(404, detail="Assignment group not found")
    return serialize(db, group)


def close_group(db: Session, group_id: int, school_id: int) -> AssignmentGroupRead:
    group = db.get(AssignmentGroup, group_id)
    if group is None or group.school_id != school_id:
        raise HTTPException(404, detail="Assignment group not found")
    if group.status != AssignmentGroupStatus.OPEN:
        raise HTTPException(409, detail="Only open groups may be closed")
    group.status = AssignmentGroupStatus.CLOSED
    for unit in db.exec(select(TeachingUnit).where(TeachingUnit.group_id == group.id)).all():
        if unit.status == TeachingUnitStatus.OPEN:
            unit.status = TeachingUnitStatus.CLOSED
            db.add(unit)
    db.add(group)
    db.commit()
    return serialize(db, group)
