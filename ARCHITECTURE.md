# Job Application Copilot Architecture

## Goal

This project is a human-in-the-loop job application copilot. It builds a profile from an uploaded resume, discovers jobs, scores them against the active profile, saves useful matches, and lets Yahya review and manually update statuses.

It must not auto-apply or mark jobs as `applied` automatically.

## Clean Architecture

The backend follows this dependency rule:

```text
Frontend UI
    -> Backend API
        -> Application / Use Cases
            -> Domain
        -> Infrastructure
```

Inner layers should not depend on outer layers:

- Domain should not import FastAPI, Playwright, requests, local files, or frontend code.
- Use cases can call domain logic and ports/interfaces.
- Infrastructure implements source adapters, browser fetching, and local database storage.
- API translates HTTP requests into use-case calls.
- Frontend talks only to the backend API.

## Current Project Split

```text
job-application-copilot/
  backend/job_copilot/          Backend Python package
  frontend/             Web dashboard
  data/                 Local runtime data and private profile files
  tests/                Backend tests and HTML parser fixtures
```

### Backend

Current backend layers:

```text
backend/job_copilot/
  domain/
    models.py           CandidateProfile and MatchResult
    matcher.py          Matching/scoring rules

  application/
    discover.py         Discover, filter, score, dedupe, save top jobs
    collect.py          Local pasted/exported job collection

  infrastructure/
    storage/
      application_store.py
      profile_store.py
    sources/
      discovery_sources.py
    resume/
      resume_extractor.py
    browser/
      browser_discovery.py

  interfaces/
    api.py              FastAPI routes and DTOs
    cli.py              Single-job matching CLI
    applications.py     Application tracker CLI

  api.py                Compatibility wrapper
  cli.py                Compatibility wrapper
  discover.py           Compatibility wrapper
```

Compatibility wrappers preserve existing commands while the real implementation lives in clean layers.

### Frontend

Current frontend lives in:

```text
frontend/
  app/                  Next.js dashboard
  package.json          Frontend dependencies/scripts
```

The dashboard calls the backend at:

```text
http://127.0.0.1:8000
```

## Main Data Flow

Job discovery:

```text
Frontend Find Jobs form
  -> POST /discover
  -> discover use case
  -> active profile loaded from SQLite, fallback JSON seed if missing
  -> source adapters fetch public jobs
  -> freshness filter
  -> matcher scores jobs against profile
  -> application store saves score >= 60
  -> API returns top matches and warnings
  -> frontend refreshes review queue
```

Manual review:

```text
Frontend status button
  -> PATCH /applications/{id}/status
  -> application store updates local SQLite
  -> frontend updates selected job
```

Resume profile ingestion:

```text
Frontend profile upload
  -> POST /profile/resume
  -> temp file written
  -> PDF/DOCX/OCR text extraction
  -> OpenAI Structured Outputs profile extraction
  -> public profile saved in SQLite
  -> private contact fields saved separately
  -> temp upload deleted
```

CLI matching:

```text
Job text file + profile JSON
  -> CLI
  -> matcher
  -> terminal report or JSON output
```

## API Boundary

The frontend should use these backend endpoints only:

```text
GET /health
GET /profile
PATCH /profile
POST /profile/resume
GET /applications
GET /applications?status=shortlisted
PATCH /applications/{id}/status
DELETE /applications/{id}
POST /discover
```

Important API rules:

- `applied` is manual only.
- Private contact data must never be returned by API responses.
- Source warnings must be returned clearly instead of fake jobs.
- Jobs with unknown posted dates may be kept, but must show a warning.
- Default discovery is Arab/Gulf-focused: NaukriGulf, Bayt, GulfTalent, Tanqeeb, Wuzzuf, Forasna, Akhtaboot, and Indeed UAE.
- LinkedIn scraping is disabled until it is reliable enough to use without login or anti-bot bypass.
- Greenhouse, Lever, and Ashby are optional company-board fallbacks configured by environment variables.

## Storage Boundary

Current storage is local SQLite, with JSON kept only for migration compatibility:

```text
data/applications.db
data/applications.json
data/profile.yahya.json
data/private/contact.yahya.json
```

Rules:

- `data/private/contact.yahya.json` is private and should not be printed by CLI, API, or UI.
- `applications.db` is the review queue and source of truth for dashboard rows.
- `candidate_profiles` in `applications.db` stores the active public profile and private contact JSON separately.
- `applications.json` is legacy data that can be migrated into SQLite automatically.
- Future Supabase/PostgreSQL migration should keep the same application shape and replace only the storage adapter.

## Testing Strategy

Keep tests aligned with clean architecture:

- Domain tests: scoring, status rules, date freshness rules.
- Application tests: discovery orchestration, dedupe, save limits, warnings.
- Infrastructure tests: source parsers with saved HTML fixtures.
- API tests: request validation, status updates, discover payloads.
- Frontend checks: dashboard renders jobs, filters statuses, sends discover requests, updates status.

Current command:

```powershell
python -m unittest discover -s tests
```

## Development Commands

Backend API:

```powershell
uvicorn backend.job_copilot.api:app --reload --port 8000
```

Backend API from inside `backend/`:

```powershell
uvicorn main:app --reload
```

Next.js dashboard:

```powershell
cd frontend
npm run dev
```

## Refactor Rules

- Keep behavior working after every small move.
- Move one boundary at a time: domain first, then application, then infrastructure, then interfaces.
- Do not mix UI code with backend logic.
- Do not let FastAPI request models become domain models.
- Do not let Playwright or requests leak into matcher/domain code.
- Add or update tests before large file moves.
- Preserve the existing CLI and API commands during refactors.
