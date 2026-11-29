"""Long chat stays inside the phone and transition snapshots retain its scroll."""
from pathlib import Path
import sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from serve import StoryHandler
from video_export import browser_options
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
class Quiet(StoryHandler):
    def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,**browser_options())
        page=browser.new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}',wait_until='domcontentloaded')
        page.wait_for_function('window.storyEditor')
        for width,height in [(1440,960),(390,844),(1920,1080)]:
            page.set_viewport_size({'width':width,'height':height})
            for key,step in [('ch04/chat-01-opening',9),('ch05/chat-02-ai-remembers',3),('ch06/chat-03-after-appointment',4)]:
                page.evaluate('(a)=>window.storyEditor.showFrame(a[0],a[1])',[key,step])
                assert page.locator('#chat').evaluate('''phone=>{
                  const r=phone.getBoundingClientRect(),messages=phone.querySelector('#messages'),last=messages.lastElementChild;
                  const mr=messages.getBoundingClientRect(),lr=last.getBoundingClientRect();
                  return mr.top>=r.top && mr.bottom<=r.bottom && lr.bottom<=mr.bottom+1 && lr.right<=r.right+1
                    && getComputedStyle(phone.querySelector('.time-divider')).flexShrink==='0';
                }''')
        # A dissolve must freeze the scrolled viewport, rather than jump to old messages.
        page.evaluate("window.storyEditor.showFrame('ch04/chat-01-opening',9)")
        assert page.locator('#messages').evaluate('e=>e.scrollTop')>0
        assert page.evaluate('''async()=>{
          const {cloneVisual}=await import('./player/visual-clone.mjs');
          const phone=document.querySelector('#chat'),source=phone.querySelector('#messages').lastElementChild;
          const before=source.getBoundingClientRect();
          const copy=cloneVisual(phone);document.querySelector('#stage').append(copy);
          const after=copy.querySelector('.bubble:last-child').getBoundingClientRect();
          const same=Math.abs(before.top-after.top)<1&&Math.abs(before.left-after.left)<1;
          copy.remove();return same;
        }''')
        page.locator('#stage').screenshot(path=str(root/'previews/chat-fixed.png'))
        browser.close()
    print('PASS: desktop/mobile/full-size chat bounds, long messages, and scroll-preserving transition clone')
finally:
    server.shutdown();server.server_close()
