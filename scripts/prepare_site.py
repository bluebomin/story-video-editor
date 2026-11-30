"""Build a fresh Site only from the verified local source; archive the previous output."""
from pathlib import Path
from datetime import datetime
from PIL import Image
import json,shutil,subprocess
root=Path(__file__).resolve().parents[1]
subprocess.run(['node',str(root/'scripts/check_project.mjs')],cwd=root,check=True)
sites=(root/'.sites').resolve();checkout=sites/'ai-story-team-preview';target=checkout/'dist'
stamp=datetime.now().strftime('%Y%m%d-%H%M%S-%f')
stage=sites/f'build-{stamp}';dist=stage/'dist';dist.mkdir(parents=True)
for name in ['index.html','project.json','editor.json','shared-state.json','현재본.txt','AUDIO-SOURCES.md']:
 shutil.copy2(root/name,dist/name)
for folder in ['player','design','chapters','json','data','releases','audio']:
 shutil.copytree(root/folder,dist/folder,ignore=shutil.ignore_patterns('*.test.mjs','__pycache__','audio-sources'))
for release in (root/'releases').iterdir():
 archive=root/'exports'/(release.name+'.zip')
 if release.is_dir() and archive.is_file():shutil.copy2(archive,dist/'releases'/release.name/archive.name)
for chapter in (dist/'chapters').glob('*/chapter.json'):
 data=json.loads(chapter.read_text(encoding='utf-8'))
 for scene in data['scenes']:
  source=(root/'chapters'/chapter.parent.name/scene['image']).resolve()
  if source.suffix.lower()=='.png':
   dest=(chapter.parent/scene['image']).with_suffix('.webp').resolve();assert dest.is_relative_to(dist.resolve())
   dest.parent.mkdir(parents=True,exist_ok=True)
   previous=(target/dest.relative_to(dist)).resolve()
   if previous.is_file() and source.stat().st_mtime_ns<=previous.stat().st_mtime_ns:shutil.copy2(previous,dest)
   else:Image.open(source).save(dest,'WEBP',quality=90,method=6)
   scene['image']=str(Path(scene['image']).with_suffix('.webp')).replace('\\','/')
  else:
   dest=(chapter.parent/scene['image']).resolve();assert source.is_relative_to(root) and dest.is_relative_to(dist.resolve())
   dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,dest)
  for step in scene.get('steps',[]):
   if isinstance(step,dict) and step.get('image'):
    src=(root/'chapters'/chapter.parent.name/step['image']).resolve();dest=(chapter.parent/step['image']).resolve()
    assert src.is_relative_to(root) and dest.is_relative_to(dist.resolve())
    dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dest)
 chapter.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
f=dist/'json/01-opening.json';d=json.loads(f.read_text(encoding='utf-8'));d['background']=str(Path(d['background']).with_suffix('.webp')).replace('\\','/');f.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
for c in json.loads((dist/'project.json').read_text(encoding='utf-8'))['chapters']:
 f=dist/c['file']
 for s in json.loads(f.read_text(encoding='utf-8'))['scenes']:
  assert (f.parent/s['image']).is_file(),s['image']
  for step in s.get('steps',[]):
   if isinstance(step,dict) and step.get('image'):assert (f.parent/step['image']).is_file(),step['image']
  if s.get('source'):assert (f.parent/s['source']).is_file()
# Both recursive moves are checked to stay within this workspace's .sites directory.
backup=sites/'backups'/f'dist-{stamp}'
assert target.resolve().is_relative_to(sites) and backup.resolve().is_relative_to(sites) and dist.resolve().is_relative_to(sites)
if target.exists():backup.parent.mkdir(exist_ok=True);shutil.move(str(target),str(backup))
shutil.move(str(dist),str(target))
stage.rmdir()
print('PASS: fresh deployment output prepared; previous output archived in .sites/backups')
