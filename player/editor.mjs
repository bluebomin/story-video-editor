import {allScenes,sceneKey,snapshotProject,applyEdit,validateEdit,migrateEdit,clipPosition,formatTime} from './edit-model.mjs';
import {packBundle,unpackBundle} from './bundle.mjs';
import {setupVideoExport} from './video-recorder.mjs';
const $ = id => document.getElementById(id);
const STORAGE='story-cut-edit-v1';
const message = text => { $('editor-status').textContent=text; };
async function openDB() {
  return new Promise((resolve,reject) => {
    const r=indexedDB.open('story-cut-media',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('files');
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
async function database(mode,action) {
  const db=await openDB();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('files',mode),request=action(tx.objectStore('files'));
      let result;request.onsuccess=()=>{result=request.result;};
      tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  } finally { db.close(); }
}
function download(blob,name) {
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export async function createEditor(api, {restore=true}={}) {
  let clips=structuredClone(api.project.audio??[]), persistOK=true;
  const media=new Map(), blobs=new Map();
  const current=()=>api.current();
  const config=()=>snapshotProject(api.project,clips);
  const signature=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const sharedSignature=signature(config());
  function updateSaveState(){
    const personal=signature(config())!==sharedSignature;
    $('save-state').textContent=!persistOK?'ZIP 저장 필요':personal?'개인 편집 · 이 브라우저에 저장됨':'공유 기준본과 동일';
    $('draft-state').textContent=personal?'개인 편집본입니다. 이 브라우저에만 저장되며 공유 기준본에는 아직 반영되지 않았습니다.':'공유 기준본과 같은 내용입니다. 로컬과 배포 사이트가 같은 기준본을 사용합니다.';
    $('draft-state').dataset.personal=String(personal);
  }
  const previousDefaults=new Map();
  function exposeBackup(edit) {
    const button=$('download-previous');button.hidden=false;
    button.onclick=()=>download(new Blob([JSON.stringify(edit,null,2)],{type:'application/json'}),'story-edit-before-feedback.json');
  }
  async function updateDraft(edit) {
    if(edit.revision===(api.project.revision??null))return edit;
    const baseline=api.project.previousDefaultsByRevision?.[edit.revision??'legacy']??api.project.previousDefaults;
    if(!baseline) return edit;
    if(!previousDefaults.has(baseline)) {
      const response=await fetch(new URL('../'+baseline,import.meta.url));
      if(!response.ok)throw new Error('이전 대본 비교 파일을 읽지 못했습니다.');
      previousDefaults.set(baseline,await response.json());
    }
    const result=migrateEdit(edit,api.project,previousDefaults.get(baseline));
    try{localStorage.setItem(STORAGE+'-previous',JSON.stringify(edit));}catch{}
    if(result.conflicts.length)message('새 피드백 대본을 적용했습니다. 겹치는 장면은 새 대본을 사용하며, 이전 편집은 백업 JSON으로 받을 수 있습니다.');
    exposeBackup(edit);
    return result.edit;
  }
  function persist() {
    try {localStorage.setItem(STORAGE,JSON.stringify(config()));persistOK=true;}
    catch {persistOK=false;message('브라우저 저장 공간이 부족합니다. 프로젝트 ZIP으로 저장해 주세요.');}
    updateSaveState();
  }
  function release(id) {
    const item=media.get(id);
    if(item){item.audio.pause();URL.revokeObjectURL(item.url);media.delete(id);}
  }
  function attach(clip,blob) {
    release(clip.id);blobs.set(clip.file,blob);
    const url=URL.createObjectURL(blob),audio=new Audio(url);
    audio.preload='auto';audio.onended=()=>audio.pause();
    media.set(clip.id,{audio,url,blocked:false});
  }
  async function loadMedia() {
    for(const c of clips) {
      try {
        let blob=await database('readonly',s=>s.get(c.file));
        if(!blob&&(api.project.audio??[]).some(defaultClip=>defaultClip.file===c.file)){
          const response=await fetch(new URL('../'+c.file,import.meta.url));
          if(!response.ok)throw new Error('음원 파일을 읽지 못했습니다: '+c.name);
          blob=await response.blob();
        }
        if(blob)attach(c,blob);
      }
      catch {message('음악 자동 복원이 제한됩니다. 저장한 ZIP을 불러와 주세요.');}
    }
  }
  function selection() {
    const {scene:s,stepIndex:i}=current(),step=s.steps[i],chat=s.type==='chat',intro=chat&&i===0;
    $('edit-scene-name').textContent=s.chapter+' · '+s.title;
    $('step-label').textContent=(i+1)+' / '+s.steps.length;
    $('edit-speaker').value=step.speaker??'';
    $('edit-speaker').disabled=chat;
    $('chat-role-label').hidden=!chat;
    $('edit-role').disabled=intro;
    $('edit-role').value=chat&&!intro?s.chat.beats[i-1][0]:'student';
    $('edit-text').disabled=intro;
    $('edit-text').value=chat?(intro?'':s.chat.beats[i-1][1]):step.text??'';
    $('edit-duration').value=step.duration;
    $('edit-citation-label').value=s.citation?.label??'';
    $('edit-citation-url').value=s.citation?.url??'';
    $('effect-transition').value=s.effects?.transition??'none';
    $('effect-duration').value=s.effects?.duration??0.6;
    $('effect-motion').value=s.effects?.motion??'none';
    document.querySelectorAll('.scene-card').forEach(card=>card.setAttribute('aria-current',String(card.dataset.key===sceneKey(s))));
    $('delete-step').disabled=s.steps.length===1 || intro;
    $('add-step').disabled=false;
  }
  function applyStep() {
    const {scene:s,stepIndex:i}=current(),duration=Number($('edit-duration').value);
    if(!Number.isFinite(duration)||duration<.1||duration>3600) throw new Error('표시 시간은 0.1~3600초로 입력해 주세요.');
    api.pause();s.steps[i].duration=duration;
    if(s.type==='chat') {if(i>0)s.chat.beats[i-1]=[$('edit-role').value,$('edit-text').value];}
    else {s.steps[i].text=$('edit-text').value;s.steps[i].speaker=$('edit-speaker').value;}
    api.refresh();persist();message('현재 대사와 표시 시간을 적용했습니다.');
  }
  const guard=fn=>async()=>{try{await fn();}catch(e){message(e.message);}};
  function moveScene(key,targetKey) {
    const chapter=api.project.chapters.find(c=>c.scenes.some(s=>sceneKey(s)===key));
    const from=chapter?.scenes.findIndex(s=>sceneKey(s)===key),to=chapter?.scenes.findIndex(s=>sceneKey(s)===targetKey);
    if(from===undefined||from<0||to<0||from===to)return;
    api.pause();const [s]=chapter.scenes.splice(from,1);chapter.scenes.splice(to,0,s);
    api.refresh();api.goto(key,0);persist();message('장면과 연결된 자막·시간을 함께 이동했습니다. 음악은 기존 영상 시작 시간을 유지합니다.');
  }
  function sceneStrip() {
    $('scene-strip').replaceChildren();
    for(const c of api.project.chapters) {
      const group=document.createElement('section');group.className='scene-group';
      const title=document.createElement('strong');title.textContent=c.title;group.append(title);
      const row=document.createElement('div');row.className='scene-row';group.append(row);
      c.scenes.forEach((s,i)=>{
        const card=document.createElement('div');card.className='scene-card';card.draggable=true;card.dataset.key=sceneKey(s);
        const choose=document.createElement('button');choose.className='scene-choose';choose.title=s.title;
        const image=document.createElement('img');image.src=s.image;image.alt='';image.loading='lazy';image.draggable=false;
        const label=document.createElement('span');label.textContent=(i+1)+'. '+s.title;
        choose.append(image,label);choose.onclick=()=>{api.pause();api.goto(sceneKey(s),0);};card.append(choose);
        const actions=document.createElement('div');actions.className='scene-move';
        for(const [delta,text] of [[-1,'←'],[1,'→']]) {
          const button=document.createElement('button');button.textContent=text;button.setAttribute('aria-label',s.title+(delta<0?' 앞으로 이동':' 뒤로 이동'));button.disabled=i+delta<0||i+delta>=c.scenes.length;
          button.onclick=()=>moveScene(sceneKey(s),sceneKey(c.scenes[i+delta]));actions.append(button);
        }
        card.append(actions);
        card.ondragstart=e=>{e.dataTransfer.setData('text/plain',sceneKey(s));e.dataTransfer.effectAllowed='move';card.classList.add('dragging');};
        card.ondragend=()=>{document.querySelectorAll('.scene-card').forEach(n=>n.classList.remove('dragging','drop-target'));};
        card.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='move';card.classList.add('drop-target');};
        card.ondragleave=()=>card.classList.remove('drop-target');
        card.ondrop=e=>{e.preventDefault();card.classList.remove('drop-target');const key=e.dataTransfer.getData('text/plain');if(!c.scenes.some(s=>sceneKey(s)===key)){message('같은 챕터 안에서 이동해 주세요.');return;}moveScene(key,sceneKey(s));};
        row.append(card);
      });
      $('scene-strip').append(group);
    }
  }
  $('apply-effects').onclick=guard(()=>{
    const s=current().scene,effects={...s.effects,transition:$('effect-transition').value,duration:Number($('effect-duration').value),motion:$('effect-motion').value};
    const edit=config();edit.scenes[sceneKey(s)].effects=effects;validateEdit(edit,api.project);
    api.pause();s.effects=effects;api.refresh();api.goto(sceneKey(s),0);persist();message('장면 효과를 적용했습니다. 처음부터 보기로 확인하세요.');
  });
  $('preview-effects').onclick=()=>{api.pause();api.goto(sceneKey(current().scene),0);$('play').click();};
  $('apply-citation').onclick=guard(()=>{
    const s=current().scene,label=$('edit-citation-label').value.trim(),url=$('edit-citation-url').value.trim();
    const citation=label?{label,url}:null;
    const edit=config();edit.scenes[sceneKey(s)].citation=citation;validateEdit(edit,api.project);
    api.pause();s.citation=citation;api.refresh();persist();message('현재 장면의 출처를 적용했습니다.');
  });
  for(const id of ['edit-citation-label','edit-citation-url'])$(id).oninput=()=>{$('save-state').textContent='출처 적용을 눌러 주세요';};
  $('apply-step').onclick=guard(applyStep);
  for(const id of ['edit-text','edit-speaker','edit-duration','edit-role']) $(id).oninput=()=>{$('save-state').textContent='현재 대사 적용을 눌러 주세요';};
  $('add-step').onclick=guard(()=>{
    api.pause();const {scene:s,stepIndex:i}=current();
    s.steps.splice(i+1,0,{text:'',duration:5,...(s.steps[i].image?{image:s.steps[i].image}:{})});
    if(s.type==='chat')s.chat.beats.splice(i,0,['student','새 메시지']);
    api.refresh();api.goto(sceneKey(s),i+1);persist();
  });
  $('delete-step').onclick=guard(()=>{
    api.pause();const {scene:s,stepIndex:i}=current();
    if(s.steps.length===1 || (s.type==='chat'&&i===0))return;
    s.steps.splice(i,1);if(s.type==='chat')s.chat.beats.splice(i-1,1);
    api.refresh();api.goto(sceneKey(s),Math.min(i,s.steps.length-1));persist();
  });
  function audioList() {
    $('audio-count').textContent=clips.length+' clips';$('audio-clips').replaceChildren();
    for(const clip of clips) {
      const card=document.createElement('div');card.className='audio-clip';
      const name=document.createElement('strong');name.className='audio-name';name.textContent=clip.name;card.append(name);
      const meta=document.createElement('p');meta.className='audio-meta';
      meta.textContent=formatTime(clip.start)+' → '+formatTime(clip.start+clip.out-clip.in)+' · 사용 '+(clip.out-clip.in).toFixed(1)+'초'+(media.has(clip.id)?'':' · 파일 없음: 같은 음악 파일을 다시 선택');
      card.append(meta);
      const bar=document.createElement('div');bar.className='audio-bar';card.append(bar);
      const grid=document.createElement('div');grid.className='audio-grid';
      for(const [key,label,max] of [['start','영상 시작 (초)',null],['in','원본 시작 (초)',clip.sourceDuration],['out','원본 끝 (초)',clip.sourceDuration],['volume','음량 (0~1)',1]]) {
        const wrap=document.createElement('label');wrap.textContent=label;
        const input=document.createElement('input');input.type='number';input.min=0;input.step=.1;input.value=clip[key];input.setAttribute('aria-label',clip.name+' '+label);if(max)input.max=max;
        input.onchange=guard(()=>{
          const next={...clip,[key]:Number(input.value)};
          validateEdit({...config(),audio:clips.map(c=>c.id===clip.id?next:c)},api.project);
          if(next.out>next.sourceDuration+.05)throw new Error('원본 음악 길이를 넘을 수 없습니다.');
          Object.assign(clip,next);api.pause();persist();audioList();
        });
        wrap.append(input);grid.append(wrap);
      }
      card.append(grid);
      const jump=document.createElement('button');jump.textContent='이 구간으로 이동';jump.onclick=()=>api.seek(clip.start);
      const remove=document.createElement('button');remove.textContent='삭제';
      remove.onclick=guard(async()=>{release(clip.id);clips=clips.filter(c=>c.id!==clip.id);persist();audioList();});
      card.append(jump,remove);$('audio-clips').append(card);
    }
    audioTimeline();
  }
  function audioTimeline() {
    $('audio-track').replaceChildren();
    const total=Number($('scrubber').max);
    if(!clips.length){const empty=document.createElement('p');empty.className='empty-audio';empty.textContent='음악 트랙 비어 있음 · 오른쪽에서 파일을 추가하세요';$('audio-track').append(empty);}
    for(const clip of clips) {
      const lane=document.createElement('div');lane.className='audio-lane';
      const item=document.createElement('button');item.textContent=clip.name;
      item.title=clip.name+' · 영상 '+formatTime(clip.start)+'부터 '+(clip.out-clip.in).toFixed(1)+'초';
      item.style.left=Math.min(100,clip.start/total*100)+'%';
      item.style.width=Math.max(0,Math.min(clip.out-clip.in,total-clip.start)/total*100)+'%';
      item.onclick=()=>api.seek(clip.start);lane.append(item);$('audio-track').append(lane);
    }
  }
  $('audio-files').onchange=guard(async()=>{
    api.pause();
    for(const file of $('audio-files').files) {
      if(file.size>200*1024*1024)throw new Error('음악 한 파일은 200MB 이하로 선택해 주세요.');
      const url=URL.createObjectURL(file),probe=new Audio(url);
      let duration;
      try {duration=await new Promise((resolve,reject)=>{probe.onloadedmetadata=()=>resolve(probe.duration);probe.onerror=()=>reject(new Error('읽을 수 없는 음악 파일: '+file.name));});}
      finally {URL.revokeObjectURL(url);}
      if(!Number.isFinite(duration)||duration<=0)throw new Error('음악 길이를 읽을 수 없습니다.');
      const missing=clips.find(c=>c.name===file.name&&!media.has(c.id));
      const id=missing?.id??crypto.randomUUID(),ext=file.name.split('.').pop().replace(/[^a-zA-Z0-9]/g,'')||'audio';
      const clip=missing??{id,file:'audio/'+id+'.'+ext,name:file.name,start:Number(api.time().toFixed(2)),in:0,out:duration,volume:.5,sourceDuration:duration};
      if(!missing)clips.push(clip);
      if(missing&&clip.out>duration)clip.out=duration;
      clip.sourceDuration=duration;attach(clip,file);
      try {await database('readwrite',s=>s.put(file,clip.file));}
      catch {message('음악은 현재 탭에서 재생됩니다. 자동 복원에 실패했으니 ZIP을 저장해 주세요.');}
    }
    persist();audioList();$('audio-files').value='';message('음악을 추가했습니다. 전체 재생으로 구간을 확인하세요.');
  });
  $('export-json').onclick=guard(()=>download(new Blob([JSON.stringify(config(),null,2)],{type:'application/json'}),'story-edit.json'));
  $('export-bundle').onclick=guard(async()=>{
    const entries=[['editor.json',new Blob([JSON.stringify(config(),null,2)],{type:'application/json'})]];
    for(const c of [...new Map(clips.map(c=>[c.file,c])).values()]) {
      const blob=blobs.get(c.file);if(!blob)throw new Error('음악 파일이 없습니다: '+c.name+'. 같은 파일을 다시 추가해 주세요.');
      entries.push([c.file,blob]);
    }
    download(await packBundle(entries),'story-project.zip');message('ZIP으로 저장했습니다. 공유 기준본에 반영하려면 이 파일을 전달해 주세요.');
  });
  async function importProject(file) {
    api.pause();
    let edit,entries;
    if(file.name.toLowerCase().endsWith('.zip')) {entries=await unpackBundle(file);edit=JSON.parse(await entries.get('editor.json').text());}
    else edit=JSON.parse(await file.text());
    edit=await updateDraft(edit);
    validateEdit(edit,api.project);
    if(entries)for(const c of edit.audio)if(!entries.has(c.file))throw new Error('ZIP에 음악이 없습니다: '+c.name);
    applyEdit(api.project,edit);media.forEach((_,id)=>release(id));blobs.clear();clips=structuredClone(edit.audio);
    for(const c of clips) {
      const blob=entries?.get(c.file);
      if(blob) {attach(c,blob);try{await database('readwrite',s=>s.put(blob,c.file));}catch{message('음악 복원은 완료했지만 브라우저 자동 저장에 실패했습니다.');}}
    }
    if(!entries)await loadMedia();
    api.refresh();selection();audioList();persist();message('프로젝트를 불러왔습니다.');
  }
  $('import-project').onchange=guard(async()=>{const file=$('import-project').files[0];if(file)await importProject(file);$('import-project').value='';});
  $('reset-edits').onclick=()=>{
    if(!confirm('이 브라우저의 편집을 기본 대본으로 되돌릴까요? 필요한 편집은 먼저 ZIP으로 저장하세요.'))return;
    localStorage.removeItem(STORAGE);location.reload();
  };
  if(restore) {
    try {
      const backup=localStorage.getItem(STORAGE+'-previous');if(backup)exposeBackup(JSON.parse(backup));
      const saved=localStorage.getItem(STORAGE);
      if(saved){const edit=await updateDraft(JSON.parse(saved));applyEdit(api.project,edit);clips=edit.audio;}
    }catch(e){message('자동 저장 복원 실패: '+e.message+' 기본 대본으로 열었습니다.');}
  }
  await loadMedia();
  audioList();selection();updateSaveState();
  setupVideoExport(api,{config,blobs});
  return {
    selection,config,importProject,prepareEdit:updateDraft,retime:()=>{audioTimeline();sceneStrip();updateSaveState();},
    audioState:()=>clips.map(c=>({id:c.id,ready:media.has(c.id),paused:media.get(c.id)?.audio.paused,currentTime:media.get(c.id)?.audio.currentTime})),
    sync(time,playing,speed) {
      for(const clip of clips) {
        const m=media.get(clip.id);if(!m)continue;
        const pos=clipPosition(clip,time);
        if(pos===null||!playing){m.audio.pause();continue;}
        m.audio.volume=clip.volume;m.audio.playbackRate=speed;
        if(Math.abs(m.audio.currentTime-pos)>.25)m.audio.currentTime=pos;
        if(m.audio.paused&&!m.blocked)m.audio.play().catch(()=>{m.blocked=true;message('음악 재생이 차단되었습니다. 재생 버튼을 다시 눌러 주세요.');});
      }
    },
    unlock(){media.forEach(m=>{m.blocked=false;});},
    stop(){media.forEach(m=>m.audio.pause());}
  };
}
