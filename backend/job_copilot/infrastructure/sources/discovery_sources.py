from __future__ import annotations

import re
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from html import unescape
from typing import Any
from urllib.parse import parse_qs, urlencode, urljoin, urlparse

import requests
from lxml import html

from backend.job_copilot.infrastructure.browser.browser_discovery import fetch_with_browser


DEFAULT_SOURCES = (
    "linkedin",
    "naukrigulf",
    "bayt",
    "gulftalent",
    "tanqeeb",
    "wuzzuf",
    "forasna",
    "akhtaboot",
    "indeed",
)
SUPPORTED_SOURCES = DEFAULT_SOURCES + ("greenhouse", "lever", "ashby")
SOURCE_LABELS = {
    "linkedin": "LinkedIn",
    "indeed": "Indeed",
    "naukrigulf": "NaukriGulf",
    "bayt": "Bayt",
    "gulftalent": "GulfTalent",
    "tanqeeb": "Tanqeeb",
    "wuzzuf": "Wuzzuf",
    "forasna": "Forasna",
    "akhtaboot": "Akhtaboot",
    "greenhouse": "Greenhouse",
    "lever": "Lever",
    "ashby": "Ashby",
}
SOURCE_BASE_URLS = {
    "bayt": "https://www.bayt.com",
    "gulftalent": "https://www.gulftalent.com",
    "tanqeeb": "https://uae.tanqeeb.com",
    "wuzzuf": "https://wuzzuf.net",
    "forasna": "https://www.forasna.com",
    "akhtaboot": "https://www.akhtaboot.com",
}
SECURITY_SIGNALS = (
    "security check",
    "captcha",
    "verify you are human",
    "additional verification required",
    "access denied",
    "are you a human",
)
BROKEN_HTML_SOURCES_WITH_BROWSER_FALLBACK = {
    "indeed",
    "naukrigulf",
    "bayt",
    "gulftalent",
    "tanqeeb",
    "forasna",
}
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
)


@dataclass(frozen=True)
class DiscoveredJob:
    title: str
    company: str
    location: str
    link: str
    platform: str
    source_url: str
    description: str
    posted_at: str | None = None
    posted_age: str = "Unknown"
    posted_age_days: int | None = None
    date_filter_days: int | None = None

    def metadata(self) -> dict[str, Any]:
        return {
            "title": self.title,
            "company": self.company,
            "location": self.location,
            "link": self.link,
            "platform": self.platform,
            "source_url": self.source_url,
            "collected_at": datetime.now(timezone.utc).isoformat(),
            "posted_at": self.posted_at,
            "posted_age": self.posted_age,
            "date_filter_days": self.date_filter_days,
        }


@dataclass(frozen=True)
class SourceResult:
    source: str
    source_url: str
    jobs: list[DiscoveredJob]
    warning: dict[str, str] | None = None


def fetch_source_jobs(
    source: str,
    query: str,
    location: str,
    limit: int,
    posted_within_days: int | None = 7,
) -> SourceResult:
    source_key = source.lower()
    if source_key == "linkedin":
        source_url = linkedin_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_linkedin_jobs, limit, posted_within_days)
    if source_key == "indeed":
        source_url = indeed_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_indeed_jobs, limit, posted_within_days)
    if source_key == "naukrigulf":
        source_url = naukrigulf_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_naukrigulf_jobs, limit, posted_within_days)
    if source_key == "bayt":
        source_url = bayt_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_bayt_jobs, limit, posted_within_days)
    if source_key == "gulftalent":
        source_url = gulftalent_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_gulftalent_jobs, limit, posted_within_days)
    if source_key == "tanqeeb":
        source_url = tanqeeb_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_tanqeeb_jobs, limit, posted_within_days)
    if source_key == "wuzzuf":
        source_url = wuzzuf_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_wuzzuf_jobs, limit, posted_within_days)
    if source_key == "forasna":
        source_url = forasna_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_forasna_jobs, limit, posted_within_days)
    if source_key == "akhtaboot":
        source_url = akhtaboot_url(query, location, posted_within_days)
        return _fetch_and_parse(source_key, source_url, parse_akhtaboot_jobs, limit, posted_within_days)
    if source_key == "greenhouse":
        return _fetch_greenhouse_jobs(query, location, limit, posted_within_days)
    if source_key == "lever":
        return _fetch_lever_jobs(query, location, limit, posted_within_days)
    if source_key == "ashby":
        return _fetch_ashby_jobs(query, location, limit, posted_within_days)
    return SourceResult(
        source=source_key,
        source_url="",
        jobs=[],
        warning={
            "source": source,
            "message": f"Unknown source: {source}",
            "url": "",
        },
    )


def linkedin_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    params = {
        "keywords": query,
        "location": location,
        "start": "0",
    }
    if posted_within_days is not None:
        params["f_TPR"] = f"r{posted_within_days * 24 * 60 * 60}"
    return "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?" + urlencode(params)


def indeed_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    params = {
        "q": query,
        "l": location,
    }
    if posted_within_days is not None:
        params["fromage"] = str(posted_within_days)
    return "https://ae.indeed.com/jobs?" + urlencode(params)


def naukrigulf_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    query_slug = _slug(query)
    location_slug = _slug(location)
    return f"https://www.naukrigulf.com/{query_slug}-jobs-in-{location_slug}"


def bayt_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    country = _country_slug(location)
    query_slug = _slug(query)
    return f"https://www.bayt.com/en/{country}/jobs/{query_slug}-jobs/"


def gulftalent_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    return f"https://www.gulftalent.com/jobs/title/{_slug(query)}"


def tanqeeb_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    location_slug = _slug(location)
    query_slug = _slug(query)
    if location_slug:
        return f"https://uae.tanqeeb.com/s/jobs/{query_slug}-jobs-in-{location_slug}"
    return f"https://uae.tanqeeb.com/s/jobs/{query_slug}-jobs"


def wuzzuf_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    return "https://wuzzuf.net/search/jobs/?" + urlencode({"q": query, "a": "hpb"})


def forasna_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    return "https://www.forasna.com/jobs?" + urlencode({"query": query})


def akhtaboot_url(query: str, location: str, posted_within_days: int | None = 7) -> str:
    return "https://www.akhtaboot.com/en/jobs/search?" + urlencode({"keywords": query, "location": location})


def parse_linkedin_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    root = html.fromstring(page_html)
    links = root.xpath("//a[contains(@href, '/jobs/view') or contains(@href, 'currentJobId=')]")
    jobs: list[DiscoveredJob] = []
    for link in links:
        href = _absolute_url("https://www.linkedin.com", link.get("href", ""))
        if not href:
            continue
        card = _nearest_card(link)
        title = _first_text(
            [
                _text(link),
                _xpath_text(card, ".//*[contains(@class, 'base-search-card__title')]"),
                _xpath_text(card, ".//h3"),
            ]
        )
        company = _first_text(
            [
                _xpath_text(card, ".//*[contains(@class, 'base-search-card__subtitle')]"),
                _xpath_text(card, ".//*[contains(@class, 'company')]"),
                _xpath_text(card, ".//h4"),
            ]
        )
        location = _first_text(
            [
                _xpath_text(card, ".//*[contains(@class, 'job-search-card__location')]"),
                _xpath_text(card, ".//*[contains(@class, 'location')]"),
            ]
        )
        posted = _posted_info(card)
        jobs.append(
            _job(
                title=title,
                company=company,
                location=location,
                link=href,
                platform="LinkedIn",
                source_url=source_url,
                raw_text=_text(card),
                posted_age=posted["age"],
                posted_at=posted["at"],
                posted_age_days=posted["days"],
            )
        )
        if len(jobs) >= limit:
            break
    return _dedupe_jobs(jobs)


def parse_indeed_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    root = html.fromstring(page_html)
    cards = root.xpath(
        "//*[contains(@class, 'job_seen_beacon') or contains(@class, 'jobsearch-SerpJobCard') or @data-jk]"
    )
    if not cards:
        cards = root.xpath("//a[contains(@href, '/viewjob') or contains(@href, '/rc/clk')]/ancestor::*[1]")
    jobs: list[DiscoveredJob] = []
    for card in cards:
        link_nodes = card.xpath(".//a[contains(@href, '/viewjob') or contains(@href, '/rc/clk')]")
        if not link_nodes:
            continue
        link = link_nodes[0]
        href = _absolute_url("https://ae.indeed.com", link.get("href", ""))
        title = _first_text(
            [
                _xpath_text(card, ".//span[@title]"),
                _xpath_text(card, ".//h2"),
                _text(link),
            ]
        )
        company = _first_text(
            [
                _xpath_text(card, ".//*[@data-testid='company-name']"),
                _xpath_text(card, ".//*[contains(@class, 'companyName')]"),
                _xpath_text(card, ".//*[contains(@class, 'company')]"),
            ]
        )
        location = _first_text(
            [
                _xpath_text(card, ".//*[@data-testid='text-location']"),
                _xpath_text(card, ".//*[contains(@class, 'companyLocation')]"),
                _xpath_text(card, ".//*[contains(@class, 'location')]"),
            ]
        )
        posted = _posted_info(card)
        jobs.append(
            _job(
                title=title,
                company=company,
                location=location,
                link=href,
                platform="Indeed",
                source_url=source_url,
                raw_text=_text(card),
                posted_age=posted["age"],
                posted_at=posted["at"],
                posted_age_days=posted["days"],
            )
        )
        if len(jobs) >= limit:
            break
    return _dedupe_jobs(jobs)


def parse_naukrigulf_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    root = html.fromstring(page_html)
    cards = root.xpath(
        "//*[contains(@class, 'srp-jobtuple') or contains(@class, 'jobTuple') or contains(@class, 'job-tuple')]"
    )
    if not cards:
        cards = root.xpath("//a[contains(@href, 'job-listings') or contains(@href, '-jobs-in-')]/ancestor::*[1]")
    jobs: list[DiscoveredJob] = []
    for card in cards:
        link_nodes = card.xpath(".//a[contains(@href, 'job-listings') or contains(@href, '-jobs-in-')]")
        if not link_nodes:
            continue
        link = link_nodes[0]
        href = _absolute_url("https://www.naukrigulf.com", link.get("href", ""))
        title = _first_text([_text(link), _xpath_text(card, ".//h2"), _xpath_text(card, ".//h3")])
        company = _first_text(
            [
                _xpath_text(card, ".//*[contains(@class, 'comp')]"),
                _xpath_text(card, ".//*[contains(@class, 'company')]"),
            ]
        )
        location = _first_text(
            [
                _xpath_text(card, ".//*[contains(@class, 'loc')]"),
                _xpath_text(card, ".//*[contains(@class, 'location')]"),
            ]
        )
        posted = _posted_info(card)
        jobs.append(
            _job(
                title=title,
                company=company,
                location=location,
                link=href,
                platform="NaukriGulf",
                source_url=source_url,
                raw_text=_text(card),
                posted_age=posted["age"],
                posted_at=posted["at"],
                posted_age_days=posted["days"],
            )
        )
        if len(jobs) >= limit:
            break
    return _dedupe_jobs(jobs)


def parse_bayt_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    return _parse_generic_jobs(page_html, source_url, limit, "Bayt", "https://www.bayt.com")


def parse_gulftalent_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    return _parse_generic_jobs(page_html, source_url, limit, "GulfTalent", "https://www.gulftalent.com")


def parse_tanqeeb_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    return _parse_generic_jobs(page_html, source_url, limit, "Tanqeeb", "https://uae.tanqeeb.com")


def parse_wuzzuf_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    return _parse_generic_jobs(page_html, source_url, limit, "Wuzzuf", "https://wuzzuf.net")


def parse_forasna_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    return _parse_generic_jobs(page_html, source_url, limit, "Forasna", "https://www.forasna.com")


def parse_akhtaboot_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    return _parse_generic_jobs(page_html, source_url, limit, "Akhtaboot", "https://www.akhtaboot.com")


def parse_ashby_jobs(page_html: str, source_url: str, limit: int = 20) -> list[DiscoveredJob]:
    parsed = urlparse(source_url)
    base_url = f"{parsed.scheme}://{parsed.netloc}"
    return _parse_generic_jobs(page_html, source_url, limit, "Ashby", base_url)


def _parse_generic_jobs(
    page_html: str,
    source_url: str,
    limit: int,
    platform: str,
    base_url: str,
) -> list[DiscoveredJob]:
    root = html.fromstring(page_html)
    cards = root.xpath(
        "//article"
        "|//li[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'job')]"
        "|//div[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'job')]"
        "|//div[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'vacancy')]"
        "|//div[@data-testid or @data-automation-id]"
    )
    if not cards:
        cards = root.xpath(
            "//a[contains(@href, '/job') or contains(@href, '/jobs') or contains(@href, '/careers') or "
            "contains(@href, '/vacanc')]/ancestor::*[self::article or self::li or self::div][1]"
        )
    jobs: list[DiscoveredJob] = []
    for card in cards:
        link_nodes = card.xpath(
            ".//a[contains(@href, '/job') or contains(@href, '/jobs') or contains(@href, '/careers') or "
            "contains(@href, '/vacanc') or contains(@href, 'ashbyhq.com')]"
        )
        if not link_nodes:
            continue
        link = link_nodes[0]
        href = _absolute_url(base_url, link.get("href", ""))
        title = _first_text(
            [
                _xpath_text(card, ".//h1"),
                _xpath_text(card, ".//h2"),
                _xpath_text(card, ".//h3"),
                _text(link),
            ]
        )
        if not title or _looks_like_navigation_title(title):
            continue
        company = _first_text(
            [
                _xpath_text(card, ".//*[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'company')]"),
                _xpath_text(card, ".//*[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'employer')]"),
                platform,
            ]
        )
        location = _first_text(
            [
                _xpath_text(card, ".//*[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'location')]"),
                _xpath_text(card, ".//*[contains(translate(@class, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'city')]"),
                _extract_location_label(_text(card)),
            ]
        )
        posted = _posted_info(card)
        jobs.append(
            _job(
                title=title,
                company=company,
                location=location,
                link=href,
                platform=platform,
                source_url=source_url,
                raw_text=_text(card),
                posted_age=posted["age"],
                posted_at=posted["at"],
                posted_age_days=posted["days"],
            )
        )
        if len(jobs) >= limit:
            break
    return _dedupe_jobs(jobs)


def _fetch_and_parse(
    source: str,
    source_url: str,
    parser,
    limit: int,
    posted_within_days: int | None,
) -> SourceResult:
    label = SOURCE_LABELS[source]
    try:
        response = requests.get(source_url, headers=_headers(), timeout=_request_timeout(source))
        if response.status_code >= 400:
            if source in BROKEN_HTML_SOURCES_WITH_BROWSER_FALLBACK:
                return _fetch_with_browser_and_parse(source, source_url, parser, limit, posted_within_days)
            return SourceResult(
                source=source,
                source_url=source_url,
                jobs=[],
                warning={
                    "source": label,
                    "message": f"{label} returned HTTP {response.status_code}.",
                    "url": source_url,
                },
            )
        if _looks_like_security_page(response.text):
            return SourceResult(
                source=source,
                source_url=source_url,
                jobs=[],
                warning={
                    "source": label,
                    "message": f"{label} showed a CAPTCHA or security check.",
                    "url": source_url,
                },
            )
        jobs = _with_date_filter(parser(response.text, source_url, limit), posted_within_days)
        if source == "linkedin":
            jobs = _enrich_linkedin_jobs(jobs)
        if source == "indeed":
            jobs = _enrich_indeed_jobs(jobs)
        if not jobs:
            if source in BROKEN_HTML_SOURCES_WITH_BROWSER_FALLBACK:
                return _fetch_with_browser_and_parse(source, source_url, parser, limit, posted_within_days)
            return SourceResult(
                source=source,
                source_url=source_url,
                jobs=[],
                warning={
                    "source": label,
                    "message": f"{label} returned no parseable public job cards.",
                    "url": source_url,
                },
            )
        return SourceResult(source=source, source_url=source_url, jobs=jobs)
    except requests.RequestException as error:
        if source in BROKEN_HTML_SOURCES_WITH_BROWSER_FALLBACK:
            return _fetch_with_browser_and_parse(source, source_url, parser, limit, posted_within_days)
        return SourceResult(
            source=source,
            source_url=source_url,
            jobs=[],
            warning={
                "source": label,
                "message": f"{label} request failed: {error}",
                "url": source_url,
            },
        )


def _fetch_with_browser_and_parse(
    source: str,
    source_url: str,
    parser,
    limit: int,
    posted_within_days: int | None,
) -> SourceResult:
    label = SOURCE_LABELS[source]
    browser_result = fetch_with_browser(source_url, label, timeout=_browser_timeout(source))
    if browser_result.warning:
        return SourceResult(source=source, source_url=source_url, jobs=[], warning=browser_result.warning)
    if _looks_like_security_page(browser_result.html):
        return SourceResult(
            source=source,
            source_url=source_url,
            jobs=[],
            warning={
                "source": label,
                "message": f"{label} showed a CAPTCHA or security check.",
                "url": source_url,
            },
        )
    jobs = _with_date_filter(parser(browser_result.html, source_url, limit), posted_within_days)
    if not jobs:
        return SourceResult(
            source=source,
            source_url=source_url,
            jobs=[],
            warning={
                "source": label,
                "message": f"{label} browser mode returned no parseable job cards.",
                "url": source_url,
            },
        )
    if source == "indeed":
        jobs = _enrich_indeed_jobs(jobs)
    return SourceResult(source=source, source_url=source_url, jobs=jobs)


def _fetch_greenhouse_jobs(
    query: str,
    location: str,
    limit: int,
    posted_within_days: int | None,
) -> SourceResult:
    boards = _configured_values("JOB_COPILOT_GREENHOUSE_BOARDS")
    source_url = "https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true"
    if not boards:
        return _missing_company_board_warning("greenhouse", "JOB_COPILOT_GREENHOUSE_BOARDS", source_url)
    jobs: list[DiscoveredJob] = []
    warnings: list[str] = []
    for board in boards:
        url = source_url.format(board=board)
        try:
            response = requests.get(url, headers=_headers(), timeout=15)
            response.raise_for_status()
            payload = response.json()
        except Exception as error:
            warnings.append(f"{board}: {error}")
            continue
        for item in payload.get("jobs", []):
            title = str(item.get("title", ""))
            offices = item.get("offices", []) or []
            job_location = _first_text([str(office.get("name", "")) for office in offices if isinstance(office, dict)])
            if not _matches_query_and_location(title, job_location, query, location):
                continue
            raw_text = html.fromstring(str(item.get("content", ""))).text_content() if item.get("content") else title
            jobs.append(
                _job(
                    title=title,
                    company=board,
                    location=job_location or location,
                    link=str(item.get("absolute_url", "")),
                    platform="Greenhouse",
                    source_url=url,
                    raw_text=raw_text,
                )
            )
            if len(jobs) >= limit:
                break
    return _company_board_result("greenhouse", source_url, _with_date_filter(jobs, posted_within_days), warnings)


def _fetch_lever_jobs(
    query: str,
    location: str,
    limit: int,
    posted_within_days: int | None,
) -> SourceResult:
    companies = _configured_values("JOB_COPILOT_LEVER_COMPANIES")
    source_url = "https://api.lever.co/v0/postings/{company}?mode=json"
    if not companies:
        return _missing_company_board_warning("lever", "JOB_COPILOT_LEVER_COMPANIES", source_url)
    jobs: list[DiscoveredJob] = []
    warnings: list[str] = []
    for company in companies:
        url = source_url.format(company=company)
        try:
            response = requests.get(url, headers=_headers(), timeout=15)
            response.raise_for_status()
            payload = response.json()
        except Exception as error:
            warnings.append(f"{company}: {error}")
            continue
        for item in payload:
            title = str(item.get("text", ""))
            categories = item.get("categories", {}) or {}
            job_location = str(categories.get("location", ""))
            if not _matches_query_and_location(title, job_location, query, location):
                continue
            raw_text = " ".join(
                [
                    str(item.get("descriptionPlain", "")),
                    str(item.get("additionalPlain", "")),
                ]
            )
            jobs.append(
                _job(
                    title=title,
                    company=company,
                    location=job_location or location,
                    link=str(item.get("hostedUrl", "")),
                    platform="Lever",
                    source_url=url,
                    raw_text=raw_text,
                )
            )
            if len(jobs) >= limit:
                break
    return _company_board_result("lever", source_url, _with_date_filter(jobs, posted_within_days), warnings)


def _fetch_ashby_jobs(
    query: str,
    location: str,
    limit: int,
    posted_within_days: int | None,
) -> SourceResult:
    companies = _configured_values("JOB_COPILOT_ASHBY_COMPANIES")
    source_url = "https://jobs.ashbyhq.com/{company}"
    if not companies:
        return _missing_company_board_warning("ashby", "JOB_COPILOT_ASHBY_COMPANIES", source_url)
    jobs: list[DiscoveredJob] = []
    warnings: list[str] = []
    for company in companies:
        url = source_url.format(company=company)
        try:
            response = requests.get(url, headers=_headers(), timeout=15)
            response.raise_for_status()
        except Exception as error:
            warnings.append(f"{company}: {error}")
            continue
        parsed = parse_ashby_jobs(response.text, url, limit)
        jobs.extend(job for job in parsed if _matches_query_and_location(job.title, job.location, query, location))
        if len(jobs) >= limit:
            break
    return _company_board_result("ashby", source_url, _with_date_filter(jobs[:limit], posted_within_days), warnings)


def _headers() -> dict[str, str]:
    return {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }


def _request_timeout(source: str) -> int:
    return 10 if source in BROKEN_HTML_SOURCES_WITH_BROWSER_FALLBACK else 15


def _browser_timeout(source: str) -> int:
    if source == "naukrigulf":
        return 30000
    return 25000


def _looks_like_security_page(page_html: str) -> bool:
    lowered = page_html.lower()
    return any(signal in lowered for signal in SECURITY_SIGNALS)


def _missing_company_board_warning(source: str, env_name: str, url_template: str) -> SourceResult:
    label = SOURCE_LABELS[source]
    return SourceResult(
        source=source,
        source_url=url_template,
        jobs=[],
        warning={
            "source": label,
            "message": f"{label} company-board discovery needs {env_name} configured.",
            "url": url_template,
        },
    )


def _company_board_result(
    source: str,
    source_url: str,
    jobs: list[DiscoveredJob],
    warnings: list[str],
) -> SourceResult:
    if jobs:
        return SourceResult(source=source, source_url=source_url, jobs=jobs)
    label = SOURCE_LABELS[source]
    message = f"{label} returned no matching configured company jobs."
    if warnings:
        message = f"{message} Warnings: {'; '.join(warnings[:3])}"
    return SourceResult(
        source=source,
        source_url=source_url,
        jobs=[],
        warning={
            "source": label,
            "message": message,
            "url": source_url,
        },
    )


def _configured_values(env_name: str) -> list[str]:
    value = os.environ.get(env_name, "")
    return [item.strip() for item in value.split(",") if item.strip()]


def _matches_query_and_location(title: str, location: str, query: str, target_location: str) -> bool:
    title_terms = _query_terms(query)
    title_ok = not title_terms or any(term in title.lower() for term in title_terms)
    if not title_ok:
        return False
    location_terms = _query_terms(target_location)
    if not location_terms:
        return True
    searchable_location = location.lower()
    return any(term in searchable_location for term in location_terms) or "remote" in searchable_location


def _job(
    title: str,
    company: str,
    location: str,
    link: str,
    platform: str,
    source_url: str,
    raw_text: str,
    posted_age: str = "Unknown",
    posted_at: str | None = None,
    posted_age_days: int | None = None,
    date_filter_days: int | None = None,
) -> DiscoveredJob:
    clean_title = title or "Untitled role"
    clean_company = company or "Unknown company"
    clean_location = location or "Unknown location"
    description = "\n".join(
        [
            f"Title: {clean_title}",
            f"Company: {clean_company}",
            f"Location: {clean_location}",
            f"Platform: {platform}",
            f"Posted: {posted_age}",
            raw_text,
        ]
    )
    return DiscoveredJob(
        title=clean_title,
        company=clean_company,
        location=clean_location,
        link=link,
        platform=platform,
        source_url=source_url,
        description=description,
        posted_at=posted_at,
        posted_age=posted_age or "Unknown",
        posted_age_days=posted_age_days,
        date_filter_days=date_filter_days,
    )


def _enrich_linkedin_jobs(jobs: list[DiscoveredJob]) -> list[DiscoveredJob]:
    enriched_jobs: list[DiscoveredJob] = []
    for job in jobs:
        description = _fetch_linkedin_description(job.link)
        if not description:
            enriched_jobs.append(job)
            continue
        enriched_jobs.append(
            DiscoveredJob(
                title=job.title,
                company=job.company,
                location=job.location,
                link=job.link,
                platform=job.platform,
                source_url=job.source_url,
                description="\n".join([job.description, "Full description:", description]),
                posted_at=job.posted_at,
                posted_age=job.posted_age,
                posted_age_days=job.posted_age_days,
                date_filter_days=job.date_filter_days,
            )
        )
    return enriched_jobs


def _enrich_indeed_jobs(jobs: list[DiscoveredJob]) -> list[DiscoveredJob]:
    enriched_jobs: list[DiscoveredJob] = []
    for job in jobs:
        description = _fetch_indeed_description(job.link)
        if not description:
            enriched_jobs.append(job)
            continue
        enriched_jobs.append(
            DiscoveredJob(
                title=job.title,
                company=job.company,
                location=job.location,
                link=_canonical_indeed_link(job.link),
                platform=job.platform,
                source_url=job.source_url,
                description="\n".join([job.description, "Full description:", description]),
                posted_at=job.posted_at,
                posted_age=job.posted_age,
                posted_age_days=job.posted_age_days,
                date_filter_days=job.date_filter_days,
            )
        )
    return enriched_jobs


def _fetch_linkedin_description(link: str) -> str:
    try:
        response = requests.get(link, headers={"User-Agent": USER_AGENT}, timeout=12)
        if response.status_code >= 400:
            return ""
        root = html.fromstring(response.text)
        nodes = root.xpath(
            "//*[contains(@class, 'show-more-less-html__markup') or contains(@class, 'description__text')]"
        )
        if not nodes:
            return ""
        return _text(nodes[0])
    except requests.RequestException:
        return ""


def _fetch_indeed_description(link: str) -> str:
    browser_result = fetch_with_browser(link, "Indeed", timeout=30000)
    if browser_result.warning or not browser_result.html:
        return ""
    root = html.fromstring(browser_result.html)
    nodes = root.xpath(
        "//*[@id='jobDescriptionText' or @data-testid='jobsearch-JobComponent-description' "
        "or contains(@class, 'jobsearch-jobDescriptionText')]"
    )
    if not nodes:
        return ""
    return _text(nodes[0])


def _canonical_indeed_link(link: str) -> str:
    parsed = urlparse(link)
    jk = parse_qs(parsed.query).get("jk", [""])[0]
    if not jk:
        return link
    return f"https://ae.indeed.com/viewjob?jk={jk}"


def _looks_like_navigation_title(title: str) -> bool:
    normalized = title.lower().strip()
    navigation_words = {"jobs", "careers", "login", "sign in", "register", "browse jobs", "post a job"}
    return normalized in navigation_words or len(normalized) < 3


def _with_date_filter(jobs: list[DiscoveredJob], posted_within_days: int | None) -> list[DiscoveredJob]:
    filtered_jobs: list[DiscoveredJob] = []
    for job in jobs:
        if posted_within_days is not None and job.posted_age_days is not None:
            if job.posted_age_days > posted_within_days:
                continue
        filtered_jobs.append(
            DiscoveredJob(
                title=job.title,
                company=job.company,
                location=job.location,
                link=job.link,
                platform=job.platform,
                source_url=job.source_url,
                description=job.description,
                posted_at=job.posted_at,
                posted_age=job.posted_age,
                posted_age_days=job.posted_age_days,
                date_filter_days=posted_within_days,
            )
        )
    return filtered_jobs


def _posted_info(node) -> dict[str, str | int | None]:
    datetime_value = _first_text([str(value) for value in node.xpath(".//time/@datetime")])
    label = _first_text(
        [
            _xpath_text(node, ".//time"),
            _xpath_text(node, ".//*[contains(@class, 'listdate')]"),
            _xpath_text(node, ".//*[contains(@class, 'date')]"),
            _xpath_text(node, ".//*[contains(@class, 'posted')]"),
            _xpath_text(node, ".//*[contains(@class, 'job-post-day')]"),
            _extract_posted_label(_text(node)),
        ]
    )
    days = _posted_age_days(label)
    posted_at = _normalize_posted_at(datetime_value, days)
    return {
        "age": label or "Unknown",
        "at": posted_at,
        "days": days,
    }


def _normalize_posted_at(datetime_value: str, days: int | None) -> str | None:
    if datetime_value:
        try:
            return datetime.fromisoformat(datetime_value.replace("Z", "+00:00")).date().isoformat()
        except ValueError:
            pass
    if days is None:
        return None
    return (datetime.now(timezone.utc).date() - timedelta(days=days)).isoformat()


def _posted_age_days(label: str) -> int | None:
    normalized = _clean_text(label).lower()
    if not normalized:
        return None
    if any(marker in normalized for marker in ["just posted", "today", "moments ago", "hour ago", "hours ago"]):
        return 0
    if "yesterday" in normalized:
        return 1
    match = re.search(r"(\d+)\+?\s*(day|days|d)\b", normalized)
    if match:
        return int(match.group(1))
    match = re.search(r"(\d+)\s*(week|weeks|w)\b", normalized)
    if match:
        return int(match.group(1)) * 7
    match = re.search(r"(\d+)\s*(month|months)\b", normalized)
    if match:
        return int(match.group(1)) * 30
    return None


def _extract_posted_label(text: str) -> str:
    patterns = [
        r"(just posted)",
        r"(today)",
        r"(yesterday)",
        r"((?:posted\s+)?\d+\+?\s*(?:day|days|d)\s+ago)",
        r"((?:posted\s+)?\d+\s*(?:week|weeks|w)\s+ago)",
        r"((?:posted\s+)?\d+\s*(?:month|months)\s+ago)",
    ]
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            return _clean_text(match.group(1))
    return ""


def _extract_location_label(text: str) -> str:
    locations = [
        "Dubai",
        "Abu Dhabi",
        "Sharjah",
        "UAE",
        "United Arab Emirates",
        "Saudi Arabia",
        "Riyadh",
        "Jeddah",
        "Qatar",
        "Doha",
        "Kuwait",
        "Bahrain",
        "Oman",
        "Muscat",
        "Egypt",
        "Cairo",
        "Jordan",
        "Amman",
        "Remote",
    ]
    lowered = text.lower()
    for location in locations:
        if location.lower() in lowered:
            return location
    return ""


def _nearest_card(node):
    current = node
    for _ in range(8):
        class_name = str(current.get("class", ""))
        class_tokens = set(class_name.split())
        tag = str(current.tag).lower()
        if (
            tag in {"li", "article"}
            or "base-card" in class_tokens
            or "job_seen_beacon" in class_tokens
            or "srp-jobtuple" in class_name
            or "jobTuple" in class_name
            or "job-tuple" in class_name
        ):
            return current
        parent = current.getparent()
        if parent is None:
            return current
        current = parent
    return current


def _xpath_text(node, xpath: str) -> str:
    matches = node.xpath(xpath)
    if not matches:
        return ""
    return _text(matches[0])


def _text(node) -> str:
    if node is None:
        return ""
    value = " ".join(node.itertext()) if hasattr(node, "itertext") else str(node)
    return _clean_text(value)


def _first_text(values: list[str]) -> str:
    for value in values:
        cleaned = _clean_text(value)
        if cleaned:
            return cleaned
    return ""


def _clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", unescape(value)).strip()


def _absolute_url(base: str, href: str) -> str:
    if not href:
        return ""
    absolute = urljoin(base, href)
    if "linkedin.com/jobs/view/" in absolute.lower():
        return absolute.split("?", 1)[0]
    return absolute.split("?trk=", 1)[0]


def _dedupe_jobs(jobs: list[DiscoveredJob]) -> list[DiscoveredJob]:
    seen: set[str] = set()
    unique_jobs: list[DiscoveredJob] = []
    for job in jobs:
        key = job.link.strip().lower().rstrip("/")
        if not key or key in seen:
            continue
        seen.add(key)
        unique_jobs.append(job)
    return unique_jobs


def _slug(value: str) -> str:
    return "-".join(re.findall(r"[a-z0-9]+", value.lower()))


def _country_slug(location: str) -> str:
    normalized = location.lower()
    if any(token in normalized for token in ["dubai", "abu dhabi", "sharjah", "uae", "emirates"]):
        return "uae"
    if any(token in normalized for token in ["saudi", "riyadh", "jeddah", "ksa"]):
        return "saudi-arabia"
    if any(token in normalized for token in ["qatar", "doha"]):
        return "qatar"
    if "kuwait" in normalized:
        return "kuwait"
    if any(token in normalized for token in ["bahrain", "manama"]):
        return "bahrain"
    if any(token in normalized for token in ["oman", "muscat"]):
        return "oman"
    if any(token in normalized for token in ["egypt", "cairo", "alexandria"]):
        return "egypt"
    if any(token in normalized for token in ["jordan", "amman"]):
        return "jordan"
    return "international"


def _query_terms(value: str) -> list[str]:
    stopwords = {"a", "an", "and", "in", "of", "or", "the", "to", "uae", "remote"}
    return [
        term
        for term in re.findall(r"[a-z0-9]+", value.lower())
        if len(term) > 1 and term not in stopwords
    ]
