"""Baseline/personal distinction, baseline reset, fixed-server reuse and shared/local equality."""
from pathlib import Path
import sys,threading,json,subprocess,socket,time,urllib.request
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from serve import StoryHandler
from video_export import browser_options
class Quiet(StoryHandler):
 def log_message(self,*a):pass
root=Path.cwd();manifest=json.loads((root/'shared-state.json').read_text(encoding='utf-8'))
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)));threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,**browser_options());page=browser.new_page(viewport={'width':1440,'height':960})
  page.goto(f'http://127.0.0.1:{server.server_port}/');page.wait_for_function('window.storyEditor')
  assert page.locator('#draft-state').get_attribute('data-personal')=='false'
  assert manifest['contentVersion'] in page.locator('#project-release').inner_text()
  base=page.evaluate('window.storyEditor.config()')
  page.locator('#edit-text').fill('개인 편집 상태 확인');page.locator('#apply-step').click()
  assert page.locator('#draft-state').get_attribute('data-personal')=='true'
  page.reload();page.wait_for_function('window.storyEditor');assert page.locator('#draft-state').get_attribute('data-personal')=='true'
  page.on('dialog',lambda d:d.accept());page.locator('#reset-edits').click();page.wait_for_function('window.storyEditor')
  assert page.locator('#draft-state').get_attribute('data-personal')=='false'
  assert page.evaluate('window.storyEditor.config()')==base
  page.evaluate("()=>window.storyEditor.showFrame('ch02/shot-06',0,1)")
  assert page.locator('#image').evaluate('(e)=>decodeURI(e.src)').endswith('11_부모님과_마주앉은_식탁-v2.png')
  page.locator('#stage').screenshot(path='previews/shared-dinner.png')
  # The generated deployment data must produce exactly the same edit snapshot on another origin.
  stage=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root/'.sites/ai-story-team-preview/dist')))
  threading.Thread(target=stage.serve_forever,daemon=True).start()
  try:
   remote=browser.new_page();remote.goto(f'http://127.0.0.1:{stage.server_port}/');remote.wait_for_function('window.storyEditor')
   assert remote.evaluate('window.storyEditor.config()')==base
   assert remote.locator('#draft-state').get_attribute('data-personal')=='false'
   assert remote.locator('#project-release').inner_text()==page.locator('#project-release').inner_text()
  finally:stage.shutdown();stage.server_close()
  browser.close()
finally:server.shutdown();server.server_close()
# Re-launching an already-running local server must retain its origin rather than choose a new port.
with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
command=[sys.executable,'serve.py','--port',str(port),'--no-browser']
process=subprocess.Popen(command,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
 for _ in range(80):
  try:
   with urllib.request.urlopen(f'http://127.0.0.1:{port}/project.json',timeout=.2) as r:
    assert r.headers['Cache-Control']=='no-store';assert json.load(r)['revision']==manifest['revision']
   break
  except OSError:time.sleep(.1)
 else:raise AssertionError('Local server did not start')
 reused=subprocess.run(command,capture_output=True,timeout=5);assert reused.returncode==0,reused.stderr
 assert process.poll() is None
finally:process.terminate();process.wait(timeout=5)
print('PASS: baseline/private status, safe reset, local = deployment snapshots, fixed origin reuse')
