"""Render one recorded observation. No target script or secondary request runs."""

import sys

from playwright.sync_api import sync_playwright

body = sys.stdin.buffer.read(1048577)
status = int(sys.argv[1])
if len(body) > 1048576:
    raise ValueError("oversized observation")

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True, chromium_sandbox=True)
    try:
        context = browser.new_context(
            viewport={"width": 960, "height": 540},
            java_script_enabled=False,
            service_workers="block",
            accept_downloads=False,
        )
        page = context.new_page()
        page.set_default_timeout(8000)
        url = "https://observation.invalid/check"

        def intercept(route):
            if (
                route.request.url == url
                and route.request.is_navigation_request()
                and route.request.frame == page.main_frame
            ):
                route.fulfill(
                    status=status,
                    body=body,
                    content_type="text/html; charset=utf-8",
                    headers={
                        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"
                    },
                )
            else:
                route.abort()

        context.route("**/*", intercept)
        response = page.goto(url, wait_until="domcontentloaded")
        if (
            response is None
            or response.status != status
            or not page.locator("body").count()
        ):
            raise ValueError("unexpected browser response")
        sys.stdout.buffer.write(
            page.screenshot(
                type="png",
                animations="disabled",
                mask=[page.locator("input, textarea, [data-private]")],
            )
        )
    finally:
        browser.close()
