"""Verify shared audio loading, old-draft migration, ZIP restore and playback."""
from pathlib import Path
import sys,threading,json
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from serve import StoryHandler
from video_export import browser_options
class Quiet(StoryHandler):
 def log_message(self,*a): pass
root=Path.cwd();server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}/'
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,**browser_options());page=browser.new_page(viewport={'width':1440,'height':960});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url);page.wait_for_function('window.storyEditor',timeout=30000)
  assert len(page.evaluate('storyEditor.config().audio'))==14
  assert all(x['ready'] for x in page.evaluate('storyEditor.audioState()'))
  assert page.locator('#draft-state').get_attribute('data-personal')=='false'
  for t in [8,115,190,250,305,350]:
   page.evaluate('(t)=>storyEditor.showTime(t)',t);page.locator('#play').click();page.wait_for_timeout(600)
   assert any(x['ready'] and not x['paused'] and x['currentTime']>0 for x in page.evaluate('storyEditor.audioState()')),t
   page.locator('#play').click()
  page.evaluate('storyEditor.showTime(377)');page.locator('#stage').screenshot(path='previews/soundtrack-credits.png')
  old=json.loads((root/'data/base-before-final1-soundtrack-20261129-v20.json').read_text(encoding='utf-8'))
  page.evaluate('(e)=>localStorage.setItem("story-cut-edit-v1",JSON.stringify(e))',old);page.reload();page.wait_for_function('window.storyEditor');assert len(page.evaluate('storyEditor.config().audio'))==14
  page.locator('#import-project').set_input_files(str(root/'exports/최종본1.zip'));page.wait_for_function('storyEditor.audioState().length===14 && storyEditor.audioState().every(c=>c.ready)')
  assert not errors,errors
  browser.close()
finally: server.shutdown();server.server_close()
print('PASS: 14 shared clips loaded; six musical sections played; old silent draft gained music; ZIP audio restored; no browser errors')
