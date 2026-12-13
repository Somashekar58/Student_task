# Architecture

## Components

```text
Browser (React/Vite)
  ├─ Static assets served by Nginx
  └─ /api/* ── Nginx reverse proxy ── FastAPI
                                     ├─ SQLAlchemy ── SQLite (default) / PostgreSQL
                                     └─ google-genai ── Gemini 2.5 Flash
```

The frontend owns presentation and local interaction state. Authentication uses a JWT bearer token stored in browser local storage and attached to protected API calls. The backend verifies the token and scopes task queries and mutations to the authenticated user.

## Backend layout

- `app/main.py`: API routes, startup initialization, and request dependencies.
- `app/database.py`: SQLAlchemy engine/session configuration.
- `app/models.py`: User and Task persistence models.
- `app/schemas.py`: Request and response validation models.
- `app/auth.py`: password hashing and JWT helpers.
- `app/ai_service.py`: Gemini structured-output requests.

AI endpoints receive compact task context and validate model output against Pydantic schemas before returning it. AI output is not persisted until the user confirms a task breakdown.

## Deployment

Build the frontend as static assets and let Nginx serve them. Configure an Nginx `/api/` location to proxy to the Uvicorn service on loopback. Keep the application process managed by systemd and use a persistent directory for SQLite data. For multiple workers or instances, use PostgreSQL instead of SQLite; use `postgresql://` or `postgresql+psycopg://` as the URL scheme.

Example Nginx and systemd templates are in `deploy/`. Replace their installation paths and run the Uvicorn service with one worker on a 1 GB instance.
