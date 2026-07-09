import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests

from backend.job_copilot.infrastructure.browser.browser_discovery import BrowserFetchResult
from backend.job_copilot.infrastructure.sources.discovery_sources import (
    DEFAULT_SOURCES,
    fetch_source_jobs,
    bayt_url,
    gulftalent_url,
    indeed_url,
    linkedin_url,
    parse_bayt_jobs,
    parse_indeed_jobs,
    parse_linkedin_jobs,
    parse_naukrigulf_jobs,
    SUPPORTED_SOURCES,
)


FIXTURES = Path(__file__).resolve().parent / "fixtures"


class DiscoverySourceParserTest(unittest.TestCase):
    def test_parses_linkedin_jobs(self):
        jobs = parse_linkedin_jobs(
            (FIXTURES / "linkedin_jobs.html").read_text(encoding="utf-8"),
            "https://www.linkedin.com/jobs/search",
        )

        self.assertEqual(len(jobs), 2)
        self.assertEqual(jobs[0].title, "Agentic AI Engineer")
        self.assertEqual(jobs[0].company, "Gulf AI Labs")
        self.assertEqual(jobs[0].platform, "LinkedIn")
        self.assertEqual(jobs[0].posted_age, "1 day ago")
        self.assertEqual(jobs[0].posted_age_days, 1)
        self.assertIn("RAG", jobs[0].description)

    def test_parses_indeed_jobs(self):
        jobs = parse_indeed_jobs(
            (FIXTURES / "indeed_jobs.html").read_text(encoding="utf-8"),
            "https://ae.indeed.com/jobs",
        )

        self.assertEqual(len(jobs), 2)
        self.assertEqual(jobs[0].title, "RAG Engineer")
        self.assertEqual(jobs[0].company, "Enterprise Knowledge AI")
        self.assertEqual(jobs[0].platform, "Indeed")
        self.assertEqual(jobs[0].posted_age, "Posted 2 days ago")
        self.assertEqual(jobs[0].posted_age_days, 2)
        self.assertTrue(jobs[0].link.startswith("https://ae.indeed.com/"))

    def test_parses_naukrigulf_jobs(self):
        jobs = parse_naukrigulf_jobs(
            (FIXTURES / "naukrigulf_jobs.html").read_text(encoding="utf-8"),
            "https://www.naukrigulf.com/ai-engineer-jobs-in-dubai",
        )

        self.assertEqual(len(jobs), 2)
        self.assertEqual(jobs[0].title, "AI Engineer")
        self.assertEqual(jobs[0].company, "Gulf Data Cloud")
        self.assertEqual(jobs[0].platform, "NaukriGulf")
        self.assertEqual(jobs[0].posted_age, "3 days ago")
        self.assertEqual(jobs[0].posted_age_days, 3)
        self.assertTrue(jobs[0].link.startswith("https://www.naukrigulf.com/"))

    def test_source_urls_include_date_filters(self):
        self.assertIn("f_TPR=r604800", linkedin_url("AI Engineer", "Dubai", posted_within_days=7))
        self.assertIn("fromage=3", indeed_url("AI Engineer", "Dubai", posted_within_days=3))
        self.assertIn("/en/uae/jobs/ai-engineer-jobs/", bayt_url("AI Engineer", "Dubai"))
        self.assertIn("/jobs/title/ai-engineer", gulftalent_url("AI Engineer", "Dubai"))
        self.assertNotIn("f_TPR", linkedin_url("AI Engineer", "Dubai", posted_within_days=None))
        self.assertNotIn("fromage", indeed_url("AI Engineer", "Dubai", posted_within_days=None))

    def test_default_sources_are_arab_region_focused(self):
        self.assertIn("linkedin", DEFAULT_SOURCES)
        for source in ["naukrigulf", "bayt", "gulftalent", "tanqeeb", "wuzzuf", "forasna", "akhtaboot"]:
            self.assertIn(source, DEFAULT_SOURCES)
            self.assertIn(source, SUPPORTED_SOURCES)

    def test_fetches_linkedin_public_jobs(self):
        response = Mock(status_code=200, text=(FIXTURES / "linkedin_jobs.html").read_text(encoding="utf-8"))

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            result = fetch_source_jobs("linkedin", "AI Engineer", "Dubai", 5, posted_within_days=None)

        self.assertEqual(result.warning, None)
        self.assertEqual(len(result.jobs), 2)
        self.assertEqual(result.jobs[0].platform, "LinkedIn")

    def test_parses_generic_arab_region_source(self):
        html = """
        <main>
          <article class="job-card">
            <a href="/en/uae/jobs/ai-engineer-123"><h2>AI Engineer</h2></a>
            <span class="company">Gulf AI</span>
            <span class="location">Dubai, UAE</span>
            <span class="date">2 days ago</span>
            <p>Python, FastAPI, RAG, OpenAI and PostgreSQL.</p>
          </article>
        </main>
        """

        jobs = parse_bayt_jobs(html, "https://www.bayt.com/en/uae/jobs/ai-engineer-jobs/", 5)

        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].title, "AI Engineer")
        self.assertEqual(jobs[0].company, "Gulf AI")
        self.assertEqual(jobs[0].location, "Dubai, UAE")
        self.assertEqual(jobs[0].platform, "Bayt")
        self.assertEqual(jobs[0].posted_age_days, 2)

    def test_greenhouse_needs_configured_boards(self):
        result = fetch_source_jobs("greenhouse", "AI Engineer", "Dubai", 5)

        self.assertEqual(result.jobs, [])
        self.assertEqual(result.warning["source"], "Greenhouse")
        self.assertIn("JOB_COPILOT_GREENHOUSE_BOARDS", result.warning["message"])

    def test_indeed_403_triggers_browser_fallback(self):
        response = Mock(status_code=403, text="Security Check - Indeed")
        html = (FIXTURES / "indeed_jobs.html").read_text(encoding="utf-8")

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html=html),
            ) as browser_fetch:
                result = fetch_source_jobs("indeed", "AI Engineer", "Dubai", 5, posted_within_days=None)

        self.assertEqual(result.warning, None)
        self.assertEqual(len(result.jobs), 2)
        self.assertEqual(result.jobs[0].platform, "Indeed")
        browser_fetch.assert_any_call(
            "https://ae.indeed.com/jobs?q=AI+Engineer&l=Dubai",
            "Indeed",
            timeout=25000,
        )

    def test_bayt_403_triggers_browser_fallback(self):
        response = Mock(status_code=403, text="Access denied")
        html = """
        <article class="job-card">
          <a href="/en/uae/jobs/ai-engineer-123"><h2>AI Engineer</h2></a>
          <span class="company">Gulf AI</span>
          <span class="location">Dubai, UAE</span>
          <span class="date">2 days ago</span>
          <p>Python, FastAPI, RAG and AI agents.</p>
        </article>
        """

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html=html),
            ) as browser_fetch:
                result = fetch_source_jobs("bayt", "AI Engineer", "Dubai", 5, posted_within_days=None)

        self.assertEqual(result.warning, None)
        self.assertEqual(len(result.jobs), 1)
        self.assertEqual(result.jobs[0].platform, "Bayt")
        browser_fetch.assert_called_once()

    def test_gulftalent_403_triggers_browser_fallback(self):
        response = Mock(status_code=403, text="Access denied")
        html = """
        <article class="job-card">
          <a href="/jobs/ai-engineer-123"><h2>AI Engineer</h2></a>
          <span class="company">Gulf AI</span>
          <span class="location">Dubai, UAE</span>
          <span class="date">2 days ago</span>
          <p>Python, FastAPI, RAG and AI agents.</p>
        </article>
        """

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html=html),
            ) as browser_fetch:
                result = fetch_source_jobs("gulftalent", "AI Engineer", "Dubai", 5, posted_within_days=None)

        self.assertEqual(result.warning, None)
        self.assertEqual(len(result.jobs), 1)
        self.assertEqual(result.jobs[0].platform, "GulfTalent")
        browser_fetch.assert_called_once()

    def test_date_filter_skips_clearly_old_jobs(self):
        response = Mock(status_code=200, text=(FIXTURES / "indeed_jobs.html").read_text(encoding="utf-8"))

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch("backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser", return_value=BrowserFetchResult(html="")):
                result = fetch_source_jobs("indeed", "AI Engineer", "Dubai", 5, posted_within_days=7)

        self.assertEqual(len(result.jobs), 1)
        self.assertEqual(result.jobs[0].title, "RAG Engineer")
        self.assertEqual(result.jobs[0].date_filter_days, 7)

    def test_naukrigulf_timeout_triggers_browser_fallback(self):
        html = (FIXTURES / "naukrigulf_jobs.html").read_text(encoding="utf-8")

        with patch(
            "backend.job_copilot.infrastructure.sources.discovery_sources.requests.get",
            side_effect=requests.Timeout("timed out"),
        ):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html=html),
            ) as browser_fetch:
                result = fetch_source_jobs("naukrigulf", "AI Engineer", "Dubai", 5, posted_within_days=None)

        self.assertEqual(result.warning, None)
        self.assertEqual(len(result.jobs), 2)
        self.assertEqual(result.jobs[0].platform, "NaukriGulf")
        browser_fetch.assert_called_once()

    def test_tanqeeb_no_cards_triggers_browser_fallback(self):
        response = Mock(status_code=200, text="<html><body>No server-rendered cards</body></html>")
        html = """
        <article class="job-card">
          <a href="/s/jobs/ai-engineer-dubai"><h2>AI Engineer</h2></a>
          <span class="company">Gulf AI</span>
          <span class="location">Dubai</span>
          <span class="date">1 day ago</span>
          <p>Python, FastAPI, RAG and AI agents.</p>
        </article>
        """

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html=html),
            ) as browser_fetch:
                result = fetch_source_jobs("tanqeeb", "AI Engineer", "Dubai", 5, posted_within_days=None)

        self.assertEqual(result.warning, None)
        self.assertEqual(len(result.jobs), 1)
        self.assertEqual(result.jobs[0].platform, "Tanqeeb")
        browser_fetch.assert_called_once()

    def test_forasna_404_triggers_browser_fallback_warning(self):
        response = Mock(status_code=404, text="Not found")
        warning = {
            "source": "Forasna",
            "message": "Forasna browser discovery failed after public search.",
            "url": "https://www.forasna.com/jobs?query=AI+Engineer",
        }

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html="", warning=warning),
            ):
                result = fetch_source_jobs("forasna", "AI Engineer", "Dubai", 5)

        self.assertEqual(result.jobs, [])
        self.assertEqual(result.warning, warning)

    def test_browser_security_warning_returns_no_fake_jobs(self):
        response = Mock(status_code=403, text="Security Check - Indeed")
        warning = {
            "source": "Indeed",
            "message": "Indeed showed a security check.",
            "url": "https://ae.indeed.com/jobs?q=AI+Engineer&l=Dubai",
        }

        with patch("backend.job_copilot.infrastructure.sources.discovery_sources.requests.get", return_value=response):
            with patch(
                "backend.job_copilot.infrastructure.sources.discovery_sources.fetch_with_browser",
                return_value=BrowserFetchResult(html="", warning=warning),
            ):
                result = fetch_source_jobs("indeed", "AI Engineer", "Dubai", 5)

        self.assertEqual(result.jobs, [])
        self.assertEqual(result.warning, warning)


if __name__ == "__main__":
    unittest.main()
