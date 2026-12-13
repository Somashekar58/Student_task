# Implementation

## Stack

- **Backend:** Python 3.11+, FastAPI, SQLAlchemy 2, SQLite by default, Pydantic 2, Gemini `google-genai`, and JWT/password hashing.
- **Frontend:** React 18, Vite, Tailwind CSS, and Lucide React.
- **Deployment:** The frontend uses `/api` by default, allowing Nginx to proxy API requests to Uvicorn without a frontend rebuild.

## Local development

1. Copy `backend/.env.example` to `backend/.env`, then set `JWT_SECRET`. Add `GEMINI_API_KEY` to enable AI actions.
2. From `backend`, create and activate a Python virtual environment, then install `requirements.txt`.
3. Run `uvicorn app.main:app --reload` from `backend`.
4. Copy `frontend/.env.example` to `frontend/.env` if you want to call the API at `http://localhost:8000/api` directly.
5. From `frontend`, run `npm install` and `npm run dev`.

The backend creates the SQLite database and seeds `demo@student.app` with five sample tasks on startup. Demo credentials: `demo@student.app` / `demo1234`.

Run the numbered backend edge-case suite from `backend` with `python -m unittest discover -s tests -v`. Build the frontend from `frontend` with `npm run build`.

## AI configuration

Quick add, task breakdown, study aids, and study planning use Gemini `gemini-3.5-flash-lite` with structured JSON output. Configure `GEMINI_API_KEY` to use these endpoints. Without a key or if Gemini fails, the API reports an explicit error rather than returning fabricated AI output.

## Production notes

Set `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, and `CORS_ORIGINS` in the deployment environment. SQLite works for a single-instance deployment; PostgreSQL URLs are supported by the pinned psycopg driver. Use a persistent volume for SQLite. Serve the built `frontend/dist` directory with Nginx and proxy `/api/` to the Uvicorn service. See `architecture.md` and the example files in `deploy/` for the Nginx and systemd configuration.

For EC2, install the systemd template as `studyflow.service`, set its environment file to an absolute SQLite path such as `sqlite:////var/lib/studyflow/tasks.db`, and ensure the service user can write that directory. Set a strong random `JWT_SECRET`; never use the development default in production. Keep Uvicorn on loopback and expose HTTP/HTTPS only through Nginx.
