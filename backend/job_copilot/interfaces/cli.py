from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Iterable

from backend.job_copilot.infrastructure.storage.application_store import (
    DEFAULT_APPLICATIONS_PATH,
    VALID_STATUSES,
    add_application,
)
from backend.job_copilot.domain.matcher import match_job
from backend.job_copilot.domain.models import CandidateProfile, MatchResult


def main() -> None:
    parser = argparse.ArgumentParser(description="Score a job against a candidate profile.")
    parser.add_argument("--profile", required=True, help="Path to candidate profile JSON.")
    parser.add_argument("--job", required=True, help="Path to job description text file.")
    parser.add_argument("--json", action="store_true", help="Print the full structured JSON result.")
    parser.add_argument("--save", action="store_true", help="Save this job match into the local applications database.")
    parser.add_argument(
        "--applications",
        default=str(DEFAULT_APPLICATIONS_PATH),
        help="Path to applications SQLite DB or legacy JSON file.",
    )
    parser.add_argument(
        "--status",
        choices=VALID_STATUSES,
        help="Override the saved status.",
    )
    args = parser.parse_args()

    job_path = Path(args.job)
    profile_data = json.loads(Path(args.profile).read_text(encoding="utf-8"))
    job_description = job_path.read_text(encoding="utf-8")
    profile = CandidateProfile.from_dict(profile_data)
    result = match_job(profile, job_description)
    job_metadata = _extract_job_metadata(job_description, job_path)
    saved_status = args.status or _recommended_status(result)

    if args.save:
        add_application(
            applications_path=Path(args.applications),
            job_metadata=job_metadata,
            result=result,
            status=saved_status,
        )

    if args.json:
        payload = result.to_dict()
        payload["job"] = job_metadata
        payload["status"] = saved_status
        print(json.dumps(payload, indent=2))
    else:
        print(_format_human_report(result, saved_status, args.save))


def _format_human_report(result: MatchResult, status: str, saved: bool) -> str:
    decision = "APPLY" if result.should_apply else "SKIP"
    lines = [
        f"Decision: {decision}",
        f"Status: {status}",
        f"Score: {result.score}/100",
        f"Role fit: {_format_list(result.matched_roles)}",
        f"Location fit: {_format_list(result.matched_locations)}",
        f"Matched skill groups: {_format_list(result.matched_skill_groups.keys())}",
        f"Missing skills: {_format_list(result.missing_skills)}",
        f"Experience fit: {'yes' if result.experience_fit else 'no'}",
        f"Reason: {result.reason}",
    ]
    if saved:
        lines.append(f"Saved to: {DEFAULT_APPLICATIONS_PATH}")
    return "\n".join(lines)


def _format_list(values: Iterable[str]) -> str:
    items = list(values)
    if not items:
        return "None"
    return ", ".join(items)


def _recommended_status(result: MatchResult) -> str:
    if not result.should_apply:
        return "skipped"
    if result.score >= 85:
        return "shortlisted"
    return "needs_review"


def _extract_job_metadata(job_description: str, job_path: Path) -> dict[str, str]:
    fields = {"title": job_path.stem, "company": "", "location": "", "link": ""}
    for line in job_description.splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        normalized_key = key.strip().lower()
        if normalized_key in fields:
            fields[normalized_key] = value.strip()
    fields["source_file"] = str(job_path)
    return fields


if __name__ == "__main__":
    main()
