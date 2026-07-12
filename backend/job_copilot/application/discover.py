from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from backend.job_copilot.paths import FIXTURES_DIR
from backend.job_copilot.infrastructure.storage.application_store import DEFAULT_APPLICATIONS_PATH, add_application, format_application_row
from backend.job_copilot.infrastructure.sources.discovery_sources import DEFAULT_SOURCES, DiscoveredJob, SourceResult, fetch_source_jobs
from backend.job_copilot.domain.matcher import match_job
from backend.job_copilot.domain.models import CandidateProfile, MatchResult


DEFAULT_PROFILE_PATH = FIXTURES_DIR / "profiles" / "candidate.profile.json"
DEFAULT_RAW_LIMIT = 50
DEFAULT_MIN_SCORE = 60
DEFAULT_SAVE_LIMIT = 10
DEFAULT_TOP_LIMIT = 5
DEFAULT_POSTED_WITHIN_DAYS = 7
SHORTLIST_SCORE = 85


@dataclass(frozen=True)
class DiscoveryMatch:
    job: DiscoveredJob
    result: MatchResult
    status: str
    application: dict[str, Any]


@dataclass(frozen=True)
class DiscoveryRun:
    matches: list[DiscoveryMatch]
    warnings: list[dict[str, str]]

    def to_dict(self, top_limit: int = DEFAULT_TOP_LIMIT) -> dict[str, Any]:
        return {
            "matches": [match.application for match in self.matches[:top_limit]],
            "warnings": self.warnings,
        }


def main() -> None:
    parser = argparse.ArgumentParser(description="Discover real jobs from public job platforms.")
    parser.add_argument("--query", required=True, help="Role query, for example 'AI Engineer'.")
    parser.add_argument("--location", default="Dubai", help="Location, for example Dubai or UAE.")
    parser.add_argument("--sources", default=",".join(DEFAULT_SOURCES), help="Comma-separated sources.")
    parser.add_argument("--profile", default=str(DEFAULT_PROFILE_PATH), help="Path to profile JSON.")
    parser.add_argument("--applications", default=str(DEFAULT_APPLICATIONS_PATH), help="Path to applications SQLite DB or legacy JSON file.")
    parser.add_argument("--raw-limit", type=int, default=DEFAULT_RAW_LIMIT)
    parser.add_argument("--min-score", type=int, default=DEFAULT_MIN_SCORE)
    parser.add_argument("--save-limit", type=int, default=DEFAULT_SAVE_LIMIT)
    parser.add_argument("--top", type=int, default=DEFAULT_TOP_LIMIT)
    parser.add_argument(
        "--posted-within",
        type=int,
        choices=[1, 3, 7, 14, 30],
        default=DEFAULT_POSTED_WITHIN_DAYS,
        help="Only keep jobs posted within this many days. Omit with --any-time.",
    )
    parser.add_argument("--any-time", action="store_true", help="Disable posted-date filtering.")
    args = parser.parse_args()
    posted_within_days = None if args.any_time else args.posted_within

    run = discover_jobs(
        query=args.query,
        location=args.location,
        sources=_parse_sources(args.sources),
        profile=CandidateProfile.from_dict(json.loads(Path(args.profile).read_text(encoding="utf-8"))),
        applications_path=Path(args.applications),
        raw_limit=args.raw_limit,
        min_score=args.min_score,
        save_limit=args.save_limit,
        posted_within_days=posted_within_days,
    )
    print(_format_discovery_report(run, top_limit=args.top))


def discover_jobs(
    query: str,
    location: str,
    sources: list[str],
    profile: CandidateProfile,
    applications_path: Path,
    raw_limit: int = DEFAULT_RAW_LIMIT,
    min_score: int = DEFAULT_MIN_SCORE,
    save_limit: int = DEFAULT_SAVE_LIMIT,
    posted_within_days: int | None = DEFAULT_POSTED_WITHIN_DAYS,
    application_writer: Callable[[dict[str, Any], MatchResult, str], dict[str, Any]] | None = None,
) -> DiscoveryRun:
    per_source_limit = max(1, raw_limit // max(len(sources), 1))
    source_results = _fetch_sources(sources, query, location, per_source_limit, posted_within_days)
    warnings = [result.warning for result in source_results if result.warning]
    candidates = _dedupe_discovered_jobs(_flatten_jobs(source_results))[:raw_limit]
    if posted_within_days is not None and any(job.posted_age_days is None for job in candidates):
        warnings.append(
            {
                "source": "Date filter",
                "message": "Some jobs had unknown posted dates and were kept for review.",
                "url": "",
            }
        )
    scored = _score_jobs(candidates, profile)
    saveable = [
        item for item in sorted(scored, key=lambda item: item.result.score, reverse=True)
        if item.result.score >= min_score and item.status != "skipped"
    ][:save_limit]
    saved = [
        DiscoveryMatch(
            job=item.job,
            result=item.result,
            status=item.status,
            application=(
                application_writer(item.job.metadata(), item.result, item.status)
                if application_writer
                else add_application(
                    applications_path=applications_path,
                    job_metadata=item.job.metadata(),
                    result=item.result,
                    status=item.status,
                )
            ),
        )
        for item in saveable
    ]
    return DiscoveryRun(matches=saved, warnings=[warning for warning in warnings if warning])


def _score_jobs(jobs: list[DiscoveredJob], profile: CandidateProfile) -> list[DiscoveryMatch]:
    matches: list[DiscoveryMatch] = []
    for job in jobs:
        result = match_job(profile, job.description)
        status = _status_for_result(result)
        if status == "applied":
            status = "needs_review"
        matches.append(
            DiscoveryMatch(
                job=job,
                result=result,
                status=status,
                application={},
            )
        )
    return matches


def _fetch_sources(
    sources: list[str],
    query: str,
    location: str,
    limit: int,
    posted_within_days: int | None,
) -> list[SourceResult]:
    if not sources:
        return []
    results_by_source: dict[str, SourceResult] = {}
    with ThreadPoolExecutor(max_workers=min(len(sources), 3)) as executor:
        futures = {
            executor.submit(
                fetch_source_jobs,
                source=source,
                query=query,
                location=location,
                limit=limit,
                posted_within_days=posted_within_days,
            ): source
            for source in sources
        }
        for future in as_completed(futures):
            source = futures[future]
            try:
                results_by_source[source] = future.result()
            except Exception as error:
                results_by_source[source] = SourceResult(
                    source=source,
                    source_url="",
                    jobs=[],
                    warning={
                        "source": source,
                        "message": f"{source} discovery failed: {error}",
                        "url": "",
                    },
                )
    return [results_by_source[source] for source in sources if source in results_by_source]


def _status_for_result(result: MatchResult) -> str:
    if not result.should_apply:
        return "skipped"
    if result.score >= SHORTLIST_SCORE:
        return "shortlisted"
    if result.score >= DEFAULT_MIN_SCORE:
        return "needs_review"
    return "skipped"


def _flatten_jobs(source_results: list[SourceResult]) -> list[DiscoveredJob]:
    jobs: list[DiscoveredJob] = []
    for result in source_results:
        jobs.extend(result.jobs)
    return jobs


def _dedupe_discovered_jobs(jobs: list[DiscoveredJob]) -> list[DiscoveredJob]:
    seen: set[str] = set()
    unique_jobs: list[DiscoveredJob] = []
    for job in jobs:
        link = job.link.strip().lower().rstrip("/")
        if not link or link in seen:
            continue
        seen.add(link)
        unique_jobs.append(job)
    return unique_jobs


def _parse_sources(value: str) -> list[str]:
    return [source.strip().lower() for source in value.split(",") if source.strip()]


def _format_discovery_report(run: DiscoveryRun, top_limit: int) -> str:
    lines: list[str] = []
    if run.warnings:
        lines.append("Source warnings:")
        lines.extend(
            f"- {warning.get('source', 'Source')}: {warning.get('message', '')} {warning.get('url', '')}".strip()
            for warning in run.warnings
        )
    if not run.matches:
        lines.append("No real jobs matched the discovery thresholds.")
        return "\n".join(lines)
    lines.append("Top discovered jobs:")
    for index, match in enumerate(run.matches[:top_limit], start=1):
        lines.append(f"{index}. {format_application_row(match.application)}")
    return "\n".join(lines)


if __name__ == "__main__":
    main()
