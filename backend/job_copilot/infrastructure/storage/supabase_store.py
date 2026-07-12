from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any

import requests

from backend.job_copilot.config import load_env_files
from backend.job_copilot.domain.models import MatchResult
from backend.job_copilot.infrastructure.storage.profile_store import (
    EMPTY_PROFILE,
    split_public_and_private_profile,
)


class SupabaseStoreError(RuntimeError):
    pass


class SupabaseRecordNotFoundError(SupabaseStoreError):
    pass


class SupabaseStore:
    def __init__(self, *, user_id: str, access_token: str) -> None:
        load_env_files()
        self.user_id = user_id
        self.access_token = access_token
        self.base_url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
        self.publishable_key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "").strip()
        if not self.base_url or not self.publishable_key:
            raise SupabaseStoreError("Supabase URL or publishable key is not configured.")
        if not access_token:
            raise SupabaseStoreError("A signed-in Supabase session is required.")

    def get_active_profile(self) -> dict[str, Any] | None:
        rows = self._request(
            "GET",
            "candidate_profiles",
            params={
                "user_id": f"eq.{self.user_id}",
                "is_active": "eq.true",
                "order": "updated_at.desc",
                "limit": "1",
            },
        )
        if not rows:
            return None
        row = rows[0]
        contacts = self._request(
            "GET",
            "private_contacts",
            params={"candidate_profile_id": f"eq.{row['id']}", "limit": "1"},
        )
        resumes = self._request(
            "GET",
            "resumes",
            params={
                "candidate_profile_id": f"eq.{row['id']}",
                "order": "created_at.desc",
                "limit": "1",
            },
        )
        return {
            "id": row["id"],
            "profile": self._profile_from_row(row),
            "private_contact": self._contact_from_row(contacts[0]) if contacts else {},
            "source_filename": resumes[0].get("original_filename") if resumes else None,
            "updated_at": row.get("updated_at"),
        }

    def save_profile(
        self,
        *,
        profile: dict[str, Any],
        private_contact: dict[str, Any] | None = None,
        source_filename: str | None = None,
        warnings: list[str] | None = None,
    ) -> dict[str, Any]:
        public_profile, extracted_private = split_public_and_private_profile(profile)
        merged_contact = {**extracted_private, **(private_contact or {})}
        existing = self.get_active_profile()
        payload = self._profile_payload(public_profile)

        if existing:
            rows = self._request(
                "PATCH",
                "candidate_profiles",
                params={"id": f"eq.{existing['id']}", "user_id": f"eq.{self.user_id}"},
                json=payload,
                prefer="return=representation",
            )
            profile_row = rows[0]
        else:
            rows = self._request(
                "POST",
                "candidate_profiles",
                json={"user_id": self.user_id, **payload, "is_active": True},
                prefer="return=representation",
            )
            profile_row = rows[0]

        profile_id = profile_row["id"]
        contact_rows = self._request(
            "GET",
            "private_contacts",
            params={"candidate_profile_id": f"eq.{profile_id}", "limit": "1"},
        )
        contact_payload = {
            "email": merged_contact.get("email"),
            "phone": merged_contact.get("phone"),
            "linkedin": merged_contact.get("linkedin"),
            "address": merged_contact.get("address"),
            "website": merged_contact.get("website"),
            "github": merged_contact.get("github"),
            "raw_contact": merged_contact,
        }
        if contact_rows:
            self._request(
                "PATCH",
                "private_contacts",
                params={"id": f"eq.{contact_rows[0]['id']}", "user_id": f"eq.{self.user_id}"},
                json=contact_payload,
            )
        else:
            self._request(
                "POST",
                "private_contacts",
                json={
                    "user_id": self.user_id,
                    "candidate_profile_id": profile_id,
                    **contact_payload,
                },
            )

        if source_filename:
            self._request(
                "POST",
                "resumes",
                json={
                    "user_id": self.user_id,
                    "candidate_profile_id": profile_id,
                    "original_filename": source_filename,
                    "file_type": source_filename.rsplit(".", 1)[-1].lower() if "." in source_filename else "",
                    "extraction_status": "needs_review" if warnings else "structured",
                    "warnings": warnings or [],
                },
            )

        return {
            "id": profile_id,
            "profile": public_profile,
            "private_contact": merged_contact,
            "source_filename": source_filename or (existing or {}).get("source_filename"),
            "updated_at": profile_row.get("updated_at"),
        }

    def patch_profile(self, patch: dict[str, Any]) -> dict[str, Any]:
        existing = self.get_active_profile()
        current_profile = dict(existing["profile"]) if existing else dict(EMPTY_PROFILE)
        public_patch, private_patch = split_public_and_private_profile(patch)
        current_profile.update(public_patch)
        current_contact = dict((existing or {}).get("private_contact", {}))
        current_contact.update(private_patch)
        return self.save_profile(
            profile=current_profile,
            private_contact=current_contact,
            source_filename=None,
        )

    def list_applications(self, status: str | None = None) -> list[dict[str, Any]]:
        params = {
            "user_id": f"eq.{self.user_id}",
            "select": "*,match_results(*)",
            "order": "created_at.desc",
        }
        if status:
            params["status"] = f"eq.{status}"
        rows = self._request("GET", "saved_jobs", params=params)
        applications = [self._application_from_row(row) for row in rows]
        return sorted(applications, key=lambda item: int(item["match"].get("score", 0)), reverse=True)

    def add_application(
        self,
        *,
        job_metadata: dict[str, Any],
        result: MatchResult,
        status: str,
    ) -> dict[str, Any]:
        link = str(job_metadata.get("link") or "").strip()
        if link:
            duplicates = self._request(
                "GET",
                "saved_jobs",
                params={
                    "user_id": f"eq.{self.user_id}",
                    "link": f"eq.{link}",
                    "select": "*,match_results(*)",
                    "limit": "1",
                },
            )
            if duplicates:
                return self._application_from_row(duplicates[0])

        job_payload = {
            "user_id": self.user_id,
            "title": job_metadata.get("title") or "Untitled job",
            "company": job_metadata.get("company"),
            "location": job_metadata.get("location"),
            "platform": job_metadata.get("platform") or "Other",
            "link": link or None,
            "source_url": job_metadata.get("source_url"),
            "description": job_metadata.get("description"),
            "posted_at": job_metadata.get("posted_at"),
            "posted_age": job_metadata.get("posted_age"),
            "salary": job_metadata.get("salary"),
            "status": status,
            "metadata": job_metadata,
        }
        saved_rows = self._request(
            "POST", "saved_jobs", json=job_payload, prefer="return=representation"
        )
        saved_job = saved_rows[0]
        result_payload = result.to_dict()
        self._request(
            "POST",
            "match_results",
            json={
                "user_id": self.user_id,
                "saved_job_id": saved_job["id"],
                "score": result.score,
                "recommendation": "apply" if result.should_apply else "skip",
                "matched_role": result.matched_roles[0] if result.matched_roles else None,
                "matched_roles": result.matched_roles,
                "matched_skills": result.matched_skills,
                "missing_skills": result.missing_skills,
                "matched_skill_groups": result.matched_skill_groups,
                "location_fit": ", ".join(result.matched_locations),
                "reason": result.reason,
                "score_breakdown": result_payload,
            },
        )
        saved_job["match_results"] = [{
            "score": result.score,
            "recommendation": "apply" if result.should_apply else "skip",
            "matched_role": result.matched_roles[0] if result.matched_roles else None,
            **result_payload,
        }]
        return self._application_from_row(saved_job)

    def update_application_status(self, application_id: str, status: str) -> dict[str, Any]:
        existing = self._get_application_row(application_id)
        rows = self._request(
            "PATCH",
            "saved_jobs",
            params={"id": f"eq.{application_id}", "user_id": f"eq.{self.user_id}"},
            json={"status": status},
            prefer="return=representation",
        )
        if not rows:
            raise SupabaseRecordNotFoundError(f"Application not found: {application_id}")
        self._request(
            "POST",
            "application_events",
            json={
                "user_id": self.user_id,
                "saved_job_id": application_id,
                "event_type": "status_changed",
                "from_status": existing.get("status"),
                "to_status": status,
            },
        )
        return self._application_from_row(self._get_application_row(application_id))

    def delete_application(self, application_id: str) -> dict[str, Any]:
        existing = self._application_from_row(self._get_application_row(application_id))
        self._request(
            "DELETE",
            "saved_jobs",
            params={"id": f"eq.{application_id}", "user_id": f"eq.{self.user_id}"},
        )
        return existing

    def _get_application_row(self, application_id: str) -> dict[str, Any]:
        rows = self._request(
            "GET",
            "saved_jobs",
            params={
                "id": f"eq.{application_id}",
                "user_id": f"eq.{self.user_id}",
                "select": "*,match_results(*)",
                "limit": "1",
            },
        )
        if not rows:
            raise SupabaseRecordNotFoundError(f"Application not found: {application_id}")
        return rows[0]

    def _request(
        self,
        method: str,
        table: str,
        *,
        params: dict[str, str] | None = None,
        json: dict[str, Any] | None = None,
        prefer: str | None = None,
    ) -> Any:
        headers = {
            "apikey": self.publishable_key,
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        response = requests.request(
            method,
            f"{self.base_url}/rest/v1/{table}",
            headers=headers,
            params=params,
            json=json,
            timeout=20,
        )
        if response.status_code >= 400:
            detail = response.text[:500]
            raise SupabaseStoreError(f"Supabase {table} request failed ({response.status_code}): {detail}")
        if not response.content:
            return []
        return response.json()

    def _profile_payload(self, profile: dict[str, Any]) -> dict[str, Any]:
        return {
            "full_name": profile.get("name"),
            "headline": (profile.get("target_roles") or [None])[0],
            "summary": profile.get("summary"),
            "years_experience": profile.get("years_experience") or 0,
            "target_roles": profile.get("target_roles") or [],
            "locations": profile.get("locations") or [],
            "skills": profile.get("skills") or [],
            "skill_groups": profile.get("skill_groups") or {},
            "education": profile.get("education") or [],
            "experience": profile.get("experience") or [],
            "projects": profile.get("projects") or [],
            "certifications": profile.get("certifications") or [],
            "languages": profile.get("languages") or [],
            "raw_profile": profile,
        }

    @staticmethod
    def _profile_from_row(row: dict[str, Any]) -> dict[str, Any]:
        raw = dict(row.get("raw_profile") or {})
        return {
            **EMPTY_PROFILE,
            **raw,
            "name": raw.get("name") or row.get("full_name") or "",
            "summary": raw.get("summary") or row.get("summary") or "",
            "target_roles": raw.get("target_roles") or row.get("target_roles") or [],
            "locations": raw.get("locations") or row.get("locations") or [],
            "years_experience": raw.get("years_experience") or row.get("years_experience") or 0,
            "skills": raw.get("skills") or row.get("skills") or [],
            "skill_groups": raw.get("skill_groups") or row.get("skill_groups") or {},
        }

    @staticmethod
    def _contact_from_row(row: dict[str, Any]) -> dict[str, Any]:
        return {
            **dict(row.get("raw_contact") or {}),
            "email": row.get("email"),
            "phone": row.get("phone"),
            "linkedin": row.get("linkedin"),
            "address": row.get("address"),
            "website": row.get("website"),
            "github": row.get("github"),
        }

    @staticmethod
    def _application_from_row(row: dict[str, Any]) -> dict[str, Any]:
        matches = row.get("match_results") or []
        match = dict(matches[0]) if matches else {}
        breakdown = dict(match.get("score_breakdown") or {})
        match = {**breakdown, **match}
        metadata = dict(row.get("metadata") or {})
        job = {
            **metadata,
            "title": row.get("title"),
            "company": row.get("company"),
            "location": row.get("location"),
            "platform": row.get("platform"),
            "link": row.get("link"),
            "source_url": row.get("source_url"),
            "description": row.get("description"),
            "posted_at": row.get("posted_at"),
            "posted_age": row.get("posted_age"),
            "salary": row.get("salary"),
        }
        return {
            "id": row.get("id"),
            "saved_at": row.get("created_at") or datetime.now(timezone.utc).isoformat(),
            "updated_at": row.get("updated_at"),
            "status": row.get("status"),
            "job": job,
            "match": match,
        }
