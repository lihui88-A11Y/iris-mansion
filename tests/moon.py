"""Play all six moonlit dates in the standalone game with touch input offline."""

import re

from playwright.sync_api import expect, sync_playwright

from offline import BOOK
from routes import PLAY, ROUTES, SPEED_UP


def main_progress(page):
    return page.evaluate("""() => Object.fromEntries(
        Object.keys(localStorage)
            .filter(k => /^iris_(save_.*|endings|letters|cg)$/.test(k))
            .map(k => [k, localStorage.getItem(k)]))""")


def prepare_progress(page):
    # Use a real manual save, ending and reply to catch accidental shared writes.
    page.evaluate(SPEED_UP)
    page.locator("[data-title=new]").tap()
    page.locator("#name-ok").tap()
    page.locator("#btn-skip").tap()
    page.wait_for_selector("#choices button")
    page.locator("[data-act=menu]").tap()
    page.locator("[data-m=save]").tap()
    page.locator('[data-slot="1"]').tap()
    page.locator("#panel-close").tap()
    page.evaluate(PLAY, ROUTES["he_silas"])
    page.locator("#ending-letter").tap()
    page.locator('[data-reply="0"]').tap()
    page.locator(".archive-close").tap()
    page.locator("#ending-back").tap()
    original = main_progress(page)
    assert {"iris_save_auto", "iris_save_1", "iris_endings", "iris_letters"} <= original.keys()
    page.reload()  # Restore normal browser timing for gestures, transitions and music.
    return original


def advance(moon, target):
    # Use real taps rather than invoking handlers behind a hidden or covered UI.
    next_line = moon.locator("[data-moon-next]")
    stop = moon.locator(target).first
    for _ in range(40):
        next_line.or_(stop).first.wait_for(state="visible")
        if stop.is_visible():
            return
        next_line.tap()
    raise AssertionError(f"Dialogue did not reach {target}")


def check_count(moon, total):
    expect(moon.locator("[data-count]")).to_contain_text(re.compile(rf"{total}\s*/\s*6"))


def play_date(moon, actor, path):
    moon.locator(f"[data-date={actor}]").tap()
    advance(moon, "[data-path]")
    expect(moon.locator("[data-path]")).to_have_count(2)
    moon.locator(f'[data-path="{path}"]').tap()
    advance(moon, "[data-step]")
    for step in range(3):
        moon.locator(f'[data-step="{step}"]').tap()
    advance(moon, "[data-award]")
    award = moon.evaluate("(_, [id, i]) => MOON_STORIES[id].choices[i].token", [actor, path])
    expect(moon.locator("[data-award]")).to_contain_text(award)
    moon.locator("[data-moon-home]").tap()
    return award


def verify_photo(page, moon):
    moon.locator("[data-box]").tap()
    expect(moon.locator("[data-memory]")).to_have_count(6)
    moon.locator("[data-memory]").last.tap()
    moon.locator("[data-show-art]").tap()
    page.keyboard.press("Escape")
    expect(moon.locator("[data-award]")).to_be_visible()
    page.keyboard.press("Escape")
    moon.locator("[data-photo]").tap()
    advance(moon, "[data-shutter]")
    moon.locator("[data-shutter]").tap()
    expect(moon.locator(".moon-reward")).to_contain_text("没数到的三")
    moon.locator("[data-show-art]").tap()
    expect(moon.locator(".moon-reward")).to_be_hidden()
    moon.locator("[data-show-art]").tap()
    moon.locator(".moon-reward [data-box]").tap()
    moon.locator("[data-moon-home]").tap()
    check_count(moon, 6)
    print("All six keepsakes unlocked the group photo. Full art and back navigation passed.")


def main():
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        page = browser.new_page(is_mobile=True, has_touch=True, viewport={"width": 320, "height": 568})
        page.set_default_timeout(9000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("requestfailed", lambda req: errors.append((req.url[:70], req.failure)))
        page.context.set_offline(True)
        page.goto(BOOK.as_uri())
        original = prepare_progress(page)
        page.locator("[data-title=settings]").tap()
        page.locator('[data-option=size][data-value="2"]').tap()
        page.locator('[data-option=speed][data-value="3"]').tap()
        page.locator("[data-exit]").tap()
        page.locator("[data-title=moon]").tap()
        moon = page.locator("#moon")
        check_count(moon, 0)
        page.wait_for_function("document.querySelector('#moon-music').currentTime > 0")
        page.evaluate("""async () => {
            for (const src of [MOON_PHOTO, MOON_TOKENS, ...Object.values(MOON_ART).flatMap(Object.values)]) {
                const img = new Image();
                img.src = src;
                await img.decode();
            }
        }""")
        moon.locator("[data-box]").tap()
        expect(moon.locator("[data-photo]")).to_have_count(0)
        moon.locator("[data-moon-home]").tap()

        found = set()
        for path in (0, 1):
            if path == 1:
                page.set_viewport_size({"width": 844, "height": 390})
            for actor in ("silas", "cain", "noel"):
                award = play_date(moon, actor, path)
                assert award not in found, (actor, path, award)
                found.add(award)
                check_count(moon, len(found))
                assert main_progress(page) == original
                assert not errors, errors
                print(actor, path, award, flush=True)

        moon.locator("[data-moon-close]").tap()
        expect(moon).to_be_hidden()
        page.wait_for_function("document.querySelector('#moon-music').paused")
        page.locator("[data-title=settings]").tap()
        page.locator("[data-switch=score]").tap()
        page.locator("[data-exit]").tap()
        page.reload()
        page.locator("[data-title=moon]").tap()
        check_count(moon, 6)
        verify_photo(page, moon)
        assert page.evaluate("document.querySelector('#moon-music').paused")
        assert main_progress(page) == original
        assert not errors, errors
        print("Six keepsakes persisted offline. Main saves, endings, CGs and letters stayed intact.")


if __name__ == "__main__":
    main()
