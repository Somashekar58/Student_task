from typing import TypeVar

from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError

from app.config import settings
from app.schemas import BreakdownResponse, ScheduleResponse, StudyAidResponse, TaskResponse


T = TypeVar("T", bound=BaseModel)
MODEL = "gemini-3.5-flash-lite"


def _generate(prompt: str, response_model: type[T]) -> T:
    if not settings.gemini_api_key:
        from fastapi import HTTPException

        raise HTTPException(status_code=503, detail="AI features require GEMINI_API_KEY to be configured.")
    client = genai.Client(api_key=settings.gemini_api_key)
    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=response_model,
            ),
        )
    except errors.APIError as exc:
        from fastapi import HTTPException

        raise HTTPException(status_code=502, detail="Gemini could not complete the request.") from exc
    try:
        if not response.text:
            raise ValueError("Gemini returned an empty response")
        return response_model.model_validate_json(response.text)
    except (ValidationError, ValueError) as exc:
        from fastapi import HTTPException

        raise HTTPException(status_code=502, detail="Gemini returned an invalid structured response.") from exc


def quick_add(text: str, local_datetime: str) -> dict:
    class QuickTask(BaseModel):
        title: str
        subject: str
        due_date: str | None
        priority: str
        estimated_minutes: int

    prompt = (
        "Convert the student's command into one task. Return a due_date as ISO-8601 datetime "
        "with timezone when clear, otherwise null. Priority must be high, medium, or low. "
        "Use an appropriate concise title and subject. estimated_minutes must be 5 to 1440. "
        f"Student local date/time and timezone: {local_datetime}. Command: {text}"
    )
    return _generate(prompt, QuickTask).model_dump()


def breakdown(goal: str) -> BreakdownResponse:
    return _generate(
        "Break this student goal into 3 to 6 concrete, actionable, non-duplicative subtasks. "
        "Assign realistic estimated_minutes and a high, medium, or low priority. "
        f"Goal: {goal}",
        BreakdownResponse,
    )


def schedule(tasks: list[TaskResponse], available_hours: float, start_time: str, fell_behind: bool, local_datetime: str) -> ScheduleResponse:
    if not tasks:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail="Add at least one pending task before generating a plan.")
    task_context = [
        {
            "title": task.title,
            "subject": task.subject,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority,
            "estimated_minutes": task.estimated_minutes,
        }
        for task in tasks
    ]
    return _generate(
        "Create a practical study plan for today using the provided pending tasks. Respect the "
        "available time, start time, priorities, and due dates; do not schedule past the available "
        "window. Include short breaks in appropriate sessions and a helpful focus_tip for each. "
        "Return times as HH:MM and may leave lower-priority tasks unscheduled. "
        f"Local date/time: {local_datetime}. Available hours: {available_hours}. "
        f"Start time: {start_time}. Student fell behind: {fell_behind}. Tasks: {task_context}",
        ScheduleResponse,
    )


def study_aid(title: str, subject: str) -> StudyAidResponse:
    return _generate(
        "Create exactly 3 concise concept-summary bullets, exactly 3 key formulas, definitions, "
        "or core takeaways, and exactly 5 question/answer flashcards for active recall. "
        f"Task: {title}. Subject: {subject}",
        StudyAidResponse,
    )
