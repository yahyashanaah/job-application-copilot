# Job Application Copilot

Phase 1 builds the profile engine and job matcher.

The goal is not full auto-apply. The professional workflow is:

1. Store your profile.
2. Compare jobs against your experience.
3. Generate a structured match report.
4. Let you review before any application is prepared or submitted.

## Current Features

- JSON profile memory
- Real job description input from text files
- Match score out of 100
- Matched skills
- Matched skill groups
- Missing important skills
- Location fit
- Experience fit
- Apply / skip recommendation
- Human-readable CLI report
- Optional JSON CLI output
- FastAPI application tracker API
- Next.js jobs review dashboard
- Local SQLite application database
- Resume upload profile engine using OpenAI structured extraction

## Quick Start

```powershell
cd work/job-application-copilot
python -m backend.job_copilot.cli --profile data/profile.yahya.json --job data/jobs/example-job.txt
```

Structured JSON output:

```powershell
python -m backend.job_copilot.cli --profile data/profile.yahya.json --job data/jobs/example-job.txt --json
```

Save a job into your application shortlist:

```powershell
python -m backend.job_copilot.cli --profile data/profile.yahya.json --job data/jobs/example-job.txt --save
```

Saved jobs now live in a local SQLite database:

```text
data/applications.db
```

The old `data/applications.json` file is kept only as a legacy migration/backup file. Status values are:

- `shortlisted`: strong match
- `needs_review`: possible match, read carefully
- `applied`: you already applied
- `skipped`: not a good fit

List saved applications:

```powershell
python -m backend.job_copilot.applications list
python -m backend.job_copilot.applications list --status shortlisted
python -m backend.job_copilot.applications list --status needs_review
python -m backend.job_copilot.applications list --status applied
python -m backend.job_copilot.applications list --status skipped
```

Update a saved application status:

```powershell
python -m backend.job_copilot.applications update APP-0001 --status applied
python -m backend.job_copilot.applications update APP-0001 --status skipped
```

## Profile Upload

The dashboard can upload a resume and update the active matching profile.

Supported files:

```text
.pdf, .docx, .doc, .png, .jpg, .jpeg
```

Backend endpoints:

```text
GET /profile
PATCH /profile
POST /profile/resume
```

Resume processing flow:

```text
Upload resume
  -> extract text from PDF/DOCX/OCR image
  -> structure profile with OpenAI
  -> save public profile in SQLite
  -> save private contact data separately
  -> delete uploaded file
```

Create/update this local file before using AI structuring:

```text
backend/.env
```

OpenAI example:

```env
LLM_PROVIDER=openai
LLM_API_KEY=your-openai-api-key
DEEPSEEK_API_KEY=
LLM_BASE_URL=
LLM_RESUME_MODEL=gpt-5.5
```

DeepSeek alternative:

```env
LLM_PROVIDER=deepseek
DEEPSEEK_API_KEY=your-deepseek-api-key
LLM_API_KEY=
LLM_BASE_URL=https://api.deepseek.com
LLM_RESUME_MODEL=deepseek-chat
```

If `LLM_API_KEY` is missing, the app saves a basic fallback profile from extracted text and shows a warning.

Image resumes use OCR first. OCR needs two things:

```powershell
pip install -r backend/requirements.txt
```

And a local Tesseract OCR engine installed on Windows. If Tesseract is not on `PATH`, set this in `backend/.env`:

```env
TESSERACT_CMD=C:\Program Files\Tesseract-OCR\tesseract.exe
```

Collect top jobs from pasted/exported job files:

```powershell
python -m backend.job_copilot.collect --query "AI Engineer Dubai"
```

Discover real public jobs from Arab/Gulf-focused sources:

```powershell
python -m backend.job_copilot.discover --query "AI Engineer" --location "Dubai"
```

Default discovery sources are NaukriGulf, Bayt, GulfTalent, Tanqeeb, Wuzzuf, Forasna, Akhtaboot, and Indeed UAE. LinkedIn scraping is disabled for now because public access is unreliable.

Discovery uses public pages only. Some sources may block public access and return warnings. The app still saves matches from sources that respond successfully. Company-board fallback sources are also supported for Greenhouse, Lever, and Ashby when company slugs are configured through environment variables.

Collector defaults:

- scans up to `50` raw jobs from `data/job_sources`
- saves only jobs scoring `60+`
- saves max `10` jobs
- prints the top `5` matches
- never marks jobs as `applied`

Start the API from the project root:

```powershell
uvicorn backend.job_copilot.api:app --reload --port 8000
```

Or from inside the backend folder:

```powershell
cd backend
uvicorn main:app --reload
```

Start the web dashboard:

```powershell
cd frontend
npm run dev
```

Open:

```text
http://localhost:3000
```

Run tests:

```powershell
python -m unittest discover -s tests
```

## Project Shape

```text
backend/job_copilot/
  domain/
    models.py
    matcher.py
  application/
    discover.py
    collect.py
  infrastructure/
    storage/application_store.py
    sources/discovery_sources.py
    browser/browser_discovery.py
  interfaces/
    api.py
    cli.py
    applications.py
  api.py
  cli.py
  discover.py
frontend/
  index.html
  app/
    page.tsx
    globals.css
data/
  profile.yahya.json
  profile.sample.json
  job.sample.txt
  job_sources/
    linkedin-agentic-ai-engineer.txt
    indeed-backend-ai-engineer.txt
    company-careers-rag-engineer.txt
  jobs/
    example-job.txt
  applications.db
  applications.json
  private/
    contact.yahya.json
tests/
  test_matcher.py
```

## Next Phases

Phase 2: Save matched jobs into an application shortlist.

Phase 3: Add job search sources and extraction.

Phase 4: Add LLM-based application writer.

Phase 5: Add human review UI.

Phase 6: Add Playwright form filling that stops before final submit.
