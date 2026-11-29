from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlmodel import Session, select

from database import get_db
from core.security import decode_token
from models.user import User, Role
from models.verification import AccountStatus, UserAccountState, TeacherVerification, VerificationStatus

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    subject = payload.get("sub")
    # A signed token with a malformed subject must not turn into a server error.
    if not isinstance(subject, str) or not subject.isdecimal():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    user = db.get(User, int(subject))
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    account = db.get(UserAccountState, user.id)
    if account is not None and account.status == AccountStatus.SUSPENDED:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account suspended")
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != Role.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    if current_user.school_id is None:
        raise HTTPException(status_code=403, detail="Administrator has no assigned school")
    return current_user


def require_platform_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != Role.PLATFORM_ADMIN:
        raise HTTPException(status_code=403, detail="Platform administrator access required")
    return current_user


def require_teacher(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if current_user.role != Role.TEACHER:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Teacher access required")
    if not current_user.is_approved:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Teacher approval required")
    # Legacy accounts remain supported while migrating. If a teacher has entered
    # the new verification workflow, however, only an explicit VERIFIED decision
    # grants teaching access; a stale legacy flag cannot override review status.
    verification = db.get(TeacherVerification, current_user.id)
    if verification is not None and verification.status != VerificationStatus.VERIFIED:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Qualification verification required")
    return current_user
