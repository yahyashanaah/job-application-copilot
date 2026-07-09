from __future__ import annotations

from dataclasses import dataclass


SECURITY_SIGNALS = (
    "security check",
    "captcha",
    "verify you are human",
    "additional verification required",
    "access denied",
)


@dataclass(frozen=True)
class BrowserFetchResult:
    html: str
    warning: dict[str, str] | None = None


def fetch_with_browser(url: str, source: str, timeout: int = 30000) -> BrowserFetchResult:
    try:
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
        from playwright.sync_api import sync_playwright
    except ImportError:
        return BrowserFetchResult(
            html="",
            warning={
                "source": source,
                "message": "Browser discovery needs Playwright installed.",
                "url": url,
            },
        )

    try:
        with sync_playwright() as playwright:
            launch_args = ["--disable-http2"] if source.lower() == "naukrigulf" else []
            browser = playwright.chromium.launch(headless=True, args=launch_args)
            try:
                page = browser.new_page(
                    user_agent=(
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
                    ),
                    extra_http_headers={"Accept-Language": "en-US,en;q=0.9"},
                )
                page.route(
                    "**/*",
                    lambda route: route.abort()
                    if route.request.resource_type in {"image", "media", "font"}
                    else route.continue_(),
                )
                try:
                    page.goto(url, wait_until="domcontentloaded", timeout=timeout)
                except PlaywrightTimeoutError:
                    page_html = page.content()
                    if page_html and len(page_html.strip()) > 200:
                        lowered = page_html.lower()
                        if any(signal in lowered for signal in SECURITY_SIGNALS):
                            return BrowserFetchResult(
                                html="",
                                warning={
                                    "source": source,
                                    "message": f"{source} showed a security check.",
                                    "url": url,
                                },
                            )
                        return BrowserFetchResult(html=page_html)
                    raise
                page.wait_for_timeout(2500)
                page_html = page.content()
            finally:
                browser.close()
    except PlaywrightTimeoutError:
        return BrowserFetchResult(
            html="",
            warning={
                "source": source,
                "message": f"{source} timed out in browser mode.",
                "url": url,
            },
        )
    except Exception as error:
        return BrowserFetchResult(
            html="",
            warning={
                "source": source,
                "message": f"{source} browser discovery failed: {error}",
                "url": url,
            },
        )
    lowered = page_html.lower()
    if any(signal in lowered for signal in SECURITY_SIGNALS):
        return BrowserFetchResult(
            html="",
            warning={
                "source": source,
                "message": f"{source} showed a security check.",
                "url": url,
            },
        )
    return BrowserFetchResult(html=page_html)
