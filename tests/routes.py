"""Play all endings through the browser. Run with Python 3 and Playwright Chromium."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


# Each digit selects a visible choice (1-based), including the castle map.
ROUTES = {
    "bad_eighth": "1122221242211223211134",
    "bad_ninth": "1312113213122112111111",
    "no_one": "1233111222321333132222212212",
    "he_silas": "11321212311123311232123213213221221111",
    "be_silas": "221211231123122111221351121211221231223",
    "ne_silas": "31213312112123131111221331123121113211",
    "te_silas": "233311111121332112311242331233212121211",
    "he_cain": "1333132223221121212125221223222122131",
    "be_cain": "13122132122322222121333133212212111313",
    "ne_cain": "3232122232422332223135233131223312131",
    "te_cain": "33112313112331221133352312122111331111",
    "he_noel": "11132232223111131331321322313112112121",
    "be_noel": "3311233212133313121221213211311113214",
    "ne_noel": "1121323122123121123342122111222122222",
    "te_noel": "121213311213233312211241122113221221311",
}
CG = {"cg_silas_memory", "cg_cain_cross", "cg_noel_hands"}

# Accelerate scene timers and input guards without changing story data.
SPEED_UP = """() => {
    const now = Date.now();
    const start = performance.now();
    const delay = window.setTimeout;
    Date.now = () => now + Math.floor((performance.now() - start) * 200);
    window.setTimeout = (fn, ms, ...args) => delay(fn, ms / 200, ...args);
}"""

# Batch DOM clicks, yielding to the browser for timed events.
PLAY = """async path => {
    const game = document.querySelector('#game');
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    let chosen = 0;
    for (let i = 0; i < 5000; i++) {
        if (document.querySelector('#ending-screen:not(.hidden)')) {
            await wait(2200);
            return [chosen, document.querySelector('#ending-title').textContent];
        }
        const letter = document.querySelector('#letter:not(.hidden)');
        const options = document.querySelectorAll('#choices button, #map:not(.hidden) button');
        if (letter) {
            await wait(1000);
            letter.click();
        } else if (options.length) {
            const target = options[Number(path[chosen]) - 1];
            if (!target) throw Error('Invalid choice at step ' + (chosen + 1));
            await wait(1000);
            target.click();
            chosen++;
        } else {
            const pc = window.__iris.state.pc;
            game.click();
            if (pc === window.__iris.state.pc) game.click();
            if (pc === window.__iris.state.pc) await wait(1600);
        }
    }
    throw Error('No ending reached after ' + chosen + ' choices');
}"""


def play(page, expected, path):
    page.locator('[data-title="new"]').click()
    page.locator('#name-ok').click()
    chosen, title = page.evaluate(PLAY, path)
    records = page.evaluate("JSON.parse(localStorage.iris_endings)")
    assert chosen == len(path) and records.get(expected) == title, (expected, chosen, title)
    print(expected, title, flush=True)
    page.locator("#ending-back").click()


def verify_archive(page, titles):
    page.reload()
    page.locator('[data-title="archive"]').click()
    for tab, entries in (("endings", ROUTES), ("cg", CG)):
        page.locator(f'[data-tab="{tab}"]').click()
        found = page.locator("#archive-shelf .found[data-entry]")
        ids = found.evaluate_all("buttons => buttons.map(b => b.dataset.entry)")
        assert sorted(ids) == sorted(entries), (tab, ids)
        found.first.click()
        if tab == "cg":
            page.locator("#archive-detail img").evaluate("img => img.decode()")
        else:
            assert page.locator("#archive-detail h3").text_content() == titles[ids[0]]
        page.locator(".detail-back").click()
    page.locator(".archive-close").click()


def verify_scenes(page):
    # Decode each lazy background before the accelerated route changes scenes
    # faster than Chromium can finish its first network request.
    page.evaluate("""async () => {
        for (const path of Object.values(BACKGROUNDS).filter(Boolean)) {
            const image = new Image();
            image.src = path;
            await image.decode();
        }
    }""")
    page.locator('[data-title="new"]').click()
    page.locator("#name-ok").click()
    page.wait_for_function("document.querySelector('#castle-music').currentTime > 0")
    page.locator("[data-act=menu]").click()
    page.locator("[data-m=archive]").click()
    page.wait_for_function("""() => document.querySelector('#archive-music').currentTime > 0 &&
        document.querySelector('#castle-music').paused""")
    page.locator(".music-switch").click()
    page.wait_for_function("document.querySelector('#archive-music').paused")
    assert page.locator("#castle-music").evaluate("player => player.paused")
    page.locator(".archive-close").click()
    page.wait_for_function("!document.querySelector('#castle-music').paused")
    page.locator("[data-act=menu]").click()
    page.locator("[data-m=title]").click()
    page.wait_for_function("document.querySelector('#castle-music').paused")
    print("Decoded all backgrounds and verified main, archive and title music transitions")


def verify_retry(page):
    # Continue from the autosave just after the final choice, then choose again.
    page.locator("#btn-continue").click()
    page.evaluate(SPEED_UP)
    _, title = page.evaluate(PLAY, "")
    assert title == page.evaluate("JSON.parse(localStorage.iris_endings).te_noel")
    page.locator("#ending-retry").click()
    assert page.locator("#choices button").count() >= 4
    _, title = page.evaluate(PLAY, "2")
    assert title == page.evaluate("JSON.parse(localStorage.iris_endings).he_noel")
    assert len(page.evaluate("JSON.parse(localStorage.iris_endings)")) == len(ROUTES)


def verify_autosave(page):
    page.reload()
    page.evaluate(SPEED_UP)
    page.locator('[data-title="new"]').click()
    page.locator("#name-ok").click()
    page.wait_for_selector("#hud:not(.hidden)")
    page.locator("#btn-skip").click()
    page.wait_for_selector("#choices button")
    page.locator("#choices button").first.click()
    saved = page.evaluate("JSON.parse(localStorage.iris_save_auto)")
    assert saved["vars"]["cain"] == 6
    assert saved["lastDecision"]["vars"]["cain"] == 0
    for version in (3, 2, 1):
        if version == 2:
            saved["version"] = 2
            saved.pop("anchor")
            page.evaluate("save => localStorage.iris_save_auto = JSON.stringify(save)", saved)
        if version == 1:
            saved["pc"] = saved.pop("lastDecision")["pc"]
            del saved["version"]
            page.evaluate("save => localStorage.iris_save_auto = JSON.stringify(save)", saved)
        page.reload()
        page.locator("#btn-continue").click()
        assert page.evaluate("window.__iris.state.vars.cain") == 6
        assert page.locator("#choices button").count() == 0
        assert page.evaluate("window.__iris.state.pc === window.__iris.script.labels.gate_truth + 1")


def verify_interactions(page):
    # Use the real reply duration instead of shrinking it to 21 ms.
    page.locator("#game").evaluate("game => game.click()")
    page.wait_for_selector("[data-touch=cain]:visible")
    state = page.evaluate("JSON.stringify(window.__iris.state)")
    page.locator("[data-touch=cain]").click()
    assert page.locator(".touch-reply").text_content()
    assert page.evaluate("JSON.stringify(window.__iris.state)") == state
    page.evaluate(SPEED_UP)
    for _ in range(2):
        page.locator("#btn-skip").click()
        page.locator("#choices button").first.click()
    page.locator("#btn-skip").click()
    page.wait_for_selector("#choices button.fallback")
    assert page.locator(".choice-clock").is_hidden()
    before = page.evaluate("window.__iris.state.vars.sanity")
    page.locator("[data-act=menu]").click()
    page.locator("[data-m=timed]").click()
    page.locator("#panel-close").click()
    page.wait_for_function("document.querySelector('.choice-clock b').textContent.length > 0")
    page.locator("[data-act=menu]").click()
    paused = page.locator(".choice-clock b").text_content()
    page.locator("[data-m=archive]").click()
    page.wait_for_timeout(1300)
    assert page.locator(".choice-clock b").text_content() == paused
    page.locator(".archive-close").click()
    page.wait_for_selector(".choice-clock", state="detached", timeout=16000)
    assert page.evaluate("window.__iris.state.vars.sanity") == before - 5


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class GameServer(ThreadingHTTPServer):
    request_queue_size = 32


def main():
    handler = partial(Handler, directory=str(Path(__file__).resolve().parents[1]))
    with GameServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        with pw.chromium.launch() as browser:
            page = browser.new_page(viewport={"width": 390, "height": 844})
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("requestfailed", lambda req: errors.append((req.url, req.failure)))
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            page.wait_for_function("window.__iris?.script.lines.length > 0")
            verify_scenes(page)
            page.evaluate(SPEED_UP)
            for ending in sorted(ROUTES, key=lambda key: key == "te_noel"):
                play(page, ending, ROUTES[ending])
                assert not errors, errors
            titles = page.evaluate("JSON.parse(localStorage.iris_endings)")
            assert set(titles) == set(ROUTES)
            assert set(page.evaluate("JSON.parse(localStorage.iris_cg || '{}')")) == CG
            verify_archive(page, titles)
            verify_retry(page)
            verify_autosave(page)
            verify_interactions(page)
            assert not errors, errors
            print(f"Passed {len(ROUTES)} endings, {len(CG)} CGs, retry, v1/v2/v3 autosaves, touch and timer")
        server.shutdown()


if __name__ == "__main__":
    main()
