from __future__ import annotations

import re

from backend.job_copilot.domain.models import CandidateProfile, MatchResult


IMPORTANT_SKILLS = [
    "Python",
    "FastAPI",
    "ASP.NET Core",
    ".NET",
    "C#",
    "RAG",
    "Agentic AI",
    "LangChain",
    "LangGraph",
    "OpenAI APIs",
    "pgvector",
    "Hybrid Search",
    "Semantic Search",
    "Embeddings",
    "Reranking",
    "PostgreSQL",
    "Next.js",
    "Docker",
    "Vector Databases",
    "LLM",
    "AI Agents",
    "Playwright",
    "Supabase",
]

AI_FOCUS_SKILLS = {
    "RAG",
    "Agentic AI",
    "AI Agents",
    "Multi-Agent Systems",
    "LangChain",
    "LangGraph",
    "OpenAI APIs",
    "pgvector",
    "Hybrid Search",
    "Semantic Search",
    "Embeddings",
    "Reranking",
    "LLM Evaluation",
    "Langfuse",
    "Fine-tuning",
    "HuggingFace",
    "MCP",
}

TERM_ALIASES = {
    "AI Engineer": ["AI Engineer", "Artificial Intelligence Engineer", "Artificial Intelligence Developer", "AI Developer"],
    "Agentic AI": ["AI agents", "agentic workflows", "multi-agent systems", "agentic AI"],
    "OpenAI APIs": ["OpenAI", "OpenAI API", "OpenAI APIs"],
    "RAG": ["RAG", "Retrieval-Augmented Generation", "retrieval augmented generation"],
    "Vector Databases": ["vector database", "vector databases", "vector DB", "vector search"],
    "pgvector": ["pgvector", "PG Vector"],
    "Hybrid Search": ["hybrid search"],
    "Semantic Search": ["semantic search"],
    "Embeddings": ["embedding", "embeddings", "OpenAI embeddings"],
    "Reranking": ["rerank", "reranking", "reranker"],
    "LLM": ["LLM", "LLMs", "large language model", "large language models"],
    "AI Agents": ["AI agents", "agentic workflows", "multi-agent systems", "agent workflows"],
    "ASP.NET Core": ["ASP.NET Core", "ASP NET Core", "dotnet core"],
    ".NET": [".NET", "dotnet"],
    "C#": ["C#", "C sharp"],
    "OpenAI": ["OpenAI", "OpenAI API", "OpenAI APIs"],
    "Backend AI Engineer": ["Backend AI Engineer", "AI Backend Engineer", "backend engineer with AI", "backend AI"],
    "Agentic AI Engineer": ["Agentic AI Engineer", "AI Agent Engineer", "agentic AI", "AI agents"],
    "RAG Engineer": ["RAG Engineer", "RAG", "Retrieval-Augmented Generation"],
    "Remote UAE": ["Remote UAE", "remote in UAE", "UAE remote", "remote"],
}


def match_job(profile: CandidateProfile, job_description: str) -> MatchResult:
    normalized_job = _normalize(job_description)

    matched_skills = _matched_terms(profile.skills, normalized_job)
    matched_skill_groups = _matched_skill_groups(profile, normalized_job)
    role_matches = _matched_terms(profile.target_roles, normalized_job)
    location_matches = _matched_terms(profile.locations, normalized_job)
    required_experience = _extract_required_experience(job_description)
    experience_fit = (
        required_experience is None or profile.years_experience >= required_experience
    )

    job_important_skills = [
        skill for skill in IMPORTANT_SKILLS if _term_in_text(skill, normalized_job)
    ]
    missing_skills = [
        skill
        for skill in job_important_skills
        if not _profile_has_skill(profile.skills, skill)
    ]

    score = _score(
        matched_skills=matched_skills,
        total_profile_skills=len(profile.skills),
        job_important_skills=job_important_skills,
        role_matches=role_matches,
        location_matches=location_matches,
        experience_fit=experience_fit,
        missing_skills=missing_skills,
    )
    ai_focus_fit = _has_ai_focus_match(matched_skills)
    if not role_matches and not ai_focus_fit:
        score = min(score, 65)
    should_apply = score >= 60 and experience_fit and (bool(role_matches) or ai_focus_fit)
    reason = _build_reason(score, should_apply, matched_skills, role_matches, location_matches, experience_fit)

    return MatchResult(
        score=score,
        should_apply=should_apply,
        matched_skills=matched_skills,
        matched_skill_groups=matched_skill_groups,
        missing_skills=missing_skills,
        matched_roles=role_matches,
        matched_locations=location_matches,
        experience_required=required_experience,
        experience_fit=experience_fit,
        reason=reason,
    )


def _score(
    matched_skills: list[str],
    total_profile_skills: int,
    job_important_skills: list[str],
    role_matches: list[str],
    location_matches: list[str],
    experience_fit: bool,
    missing_skills: list[str],
) -> int:
    skill_denominator = len(job_important_skills) or total_profile_skills
    skill_ratio = len(matched_skills) / max(skill_denominator, 1)
    skill_score = min(skill_ratio, 1) * 55
    role_score = 20 if role_matches else 0
    location_score = 15 if location_matches else 0
    experience_score = 10 if experience_fit else 0
    missing_penalty = min(len(missing_skills) * 4, 16)
    return max(0, min(100, round(skill_score + role_score + location_score + experience_score - missing_penalty)))


def _matched_terms(terms: list[str], normalized_text: str) -> list[str]:
    return [term for term in terms if _term_in_text(term, normalized_text)]


def _matched_skill_groups(profile: CandidateProfile, normalized_text: str) -> dict[str, list[str]]:
    matches: dict[str, list[str]] = {}
    for group, skills in profile.grouped_skills().items():
        group_matches = _matched_terms(skills, normalized_text)
        if group_matches:
            matches[group] = group_matches
    return matches


def _profile_has_skill(profile_skills: list[str], required_skill: str) -> bool:
    return any(_terms_overlap(profile_skill, required_skill) for profile_skill in profile_skills)


def _has_ai_focus_match(matched_skills: list[str]) -> bool:
    return any(_terms_overlap(skill, focus_skill) for skill in matched_skills for focus_skill in AI_FOCUS_SKILLS)


def _terms_overlap(profile_skill: str, required_skill: str) -> bool:
    required_aliases = {_normalize(alias) for alias in _aliases_for(required_skill)}
    profile_aliases = {_normalize(alias) for alias in _aliases_for(profile_skill)}
    return bool(required_aliases & profile_aliases)


def _term_in_text(term: str, normalized_text: str) -> bool:
    return any(_normalized_phrase_in_text(alias, normalized_text) for alias in _aliases_for(term))


def _aliases_for(term: str) -> list[str]:
    aliases = TERM_ALIASES.get(term, [])
    return [term, *aliases]


def _normalized_phrase_in_text(term: str, normalized_text: str) -> bool:
    normalized_term = _normalize(term)
    pattern = rf"(?<![a-z0-9]){re.escape(normalized_term)}(?![a-z0-9])"
    return bool(re.search(pattern, normalized_text))


def _extract_required_experience(text: str) -> int | None:
    patterns = [
        r"(\d+)\+?\s*(?:years|yrs)\s+(?:of\s+)?experience",
        r"experience\s+of\s+(\d+)\+?\s*(?:years|yrs)",
        r"(\d+)\s*-\s*\d+\s*(?:years|yrs)",
    ]
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            return int(match.group(1))
    return None


def _build_reason(
    score: int,
    should_apply: bool,
    matched_skills: list[str],
    role_matches: list[str],
    location_matches: list[str],
    experience_fit: bool,
) -> str:
    decision = "Apply" if should_apply else "Skip for now"
    parts = [
        f"{decision}: score is {score}/100.",
        f"Matched {len(matched_skills)} skills.",
    ]
    if role_matches:
        parts.append(f"Role fit: {', '.join(role_matches)}.")
    if location_matches:
        parts.append(f"Location fit: {', '.join(location_matches)}.")
    if not experience_fit:
        parts.append("Experience requirement appears higher than the profile.")
    return " ".join(parts)


def _normalize(value: str) -> str:
    lowered = value.lower()
    normalized_symbols = (
        lowered.replace(".", " ")
        .replace("/", " ")
        .replace("-", " ")
        .replace("#", " sharp")
        .replace("+", " plus")
    )
    return re.sub(r"\s+", " ", normalized_symbols).strip()
