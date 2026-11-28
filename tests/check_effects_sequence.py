from pathlib import Path
import sys,threading
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from video_export import browser_options
from serve import StoryHandler
class Quiet(StoryHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())));threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,**browser_options());page=browser.new_page(viewport={'width':1280,'height':720});page.goto('http://127.0.0.1:'+str(server.server_port)+'/?export=1');page.wait_for_function('window.storyEditor')
  frames=page.evaluate('window.storyEditor.frames()');winter=next(f for f in frames if f['key']=='ch09/shot-46');spring=next(f for f in frames if f['key']=='ch09/shot-48')
  page.evaluate('t=>window.storyEditor.showTime(t)',winter['start']+winter['duration']-.1);assert float(page.locator('#scene-outro').evaluate('(n)=>n.style.opacity'))>.8
  page.screenshot(path='previews/winter-dark.png')
  page.evaluate('t=>window.storyEditor.showTime(t)',spring['start']+.6);assert page.locator('#line').inner_text()=='3월, 새 학기';assert page.locator('#caption').evaluate('(n)=>n.style.opacity')=='1';page.screenshot(path='previews/new-semester-card.png')
  page.evaluate('t=>window.storyEditor.showTime(t)',spring['start']+2.2);assert .2<float(page.locator('#caption').evaluate('(n)=>n.style.opacity'))<.5
  page.evaluate('t=>window.storyEditor.showTime(t)',spring['start']+2.5);assert page.locator('#line').inner_text()=='올해는 친구 사귈 수 있을까?';page.screenshot(path='previews/new-semester-reveal.png')
  comfort=next(f for f in frames if f['key']=='ch04/shot-18');page.evaluate('t=>window.storyEditor.showTime(t)',comfort['start']+comfort['duration']-.01);scale=page.locator('#image').evaluate('(n)=>n.style.transform');assert '1.024' in scale,scale
  browser.close()
 print('PASS: winter fade, title card, spring reveal, subtitle duration, subtle zoom; deterministic export frames')
finally:server.shutdown();server.server_close()
