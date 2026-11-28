from pathlib import Path
import sys,threading,json
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from video_export import browser_options
from serve import StoryHandler
class Quiet(StoryHandler):
 def log_message(self,*a):pass
s=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())));threading.Thread(target=s.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,**browser_options());page=b.new_page(viewport={'width':1672,'height':941});page.goto('http://127.0.0.1:'+str(s.server_port)+'/?export=1');page.wait_for_function('window.storyEditor');page.evaluate("window.storyEditor.showFrame('ch10/shot-52',0,1)")
  assert page.locator('#chat').is_visible();assert page.locator('#caption').is_visible();assert '그동안 고마웠어.' in page.locator('#line').inner_text();assert '그 역할은 내가 해줄게.' in page.locator('#messages').inner_text();page.screenshot(path='previews/ending-ai-screen.png')
  for key in ['evidence-use','evidence-risks','evidence-clinical-survey','evidence-unsafe-endorsement','closing-message']:
   page.evaluate("key=>window.storyEditor.showFrame('ch10/'+key,0,1)",key)
   assert not page.locator('#chat').is_visible()
   assert page.locator('#caption').is_visible()
   assert page.locator('#evidence-source').is_visible()==(key!='closing-message')
   page.screenshot(path='previews/'+key+'.png')
  frames=page.evaluate('window.storyEditor.frames()')
  assert frames[-1]['start']+frames[-1]['duration']==json.loads(Path('shared-state.json').read_text(encoding='utf-8'))['duration']
  b.close()
 print('PASS: ending phone, evidence citations, closing cards and shared duration')
finally:s.shutdown();s.server_close()

