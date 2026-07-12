from __future__ import annotations

import os
import shutil
import tempfile
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.job_copilot.infrastructure.storage.application_store import (
    DEFAULT_APPLICATIONS_PATH,
    VALID_STATUSES,
    ApplicationNotFoundError,
    add_application,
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
from backend.job_copilot.application.profile_ingestion import (
    structure_resume_with_openai,
)
from backend.job_copilot.infrastructure.resume.resume_extractor import (
    SUPPORTED_RESUME_EXTENSIONS,
    UnsupportedResumeTypeError,
    extract_resume_text,
)
from backend.job_copilot.infrastructure.sources.discovery_sources import DEFAULT_SOURCES, SUPPORTED_SOURCES
from backend.job_copilot.infrastructure.storage.profile_store import (
    EMPTY_PROFILE,
    get_active_profile,
    patch_active_profile,
    save_active_profile,
)
from backend.job_copilot.infrastructure.storage.supabase_store import (
    SupabaseRecordNotFoundError,
    SupabaseStore,
    SupabaseStoreError,
)
from backend.job_copilot.domain.models import CandidateProfile
from backend.job_copilot.interfaces.auth import AuthenticatedUser, current_user

import json


app = FastAPI(title="Job Application Copilot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(SupabaseStoreError)
async def supabase_store_error_handler(_request: Any, error: SupabaseStoreError) -> Any:
    from fastapi.responses import JSONResponse

    return JSONResponse(status_code=502, content={"detail": str(error)})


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


class ProfilePatch(BaseModel):
    profile: dict[str, Any]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/profile")
def get_profile(_user: AuthenticatedUser = Depends(current_user)) -> dict[str, Any]:
    record = _store(_user).get_active_profile()
    if record:
        return _profile_response(record)
    return {
        "profile": EMPTY_PROFILE,
        "source_filename": None,
        "updated_at": None,
        "profile_required": True,
    }


@app.patch("/profile")
def patch_profile(payload: ProfilePatch, _user: AuthenticatedUser = Depends(current_user)) -> dict[str, Any]:
    record = _store(_user).patch_profile(payload.profile)
    return _profile_response(record)


@app.post("/profile/resume")
def upload_resume_profile(
    file: UploadFile = File(...),
    _user: AuthenticatedUser = Depends(current_user),
) -> dict[str, Any]:
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in SUPPORTED_RESUME_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported resume type. Supported: {', '.join(sorted(SUPPORTED_RESUME_EXTENSIONS))}",
        )

    temp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_path = Path(temp_file.name)
            shutil.copyfileobj(file.file, temp_file)

        extracted = extract_resume_text(temp_path)
        structured = structure_resume_with_openai(extracted)
        record = _store(_user).save_profile(
            profile=dict(structured.get("profile", {})),
            private_contact=dict(structured.get("private_contact", {})),
            source_filename=file.filename or "resume",
            warnings=list(structured.get("warnings", [])),
        )
        response = _profile_response(record)
        response["warnings"] = structured.get("warnings", [])
        return response
    except UnsupportedResumeTypeError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    finally:
        file.file.close()
        if temp_path and temp_path.exists():
            temp_path.unlink()


@app.get("/applications")
def get_applications(
    status: str | None = Query(default=None),
    _user: AuthenticatedUser = Depends(current_user),
) -> list[dict[str, Any]]:
    if status is not None and status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {status}")
    return _store(_user).list_applications(status=status)


@app.patch("/applications/{application_id}/status")
def patch_application_status(
    application_id: str,
    payload: StatusUpdate,
    _user: AuthenticatedUser = Depends(current_user),
) -> dict[str, Any]:
    if payload.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status: {payload.status}")
    try:
        application = _store(_user).update_application_status(application_id, payload.status)
    except (SupabaseRecordNotFoundError, ApplicationNotFoundError) as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return application


@app.delete("/applications/{application_id}")
def delete_saved_application(
    application_id: str,
    _user: AuthenticatedUser = Depends(current_user),
) -> dict[str, Any]:
    try:
        removed = _store(_user).delete_application(application_id)
    except (SupabaseRecordNotFoundError, ApplicationNotFoundError) as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return {"deleted": True, "application": removed}


@app.post("/discover")
def post_discover(
    payload: DiscoveryRequest,
    _user: AuthenticatedUser = Depends(current_user),
) -> dict[str, Any]:
    if not payload.query.strip():
        raise HTTPException(status_code=400, detail="Query is required.")
    allowed_sources = set(SUPPORTED_SOURCES)
    invalid_sources = [source for source in payload.sources if source not in allowed_sources]
    if invalid_sources:
        raise HTTPException(status_code=400, detail=f"Invalid sources: {', '.join(invalid_sources)}")
    allowed_date_filters = {1, 3, 7, 14, 30, None}
    if payload.posted_within_days not in allowed_date_filters:
        raise HTTPException(status_code=400, detail="posted_within_days must be one of 1, 3, 7, 14, 30, or null.")

    store = _store(_user)
    profile_record = store.get_active_profile()
    if not profile_record:
        raise HTTPException(status_code=400, detail="Upload or save a candidate profile before discovering jobs.")
    profile = CandidateProfile.from_dict(profile_record["profile"])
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
        application_writer=lambda job, result, status: store.add_application(
            job_metadata=job,
            result=result,
            status=status,
        ),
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


def _store(user: AuthenticatedUser) -> Any:
    test_path = os.environ.get("JOB_COPILOT_APPLICATIONS_PATH")
    if test_path:
        return _LocalTestStore(Path(test_path))
    try:
        return SupabaseStore(user_id=user.user_id, access_token=user.access_token)
    except SupabaseStoreError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


def _profile_response(record: dict[str, Any]) -> dict[str, Any]:
    return {
        "profile": record["profile"],
        "private_contact": record.get("private_contact", {}),
        "source_filename": record.get("source_filename"),
        "updated_at": record.get("updated_at"),
        "profile_required": False,
    }


class _LocalTestStore:
    """Compatibility adapter used only when tests explicitly provide a temporary path."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def get_active_profile(self) -> dict[str, Any] | None:
        return get_active_profile(self.path)

    def patch_profile(self, patch: dict[str, Any]) -> dict[str, Any]:
        return patch_active_profile(patch=patch, database_path=self.path)

    def save_profile(
        self,
        *,
        profile: dict[str, Any],
        private_contact: dict[str, Any] | None = None,
        source_filename: str | None = None,
        warnings: list[str] | None = None,
    ) -> dict[str, Any]:
        return save_active_profile(
            profile=profile,
            private_contact=private_contact,
            source_filename=source_filename,
            database_path=self.path,
        )

    def list_applications(self, status: str | None = None) -> list[dict[str, Any]]:
        return list_applications(self.path, status=status)

    def add_application(self, *, job_metadata: dict[str, Any], result: Any, status: str) -> dict[str, Any]:
        return add_application(self.path, job_metadata, result, status)

    def update_application_status(self, application_id: str, status: str) -> dict[str, Any]:
        application, _previous = update_application_status(self.path, application_id, status)
        return application

    def delete_application(self, application_id: str) -> dict[str, Any]:
        return delete_application(self.path, application_id)
