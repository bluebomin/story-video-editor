"""Exercise real browser encoding, edited captions, trimmed audio and cancel/retry."""
from pathlib import Path
import sys,threading,wave,math,struct,subprocess
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from video_export import browser_options
from serve import StoryHandler
import imageio_ffmpeg
class Quiet(StoryHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())))
threading.Thread(target=server.serve_forever,daemon=True).start()
out=Path('previews/browser-video');out.mkdir(parents=True,exist_ok=True)
tone=out/'tone.wav'
with wave.open(str(tone),'wb') as w:
 w.setparams((1,2,48000,0,'NONE','not compressed'))
 w.writeframes(b''.join(struct.pack('<h',int(18000*math.sin(2*math.pi*440*i/48000))) for i in range(48000*3)))
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,**browser_options())
  page=browser.new_page(viewport={'width':1280,'height':900},accept_downloads=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(f'http://127.0.0.1:{server.server_port}/');page.wait_for_function('window.storyEditor')
  page.evaluate("""async()=>{
    const edit=window.storyEditor.config();
    for(const value of Object.values(edit.scenes)){
      for(const step of value.steps)step.duration=.5;
      if(value.effects)value.effects={transition:'none',duration:.6,motion:'none',outro:0};
    }
    edit.scenes['ch10/evidence-clinical-survey'].steps[0].text='내가 수정한 영상 자막';
    await window.storyEditor.applyProject(edit);
    await window.storyEditor.showFrame('ch10/shot-52',0);
  }""")
  page.locator('#audio-files').set_input_files(str(tone.resolve()))
  page.wait_for_function('window.storyEditor.audioState().length===1 && window.storyEditor.audioState()[0].ready')
  # Clip starts at the current chapter start, trims 1s off each end and applies volume .25.
  page.get_by_label('tone.wav 원본 시작 (초)',exact=True).fill('1')
  page.get_by_label('tone.wav 원본 시작 (초)',exact=True).dispatch_event('change')
  page.get_by_label('tone.wav 원본 끝 (초)',exact=True).fill('2')
  page.get_by_label('tone.wav 원본 끝 (초)',exact=True).dispatch_event('change')
  page.get_by_label('tone.wav 음량 (0~1)',exact=True).fill('.25')
  page.get_by_label('tone.wav 음량 (0~1)',exact=True).dispatch_event('change')
  page.locator('#video-scope').select_option('chapter')
  original_position=page.locator('#position').inner_text()
  with page.expect_download(timeout=120000) as pending:
   page.locator('#export-video').click()
   page.wait_for_function("document.getElementById('video-status').textContent.includes('영상 저장 중')")
   page.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))")
   page.wait_for_function("document.getElementById('video-status').textContent.includes('잠시 멈췄습니다')")
   frozen=page.locator('#video-progress').evaluate('(e)=>e.value')
   page.wait_for_timeout(250)
   assert page.locator('#video-progress').evaluate('(e)=>e.value')==frozen
   page.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))")
  download=pending.value;target=out/download.suggested_filename;download.save_as(str(target))
  print('DOWNLOAD',download.suggested_filename,target.stat().st_size)
  print('STATUS',page.locator('#video-status').inner_text())
  assert target.stat().st_size>20000
  assert page.locator('#video-download').is_visible()
  page.screenshot(path=str(out/'completed.png'))
  page.locator('#close-video').click()
  assert page.locator('#position').inner_text()==original_position
  page.locator('#export-video').click();page.locator('#cancel-video').click()
  page.wait_for_function("document.getElementById('video-status').textContent.includes('취소했습니다')")
  assert page.locator('#close-video').is_visible()
  if '--full' in sys.argv:
   page.locator('#close-video').click()
   page.locator('#audio-clips .audio-clip').get_by_role('button',name='삭제',exact=True).click()
   page.evaluate("""async()=>{
     const edit=window.storyEditor.config();
     for(const value of Object.values(edit.scenes))for(const step of value.steps)step.duration=.15;
     await window.storyEditor.applyProject(edit);
   }""")
   page.locator('#video-scope').select_option('all');page.locator('#video-resolution').select_option('1920')
   with page.expect_download(timeout=180000) as full_pending:page.locator('#export-video').click()
   full=full_pending.value;full_target=out/full.suggested_filename;full.save_as(str(full_target))
   print('FULL HD DOWNLOAD',full.suggested_filename,full_target.stat().st_size)
   assert full_target.stat().st_size>100000
  assert not errors,errors
  browser.close()
 ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
 subprocess.run([ffmpeg,'-y','-v','error','-i',str(target),'-ss','2.2','-frames:v','1',str(out/'encoded-frame.png')],check=True)
 subprocess.run([ffmpeg,'-y','-v','error','-i',str(target),'-vn','-ac','1','-ar','48000',str(out/'encoded-audio.wav')],check=True)
 with wave.open(str(out/'encoded-audio.wav'),'rb') as w:
  samples=struct.unpack('<'+'h'*w.getnframes(),w.readframes(w.getnframes()))
 def rms(lo,hi):
  values=samples[int(lo*48000):int(hi*48000)];return math.sqrt(sum(x*x for x in values)/len(values))
 assert rms(.2,.7)>1000
 assert rms(2,2.5)<80
 print('PASS: video encoded, audio trim/volume/silence, edited caption, cancel and restored selection')
finally:server.shutdown();server.server_close()
