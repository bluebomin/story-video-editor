"""Exercise drag order, deterministic effects, persistence and export settings."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import json
import sys
import threading
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from serve import StoryHandler
from video_export import browser_options
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Quiet(StoryHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,**browser_options())
        page=browser.new_page(viewport={'width':1440,'height':1000})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}')
        page.wait_for_function('window.storyEditor')
        original=page.evaluate('storyEditor.config().order[0].keys')
        cards=page.locator('.scene-group').first.locator('.scene-card')
        cards.nth(0).drag_to(cards.nth(1))
        order=page.evaluate('storyEditor.config().order[0].keys')
        assert order[:2]==[original[1],original[0]],order
        page.locator('#effect-transition').select_option('dissolve')
        page.locator('#effect-motion').select_option('zoom-in')
        page.locator('#effect-duration').fill('0.8')
        page.locator('#apply-effects').click()
        config=page.evaluate('storyEditor.config()')
        key=original[0]
        assert config['scenes'][key]['effects']['transition']=='dissolve'
        frames=page.evaluate('storyEditor.frames()')
        start=next(f['start'] for f in frames if f['key']==key)
        page.evaluate('t=>storyEditor.showTime(t)',start+0.4)
        opacity=float(page.locator('.effect-overlay').evaluate('(e)=>e.style.opacity'))
        assert abs(opacity-0.5)<0.001,opacity
        scale=page.locator('#image').evaluate('(e)=>e.style.transform')
        assert scale!='scale(1)',scale
        page.locator('#stage').screenshot(path=str(ROOT/'previews/effects-dissolve.png'))
        page.evaluate('t=>storyEditor.showTime(t)',start+1)
        assert page.locator('.effect-overlay').is_hidden()
        page.reload();page.wait_for_function('window.storyEditor')
        restored=page.evaluate('storyEditor.config()')
        assert restored['order']==config['order']
        assert restored['scenes'][key]['effects']==config['scenes'][key]['effects']
        # Put a fade and zoom on the first scene for a short MP4 verification render.
        first=restored['order'][0]['keys'][0]
        restored['scenes'][first]['effects']={'transition':'fade','motion':'zoom-in','duration':0.8}
        (ROOT/'exports/effects-test.json').write_text(json.dumps(restored,ensure_ascii=False),encoding='utf-8')
        page.evaluate('edit=>storyEditor.applyProject(edit)',restored)
        page.evaluate('()=>storyEditor.showTime(0)')
        # A paused first frame stays visible for editing; export mode uses the full fade.
        assert page.locator('.effect-overlay').is_hidden()
        page.evaluate('()=>storyEditor.showTime(0.4)')
        assert abs(float(page.locator('.effect-overlay').evaluate('(e)=>e.style.opacity'))-.5)<.001
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(ROOT/'previews/effects-mobile.png'),full_page=True)
        assert not errors,errors
        browser.close()
    print('PASS: drag order, dissolve, fade, zoom, persistence, mobile, export settings')
finally:
    server.shutdown();server.server_close()
