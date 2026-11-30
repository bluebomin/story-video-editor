export const sceneKey = s => s.chapter + '/' + s.id;
export const allScenes = p => p.chapters.flatMap(c => c.scenes);
export function timeline(scenes) {
  let time = 0;
  return scenes.flatMap((s, sceneIndex) => s.steps.map((step, stepIndex) => {
    const frame = {key:sceneKey(s), sceneIndex, stepIndex, start:time, duration:step.duration};
    time += step.duration;
    return frame;
  }));
}
export function snapshotProject(project, audio = project.audio ?? []) {
  return {version:1, order:project.chapters.map(c=>({chapter:c.id??c.scenes[0]?.chapter,keys:c.scenes.map(sceneKey)})), revision:project.revision??null, title:project.title, scenes:Object.fromEntries(allScenes(project).map(s => [
    sceneKey(s), {steps:structuredClone(s.steps), ...(Object.hasOwn(s,'citation')?{citation:structuredClone(s.citation)}:{}), ...(s.effects?{effects:structuredClone(s.effects)}:{}), ...(s.type === 'chat' ? {beats:structuredClone(s.chat.beats)} : {})}
  ])), audio:structuredClone(audio)};
}
// Merge at field level: reviewed timings/effects must not erase personal captions.
function mergeReviewedValue(base,personal,reviewed,onConflict) {
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(same(personal,base)||same(personal,reviewed))return structuredClone(reviewed);
  if(same(reviewed,base))return structuredClone(personal);
  if(Array.isArray(base)&&Array.isArray(personal)&&Array.isArray(reviewed)){
    if(reviewed[0]?.style==='chapter-card'&&reviewed.length===base.length+1&&personal.length===base.length)
      return [structuredClone(reviewed[0]),...mergeReviewedValue(base,personal,reviewed.slice(1),onConflict)];
    if(base.length===personal.length&&base.length===reviewed.length)
      return reviewed.map((v,i)=>mergeReviewedValue(base[i],personal[i],v,onConflict));
  }
  if(base&&personal&&reviewed&&!Array.isArray(base)&&typeof base==='object'&&typeof personal==='object'&&typeof reviewed==='object'){
    const result={};
    for(const key of new Set([...Object.keys(base),...Object.keys(personal),...Object.keys(reviewed)])){
      const value=mergeReviewedValue(base[key],personal[key],reviewed[key],onConflict);
      if(value!==undefined)result[key]=value;
    }
    return result;
  }
  onConflict();return structuredClone(reviewed);
}
export function migrateEdit(edit, project, previous) {
  if(edit.revision===(project.revision??null))return {edit,conflicts:[]};
  if(edit?.version!==1||!edit.scenes||!Array.isArray(edit.audio))throw new Error('편집 파일 형식을 확인해 주세요.');
  const current=snapshotProject(project),scenes={},conflicts=[];
  for(const [key,value] of Object.entries(edit.scenes)) {
    const old=previous?.scenes?.[key],next=current.scenes[key];
    if(!next){conflicts.push(key);continue;}
    if(JSON.stringify(value)===JSON.stringify(old))continue;
    if(JSON.stringify(old)!==JSON.stringify(next)){
      let conflict=false;
      const merged=mergeReviewedValue(old,value,next,()=>{conflict=true;});
      if(conflict)conflicts.push(key);
      if(JSON.stringify(merged)!==JSON.stringify(next))scenes[key]=merged;
    }else scenes[key]=value;
  }
  const order=edit.order?current.order.map(c=>{
    const old=edit.order.find(o=>o.chapter===c.chapter)?.keys??[];
    const base=previous?.order?.find(o=>o.chapter===c.chapter)?.keys;
    const keys=JSON.stringify(old)===JSON.stringify(base)?[...c.keys]:old.filter(k=>c.keys.includes(k));
    // Insert new scenes before their next known neighbour, rather than after the ending.
    for(let i=0;i<c.keys.length;i++)if(!keys.includes(c.keys[i])){
      const next=c.keys.slice(i+1).find(k=>keys.includes(k));
      keys.splice(next===undefined?keys.length:keys.indexOf(next),0,c.keys[i]);
    }
    // Closing messages follow all evidence, including drafts already migrated in an older release.
    const closing=new Set(allScenes(project).filter(s=>s.steps.some(step=>step.style==='closing-card')).map(sceneKey));
    return {...c,keys:[...keys.filter(k=>!closing.has(k)),...keys.filter(k=>closing.has(k))]};
  }):undefined;
  const audio=JSON.stringify(edit.audio)===JSON.stringify(previous?.audio)?current.audio:edit.audio;
  const migrated={...edit,audio,revision:project.revision??null,scenes,...(order?{order}:{})};
  validateEdit(migrated,project);
  return {edit:migrated,conflicts};
}
export function validateEdit(edit, project) {
  if (edit?.version !== 1 || !edit.scenes || !Array.isArray(edit.audio)) throw new Error('지원하는 편집 파일 형식이 아닙니다.');
  const known = new Map(allScenes(project).map(s => [sceneKey(s),s]));
  for (const [key, value] of Object.entries(edit.scenes)) {
    const scene = known.get(key);
    if (!scene) throw new Error('현재 프로젝트에 없는 장면: ' + key);
    if (!Array.isArray(value.steps) || !value.steps.length || value.steps.length > 1000) throw new Error('대사 단계 확인: ' + key);
    for (const s of value.steps) {
      if (!Number.isFinite(s.duration) || s.duration < 0.1 || s.duration > 3600) throw new Error('표시 시간은 0.1~3600초입니다.');
      if (s.text !== undefined && typeof s.text !== 'string') throw new Error('자막은 문자열이어야 합니다.');
      if (s.speaker !== undefined && typeof s.speaker !== 'string') throw new Error('화자는 문자열이어야 합니다.');
      if(s.image!==undefined&&(typeof s.image!=='string'||!s.image.trim()))throw new Error('대사별 사진 경로를 확인해 주세요.');
    }
    if(value.citation!==undefined && value.citation!==null) {
      const c=value.citation;
      if(typeof c!=='object'||Array.isArray(c)||typeof c.label!=='string'||typeof c.url!=='string')throw new Error('출처 문구와 링크 형식을 확인해 주세요.');
      if(c.url){
        let url;try{url=new URL(c.url);}catch{throw new Error('출처 링크는 http:// 또는 https:// 주소로 입력해 주세요.');}
        if(!['http:','https:'].includes(url.protocol))throw new Error('출처 링크는 http:// 또는 https:// 주소로 입력해 주세요.');
      }
    }
    if(value.effects!==undefined) {
      const e=value.effects;
      if(!e||!['none','fade','dissolve'].includes(e.transition)||!['none','zoom-in','zoom-out'].includes(e.motion)||!Number.isFinite(e.duration)||e.duration<0.1||e.duration>5)throw new Error('효과 종류와 길이(0.1~5초)를 확인해 주세요.');
      if(e.amount!==undefined&&(!Number.isFinite(e.amount)||e.amount<0||e.amount>.2))throw new Error('확대량은 0~0.2입니다.');
      if(e.outro!==undefined&&(!Number.isFinite(e.outro)||e.outro<0||e.outro>5))throw new Error('암전 길이는 0~5초입니다.');
    }
    if (scene.type === 'chat'  && (!Array.isArray(value.beats) || value.beats.length+1 !== value.steps.length ||
      value.beats.some(b => !Array.isArray(b) || !['student','ai','date'].includes(b[0]) || typeof b[1] !== 'string'))) throw new Error('채팅 대사 형식 확인: ' + key);
  }
  if(edit.order!==undefined) {
    if(!Array.isArray(edit.order)||edit.order.length!==project.chapters.length)throw new Error('장면 순서 형식 확인');
    const seen=new Set();
    for(const entry of edit.order) {
      const chapter=project.chapters.find(c=>(c.id??c.scenes[0]?.chapter)===entry.chapter);
      if(!chapter||seen.has(entry.chapter)||!Array.isArray(entry.keys)||entry.keys.length!==chapter.scenes.length||new Set(entry.keys).size!==entry.keys.length||entry.keys.some(k=>!chapter.scenes.some(s=>sceneKey(s)===k)))throw new Error('챕터 안의 장면 순서를 확인해 주세요.');
      seen.add(entry.chapter);
    }
  }
  const ids = new Set();
  for (const clip of edit.audio) {
    if (typeof clip.id !== 'string' || ids.has(clip.id)) throw new Error('음악 ID 확인');
    ids.add(clip.id);
    if (typeof clip.file !== 'string' || !/^audio\/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(clip.file)) throw new Error('음악 파일 경로 확인');
    if (![clip.start,clip.in,clip.out,clip.volume].every(Number.isFinite) || clip.start<0 || clip.in<0 || clip.out<=clip.in || clip.volume<0 || clip.volume>1) throw new Error('음악 구간과 음량을 확인해 주세요.');
  }
  return edit;
}
export function applyEdit(project, edit) {
  validateEdit(edit,project);
  if(edit.order)for(const entry of edit.order) {
    const c=project.chapters.find(c=>(c.id??c.scenes[0]?.chapter)===entry.chapter);
    const byKey=new Map(c.scenes.map(s=>[sceneKey(s),s]));c.scenes=entry.keys.map(k=>byKey.get(k));
  }
  for (const s of allScenes(project)) {
    const value = edit.scenes[sceneKey(s)];
    if (!value) continue;
    s.steps = structuredClone(value.steps);
    if(Object.hasOwn(value,'citation'))s.citation=structuredClone(value.citation);
    if(value.effects)s.effects=structuredClone(value.effects);else delete s.effects;
    if (s.type === 'chat') s.chat.beats = structuredClone(value.beats);
  }
}
export function clipPosition(clip, time) {
  const offset = time - clip.start;
  return offset >= 0 && offset < clip.out-clip.in ? clip.in+offset : null;
}
export function formatTime(seconds) {
  return Math.floor(seconds/60).toString().padStart(2,'0') + ':' + (seconds%60).toFixed(1).padStart(4,'0');
}
