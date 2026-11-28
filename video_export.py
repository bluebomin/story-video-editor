"""Render the browser's exact scene/subtitle/chat frames and mix trimmed music."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import zipfile

from serve import StoryHandler

ROOT = Path(__file__).resolve().parent


def finite(value):
    return isinstance(value, (int, float)) and math.isfinite(value)


def read_edit(path, folder, audio_dir=None):
    if path is None:
        return None, []
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            edit = json.loads(archive.read("editor.json").decode("utf-8-sig"))
            tracks = []
            for clip in edit.get("audio", []):
                name = clip.get("file", "")
                if not re.fullmatch(r"audio/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+", name):
                    raise ValueError("Invalid audio file path")
                target = folder / name
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(name) as src, target.open("wb") as dst:
                    shutil.copyfileobj(src, dst)
                tracks.append((clip, target))
    else:
        edit = json.loads(path.read_text(encoding="utf-8-sig"))
        tracks = []
        for clip in edit.get("audio", []):
            base = audio_dir or path.parent
            candidate = base / clip["file"]
            if not candidate.is_file():
                candidate = base / Path(clip.get("name", "")).name
            if not candidate.is_file():
                raise ValueError("Music file missing. Use the music-inclusive project ZIP.")
            tracks.append((clip, candidate))
    for clip, _ in tracks:
        if not all(finite(clip.get(k)) for k in ("start", "in", "out", "volume")):
            raise ValueError("Invalid music timing")
        if clip["start"] < 0 or clip["in"] < 0 or clip["out"] <= clip["in"] or not 0 <= clip["volume"] <= 1:
            raise ValueError("Invalid music trim or volume")
    return edit, tracks


def browser_options():
    # Reuse installed browsers; no separate browser download needed on Windows.
    for name in (
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
    ):
        if Path(name).is_file():
            return {"executable_path": name}
    return {}


def command(args, cwd):
    subprocess.run([str(arg) for arg in args], cwd=cwd, check=True)


def mix_audio(ffmpeg, video, tracks, duration, output, folder, offset=0):
    used = []
    for clip, file in tracks:
        begin, end = clip["start"], clip["start"] + clip["out"] - clip["in"]
        lo, hi = max(begin, offset), min(end, offset + duration)
        if hi > lo:
            used.append((file, clip["in"] + lo - begin, clip["in"] + hi - begin, lo - offset, clip["volume"]))
    if not used:
        shutil.copy2(video, output)
        return
    args = [ffmpeg, "-y", "-v", "error", "-i", video, "-f", "lavfi", "-i",
            "anullsrc=channel_layout=stereo:sample_rate=48000"]
    for file, *_ in used:
        args += ["-i", file]
    filters = [f"[1:a]atrim=duration={duration},asetpts=PTS-STARTPTS[base]"]
    for n, (_, start, end, delay, volume) in enumerate(used):
        filters.append(
            f"[{n+2}:a]atrim=start={start}:end={end},asetpts=PTS-STARTPTS,"
            f"aresample=48000,aformat=channel_layouts=stereo,volume={volume},"
            f"adelay={round(delay*1000)}:all=1[a{n}]"
        )
    inputs = "[base]" + "".join(f"[a{n}]" for n in range(len(used)))
    filters.append(inputs + f"amix=inputs={len(used)+1}:duration=first:normalize=0,alimiter=limit=0.95:level=false[mix]")
    args += ["-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[mix]",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", duration,
             "-movflags", "+faststart", output]
    command(args, folder)


def render(args):
    from playwright.sync_api import sync_playwright
    import imageio_ffmpeg

    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    if args.width < 320 or args.width % 32:
        raise ValueError("Width must be a multiple of 32 (e.g. 1280 or 1920).")
    with tempfile.TemporaryDirectory(prefix="story-cut-") as work:
        folder = Path(work)
        edit, tracks = read_edit(args.project, folder, args.audio_dir)
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StoryHandler, directory=str(ROOT)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(headless=True, **browser_options())
                page = browser.new_page(viewport={"width": args.width, "height": args.width * 9 // 16},
                                        device_scale_factor=1)
                page.goto(f"http://127.0.0.1:{server.server_port}/?export=1")
                page.wait_for_function("window.storyEditor", timeout=30000)
                if edit:
                    page.evaluate("edit => window.storyEditor.applyProject(edit)", edit)
                frames = page.evaluate("window.storyEditor.frames()")
                if args.chapter:
                    frames = [f for f in frames if f["key"].startswith(args.chapter + "/")]
                if not frames:
                    raise ValueError("No frames in selected chapter")
                offset = frames[0]["start"]
                total, concat = 0, []
                animated = page.evaluate("window.storyEditor.hasEffects()")
                if animated:
                    # Sample the same deterministic timeline as preview, at output FPS.
                    total = sum(f["duration"] for f in frames)
                    if args.limit_seconds:
                        total = min(total, args.limit_seconds)
                    count = math.ceil(total * args.fps)
                    # Chapter frames remain contiguous because reordering stays in a chapter.
                    for n in range(count):
                        instant = n / args.fps
                        page.evaluate("t => window.storyEditor.showTime(t)", offset + instant)
                        name = f"frame-{n:07}.png"
                        page.locator("#stage").screenshot(path=str(folder / name), animations="disabled")
                        duration = min(1 / args.fps, total - instant)
                        concat += [f"file '{name}'", f"duration {duration:.9f}"]
                        if n % args.fps == 0:
                            print(f"Rendering effects: {instant:.1f} / {total:.1f}s", flush=True)
                else:
                    for n, frame in enumerate(frames):
                        duration = frame["duration"]
                        if args.limit_seconds:
                            duration = min(duration, args.limit_seconds - total)
                        if duration <= 0:
                            break
                        page.evaluate("f => window.storyEditor.showFrame(f.key, f.stepIndex)", frame)
                        name = f"frame-{n:05}.png"
                        page.locator("#stage").screenshot(path=str(folder / name), animations="disabled")
                        concat += [f"file '{name}'", f"duration {duration:.9f}"]
                        total += duration
                        print(f"Frame {n+1}: {total:.1f}s", flush=True)
                        if args.limit_seconds and total >= args.limit_seconds:
                            break
                browser.close()
        finally:
            server.shutdown()
            server.server_close()
        concat.append(concat[-2])
        concat = [line + "\noption framerate " + str(args.fps) if line.startswith("file ") else line for line in concat]
        (folder / "frames.txt").write_text("\n".join(concat), encoding="utf-8")
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        visual = folder / "visual.mp4"
        command([ffmpeg, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "frames.txt",
                 "-t", total, "-r", args.fps, "-c:v", "libx264", "-preset", "fast", "-crf", "18",
                 "-pix_fmt", "yuv420p", "-movflags", "+faststart", visual], folder)
        mix_audio(ffmpeg, visual, tracks, total, output, folder, offset)
        print(f"Saved: {output} ({total:.2f}s)", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path, nargs="?", help="Downloaded story-project.zip or editor JSON")
    parser.add_argument("--output", "-o", type=Path, default=ROOT / "exports/story.mp4")
    parser.add_argument("--audio-dir", type=Path)
    parser.add_argument("--chapter", help="Optional chapter ID, e.g. ch04")
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--limit-seconds", type=float, help="Short verification render")
    parser.add_argument("--base", action="store_true", help="Render base project without an edit file")
    args = parser.parse_args()
    if args.fps <= 0 or (args.limit_seconds is not None and args.limit_seconds <= 0):
        parser.error("FPS and limit must be positive")
    if args.project is None and not args.base:
        from tkinter import Tk, filedialog
        window = Tk()
        window.withdraw()
        selected = filedialog.askopenfilename(title="편집 프로젝트 ZIP 선택", filetypes=[("Story project", "*.zip *.json")])
        window.destroy()
        if not selected:
            return
        args.project = Path(selected)
    render(args)


if __name__ == "__main__":
    main()
