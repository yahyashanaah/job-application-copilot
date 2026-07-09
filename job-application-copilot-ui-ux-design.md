# Job Application Copilot UI/UX Design Concept

## Product Positioning

Job Application Copilot is a serious AI productivity dashboard for job search review, not an auto-apply tool. The product should feel like a calm operating console for a candidate: upload a resume, maintain a structured profile, discover relevant Gulf and Arab-region jobs, score them, and decide what to do next.

The design goal is speed with trust. A user should be able to review 5 to 10 high-quality jobs in one sitting, understand why each job is recommended, and confidently mark the next manual action.

## Information Architecture

### Primary Navigation

Use a persistent left sidebar on desktop and laptop.

Navigation items:

- Profile
- Find Jobs
- Review Queue
- Top Matches
- Settings

Recommended default route: Review Queue

The user should land on the working dashboard, not a marketing page. The first screen should show profile readiness, discovery controls, review queue status, and the currently selected job detail.

### App Structure

```
App Shell
├── Sidebar Navigation
├── Top Utility Bar
│   ├── Profile readiness
│   ├── Last sync / extraction status
│   └── Account/settings shortcut
└── Main Workspace
    ├── Profile
    ├── Find Jobs
    ├── Review Queue
    ├── Top Matches
    └── Settings
```

### Core Workflow

1. Upload resume or update profile.
2. Confirm extracted candidate profile.
3. Search jobs by role, location, date, and source.
4. Review warnings or source errors.
5. Inspect scored jobs in the review queue.
6. Open job details.
7. Manually shortlist, mark needs review, mark applied, skip, remove, or open the original job post.

No auto-apply action should exist anywhere in the interface.

## Main Dashboard Layout

### Desktop Layout

Use a three-zone application layout:

```
┌──────────────┬──────────────────────────────────────────────┐
│ Sidebar      │ Top Utility Bar                              │
│              ├───────────────────────┬──────────────────────┤
│              │ Review Queue / Search │ Job Detail Panel     │
│              │                       │                      │
└──────────────┴───────────────────────┴──────────────────────┘
```

Recommended dimensions:

- Sidebar: 240px wide
- Main list region: flexible, minimum 560px
- Detail panel: 420px to 520px
- Page max density: optimized for 5 to 10 jobs visible or quickly scannable

### Dashboard Header

The top header should be compact and operational.

Content:

- Page title: Review Queue
- Short context text: "8 jobs ready for review"
- Profile readiness indicator: "Profile 92% complete"
- Last run timestamp: "Last discovery: 18 min ago"
- Primary next action button: Find Jobs

Avoid hero copy. The header should feel like a command surface.

### Main Work Area

The Review Queue should be the central working view:

- Left/main column: table-card hybrid job list
- Right column: sticky job detail panel
- Top of list: filter chips, sort control, compact summary metrics

Summary metrics:

- Top matches
- Needs review
- Shortlisted
- Applied
- Source warnings

## Screen Concepts

## 1. Candidate Profile

### Purpose

The Profile screen controls the quality of job matching. The design should make the profile feel editable, inspectable, and trustworthy.

### Layout

Use a two-column layout.

Left column:

- Resume upload panel
- Extraction status
- Active resume file
- Last extracted timestamp
- Re-run extraction button

Right column:

- Active profile summary
- Editable profile fields
- Skills
- Target roles
- Experience
- Location preferences

### Resume Upload Panel

Supported formats:

- PDF
- DOCX
- Image

Upload states:

- Empty
- Dragging file over drop zone
- Uploading
- Extracting
- Extraction complete
- Extraction needs review
- Extraction failed

Recommended copy:

- Empty: "Upload a resume to build your candidate profile."
- Extracting: "Extracting skills, roles, experience, and location preferences."
- Needs review: "Some fields need confirmation before matching jobs."
- Failed: "Resume extraction failed. Try another file or edit your profile manually."

### Profile Summary

Show a concise active profile panel:

- Current title or target role
- Years of experience
- Top skills
- Preferred locations
- Work preferences
- Profile completeness score

### Editable Fields

Use inline editable sections with clear save/cancel states.

Sections:

- Personal summary
- Target roles
- Core skills
- Tools and technologies
- Experience level
- Industries
- Location preferences
- Languages
- Visa or work authorization notes, if relevant

Do not bury edits in a modal unless the field is complex.

## 2. Job Discovery

### Purpose

The Find Jobs screen is a controlled job collection tool. It should expose enough filters to target results while making source reliability visible.

### Search Controls

Use a compact form band at the top.

Fields:

- Role/query input
- Location input
- Date filter segmented select
- Multi-select source picker
- Find Jobs button

Date filter options:

- Last 24 hours
- 3 days
- 7 days
- 14 days
- 30 days
- Any time

Job sources:

- NaukriGulf
- Bayt
- GulfTalent
- Tanqeeb
- Wuzzuf
- Forasna
- Akhtaboot
- Indeed UAE
- Company Boards
- Greenhouse
- Lever
- Ashby

### Source Selection Design

Use grouped checkbox rows or source pills with status indicators.

Source states:

- Available
- Limited
- Blocked
- No results
- Requires manual review

Example source row:

```
[x] Bayt              Available
[x] GulfTalent        Limited results
[ ] NaukriGulf        Blocking automated access
```

### Warning Banners

Use warning banners directly below the search controls.

Warning types:

- Blocked source
- No results
- Rate limited
- Partial results
- Manual-only source

Example:

"GulfTalent returned partial results. Some listings may require opening the source site manually."

Keep warnings factual and restrained. Do not make the system sound broken if a platform blocks scraping.

### Search Results Feedback

During discovery:

- Show progress by source.
- Keep the user on the page.
- Allow canceling the run.
- Show collected jobs as they arrive if possible.

Completion state:

- "12 jobs found, 7 scored, 5 recommended for review."

## 3. Review Queue

### Purpose

This is the main workbench. It should help the user compare jobs quickly, choose one, understand the recommendation, and set status.

### Job List Layout

Use a table-card hybrid: each row has table alignment for scanning, but enough visual grouping to feel modern.

Columns:

- Job title and company
- Location
- Platform
- Posted date
- Match score
- Status
- Row actions

Recommended row height:

- Comfortable: 76px
- Dense: 60px

Each row should include:

- Job title as primary text
- Company as secondary text
- Location
- Platform badge
- Posted date
- Circular or bar score indicator
- Status badge
- Remove action

### Score Indicators

Use clear score ranges:

- 85-100: Strong match
- 70-84: Good match
- 50-69: Possible match
- Below 50: Weak match

Visual treatment:

- Strong: green accent
- Good: teal/blue accent
- Possible: amber accent
- Weak: muted gray

Avoid making low scores look like errors. They are matching signals, not failures.

### Status Badges

Statuses:

- Shortlisted
- Needs Review
- Applied
- Skipped

Badge treatments:

- Shortlisted: green fill/tint
- Needs Review: amber tint
- Applied: blue tint
- Skipped: gray tint

Status should be editable via a compact dropdown in each row and full action buttons in the detail panel.

### Filters

Top queue controls:

- Search within results
- Status filter
- Source filter
- Score filter
- Sort by score/date/company

Recommended default sort: match score descending, then newest posted date.

### Empty Queue State

When no jobs are collected:

Title:

"No jobs in your review queue yet"

Body:

"Run a focused search using your profile to collect scored roles from selected sources."

Primary action:

"Find Jobs"

Secondary action:

"Review Profile"

## 4. Job Detail Panel

### Purpose

The detail panel explains the recommendation and holds the next action.

### Layout

Panel sections:

1. Job header
2. Match score
3. Recommendation reason
4. Matched skills
5. Missing skills
6. Matched role
7. Actions

### Job Header

Content:

- Job title
- Company
- Platform badge
- Location
- Posted date
- Link/open source action

Keep the original job link visible but secondary. The primary workflow is reviewing inside the app, then opening manually.

### Match Summary

Use a large but restrained score block:

```
Match score
86%
Strong match
```

Add two to three short evidence lines:

- "Matches your target role: AI Engineer"
- "7 of 9 core skills found"
- "Location fits UAE preference"

### Recommendation Reason

Use plain, explainable AI copy:

"Recommended because the role aligns with your AI engineering target, includes Python and LLM application work, and is located in Dubai."

Avoid vague claims like "AI thinks this is a good job."

### Matched Skills

Use compact skill chips:

- Python
- LangChain
- FastAPI
- Azure OpenAI
- Vector search

### Missing Skills

Use neutral chips:

- Kubernetes
- Arabic fluency
- 5+ years enterprise sales engineering

Do not make missing skills feel punitive.

### Action Buttons

Primary action should adapt by current status.

Actions:

- Shortlist
- Needs Review
- Mark Applied
- Skip
- Remove
- Open Job Post

Button hierarchy:

- Primary: Shortlist or next recommended action
- Secondary: Needs Review, Mark Applied
- Tertiary/destructive: Skip, Remove
- External: Open Job Post

Never include Auto Apply.

## Component Design

### Sidebar

Use a quiet dark or light neutral sidebar. Recommended light SaaS version:

- Background: off-white
- Active item: white with left accent bar
- Icons: simple line icons
- Text: high-contrast neutral

Sidebar content:

- Product name: Job Copilot
- Navigation items
- Profile readiness mini indicator
- Settings at bottom

### Top Utility Bar

Content:

- Current page title
- Job count or status
- Profile completeness
- Last updated timestamp
- Primary action

Keep it 56px to 72px tall.

### Forms

Inputs should be compact and mature:

- 40px height
- 6px to 8px radius
- Clear labels
- Placeholder text only as examples
- Validation under the field

### Buttons

Button hierarchy:

- Primary: solid deep teal or blue
- Secondary: outlined neutral
- Ghost: icon or text-only for low-risk actions
- Destructive: red text or subtle red outline

Primary button labels should be action-specific:

- Find Jobs
- Save Profile
- Re-run Extraction
- Shortlist
- Open Job Post

### Badges

Use small rounded badges, not oversized pills.

Types:

- Platform badge
- Status badge
- Source health badge
- Skill chip
- Score label

### Warning Banners

Use left accent border, icon, title, and short body.

Types:

- Warning: amber
- Error: red
- Info: blue
- Success: green

Example:

"NaukriGulf blocked automated collection. You can still open results manually from the source."

### Empty States

Empty states should be useful, not decorative.

Use:

- Small icon
- Clear title
- One sentence explanation
- Primary action
- Optional secondary action

Avoid large illustrations or marketing-style hero empty states.

## Interaction States

### Resume Upload

States:

- Empty: upload drop zone visible
- Drag over: border accent and instruction text
- Uploading: progress bar
- Extracting: spinner with step text
- Complete: success banner and extracted fields highlighted
- Needs review: amber banner and field-level markers
- Failed: error message with retry and manual edit options

### Job Search

States:

- Ready
- Searching
- Source in progress
- Source blocked
- Source no results
- Complete
- Partial complete
- Failed

During searching, the Find Jobs button becomes "Searching..." with a cancel option nearby.

### Review Queue

States:

- Loading rows
- Empty
- Populated
- Filtered empty
- Row selected
- Row hover
- Status updated
- Remove confirmation

Removal should use a lightweight confirmation popover:

"Remove this job from the queue?"

Actions:

- Remove
- Cancel

### Job Detail Panel

States:

- No job selected
- Job selected
- Status updating
- Removed
- External link opened

No selected job state:

"Select a job to inspect its match reasons and next actions."

### Manual Application Guardrail

When user clicks Open Job Post:

- Open the source job post in a new tab.
- Optionally show a subtle note:

"Applications are completed manually on the source site."

Do not interrupt with a modal unless required by product policy.

## Color Palette

Recommended palette: calm neutral SaaS with Gulf/tech accents.

### Neutrals

- App background: `#F6F8FA`
- Surface: `#FFFFFF`
- Elevated surface: `#FFFFFF`
- Border: `#D9E1E8`
- Divider: `#E7ECF1`
- Primary text: `#17212B`
- Secondary text: `#5E6B78`
- Muted text: `#8A97A5`

### Brand and Accent

- Primary: `#0F766E`
- Primary hover: `#115E59`
- Primary soft: `#DDF7F3`
- Secondary accent: `#2563EB`
- Secondary soft: `#DBEAFE`

### Semantic

- Success: `#15803D`
- Success soft: `#DCFCE7`
- Warning: `#B45309`
- Warning soft: `#FEF3C7`
- Danger: `#B91C1C`
- Danger soft: `#FEE2E2`
- Info: `#1D4ED8`
- Info soft: `#DBEAFE`

### Score Colors

- Strong match: `#15803D`
- Good match: `#0F766E`
- Possible match: `#B45309`
- Weak match: `#64748B`

Avoid large gradients. If a gradient is used at all, keep it very subtle in tiny accents only.

## Typography

Recommended font stack:

```css
font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
```

Alternative:

- IBM Plex Sans for a more technical/productivity feel
- Source Sans 3 for a clean enterprise feel

Type scale:

- Page title: 24px / 32px, 600
- Section title: 18px / 26px, 600
- Card title: 15px / 22px, 600
- Body: 14px / 20px, 400
- Secondary: 13px / 18px, 400
- Label: 12px / 16px, 500
- Badge: 12px / 16px, 500

Use zero letter spacing. Keep text compact and legible.

## Responsive Behavior

### Desktop, 1280px and Up

- Full sidebar visible
- Review queue and detail panel side by side
- Filters inline
- 5 to 10 jobs visible/scannable

### Laptop, 1024px to 1279px

- Sidebar can shrink to 72px icon rail
- Detail panel remains visible but narrower
- Search filters wrap into two rows
- Job list hides lower-priority columns if needed

Priority columns:

1. Job title/company
2. Match score
3. Status
4. Location
5. Platform
6. Posted date

### Tablet, 768px to 1023px

- Sidebar becomes top nav or collapsible drawer
- Job detail panel opens as a slide-over
- Queue remains the default surface
- Filters collapse behind a filter button

### Mobile, Below 768px

- Bottom navigation or hamburger nav
- Job cards replace table rows
- Detail panel becomes full-screen detail view
- Primary actions become sticky at bottom
- Source picker becomes a full-screen selection sheet

Mobile is secondary, but the workflow should remain complete.

## Implementation-Oriented Layout Tokens

Recommended spacing:

- Page gutter: 24px desktop, 16px mobile
- Section gap: 24px
- Card padding: 16px to 20px
- Row padding: 14px to 16px
- Control height: 40px
- Compact button height: 36px
- Radius: 6px to 8px

Recommended shadows:

- Use borders first.
- Use very subtle shadow only for panels, popovers, and dropdowns.

Example:

```css
box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
```

## Suggested First Dashboard Composition

Default page: Review Queue

Top bar:

- "Review Queue"
- "8 jobs ready"
- "Profile 92% complete"
- "Find Jobs" button

Main row:

- Left: Review queue list
- Right: Selected job detail panel

Above list:

- Search within results
- Status filter
- Source filter
- Sort by score

Rows:

- AI Engineer, Bayt, Dubai, 2 days ago, 91%, Needs Review
- LLM Engineer, Company Board, Abu Dhabi, Today, 88%, Shortlisted
- Agentic AI Developer, Lever, Remote UAE, 4 days ago, 84%, Needs Review

Right panel:

- Selected job header
- 91% score
- Matched skills
- Missing skills
- Why recommended
- Shortlist / Needs Review / Mark Applied / Skip / Remove / Open Job Post

## Portfolio-Ready Polish Details

Small touches that make the app look senior and credible:

- Use source reliability indicators beside job platforms.
- Show "why recommended" in plain language.
- Keep source warnings visible but not alarming.
- Use status badges consistently across row and detail views.
- Make manual application explicit through the Open Job Post action.
- Let the queue update immediately after a status change.
- Use skeleton loaders for queue rows and profile fields.
- Include profile completeness because it connects resume quality to match quality.
- Add a "Top Matches" view that filters to score 85+ and hides skipped/applied by default.
- Use keyboard-friendly interactions: arrow through jobs, enter to open detail, escape to close mobile slide-over.

## Suggested Component Inventory

Build these reusable components:

- AppShell
- SidebarNav
- TopBar
- ResumeUploadCard
- ExtractionStatus
- ProfileSummaryCard
- EditableProfileSection
- SourceMultiSelect
- SourceWarningBanner
- DiscoveryProgress
- QueueToolbar
- JobQueueRow
- JobStatusBadge
- MatchScoreIndicator
- PlatformBadge
- JobDetailPanel
- SkillChipList
- EmptyState
- ConfirmRemovePopover
- FilterDrawer

## Design Principle Summary

The UI should feel like a precise review console for a high-agency candidate. It should prioritize trust, speed, and human approval. The best visual direction is restrained SaaS: crisp typography, neutral surfaces, meaningful color, dense scan-friendly layouts, and clear next actions.

