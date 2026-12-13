from datetime import date, datetime, time, timedelta
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import ai_service
from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.config import settings
from app.database import Base, SessionLocal, engine, get_db
from app.models import Task, User
from app.schemas import (
    BreakdownRequest,
    BreakdownResponse,
    Credentials,
    QuickAddRequest,
    ScheduleRequest,
    ScheduleResponse,
    StudyAidResponse,
    TaskBatchCreate,
    TaskCreate,
    TaskResponse,
    TaskUpdate,
    TokenResponse,
    UserResponse,
)


app = FastAPI(title="AI Student Task Manager", version="1.0.0")
origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


def _seed_demo(db: Session) -> None:
    email = "demo@student.app"
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email, password_hash=hash_password("demo1234"))
        db.add(user)
        db.flush()
    existing = db.scalar(select(Task.id).where(Task.user_id == user.id).limit(1))
    if existing is not None:
        return
    today = date.today()
    samples = [
        ("Normalize the university library database", "Database Systems", 1, "high", 120),
        ("Complete OS process scheduling lab", "Operating Systems", 2, "high", 90),
        ("Review graph traversal algorithms", "Data Structures", 3, "medium", 60),
        ("Draft the software engineering project proposal", "Software Engineering", 5, "medium", 150),
        ("Practice Bayes theorem problem set", "Discrete Mathematics", 7, "low", 45),
    ]
    for title, subject, days, priority, minutes in samples:
        due = datetime.combine(today + timedelta(days=days), time(hour=17))
        db.add(
            Task(
                user_id=user.id,
                title=title,
                subject=subject,
                due_date=due,
                priority=priority,
                estimated_minutes=minutes,
            )
        )
    db.commit()


@app.on_event("startup")
def initialize_database() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        _seed_demo(db)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: Credentials, db: DbSession) -> TokenResponse:
    email = str(payload.email).lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(email=email, password_hash=hash_password(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(user.id), email=user.email)


@app.post("/api/auth/login", response_model=TokenResponse)
def login(payload: Credentials, db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return TokenResponse(access_token=create_access_token(user.id), email=user.email)


@app.post("/api/auth/demo", response_model=TokenResponse)
def demo_login(db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == "demo@student.app"))
    if user is None:
        raise HTTPException(status_code=503, detail="Demo account is not available.")
    return TokenResponse(access_token=create_access_token(user.id), email=user.email)


@app.get("/api/auth/me", response_model=UserResponse)
def me(user: CurrentUser) -> User:
    return user


@app.get("/api/tasks", response_model=list[TaskResponse])
def list_tasks(db: DbSession, user: CurrentUser) -> list[Task]:
    return list(
        db.scalars(
            select(Task)
            .where(Task.user_id == user.id)
            .order_by(Task.is_complete, Task.due_date.is_(None), Task.due_date, Task.created_at.desc())
        )
    )


@app.post("/api/tasks", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, db: DbSession, user: CurrentUser) -> Task:
    task = Task(user_id=user.id, **payload.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@app.post("/api/tasks/batch", response_model=list[TaskResponse], status_code=status.HTTP_201_CREATED)
def create_tasks(payload: TaskBatchCreate, db: DbSession, user: CurrentUser) -> list[Task]:
    tasks = [Task(user_id=user.id, **item.model_dump()) for item in payload.tasks]
    db.add_all(tasks)
    db.commit()
    for task in tasks:
        db.refresh(task)
    return tasks


def _get_user_task(db: Session, user_id: int, task_id: int) -> Task:
    task = db.scalar(select(Task).where(Task.id == task_id, Task.user_id == user_id))
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found.")
    return task


@app.patch("/api/tasks/{task_id}", response_model=TaskResponse)
def update_task(task_id: int, payload: TaskUpdate, db: DbSession, user: CurrentUser) -> Task:
    task = _get_user_task(db, user.id, task_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(task, field, value)
    db.commit()
    db.refresh(task)
    return task


@app.delete("/api/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, db: DbSession, user: CurrentUser) -> Response:
    task = _get_user_task(db, user.id, task_id)
    db.delete(task)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/tasks/quick-add", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def quick_add(payload: QuickAddRequest, db: DbSession, user: CurrentUser) -> Task:
    generated = ai_service.quick_add(payload.text, payload.local_datetime)
    if generated.get("due_date"):
        try:
            generated["due_date"] = datetime.fromisoformat(generated["due_date"].replace("Z", "+00:00"))
        except ValueError as exc:
            raise HTTPException(status_code=502, detail="Gemini returned an invalid due date.") from exc
    try:
        task_payload = TaskCreate.model_validate(generated)
    except ValidationError as exc:
        raise HTTPException(status_code=502, detail="Gemini returned invalid task details.") from exc
    return create_task(task_payload, db, user)


@app.post("/api/tasks/breakdown", response_model=BreakdownResponse)
def breakdown(payload: BreakdownRequest, user: CurrentUser) -> BreakdownResponse:
    del user
    return ai_service.breakdown(payload.goal)


@app.post("/api/tasks/{task_id}/study-aid", response_model=StudyAidResponse)
def task_study_aid(task_id: int, db: DbSession, user: CurrentUser) -> StudyAidResponse:
    task = _get_user_task(db, user.id, task_id)
    return ai_service.study_aid(task.title, task.subject)


@app.post("/api/schedule/generate", response_model=ScheduleResponse)
def generate_schedule(payload: ScheduleRequest, db: DbSession, user: CurrentUser) -> ScheduleResponse:
    tasks = list(
        db.scalars(
            select(Task)
            .where(Task.user_id == user.id, Task.is_complete.is_(False))
            .order_by(Task.due_date.is_(None), Task.due_date, Task.priority)
        )
    )
    task_responses = [TaskResponse.model_validate(task) for task in tasks]
    return ai_service.schedule(
        task_responses,
        payload.available_hours,
        payload.start_time,
        payload.fell_behind,
        payload.local_datetime,
    )
