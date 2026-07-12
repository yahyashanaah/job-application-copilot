# Job Application Copilot Production PRD

## 1. Product Summary

Job Application Copilot is a human-in-the-loop job search assistant. It helps a candidate upload a resume, build a structured profile, discover relevant jobs, score matches, save useful roles, and manually decide what to do next.

The product must not auto-apply. It should prepare and organize the workflow, but the user stays in control.

## 2. Target Users

- Job seekers who want focused, high-quality job recommendations.
- Candidates applying in the Gulf / Arab-region market.
- Users from any profession, not only software or AI:
  - AI engineer
  - backend engineer
  - sales
  - mechanical engineer
  - designer
  - finance
  - operations
  - other roles

## 3. Core User Workflow

1. User signs up or logs in.
2. User uploads resume.
3. System extracts resume text.
4. LLM converts resume into a structured candidate profile.
5. User reviews and edits the profile.
6. User searches jobs by query, location, source, and posted date.
7. System collects/imports jobs.
8. System scores jobs against the active profile.
9. User reviews saved jobs.
10. User opens original job post manually.
11. User updates status in the tracker.

## 4. Product Principles

- Human approval is required.
- No auto-apply.
- No CAPTCHA bypassing.
- No private-page scraping.
- Private contact data must stay protected.
- Matching must be explainable.
- Quality over quantity.
- The UI should be simple, professional, and action-oriented.

## 5. Production Phases

## Phase 1: Authentication And User Accounts

### Goal

Each user must have their own profile, resume data, saved jobs, and application history.

### Requirements

- Add signup/login/logout.
- Add authenticated sessions.
- Protect all user data by user ID.
- Redirect unauthenticated users to login.
- Show active user in the UI.

### Recommended Stack

- Supabase Auth
- Supabase SSR/client integration for Next.js
- FastAPI JWT validation for backend requests

### Acceptance Criteria

- A user can create an account.
- A user can log in and log out.
- User A cannot see User B data.
- Backend rejects unauthenticated requests.

## Phase 2: Supabase Database Migration

### Goal

Replace local SQLite/JSON storage with Supabase PostgreSQL.

### Tables

- `candidate_profiles`
- `private_contacts`
- `resumes`
- `job_sources`
- `saved_jobs`
- `match_results`
- `application_events`
- `discovery_runs`

### Requirements

- Create migrations.
- Add Row Level Security.
- Store user-owned records by `user_id`.
- Keep local SQLite only for development fallback if needed.

### Acceptance Criteria

- Profile data is stored in Supabase.
- Saved jobs are stored in Supabase.
- Application statuses persist per user.
- RLS prevents cross-user access.

## Phase 3: Resume Upload And Profile Engine

### Goal

Make resume upload reliable and production-ready.

### Supported Files

- PDF
- DOCX
- PNG
- JPG
- JPEG

### Requirements

- Extract text from resumes.
- OCR image resumes.
- Use LLM to structure resume data.
- Save public profile separately from private contact data.
- Allow user to edit extracted profile fields.
- Delete uploaded files after extraction unless storage is enabled.

### Profile Fields

- name
- summary
- target roles
- locations
- years of experience
- skill groups
- education
- experience
- projects
- certifications
- languages
- private contact data

### Acceptance Criteria

- User uploads a resume.
- System extracts structured profile.
- User can edit and save profile.
- Matcher uses the active profile.
- Private contact data does not appear in matcher output.

## Phase 4: Saved Jobs And Application Tracker

### Goal

Turn saved jobs into a useful application workflow.

### Statuses

- saved
- needs_review
- shortlisted
- applied
- interview
- rejected
- archived

### Requirements

- Save jobs with source, link, title, company, location, score, and reason.
- Allow status updates.
- Allow removing/archiving jobs.
- Add event history for status changes.
- Keep `applied` manual only.

### Acceptance Criteria

- User can see saved jobs.
- User can open the original job post.
- User can mark status manually.
- User can remove/archive unwanted jobs.
- User can filter by status/source/date.

## Phase 5: Job Discovery And Import Flow

### Goal

Improve job collection without relying only on fragile scraping.

### Sources

- LinkedIn public pages where available
- Indeed UAE public pages where available
- NaukriGulf
- Bayt
- GulfTalent
- Tanqeeb
- Wuzzuf
- Forasna
- Akhtaboot
- Greenhouse company boards
- Lever company boards
- Ashby company boards

### Requirements

- Keep source warnings visible.
- Do not bypass CAPTCHA/security checks.
- Continue if one source fails.
- Add manual pasted-job import.
- Add company career-page import.
- Add posted-date filtering.

### Acceptance Criteria

- User can select multiple sources.
- System saves only useful matches.
- Failed/blocked sources show clear warnings.
- User can paste a job description manually.
- Duplicate jobs are not saved twice.

## Phase 6: Matching Engine Improvements

### Goal

Make job scoring more accurate, explainable, and useful across professions.

### Requirements

- Skill alias matching.
- Role taxonomy.
- Seniority detection.
- Location normalization.
- Salary filters.
- Visa/work authorization filters.
- Missing skills detection.
- Score breakdown.

### Matching Output

- score
- recommendation
- matched role
- matched skills
- missing skills
- seniority fit
- location fit
- reason

### Acceptance Criteria

- Strong matches score high.
- Poor matches score lower.
- Over-senior roles are flagged.
- The reason is understandable to a user.
- Matching works for non-AI professions too.

## Phase 7: Background Jobs

### Goal

Move long-running work out of request/response flow.

### Background Tasks

- resume extraction
- OCR
- LLM structuring
- job discovery
- job matching
- periodic refresh

### Recommended Options

- Supabase Edge Functions
- FastAPI worker
- Celery/RQ
- GitHub Actions/Cron for scheduled discovery

### Acceptance Criteria

- UI does not freeze during discovery.
- User can see progress.
- Failed jobs are logged.
- Results appear when background task completes.

## Phase 8: LLM Reliability And Cost Control

### Goal

Make AI behavior stable and production-safe.

### Requirements

- Provider configuration.
- Structured JSON schema validation.
- Retries.
- Fallback parsing.
- Cost tracking.
- Error logging.
- Model/version stored per run.

### Acceptance Criteria

- Invalid LLM output does not break the app.
- User sees clear fallback messages.
- Admin can inspect failed LLM runs.
- Costs can be estimated per user/run.

## Phase 9: Production UI/UX

### Goal

Make the product feel professional and easy to use.

### Pages

- Login/signup
- Onboarding
- Profile
- Find Jobs
- Saved Jobs
- Application Tracker
- Settings

### Requirements

- Clean sidebar navigation.
- Clear empty states.
- Clear source warnings.
- Good mobile/tablet behavior.
- No confusing duplicate sections.
- Consistent buttons and badges.
- Accessible controls.

### Acceptance Criteria

- A new user understands what to do first.
- Saved jobs are easy to scan.
- Details are available on demand.
- The UI works on desktop and laptop.

## Phase 10: Security And Privacy

### Goal

Protect user data and credentials.

### Requirements

- Store secrets only in environment variables.
- Protect Supabase keys.
- Enable Row Level Security.
- Separate private contact data.
- Add privacy policy.
- Add terms of use.
- Avoid illegal scraping or automation.

### Acceptance Criteria

- No secrets committed to Git.
- Private data is protected.
- Users cannot access other users' records.
- Product clearly says applications are manual.

## Phase 11: Testing

### Required Test Types

- API tests
- service tests
- parser tests
- matcher tests
- database/RLS tests
- resume extraction tests
- LLM structured-output tests
- end-to-end workflow tests
- RAG/LLM evaluation tests if RAG is added

### Acceptance Criteria

- Core backend tests run in CI.
- Frontend critical workflow is tested.
- Matching rules have regression tests.
- Database migrations are tested.

## Phase 12: Deployment And Monitoring

### Goal

Prepare real deployment.

### Requirements

- Production frontend hosting.
- Production backend hosting.
- Supabase project.
- Environment variable setup.
- Database migrations.
- Logging.
- Error monitoring.
- Health checks.

### Options

- Frontend: Vercel, Cloudflare Pages, Netlify
- Backend: Render, Railway, Fly.io, Azure, AWS
- Database: Supabase PostgreSQL
- Storage: Supabase Storage
- Monitoring: Sentry, Logtail, Supabase logs

### Acceptance Criteria

- App deploys from GitHub.
- Production environment is documented.
- `/health` endpoint works.
- Errors are visible in monitoring.

## Phase 13: Portfolio And Documentation

### Goal

Make the project presentable as an AI engineering portfolio project.

### Requirements

- Update README.
- Add architecture diagram.
- Add screenshots.
- Add demo workflow.
- Add clean architecture explanation.
- Add testing explanation.
- Add deployment instructions.

### Acceptance Criteria

- Recruiter/engineer can understand the project quickly.
- README explains the agentic workflow.
- Architecture docs explain frontend/backend/database/LLM roles.

## 6. Immediate Implementation Order

1. Supabase schema and migrations.
2. Supabase Auth.
3. Backend storage abstraction for Supabase.
4. Profile storage migration.
5. Saved jobs storage migration.
6. Application tracker statuses.
7. Manual job import.
8. Matching improvements.
9. Background job strategy.
10. Deployment setup.

## 7. Definition Of Done For Production MVP

- Users can sign up and log in.
- Users can upload a resume.
- Users can review/edit their profile.
- Users can find/import jobs.
- Jobs are matched against their active profile.
- Users can save, review, open, and update job statuses.
- Data is stored in Supabase.
- Private contact data is protected.
- No auto-apply exists.
- App is deployed with production environment variables.
- Basic monitoring and tests are in place.

