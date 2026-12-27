"""Verify save migration against edited in-memory stories in Chromium."""

from functools import partial
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

from routes import GameServer, Handler, PLAY, ROUTES, SPEED_UP, play


ROOT = Path(__file__).resolve().parents[1]


def verify_positions(page):
    count = page.evaluate("""() => {
        const {lines} = __iris.script;
        const {at, resolve} = IrisAnchors;
        for (let pc = 0; pc < lines.length; pc++) {
            const save = JSON.parse(JSON.stringify({version: 3, pc, anchor: at(pc)}));
            if (resolve(save) !== pc) throw Error('Lost position ' + pc);
        }
        for (const version of [undefined, 1, 2]) {
            if (resolve({version, pc: 5}) !== 5) throw Error('Legacy save rejected');
        }
        for (const save of [{pc: -1}, {pc: lines.length}, {pc: 1.4},
                            {version: 3, pc: 2}, {version: 99, pc: 2, anchor: at(2)}]) {
            if (resolve(save) !== null) throw Error('Unsafe fallback to PC');
        }
        return lines.length;
    }""")
    print(f"Round-tripped {count} positions and checked legacy PC bounds")


def verify_migration(page):
    page.evaluate(SPEED_UP)
    play(page, "bad_ninth", ROUTES["bad_ninth"])
    original = page.evaluate("localStorage.iris_save_auto")
    assert page.evaluate("JSON.parse(localStorage.iris_save_auto).lastDecision.version === 3")

    chapter = (ROOT / "story/chapter2.txt").read_text(encoding="utf-8")
    target = "#c2_bad_name\n"
    line = chapter.split(target)[1].splitlines()[0]

    # Serve different editions without changing any story file on disk.
    def edition(text):
        pattern = "**/story/chapter2.txt*"
        page.unroute(pattern)
        page.route(pattern, lambda route: route.fulfill(body=text, content_type="text/plain; charset=utf-8"))
        page.reload()
        page.wait_for_function("window.__iris?.script.lines.length > 0")

    for replacement in ["", line + "\n" + line]:
        edition(chapter.replace(target + line, target + replacement))
        assert page.evaluate("IrisAnchors.resolve(JSON.parse(localStorage.iris_save_auto)) === null")
        resume = page.locator("#btn-continue")
        if resume.is_enabled():
            resume.click()
        assert page.locator("#title-screen").is_visible()
        assert page.evaluate("localStorage.iris_save_auto") == original

    # Insert a line in the earlier scene, edit a choice caption and move the
    # saved line past a new command. The command must not affect saved stats.
    edition(chapter.replace("#c2_sis_hug\n", "#c2_sis_hug\n古堡的钟响了。\n")
            .replace("? 说出真名 -> c2_bad_name", "? 告诉她我的名字 -> c2_bad_name")
            .replace(target, target + "@set sanity-10\n"))
    page.evaluate(SPEED_UP)
    page.locator("#btn-continue").click()
    assert page.evaluate("__iris.state.pc === __iris.script.labels.c2_bad_name + 2")
    assert page.evaluate("__iris.state.vars.sanity === JSON.parse(localStorage.iris_save_auto).vars.sanity")
    _, title = page.evaluate(PLAY, "")
    assert title == page.evaluate("JSON.parse(localStorage.iris_endings).bad_ninth")
    page.locator("#ending-retry").click()
    assert page.locator("#choices button").count() == 2
    assert "告诉她我的名字" in page.locator("#choices button").first.text_content()
    print("Rejected missing and ambiguous lines, then restored the ending and previous decision")


def main():
    handler = partial(Handler, directory=str(ROOT))
    with GameServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        with pw.chromium.launch() as browser:
            page = browser.new_page(viewport={"width": 390, "height": 844})
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            page.wait_for_function("window.__iris?.script.lines.length > 0")
            verify_positions(page)
            verify_migration(page)
            assert not errors, errors
        server.shutdown()


if __name__ == "__main__":
    main()
