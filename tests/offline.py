"""Exercise the standalone game, settings, expressions and morning letters offline."""

from pathlib import Path

from playwright.sync_api import sync_playwright

from routes import PLAY, ROUTES, SPEED_UP


BOOK = Path(__file__).resolve().parents[1] / "dist" / "iris-mansion.html"


def check_settings(page):
    page.locator("[data-title=settings]").tap()
    for option, idx in [("size", 2), ("speed", 3), ("delay", 0)]:
        page.locator(f'[data-option={option}][data-value="{idx}"]').tap()
    page.locator("#reader-volume").fill("41")
    for option in ("muted", "reduced"):
        page.locator(f"[data-switch={option}]").tap()
    page.locator("[data-exit]").tap()
    page.reload()
    page.wait_for_function("window.__iris?.script.lines.length > 0")
    assert page.evaluate("IrisReader.speed === 0 && IrisReader.delay > 1 && IrisReader.reduced")
    assert page.evaluate("getComputedStyle(document.querySelector('#text')).fontSize") == "20px"
    page.locator("[data-title=settings]").tap()
    assert page.locator("[data-switch=muted]").get_attribute("aria-pressed") == "true"
    assert page.locator("#reader-volume").input_value() == "41"
    page.locator("[data-reset]").tap()
    page.locator("[data-exit]").tap()
    print("Reading and sound settings persisted and reset")


def check_archive(page):
    page.locator("[data-title=archive]").tap()
    page.locator("[data-tab=letters]").tap()
    assert page.locator("[data-letter]:disabled").count() == 3
    page.wait_for_function("document.querySelector('#archive-music').currentTime > 0")
    page.locator(".music-switch").tap()
    page.wait_for_function("document.querySelector('#archive-music').paused")
    page.locator(".archive-close").tap()
    page.reload()
    page.locator("[data-title=archive]").tap()
    assert page.locator(".music-switch").get_attribute("aria-pressed") == "false"
    page.locator(".archive-close").tap()
    print("Gallery music decoded offline, paused and stayed off")


def check_letters(page):
    page.evaluate(SPEED_UP)
    for lead, ending in (("silas", "he_silas"), ("noel", "te_noel"), ("cain", "he_cain")):
        page.locator("[data-title=new]").tap()
        page.locator("#name-ok").tap()
        _, title = page.evaluate(PLAY, ROUTES[ending])
        assert page.evaluate("id => JSON.parse(localStorage.iris_endings)[id]", ending) == title
        if lead == "noel":
            assert page.evaluate("__iris.state.chars.noel.healed")
            assert page.locator(".sprite[data-id=noel]").last.get_attribute("data-face") == "warm"
        original = page.evaluate("localStorage.iris_save_auto")
        page.locator("#ending-letter").tap()
        assert page.locator(f"[data-open-letter={lead}]").is_visible()
        page.locator('[data-reply="0"]').tap()
        response = page.locator(".morning-echo p").text_content()
        page.locator("[data-letter-again]").tap()
        page.locator('[data-reply="1"]').tap()
        assert response != page.locator(".morning-echo p").text_content()
        assert page.evaluate("localStorage.iris_save_auto") == original
        page.keyboard.press("Escape")
        assert page.locator("#archive").is_visible()
        page.locator(".archive-close").tap()
        page.locator("#ending-back").tap()
    page.reload()
    page.locator("[data-title=archive]").tap()
    page.locator("[data-tab=letters]").tap()
    assert page.locator("[data-letter]:enabled").count() == 3
    assert page.evaluate("JSON.parse(localStorage.iris_letters)") == dict(silas=1, cain=1, noel=1)
    print("Three epilogues, six replies, ending links, final Noel portrait and persistence passed")


def main():
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        page = browser.new_page(is_mobile=True, has_touch=True, viewport={"width": 320, "height": 568})
        page.set_default_timeout(9000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("requestfailed", lambda r: errors.append((r.url[:70], r.failure)))
        page.context.set_offline(True)
        page.goto(BOOK.as_uri())
        page.wait_for_function("window.__iris?.script.lines.length > 0")
        page.evaluate("""async () => {
            for (const actor of Object.values(CHARACTERS)) {
                for (const src of Object.values(actor.images)) {
                    const img = new Image();
                    img.src = src;
                    await img.decode();
                }
            }
        }""")
        check_settings(page)
        check_archive(page)
        check_letters(page)
        assert not errors, errors


if __name__ == "__main__":
    main()
