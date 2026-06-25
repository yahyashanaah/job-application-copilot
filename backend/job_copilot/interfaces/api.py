from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.job_copilot.infrastructure.storage.application_store import (
    DEFAULT_APPLICATIONS_PATH,
    VALID_STATUSES,
    ApplicationNotFoundError,
    delete_application,
    list_applications,
    update_application_status,
)
from backend.job_copilot.application.discover import (
    DEFAULT_MIN_SCORE,
    DEFAULT_RAW_LIMIT,
    DEFAULT_SAVE_LIMIT,
    DEFAULT_TOP_LIMIT,
    DEFAULT_PROFILE_PATH,
    DEFAULT_POSTED_WITHIN_DAYS,
    discover_jobs,
)
from backend.job_copilot.infrastructure.sources.discovery_sources import DEFAULT_SOURCES, SUPPORTED_SOURCES
from backend.job_copilot.domain.models import CandidateProfile

import json


app = FastAPI(title="Job Application Copilot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class StatusUpdate(BaseModel):
    status: str


class DiscoveryRequest(BaseModel):
    query: str
    location: str = "Dubai"
    sources: list[str] = list(DEFAULT_SOURCES)
    raw_limit: int = DEFAULT_RAW_LIMIT
    min_score: int = DEFAULT_MIN_SCORE
    save_limit: int = DEFAULT_SAVE_LIMIT
    top: int = DEFAULT_TOP_LIMIT
    posted_within_days: int | None = DEFAULT_POSTED_WITHIN_DAYS


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/applications")
def get_applications(status: str | None = Query(default=None)) -> list[dict[str, Any]]:
    if status is not None and status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {status}")
    applications = list_applications(_applications_path(), status=status)
    return sorted(applications, key=_score_for_sort, reverse=True)


@app.patch("/applications/{application_id}/status")
def patch_application_status(
    application_id: str,
    payload: StatusUpdate,
) -> dict[str, Any]:
    if payload.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {payload.status}")
    try:
        application, _previous_status = update_application_status(
            _applications_path(),
            application_id,
            payload.status,
        )
    except ApplicationNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return application


@app.delete("/applications/{application_id}")
def delete_saved_application(application_id: str) -> dict[str, Any]:
    try:
        removed = delete_application(_applications_path(), application_id)
    except ApplicationNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return {"deleted": True, "application": removed}


@app.post("/discover")
def post_discover(payload: DiscoveryRequest) -> dict[str, Any]:
    if not payload.query.strip():
        raise HTTPException(status_code=400, detail="Query is required.")
    allowed_sources = set(SUPPORTED_SOURCES)
    invalid_sources = [source for source in payload.sources if source not in allowed_sources]
    if invalid_sources:
        raise HTTPException(status_code=400, detail=f"Invalid sources: {', '.join(invalid_sources)}")
    allowed_date_filters = {1, 3, 7, 14, 30, None}
    if payload.posted_within_days not in allowed_date_filters:
        raise HTTPException(status_code=400, detail="posted_within_days must be one of 1, 3, 7, 14, 30, or null.")

    profile = CandidateProfile.from_dict(json.loads(_profile_path().read_text(encoding="utf-8")))
    run = discover_jobs(
        query=payload.query,
        location=payload.location,
        sources=payload.sources,
        profile=profile,
        applications_path=_applications_path(),
        raw_limit=payload.raw_limit,
        min_score=payload.min_score,
        save_limit=payload.save_limit,
        posted_within_days=payload.posted_within_days,
    )
    return run.to_dict(top_limit=payload.top)


def _applications_path() -> Path:
    configured_path = os.environ.get("JOB_COPILOT_APPLICATIONS_PATH")
    if configured_path:
        return Path(configured_path)
    return DEFAULT_APPLICATIONS_PATH


def _profile_path() -> Path:
    configured_path = os.environ.get("JOB_COPILOT_PROFILE_PATH")
    if configured_path:
        return Path(configured_path)
    return DEFAULT_PROFILE_PATH


def _score_for_sort(application: dict[str, Any]) -> int:
    match = dict(application.get("match", {}))
    score = match.get("score", 0)
    if isinstance(score, int):
        return score
    return 0
