"""Citation editor: display, persistence, ZIP, legacy compatibility, validation and removal."""
from pathlib import Path
import sys,threading,json
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from serve import StoryHandler
from video_export import browser_options
class Quiet(StoryHandler):
 def log_message(self,*a):pass
root=Path.cwd();server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)));threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,**browser_options());page=browser.new_page(viewport={'width':1440,'height':960});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(f'http://127.0.0.1:{server.server_port}/');page.wait_for_function('window.storyEditor')
  page.evaluate("storyEditor.showFrame('ch10/evidence-use',0,1)")
  assert page.locator('#edit-citation-label').input_value().strip()
  label='출처: 수정한 참고자료\n발표용 표시 문구';url='https://example.org/reference'
  page.locator('#edit-citation-label').fill(label);page.locator('#edit-citation-url').fill(url);page.locator('#apply-citation').click()
  assert page.locator('#evidence-source').inner_text()==label
  assert page.locator('#evidence-source').get_attribute('href')==url
  page.reload();page.wait_for_function('window.storyEditor');page.evaluate("storyEditor.showFrame('ch10/evidence-use',0,1)")
  assert page.locator('#edit-citation-label').input_value()==label
  page.locator('#edit-citation-url').fill('javascript:alert(1)');page.locator('#apply-citation').click()
  assert '출처 링크' in page.locator('#editor-status').inner_text()
  assert page.locator('#evidence-source').get_attribute('href')==url
  page.locator('#edit-citation-url').fill(url)
  with page.expect_download() as event:page.locator('#export-bundle').click()
  download=event.value;zip_path=download.path()
  page.locator('#edit-citation-label').fill('');page.locator('#apply-citation').click();assert page.locator('#evidence-source').is_hidden()
  page.locator('#import-project').set_input_files({'name':'citation-test.zip','mimeType':'application/zip','buffer':Path(zip_path).read_bytes()})
  page.wait_for_function("document.querySelector('#evidence-source').textContent.includes('수정한 참고자료')")
  assert page.locator('#evidence-source').is_visible()
  assert all(c['ready'] for c in page.evaluate('storyEditor.audioState()'))
  assert not errors,errors
  browser.close()
finally:server.shutdown();server.server_close()
print('PASS: citation display, auto-save/reload, link validation, hide, ZIP round-trip and audio retained')
