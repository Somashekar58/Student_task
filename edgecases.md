# Edge cases and handling

- **Missing Gemini key or upstream failure:** AI routes return an explicit service error; they do not imply that AI output was generated.
- **Invalid or expired JWT:** Protected routes return `401`; the frontend returns to the login screen.
- **Duplicate registration:** The API returns `409` for an already-used email.
- **Empty tasks or unavailable time:** The scheduler reports a clear validation error instead of returning an empty, success-shaped schedule.
- **Insufficient study time:** The generated plan can leave tasks unscheduled; the UI presents the returned time blocks as-is.
- **Malformed model output:** Structured results are validated before use; invalid output becomes an upstream AI error.
- **Relative due dates:** Quick add includes the browser's local date/time and timezone offset in the prompt so relative phrases use the user's local context.
- **Concurrent task updates:** Task modifications are scoped to the current user; unknown or foreign task IDs return `404`.
- **SQLite deployment:** SQLite is suitable for local development and a single EC2 instance. It requires persistent disk storage and is not recommended for multi-instance writes.

## Numbered automated test cases

Run from `backend` using `python -m unittest discover -s tests -v`.

1. Health endpoint responds successfully.
2. Demo account seeds five tasks and seeding is idempotent.
3. Missing, malformed, and expired JWTs are rejected.
4. Registration normalizes email and rejects duplicate accounts.
5. Invalid login credentials are rejected.
6. Invalid email addresses and short passwords are rejected.
7. Task creation rejects invalid priorities, empty titles, and invalid estimates.
8. Task completion, deletion, and per-user task isolation work.
9. Batch creation enforces the minimum and maximum task counts.
10. Quick add validates input and reports a missing Gemini key explicitly.
11. Breakdown validates input and reports a missing Gemini key explicitly.
12. Study aid enforces task ownership and reports a missing Gemini key.
13. Scheduling rejects invalid time windows and users with no pending tasks.
14. Scheduling with pending tasks reports a missing Gemini key explicitly.
15. Long passwords authenticate successfully.
