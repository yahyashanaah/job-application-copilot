import unittest
import json
from pathlib import Path

from backend.job_copilot.domain.matcher import match_job
from backend.job_copilot.domain.models import CandidateProfile


class MatcherTest(unittest.TestCase):
    def test_recommends_strong_ai_engineering_match(self):
        profile = CandidateProfile(
            name="Yahya",
            target_roles=["AI Engineer", "Agentic AI Engineer", "Backend AI Engineer"],
            locations=["Dubai", "Abu Dhabi", "Remote UAE"],
            years_experience=5,
            skills=["Python", "FastAPI", "RAG", "LangChain", "OpenAI", "PostgreSQL", "Docker"],
        )
        job = """
        AI Engineer - Dubai.
        Build RAG products using Python, FastAPI, OpenAI, LangChain, PostgreSQL, and Docker.
        Requires 3+ years of experience.
        """

        result = match_job(profile, job)

        self.assertTrue(result.should_apply)
        self.assertGreaterEqual(result.score, 70)
        self.assertIn("Python", result.matched_skills)
        self.assertIn("Dubai", result.matched_locations)
        self.assertTrue(result.experience_fit)

    def test_skips_when_experience_is_too_high(self):
        profile = CandidateProfile(
            name="Yahya",
            target_roles=["AI Engineer"],
            locations=["Dubai"],
            years_experience=5,
            skills=["Python", "FastAPI"],
        )
        job = "Principal AI Engineer in Dubai. Requires 8+ years of experience with Python and FastAPI."

        result = match_job(profile, job)

        self.assertFalse(result.should_apply)
        self.assertEqual(result.experience_required, 8)
        self.assertFalse(result.experience_fit)

    def test_recommends_candidate_for_rag_agentic_ai_job_in_uae(self):
        profile = _load_fixture_profile()
        job = """
        Agentic AI Engineer - Abu Dhabi, UAE.
        Build AI agents, multi-agent systems, and RAG workflows using Python, FastAPI,
        LangGraph, LangChain, OpenAI APIs, pgvector, hybrid search, semantic search,
        embeddings, reranking, PostgreSQL, Supabase, Docker, and Langfuse.
        Requires 4+ years of experience.
        """

        result = match_job(profile, job)

        self.assertTrue(result.should_apply)
        self.assertGreaterEqual(result.score, 85)
        self.assertIn("Agentic AI Engineer", result.matched_roles)
        self.assertIn("Abu Dhabi", result.matched_locations)
        self.assertIn("AI Engineering", result.matched_skill_groups)
        self.assertIn("Backend", result.matched_skill_groups)

    def test_pure_frontend_only_role_scores_lower(self):
        profile = _load_fixture_profile()
        job = """
        Frontend Developer - Dubai.
        Build landing pages and UI components using React, Next.js, TypeScript,
        Tailwind CSS, and design systems. No backend or AI responsibilities.
        Requires 3+ years of experience.
        """

        result = match_job(profile, job)

        self.assertFalse(result.should_apply)
        self.assertLess(result.score, 70)

    def test_candidate_skips_principal_role_requiring_too_much_experience(self):
        profile = _load_fixture_profile()
        job = """
        Principal AI Engineer - Dubai, UAE.
        Lead RAG, OpenAI, LangGraph, and FastAPI architecture.
        Requires 8+ years of experience.
        """

        result = match_job(profile, job)

        self.assertFalse(result.should_apply)
        self.assertEqual(result.experience_required, 8)
        self.assertFalse(result.experience_fit)

    def test_matcher_output_does_not_include_private_contact_fields(self):
        profile = _load_fixture_profile()
        job = "AI Engineer in Abu Dhabi using Python, FastAPI, RAG, OpenAI, and LangGraph."
        result_json = json.dumps(match_job(profile, job).to_dict())

        self.assertNotIn("yahya.shanaah@gmail.com", result_json)
        self.assertNotIn("+971 54 343 1993", result_json)
        self.assertNotIn("linkedin.com/in/yahya-shanaah", result_json)


def _load_fixture_profile() -> CandidateProfile:
    profile_path = Path(__file__).resolve().parent / "fixtures" / "profiles" / "candidate.profile.json"
    return CandidateProfile.from_dict(json.loads(profile_path.read_text(encoding="utf-8")))


if __name__ == "__main__":
    unittest.main()
