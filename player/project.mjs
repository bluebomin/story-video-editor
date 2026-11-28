export function imageForStep(scene,index){
  return new URL(scene.steps[index]?.image??scene.image,scene.assetBase??scene.image).href;
}
// Chapter order and inclusion belong to project.json; paths inside a chapter
// are relative to that chapter file, including future images in its folder.
export async function loadProject(projectURL, read) {
  const config = await read(projectURL);
  const positive = (v, label) => {
    if (!Number.isFinite(v) || v <= 0) throw new Error(label + ': 0보다 큰 숫자가 필요합니다.');
    return v;
  };
  positive(config.playback?.speed ?? 1, 'playback.speed');
  const ids = new Set();
  const chapters = await Promise.all(config.chapters.filter(c => c.enabled !== false).map(async entry => {
    if (ids.has(entry.id)) throw new Error('챕터 ID 중복: ' + entry.id);
    ids.add(entry.id);
    const file = new URL(entry.file, projectURL);
    const chapter = await read(file);
    const defaults = {...config.defaults, ...chapter.defaults};
    const sceneIds = new Set();
    const scenes = await Promise.all(chapter.scenes.filter(s => s.enabled !== false).map(async s => {
      if (sceneIds.has(s.id)) throw new Error('장면 ID 중복: ' + s.id);
      sceneIds.add(s.id);
      if (!s.image) throw new Error('사진 누락: ' + s.id);
      const result = {...s, chapter:entry.id, fit:s.fit ?? defaults.fit, image:new URL(s.image,file).href, assetBase:file.href};
      if (s.type === 'chat') {
        result.chat = s.source ? await read(new URL(s.source,file)) : s.chat;
        if (!Array.isArray(result.chat?.beats) || !Array.isArray(result.chat?.history)) throw new Error('채팅 형식 확인: ' + s.id);
        result.steps = [{duration:s.introDuration??1}, ...result.chat.beats.map((_,i) => ({duration:s.durations?.[i] ?? defaults.chatDuration}))];
      } else {
        result.steps = (s.steps ?? ['']).map(step => typeof step === 'string' ? {text:step} : {...step});
      }
      if (!result.steps.length) throw new Error('대사 단계 누락: ' + s.id);
      result.steps.forEach(step => { step.duration = positive(step.duration ?? defaults.duration, s.id + ' duration'); });
      return result;
    }));
    if (!scenes.length) throw new Error('빈 챕터: ' + entry.id);
    return {...entry, title:chapter.title ?? entry.title, scenes};
  }));
  if (!chapters.length) throw new Error('재생할 챕터가 없습니다.');
  const requested = config.playback?.chapter ?? 'all';
  if (requested !== 'all' && !chapters.some(c => c.id === requested)) throw new Error('시작 챕터 확인: ' + requested);
  return {...config, chapters};
}
