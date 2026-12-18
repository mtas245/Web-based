# EduSub v2 — Relational Data Model (HS26)

> **Code-derived model overview**, checked against `backend/models/*.py` on 18 December 2026. The diagrams show key entities and selected columns/FKs for readability; they are **not** a full DDL export. The original single-request workflow and v2 lesson-group workflow coexist.

## 1. Core users, schools and original request workflow

```mermaid
erDiagram
    SCHOOL {
        int id PK
        string name
        string city
    }
    USER {
        int id PK
        int school_id FK
        string full_name
        string email
        string role
        bool is_approved
    }
    SUBJECT {
        int id PK
        string name
        string level
        string grades
    }
    USER_SUBJECT {
        int user_id PK,FK
        int subject_id PK,FK
    }
    SUBSTITUTE_REQUEST {
        int id PK
        int school_id FK
        int subject_id FK
        int created_by FK
        date date
        string grade_level
        string status
    }
    APPLICATION {
        int id PK
        int request_id FK
        int teacher_id FK
        string status
    }
    SCHOOL ||--o{ USER : assigned_admins
    SCHOOL ||--o{ SUBSTITUTE_REQUEST : owns
    USER ||--o{ SUBSTITUTE_REQUEST : creates
    SUBJECT ||--o{ SUBSTITUTE_REQUEST : categorizes
    SUBSTITUTE_REQUEST ||--o{ APPLICATION : receives
    USER ||--o{ APPLICATION : submits
    USER ||--o{ USER_SUBJECT : declares
    SUBJECT ||--o{ USER_SUBJECT : selected
```

**Notes:** A school administrator's `school_id` limits management to their school. Teachers may view appropriate cross-school opportunities. `UserSubject` represents older/self-declared associations and **does not by itself grant verified v2 qualification scopes**.

## 2. Teaching groups, partial applications and offers

```mermaid
erDiagram
    SCHOOL {
        int id PK
    }
    USER {
        int id PK
    }
    SUBJECT {
        int id PK
    }
    ASSIGNMENT_GROUP {
        int id PK
        int school_id FK
        int created_by FK
        string title
        string status
    }
    TEACHING_UNIT {
        int id PK
        int group_id FK
        int subject_id FK
        date date
        time start_time
        time end_time
        string status
    }
    GROUP_APPLICATION {
        int id PK
        int group_id FK
        int teacher_id FK
        string status
    }
    GROUP_APPLICATION_UNIT {
        int id PK
        int application_id FK
        int unit_id FK
    }
    GROUP_OFFER {
        int id PK
        int application_id FK
        int group_id FK
        int teacher_id FK
        int offered_by FK
        int version
        string status
    }
    GROUP_OFFER_UNIT {
        int id PK
        int offer_id FK
        int unit_id FK
    }
    TEACHING_UNIT_PLACEMENT {
        int id PK
        int unit_id FK
        int offer_id FK
        int teacher_id FK
    }
    GROUP_OFFER_HISTORY {
        int id PK
        int offer_id FK
        int version
        string status
    }
    ACCEPTED_ASSIGNMENT_CANCELLATION {
        int id PK
        int offer_id FK
        int cancelled_by FK
        string reason
    }
    SCHOOL ||--o{ ASSIGNMENT_GROUP : owns
    USER ||--o{ ASSIGNMENT_GROUP : creates
    ASSIGNMENT_GROUP ||--|{ TEACHING_UNIT : contains
    SUBJECT ||--o{ TEACHING_UNIT : classifies
    ASSIGNMENT_GROUP ||--o{ GROUP_APPLICATION : receives
    USER ||--o{ GROUP_APPLICATION : submits
    GROUP_APPLICATION ||--|{ GROUP_APPLICATION_UNIT : selects
    TEACHING_UNIT ||--o{ GROUP_APPLICATION_UNIT : applied_for
    GROUP_APPLICATION ||--o| GROUP_OFFER : current_offer
    ASSIGNMENT_GROUP ||--o{ GROUP_OFFER : associated
    USER ||--o{ GROUP_OFFER : recipient
    GROUP_OFFER ||--o{ GROUP_OFFER_UNIT : offers
    TEACHING_UNIT ||--o{ GROUP_OFFER_UNIT : selected
    GROUP_OFFER ||--o{ TEACHING_UNIT_PLACEMENT : confirms
    TEACHING_UNIT ||--o| TEACHING_UNIT_PLACEMENT : assigned_once
    USER ||--o{ TEACHING_UNIT_PLACEMENT : teaches
    GROUP_OFFER ||--o{ GROUP_OFFER_HISTORY : archives
    GROUP_OFFER ||--o| ACCEPTED_ASSIGNMENT_CANCELLATION : cancelled_assignment
```

**Important integrity rules**

- `GroupApplication` has a unique `(group_id, teacher_id)` constraint.
- `GroupApplicationUnit` and `GroupOfferUnit` have unique application/offer-and-unit combinations.
- `GroupOffer` has a unique `application_id`: a reissued offer updates the *current offer* and stores prior versions separately in `GroupOfferHistory`; it does not create a second current offer row.
- `TeachingUnitPlacement.unit_id` is unique. A lesson cannot be confirmed for two teachers simultaneously.
- `AcceptedAssignmentCancellation.offer_id` is unique and preserves the recorded reason.
- Backend services also check dates, eligibility, conflicts and ownership. Database constraints alone do not enforce every business rule.

## 3. Teacher verification and onboarding

```mermaid
erDiagram
    USER {
        int id PK
        string role
    }
    SUBJECT {
        int id PK
    }
    USER_ACCOUNT_STATE {
        int user_id PK,FK
        string status
    }
    TEACHER_ONBOARDING {
        int user_id PK,FK
        string institution
        string program_name
        int study_semester
        int years_experience
    }
    TEACHER_VERIFICATION {
        int user_id PK,FK
        string teacher_type
        string status
        int reviewed_by FK
    }
    VERIFIED_QUALIFICATION {
        int id PK
        int teacher_id FK
        int subject_id FK
        string school_level
        string status
        int verified_by FK
    }
    VERIFICATION_REVIEW {
        int id PK
        int teacher_id FK
        int reviewer_id FK
        string decision
    }
    USER ||--o| USER_ACCOUNT_STATE : has_state
    USER ||--o| TEACHER_ONBOARDING : submits_details
    USER ||--o| TEACHER_VERIFICATION : seeks_review
    USER ||--o{ VERIFIED_QUALIFICATION : receives
    SUBJECT ||--o{ VERIFIED_QUALIFICATION : verifies_subject
    USER ||--o{ VERIFICATION_REVIEW : review_subject
```

**Separation of trust:** The institution, semester and teaching preferences entered during registration are self-declared. A platform administrator's `VerifiedQualification` record, scoped by `subject_id` and `school_level`, is authoritative for the v2 verified-qualification checks. `VerificationReview` records review decisions; account suspension is stored separately.

## 4. Persistence and migration strategy

The application uses SQLModel on SQLite. `backend/database.py` registers models and applies tracked additive migrations when the backend starts. The v2 schema adds verification, onboarding, teaching groups, partial applications, group offers, offer history and accepted-assignment cancellation **without automatically converting or deleting original `SubstituteRequest`/`Application` records**.

For the complete model fields, constraints and SQLModel definitions, inspect [backend/models](../backend/models) and the migration services in [backend/services](../backend/services). The executable REST API contract is generated at `/openapi.json`.
