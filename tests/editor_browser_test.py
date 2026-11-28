"""End-to-end authoring, audio timing, persistence, and portable ZIP checks."""
from functools import partial
from http.server import ThreadingHTTPServer
import json
import math
from pathlib import Path
import struct
import sys
import tempfile
import threading
import wave
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from serve import StoryHandler
from video_export import browser_options
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Quiet(StoryHandler):
    def log_message(self, *args):
        pass


def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    (ROOT / "previews").mkdir(exist_ok=True)
    (ROOT / "exports").mkdir(exist_ok=True)
    try:
        with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
            audio = Path(temp) / "test-tone.wav"
            with wave.open(str(audio), "wb") as w:
                w.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
                w.writeframes(b"".join(struct.pack("<h", int(10000 * math.sin(2 * math.pi * 440 * n / 24000))) for n in range(6 * 24000)))
            browser = pw.chromium.launch(headless=True, **browser_options())
            page = browser.new_page(viewport={"width": 1440, "height": 960}, accept_downloads=True)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{server.server_port}"
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("window.storyEditor")
            page.locator("#scenes").select_option("1")
            page.locator("#edit-text").fill("편집 테스트 자막")
            page.locator("#edit-speaker").fill("소녀")
            page.locator("#edit-duration").fill("3")
            page.locator("#apply-step").click()
            assert page.locator("#line").inner_text() == "편집 테스트 자막"
            before = len(page.evaluate("window.storyEditor.frames()"))
            page.locator("#add-step").click()
            assert len(page.evaluate("window.storyEditor.frames()")) == before + 1
            page.locator("#delete-step").click()
            assert len(page.evaluate("window.storyEditor.frames()")) == before
            # Editing chat messages uses the same visible controls.
            page.locator("#chapters").select_option("ch04")
            page.locator("#scenes").select_option("2")
            page.locator("#next").click()
            page.locator("#edit-text").fill("채팅 편집 테스트")
            page.locator("#apply-step").click()
            assert "채팅 편집 테스트" in page.locator("#messages").inner_text()
            page.locator("#chapters").select_option("all")
            page.locator("#restart").click()
            page.locator("#audio-files").set_input_files(str(audio))
            page.wait_for_function("window.storyEditor.config().audio.length === 1")
            card = page.locator(".audio-clip")
            for key, value in [("영상 시작 (초)", "1"), ("원본 시작 (초)", "2"),
                               ("원본 끝 (초)", "4"), ("음량 (0~1)", "0.25")]:
                card.get_by_label("test-tone.wav " + key).fill(value)
                card.get_by_label("test-tone.wav " + key).press("Tab")
            clip = page.evaluate("window.storyEditor.config().audio[0]")
            assert (clip["start"], clip["in"], clip["out"], clip["volume"]) == (1, 2, 4, .25)
            page.locator("#play").click()
            page.wait_for_timeout(1400)
            state = page.evaluate("window.storyEditor.audioState()[0]")
            assert not state["paused"] and 2 <= state["currentTime"] < 4, state
            page.locator("#play").click()
            assert page.evaluate("window.storyEditor.audioState()[0].paused")
            page.reload()
            page.wait_for_function("window.storyEditor")
            assert page.evaluate("window.storyEditor.config().audio.length") == 1
            assert page.evaluate("window.storyEditor.audioState()[0].ready")
            page.locator("#scenes").select_option("1")
            assert page.locator("#line").inner_text() == "편집 테스트 자막"
            page.screenshot(path=str(ROOT / "previews/editor-desktop.png"), full_page=True)
            with page.expect_download() as download:
                page.locator("#export-bundle").click()
            bundle = ROOT / "exports/editor-test-project.zip"
            download.value.save_as(str(bundle))
            with zipfile.ZipFile(bundle) as archive:
                manifest = json.loads(archive.read("editor.json"))
                assert len(manifest["audio"]) == 1
                assert archive.read(manifest["audio"][0]["file"])[:4] == b"RIFF"
            # A clean browser context imports both settings and actual media.
            other = browser.new_context(viewport={"width": 390, "height": 844})
            mobile = other.new_page()
            mobile.goto(url, wait_until="domcontentloaded")
            mobile.wait_for_function("window.storyEditor")
            mobile.locator("#import-project").set_input_files(str(bundle))
            mobile.wait_for_function("window.storyEditor.config().audio.length === 1")
            mobile.locator("#scenes").select_option("1")
            assert mobile.locator("#line").inner_text() == "편집 테스트 자막"
            mobile.screenshot(path=str(ROOT / "previews/editor-mobile.png"), full_page=True)
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
            # A saved draft from the previous deployed defaults must not mask feedback.
            legacy = json.loads((ROOT / "data/base-before-feedback-20261128.json").read_text(encoding="utf-8"))
            legacy["scenes"]["ch01/shot-01"]["steps"][0]["text"] = "preserved personal caption"
            legacy["scenes"]["ch02/shot-09"]["steps"][0]["text"] = "superseded father line"
            migrated_context = browser.new_context()
            migrated_context.add_init_script("localStorage.setItem('story-cut-edit-v1', " + json.dumps(json.dumps(legacy, ensure_ascii=False)) + ");")
            migrated = migrated_context.new_page()
            migrated.goto(url, wait_until="domcontentloaded")
            migrated.wait_for_function("window.storyEditor")
            result = migrated.evaluate("window.storyEditor.config()")
            assert result["scenes"]["ch01/shot-01"]["steps"][0]["text"] == "preserved personal caption"
            assert result["scenes"]["ch02/shot-09"]["steps"][0]["text"] == "요즘 정신과 가는 거 별일 아니야. 한 번 가볼래?"
            assert "ch01/intro-lunch-welcome" not in result["scenes"]
            assert len(result["scenes"]["ch01/intro-lunch-block"]["steps"]) == 1
            assert migrated.locator("#download-previous").is_visible()
            assert not errors, errors
            browser.close()
            print("PASS: subtitles, chat, add/delete, audio trim/play/pause, reload, ZIP, mobile, old-draft migration")
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
