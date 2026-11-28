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
export function snapshotProject(project, audio = []) {
  return {version:1, revision:project.revision??null, title:project.title, scenes:Object.fromEntries(allScenes(project).map(s => [
    sceneKey(s), {steps:structuredClone(s.steps), ...(s.type === 'chat' ? {beats:structuredClone(s.chat.beats)} : {})}
  ])), audio:structuredClone(audio)};
}
// Preserve personal edits to unaffected scenes while accepting revised defaults.
// Conflicting scenes keep the new reviewed version; the caller preserves a backup.
export function migrateEdit(edit, project, previous) {
  if(edit.revision===(project.revision??null))return {edit,conflicts:[]};
  if(edit?.version!==1||!edit.scenes||!Array.isArray(edit.audio))throw new Error('편집 파일 형식을 확인해 주세요.');
  const current=snapshotProject(project),scenes={},conflicts=[];
  for(const [key,value] of Object.entries(edit.scenes)) {
    const old=previous?.scenes?.[key],next=current.scenes[key];
    if(!next){conflicts.push(key);continue;}
    if(JSON.stringify(value)===JSON.stringify(old))continue;
    if(JSON.stringify(old)!==JSON.stringify(next)){conflicts.push(key);continue;}
    scenes[key]=value;
  }
  const migrated={...edit,revision:project.revision??null,scenes};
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
    }
    if (scene.type === 'chat' && (!Array.isArray(value.beats) || value.beats.length+1 !== value.steps.length ||
      value.beats.some(b => !Array.isArray(b) || !['student','ai','date'].includes(b[0]) || typeof b[1] !== 'string'))) throw new Error('채팅 대사 형식 확인: ' + key);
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
  for (const s of allScenes(project)) {
    const value = edit.scenes[sceneKey(s)];
    if (!value) continue;
    s.steps = structuredClone(value.steps);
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
