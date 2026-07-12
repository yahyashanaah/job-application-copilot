from __future__ import annotations

import argparse
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from backend.job_copilot.paths import FIXTURES_DIR
from backend.job_copilot.infrastructure.storage.application_store import (
    DEFAULT_APPLICATIONS_PATH,
    add_application,
    format_application_row,
)
from backend.job_copilot.domain.matcher import match_job
from backend.job_copilot.domain.models import CandidateProfile, MatchResult


DEFAULT_PROFILE_PATH = FIXTURES_DIR / "profiles" / "candidate.profile.json"
DEFAULT_SOURCE_DIR = FIXTURES_DIR / "job_sources"
DEFAULT_RAW_LIMIT = 50
DEFAULT_MIN_SCORE = 60
DEFAULT_SAVE_LIMIT = 10
DEFAULT_TOP_LIMIT = 5
SHORTLIST_SCORE = 85


@dataclass(frozen=True)
class CandidateJob:
    metadata: dict[str, str]
    description: str
    source_file: Path


@dataclass(frozen=True)
class CollectedJob:
    job: CandidateJob
    result: MatchResult
    status: str
    application: dict[str, Any] | None = None


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect, score, and save top matching jobs.")
    parser.add_argument("--query", required=True, help="Search query, for example 'AI Engineer Dubai'.")
    parser.add_argument("--profile", default=str(DEFAULT_PROFILE_PATH), help="Path to profile JSON.")
    parser.add_argument("--source-dir", default=str(DEFAULT_SOURCE_DIR), help="Folder of pasted/exported job text files.")
    parser.add_argument("--applications", default=str(DEFAULT_APPLICATIONS_PATH), help="Path to applications SQLite DB or legacy JSON file.")
    parser.add_argument("--raw-limit", type=int, default=DEFAULT_RAW_LIMIT, help="Maximum raw jobs to scan.")
    parser.add_argument("--min-score", type=int, default=DEFAULT_MIN_SCORE, help="Minimum score to save.")
    parser.add_argument("--save-limit", type=int, default=DEFAULT_SAVE_LIMIT, help="Maximum jobs to save.")
    parser.add_argument("--top", type=int, default=DEFAULT_TOP_LIMIT, help="Number of top rows to print.")
    args = parser.parse_args()

    profile = CandidateProfile.from_dict(json.loads(Path(args.profile).read_text(encoding="utf-8")))
    collected = collect_jobs(
        profile=profile,
        query=args.query,
        source_dir=Path(args.source_dir),
        raw_limit=args.raw_limit,
        min_score=args.min_score,
        save_limit=args.save_limit,
        applications_path=Path(args.applications),
    )
    print(_format_collect_report(collected, top_limit=args.top))


def collect_jobs(
    profile: CandidateProfile,
    query: str,
    source_dir: Path,
    raw_limit: int,
    min_score: int,
    save_limit: int,
    applications_path: Path,
) -> list[CollectedJob]:
    candidates = _load_candidate_jobs(source_dir, raw_limit=raw_limit)
    query_matches = [job for job in candidates if _matches_query(job, query)]
    scored: list[CollectedJob] = []
    for job in query_matches:
        result = match_job(profile, job.description)
        scored.append(
            CollectedJob(
                job=job,
                result=result,
                status=_status_for_result(result),
            )
        )
    ranked = sorted(scored, key=lambda item: item.result.score, reverse=True)
    unique_ranked = _dedupe_by_link(ranked)
    saveable = [
        job
        for job in unique_ranked
        if job.result.score >= min_score and job.status != "skipped"
    ][:save_limit]

    saved: list[CollectedJob] = []
    for collected in saveable:
        if collected.status != "skipped":
            application = add_application(
                applications_path=applications_path,
                job_metadata=collected.job.metadata,
                result=collected.result,
                status=collected.status,
            )
            saved.append(
                CollectedJob(
                    job=collected.job,
                    result=collected.result,
                    status=str(application.get("status", collected.status)),
                    application=application,
                )
            )

    return saved


def _load_candidate_jobs(source_dir: Path, raw_limit: int) -> list[CandidateJob]:
    jobs: list[CandidateJob] = []
    for path in sorted(source_dir.glob("*.txt"))[:raw_limit]:
        description = path.read_text(encoding="utf-8")
        metadata = _extract_job_metadata(description, path)
        jobs.append(CandidateJob(metadata=metadata, description=description, source_file=path))
    return jobs


def _dedupe_by_link(jobs: list[CollectedJob]) -> list[CollectedJob]:
    seen_links: set[str] = set()
    unique_jobs: list[CollectedJob] = []
    for job in jobs:
        link = job.job.metadata.get("link", "").strip().lower().rstrip("/")
        if link and link in seen_links:
            continue
        if link:
            seen_links.add(link)
        unique_jobs.append(job)
    return unique_jobs


def _extract_job_metadata(description: str, source_file: Path) -> dict[str, str]:
    fields = {
        "title": source_file.stem,
        "company": "",
        "location": "",
        "link": "",
        "platform": "Other",
        "source_file": str(source_file),
    }
    for line in description.splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        normalized_key = key.strip().lower()
        if normalized_key in fields:
            fields[normalized_key] = value.strip()
    return fields


def _matches_query(job: CandidateJob, query: str) -> bool:
    terms = _query_terms(query)
    if not terms:
        return True
    searchable = _normalize(" ".join([job.description, *job.metadata.values()]))
    return any(term in searchable for term in terms)


def _query_terms(query: str) -> list[str]:
    stopwords = {"a", "an", "and", "in", "of", "or", "the", "to", "uae"}
    return [
        term
        for term in re.findall(r"[a-z0-9]+", query.lower())
        if len(term) > 1 and term not in stopwords
    ]


def _status_for_result(result: MatchResult) -> str:
    if not result.should_apply:
        return "skipped"
    if result.score >= SHORTLIST_SCORE:
        return "shortlisted"
    if result.score >= DEFAULT_MIN_SCORE:
        return "needs_review"
    return "skipped"


def _format_collect_report(collected: list[CollectedJob], top_limit: int) -> str:
    if not collected:
        return "No jobs matched the collector thresholds."

    lines = ["Top matches:"]
    for index, item in enumerate(collected[:top_limit], start=1):
        row = item.application or {
            "id": "new",
            "status": item.status,
            "job": item.job.metadata,
            "match": item.result.to_dict(),
        }
        lines.append(f"{index}. {format_application_row(row)}")
    return "\n".join(lines)


def _normalize(value: str) -> str:
    return re.sub(r"\s+", " ", value.lower()).strip()


if __name__ == "__main__":
    main()
