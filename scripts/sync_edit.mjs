import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {basename} from 'node:path';
import {createHash} from 'node:crypto';
import {loadProject} from '../player/project.mjs';
import {allScenes,snapshotProject,migrateEdit,applyEdit,timeline,validateEdit} from '../player/edit-model.mjs';
import {packBundle,unpackBundle} from '../player/bundle.mjs';
import {mergeIncoming} from './merge-edits.mjs';
const [input,revision]=process.argv.slice(2);
if(!input||!revision||!/^[-a-z0-9]+$/.test(revision))throw Error('Usage: node scripts/sync_edit.mjs <project.zip|editor.json> <new-revision>');
const root=new URL('../',import.meta.url),projectURL=new URL('project.json',root);
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const put=async(p,v)=>writeFile(p,JSON.stringify(v,null,2)+'\n');
const bytes=await readFile(input);
const bundle=input.toLowerCase().endsWith('.zip')?await unpackBundle(new Blob([bytes])):null;
const incoming=bundle?JSON.parse(await bundle.get('editor.json').text()):JSON.parse(bytes.toString('utf8'));
const config=await read(projectURL),project=await loadProject(projectURL,read),before=snapshotProject(project);
if(config.revision===revision)throw Error('Choose a new revision instead of overwriting migration history.');
let base=await read(new URL('data/latest-user-edit.json',root));
if(base.revision!==incoming.revision){
 const previous=config.previousDefaultsByRevision?.[incoming.revision];
 base=incoming.revision===project.revision?before:previous?await read(new URL(previous,root)):null;
 if(!base)throw Error('Missing source baseline; review this draft before importing.');
}
validateEdit(incoming,project);
const audio=mergeIncoming(base.audio??[],incoming.audio,before.audio);
const mediaFiles=new Map();
for(const clip of audio){
 const blob=bundle?.get(clip.file);
 mediaFiles.set(clip.file,blob?new Uint8Array(await blob.arrayBuffer()):await readFile(new URL(clip.file,root)));
}
const scenes=mergeIncoming(base.scenes,incoming.scenes,before.scenes);
const order=migrateEdit(incoming,project,base).edit.order;
applyEdit(project,{...before,scenes,order});
const baseline=`data/base-before-${revision}.json`;
await put(new URL(baseline,root),before);
for(const entry of config.chapters){
 const url=new URL(entry.file,root),raw=await read(url),chapter=project.chapters.find(c=>c.id===entry.id);
 const originals=new Map(raw.scenes.map(s=>[s.id,s]));
 raw.scenes=chapter.scenes.map(s=>{
  const r=originals.get(s.id);
  if(s.type==='chat'){r.introDuration=s.steps[0].duration;r.durations=s.steps.slice(1).map(t=>t.duration);}
  else r.steps=structuredClone(s.steps);
  if(s.effects)r.effects=structuredClone(s.effects);else delete r.effects;
  if(Object.hasOwn(s,'citation'))r.citation=structuredClone(s.citation);
  return r;
 });
 for(const s of chapter.scenes.filter(s=>s.type==='chat')){
  const r=originals.get(s.id);
  if(r.source){const u=new URL(r.source,url),chat=await read(u);chat.beats=s.chat.beats;await put(u,chat);}else r.chat=s.chat;
 }
 await put(url,raw);
}
await mkdir(new URL('audio/',root),{recursive:true});
for(const [file,data] of mediaFiles)await writeFile(new URL(file,root),data);
config.audio=audio;
config.previousDefaultsByRevision[config.revision]=baseline;config.previousDefaults=baseline;config.revision=revision;
config.contentVersion=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());
await put(projectURL,config);
const final=await loadProject(projectURL,read),edit=snapshotProject(final),frames=timeline(allScenes(final));
const duration=frames.at(-1).start+frames.at(-1).duration;
await put(new URL('editor.json',root),edit);await put(new URL('data/latest-user-edit.json',root),incoming);
const release=new URL(`releases/${config.release}/`,root);await mkdir(release,{recursive:true});
const hash=data=>createHash('sha256').update(data).digest('hex');
const manifest={name:config.release,revision,contentVersion:config.contentVersion,sceneCount:allScenes(final).length,duration,source:basename(input),sourceSha256:hash(bytes),editorSha256:hash(JSON.stringify(edit)),imageRevisions:{'walk-home-alone':'walk-proportions-v2','shot-06':'dinner-facing-v2'}};
await put(new URL('editor.json',release),edit);await put(new URL('manifest.json',release),manifest);
await put(new URL('shared-state.json',root),manifest);
await mkdir(new URL('exports/',root),{recursive:true});
const entries=[['editor.json',new Blob([JSON.stringify(edit,null,2)])],['manifest.json',new Blob([JSON.stringify(manifest,null,2)])],['AUDIO-SOURCES.md',new Blob([await readFile(new URL('AUDIO-SOURCES.md',root))])]];
for(const [file,data] of mediaFiles)entries.push([file,new Blob([data])]);
const zip=await packBundle(entries);
await writeFile(new URL(`exports/${config.release}.zip`,root),new Uint8Array(await zip.arrayBuffer()));
await writeFile(new URL('현재본.txt',root),`${config.release}\n기준: ${config.contentVersion} (한국 시간)\n버전: ${revision}\n${manifest.sceneCount}장면 / ${duration}초\n\n로컬 실행: 실행.cmd (http://127.0.0.1:8765)\n공유 사이트: https://ai-story-team-preview.feyode8.chatgpt.site\n현재 편집 파일: editor.json\n가져오기용 ZIP: exports/${config.release}.zip\n영상 출력: 웹 오른쪽 03 / 영상 저장\n\n브라우저에서 수정하면 개인 편집으로 표시됩니다. 공유 기준본 반영은 ZIP을 전달해 동기화해야 합니다.\n`, 'utf8');
const changed=Object.keys(incoming.scenes).filter(k=>JSON.stringify(base.scenes[k])!==JSON.stringify(incoming.scenes[k]));
console.log(JSON.stringify({changedScenes:changed.length,changed,revision,contentVersion:config.contentVersion,scenes:manifest.sceneCount,duration,hash:manifest.editorSha256}));
