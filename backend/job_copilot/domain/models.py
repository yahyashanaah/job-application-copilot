from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class CandidateProfile:
    name: str
    target_roles: list[str]
    locations: list[str]
    years_experience: int
    skills: list[str]
    summary: str = ""
    skill_groups: dict[str, list[str]] | None = None
    salary_expected: str | None = None
    notice_period: str | None = None
    visa_status: str | None = None
    education: list[dict[str, Any]] | None = None
    experience: list[dict[str, Any]] | None = None
    projects: list[dict[str, Any]] | None = None
    certifications: list[str] | None = None
    languages: list[str] | None = None

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "CandidateProfile":
        skill_groups = {
            str(group): list(skills)
            for group, skills in dict(data.get("skill_groups", {})).items()
        }
        flat_skills = list(data.get("skills", []))
        if not flat_skills and skill_groups:
            flat_skills = _flatten_unique(skill_groups.values())

        return cls(
            name=str(data.get("name", "")),
            target_roles=list(data.get("target_roles", [])),
            locations=list(data.get("locations", [])),
            years_experience=int(data.get("years_experience", 0)),
            skills=flat_skills,
            summary=str(data.get("summary", "")),
            skill_groups=skill_groups,
            salary_expected=data.get("salary_expected"),
            notice_period=data.get("notice_period"),
            visa_status=data.get("visa_status"),
            education=list(data.get("education", [])),
            experience=list(data.get("experience", [])),
            projects=list(data.get("projects", [])),
            certifications=list(data.get("certifications", [])),
            languages=list(data.get("languages", [])),
        )

    def grouped_skills(self) -> dict[str, list[str]]:
        if self.skill_groups:
            return self.skill_groups
        return {"Skills": self.skills}

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "name": self.name,
            "summary": self.summary,
            "target_roles": self.target_roles,
            "locations": self.locations,
            "years_experience": self.years_experience,
            "skills": self.skills,
            "skill_groups": self.grouped_skills(),
            "salary_expected": self.salary_expected,
            "notice_period": self.notice_period,
            "visa_status": self.visa_status,
            "education": self.education or [],
            "experience": self.experience or [],
            "projects": self.projects or [],
            "certifications": self.certifications or [],
            "languages": self.languages or [],
        }
        return payload


@dataclass(frozen=True)
class MatchResult:
    score: int
    should_apply: bool
    matched_skills: list[str]
    matched_skill_groups: dict[str, list[str]]
    missing_skills: list[str]
    matched_roles: list[str]
    matched_locations: list[str]
    experience_required: int | None
    experience_fit: bool
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "score": self.score,
            "should_apply": self.should_apply,
            "matched_skills": self.matched_skills,
            "matched_skill_groups": self.matched_skill_groups,
            "missing_skills": self.missing_skills,
            "matched_roles": self.matched_roles,
            "matched_locations": self.matched_locations,
            "experience_required": self.experience_required,
            "experience_fit": self.experience_fit,
            "reason": self.reason,
        }


def _flatten_unique(groups: Any) -> list[str]:
    seen: set[str] = set()
    flattened: list[str] = []
    for group in groups:
        for skill in group:
            normalized = str(skill).strip().lower()
            if normalized and normalized not in seen:
                seen.add(normalized)
                flattened.append(str(skill))
    return flattened
