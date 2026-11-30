"""Build trimmed, loudness-normalized soundtrack cues from credited free sources."""
from pathlib import Path
import json, subprocess, zipfile
import imageio_ffmpeg
ROOT=Path(__file__).resolve().parents[1]
source=ROOT/'보관/음원원본'; audio=ROOT/'audio';audio.mkdir(exist_ok=True)
ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
# Every fade is baked into the asset, so browser playback and both exporters agree.
cues=[
 ('bgm-isolation','reflective',0,100.8,0,2.5,3,.55,'BGM · 고립감 / Gymnopedie No. 1'),
 ('bgm-ai-comfort','ai-comfort',99.5,78,0,2,3,.48,'BGM · AI의 위로 / Touching Moments Two - Higher'),
 ('bgm-dependence','tension',175.5,65,35,4,4,.42,'BGM · 의존과 불안 / Long Note Two'),
 ('bgm-confrontation','reflective',243.5,18.5,70,.7,2,.40,'BGM · 현실과 마주함 / Gymnopedie No. 1'),
 ('bgm-recovery','recovery',260.5,68,0,2.5,3,.55,'BGM · 상담과 새 친구 / Almost New'),
 ('bgm-ending','recovery',328,53,80,3,5,.32,'BGM · 근거와 마지막 메시지 / Almost New'),
]
clips=[]
for ident,src,start,dur,offset,fadein,fadeout,vol,label in cues:
 dest=audio/(ident+'.mp3')
 filt=f'loudnorm=I=-18:TP=-2:LRA=9,afade=t=in:d={fadein},afade=t=out:st={dur-fadeout}:d={fadeout}'
 subprocess.run([ffmpeg,'-v','error','-y','-ss',str(offset),'-i',str(source/(src+'.mp3')),'-t',str(dur),'-af',filt,'-ar','48000','-ac','2','-b:a','192k',str(dest)],check=True)
 clips.append(dict(id=ident,file='audio/'+dest.name,name=label,start=start,**{'in':0,'out':dur},volume=vol,sourceDuration=dur))
with zipfile.ZipFile(source/'kenney-interface-sounds.zip') as z:
 for dest,original in [('sfx-message','confirmation_001'),('sfx-tap','click_003'),('sfx-phone-close','close_001')]:
  raw=source/(original+'.ogg');raw.write_bytes(z.read('Audio/'+original+'.ogg'))
  subprocess.run([ffmpeg,'-v','error','-y','-i',str(raw),'-af','apad','-t','0.8','-ar','48000','-ac','2',str(audio/(dest+'.wav'))],check=True)
 (source/'Kenney-LICENSE.txt').write_bytes(z.read('License.txt'))
# Only selected reply beats: avoid an alert on every line of dialogue.
for idx,(start,file,vol,label) in enumerate([
 (103.7,'sfx-tap',.32,'휴대폰 · AI 열기'),
 (110.5,'sfx-message',.24,'AI 첫 답장'),
 (163.5,'sfx-message',.22,'AI가 기억한 답장'),
 (214,'sfx-message',.20,'AI의 선제 메시지'),
 (220,'sfx-message',.20,'AI의 위험한 동의'),
 (235.6,'sfx-phone-close',.26,'휴대폰에서 시선을 뗌'),
 (276.2,'sfx-tap',.24,'다시 AI를 켜려는 순간'),
 (278.6,'sfx-phone-close',.26,'앱을 닫고 사람에게 향함'),
]):
 clips.append(dict(id='sfx-'+str(idx+1),file='audio/'+file+'.wav',name='SFX · '+label,start=start,**{'in':0,'out':.8},volume=vol,sourceDuration=.8))
(ROOT/'data/soundtrack-clips.json').write_text(json.dumps(clips,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Prepared',len(clips),'cues')
