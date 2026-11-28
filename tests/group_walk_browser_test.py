"""Verify per-dialogue illustrations in preview, portable edits, and an encoded video."""
from pathlib import Path
import sys,threading,subprocess
from functools import partial
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from PIL import Image,ImageChops,ImageStat
from video_export import browser_options
from serve import StoryHandler
import imageio_ffmpeg
class Quiet(StoryHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())))
threading.Thread(target=server.serve_forever,daemon=True).start()
out=Path('previews/group-walk');out.mkdir(parents=True,exist_ok=True)
photos=[Path('사진/모둠 책상과 홀로 남은 손-3.png')]+[Path('사진/모둠과하교-20261128')/n for n in ['08A_조심스럽게_의견을_말하다.png','08B_차갑게_선을_긋는_친구들.png','08C_손을_거두고_사과하다.png','09_혼자_눈물을_닦으며_하교하다-v2.png']]
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,**browser_options());page=browser.new_page(viewport={'width':1440,'height':960},accept_downloads=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(f'http://127.0.0.1:{server.server_port}/');page.wait_for_function('window.storyEditor')
  cases=[('ch01/shot-04',0,0),('ch01/shot-04',1,1),('ch01/shot-04',2,2),('ch01/shot-04',3,3),('ch01/shot-04',4,3),('ch01/walk-home-alone',0,4)]
  for key,step,i in cases:
   page.evaluate('([key,step])=>window.storyEditor.showFrame(key,step)',[key,step])
   assert page.locator('#image').evaluate('(e)=>decodeURI(e.src)').endswith(photos[i].name)
   page.locator('#stage').screenshot(path=str(out/f'preview-{i}.png'))
  frames=page.evaluate('window.storyEditor.frames()');keys=list(dict.fromkeys(f['key'] for f in frames))
  assert keys[7:10]==['ch01/shot-04','ch01/walk-home-alone','ch01/shot-05']
  page.evaluate("""async()=>{
   const edit=window.storyEditor.config();
   for(const [key,value] of Object.entries(edit.scenes))if(key.startsWith('ch01/')){
    for(const step of value.steps)step.duration=.4;
    if(value.effects)value.effects={transition:'none',duration:.4,motion:'none',outro:0};
   }
   await window.storyEditor.applyProject(edit);
  }""")
  frames=page.evaluate('window.storyEditor.frames()');page.locator('#video-scope').select_option('chapter')
  with page.expect_download(timeout=120000) as pending:page.locator('#export-video').click()
  target=out/pending.value.suggested_filename;pending.value.save_as(str(target));assert not errors,errors;browser.close()
 ff=imageio_ffmpeg.get_ffmpeg_exe()
 candidates=[Image.open(f).convert('RGB').resize((1280,720)).crop((0,0,1280,500)) for f in photos]
 for key,step,i in cases:
  f=next(f for f in frames if f['key']==key and f['stepIndex']==step)
  output=out/f'encoded-{i}.png'
  subprocess.run([ff,'-y','-v','error','-i',str(target),'-ss',str(f['start']+.2),'-frames:v','1',str(output)],check=True)
  actual=Image.open(output).convert('RGB').crop((0,0,1280,500))
  scores=[sum(ImageStat.Stat(ImageChops.difference(actual,c)).mean) for c in candidates]
  assert scores.index(min(scores))==i,(i,scores)
 print('PASS: four page-8 images, inserted walk, portable paths, and all five images in MP4')
finally:server.shutdown();server.server_close()
