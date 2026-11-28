import {loadProject,imageForStep} from './project.mjs';
import {allScenes,sceneKey,timeline,applyEdit,formatTime} from './edit-model.mjs';
import {createEditor} from './editor.mjs';
const $=id=>document.getElementById(id);
let project, scenes=[], frames=[], editor, sceneIndex=0, stepIndex=0, playing=false, elapsed=0, anchor=0, timer;
let effectOverlay, effectKey;
const exportMode=new URLSearchParams(location.search).has('export');
const scene=()=>scenes[sceneIndex];
const speed=()=>Number($('speed').value)||1;
const frame=()=>frames.find(f=>f.key===sceneKey(scene())&&f.stepIndex===stepIndex);
const total=()=>frames.at(-1)?.start+frames.at(-1)?.duration||0;
const progress=()=>Math.min(scene().steps[stepIndex].duration,elapsed+(playing?(performance.now()-anchor)/1000*speed():0));
const time=()=>frame().start+progress();
function report(error){$('editor-status').textContent=error.message??String(error);}
function setPlaying(value) {
  if(playing)elapsed=progress();
  playing=value;anchor=performance.now();clearTimeout(timer);
  $('play').textContent=value?'일시정지':'자동 재생';
  if(value){editor?.unlock();schedule();}else editor?.stop();
  updateClock();
}
function schedule(){clearTimeout(timer);if(playing)timer=setTimeout(next,Math.max(0,scene().steps[stepIndex].duration-progress())*1000/speed());}
function addMessage([role,text]){const n=document.createElement('div');n.className=role==='date'?'time-divider':'bubble '+role;n.textContent=text;$('messages').append(n);}
function updateClock(){
  if(!scenes.length)return;
  updateEffects();
  const t=time();$('timecode').textContent=formatTime(t)+' / '+formatTime(total());$('scrubber').value=t;
  editor?.sync(t,playing,speed());
}
function paint(s,index){
  const step=s.steps[index];
  const image=imageForStep(s,index);
  if($('image').src!==image)$('image').src=image;
  $('image').style.objectFit=s.fit??'contain';$('image').alt=s.title;
  const conversation=s.type==='chat'?s.chat:s.phoneOverlay;
  $('chat').hidden=!conversation;$('caption').hidden=!step.text||s.type==='chat';
  $('caption').className=step.style??'';$('speaker').textContent=step.speaker??'';$('line').textContent=step.text??'';
  $('caption').style.opacity='1';$('line').style.opacity='1';
  $('evidence-source').hidden=!s.citation;
  $('evidence-source').textContent=s.citation?.label??'';
  $('evidence-source').href=s.citation?.url??'#';
  if(conversation){
    const rect=s.screen??conversation.screen??{left:37.03,top:6.56,width:25.67,height:86.58};
    for(const key of ['left','top','width','height'])$('chat').style[key]=rect[key]+'%';
    $('clock').textContent=conversation.time;$('messages').replaceChildren();
    [...conversation.history,...(s.type==='chat'?conversation.beats.slice(0,index):[])].forEach(addMessage);
    $('messages').scrollTop=$('messages').scrollHeight;
  }
}
function sceneDuration(s){return s.steps.reduce((n,step)=>n+step.duration,0);}
function motion(s,t){
  const p=Math.max(0,Math.min(1,t/sceneDuration(s)));
  const mode=s.effects?.motion;
  const amount=s.effects?.amount??.04;
  $('image').style.transform='scale('+(mode==='zoom-in'?1+amount*p:mode==='zoom-out'?1+amount-amount*p:1)+')';
}
function updateEffects(){
  if(!scenes.length)return;
  const s=scene(),t=s.steps.slice(0,stepIndex).reduce((n,step)=>n+step.duration,0)+progress();
  motion(s,t);
  if(effectOverlay){const d=Math.min(s.effects?.duration??0.6,sceneDuration(s)),still=!playing&&!exportMode&&t===0;effectOverlay.style.opacity=String(still?0:Math.max(0,1-t/d));effectOverlay.hidden=still||t>=d;}
  const step=s.steps[stepIndex],outro=Math.min(s.effects?.outro??0,sceneDuration(s));
  const darkness=outro>0?Math.max(0,Math.min(1,(t-(sceneDuration(s)-outro))/outro)):0;
  $('scene-outro').hidden=darkness===0;$('scene-outro').style.opacity=darkness;
  if(step.style==='chapter-card'){
    const fade=Math.min(.6,step.duration/2),p=progress();
    $('caption').style.opacity=Math.min(1,Math.max(0,(step.duration-p)/fade));
    $('line').style.opacity=!playing&&!exportMode&&p===0?1:Math.min(1,p/Math.min(.3,step.duration/2));
  }
}
function cloneVisual(node){
  const copy=node.cloneNode(false),style=getComputedStyle(node);
  copy.removeAttribute('id');
  for(const key of style)copy.style.setProperty(key,style.getPropertyValue(key));
  for(const child of node.childNodes)copy.append(child.nodeType===1?cloneVisual(child):child.cloneNode());
  return copy;
}
function prepareEffects(){
  const s=scene(),key=sceneKey(s);
  if(effectKey===key)return;
  effectKey=key;effectOverlay?.remove();effectOverlay=null;
  if(!s.effects||s.effects.transition==='none')return;
  const overlay=document.createElement('div');overlay.className='effect-overlay';overlay.setAttribute('aria-hidden','true');
  if(s.effects.transition==='dissolve'&&sceneIndex>0){
    const previous=scenes[sceneIndex-1];paint(previous,previous.steps.length-1);motion(previous,sceneDuration(previous));
    for(const id of ['image','chat','caption','evidence-source'])overlay.append(cloneVisual($(id)));
  }
  effectOverlay=overlay;$('stage').append(overlay);
}
function render(){
  const s=scene();prepareEffects();paint(s,stepIndex);
  $('scenes').value=sceneIndex;$('position').textContent=(sceneIndex+1)+' / '+scenes.length+' · '+(stepIndex+1)+' / '+s.steps.length;
  $('stage-previous').disabled=sceneIndex===0&&stepIndex===0;
  editor?.selection();updateClock();schedule();
}
function move(index,step=0,offset=0){sceneIndex=index;stepIndex=step;elapsed=offset;anchor=performance.now();render();}
function next(){
  if(stepIndex+1<scene().steps.length)move(sceneIndex,stepIndex+1);
  else if(sceneIndex+1<scenes.length)move(sceneIndex+1);
  else if($('loop').checked)move(0);
  else {setPlaying(false);elapsed=scene().steps[stepIndex].duration;updateClock();}
}
function previous(){if(stepIndex>0)move(sceneIndex,stepIndex-1);else if(sceneIndex>0)move(sceneIndex-1,scenes[sceneIndex-1].steps.length-1);}
function clean(){const hidden=!$('controls').hidden;$('controls').hidden=hidden;$('screen').classList.toggle('clean',hidden);document.activeElement?.blur();}
function rebuild(){
  effectKey=null;
  frames=timeline(allScenes(project));$('scrubber').max=total();
  scenes=allScenes(project).filter(s=>$('chapters').value==='all'||s.chapter===$('chapters').value);
  sceneIndex=Math.min(sceneIndex,scenes.length-1);stepIndex=Math.min(stepIndex,scene().steps.length-1);
  $('scenes').replaceChildren();scenes.forEach((s,i)=>{const opt=document.createElement('option');opt.value=i;const globalIndex=allScenes(project).findIndex(item=>sceneKey(item)===sceneKey(s))+1;opt.textContent=String(globalIndex).padStart(2,'0')+' · '+s.chapter+' · '+s.title;$('scenes').append(opt);});
  $('chapter-track').replaceChildren();
  for(const c of project.chapters){
    const fs=frames.filter(f=>f.key.startsWith(c.id+'/')),length=fs.reduce((n,f)=>n+f.duration,0);
    const btn=document.createElement('button');btn.textContent=c.title;btn.style.flexGrow=length;btn.style.flexBasis='0';btn.title=c.title+' · '+formatTime(fs[0].start)+' · '+length.toFixed(1)+'초';btn.onclick=()=>seek(fs[0].start);$('chapter-track').append(btn);
  }
  editor?.retime();
}
function refresh(){effectKey=null;playing=false;clearTimeout(timer);editor?.stop();$('play').textContent='자동 재생';elapsed=0;rebuild();render();}
function selectChapter(){setPlaying(false);sceneIndex=0;stepIndex=0;elapsed=0;rebuild();render();}
function seek(target){
  setPlaying(false);const t=Math.max(0,Math.min(Number(target),total()-.001));
  const f=frames.find(f=>t>=f.start&&t<f.start+f.duration)??frames.at(-1);
  if(!scenes.some(s=>sceneKey(s)===f.key)){$('chapters').value='all';rebuild();}
  move(scenes.findIndex(s=>sceneKey(s)===f.key),f.stepIndex,t-f.start);
}
function goto(key,step){
  if(!scenes.some(s=>sceneKey(s)===key)){$('chapters').value='all';rebuild();}
  const index=scenes.findIndex(s=>sceneKey(s)===key);if(index<0)throw new Error('장면을 찾지 못했습니다: '+key);
  move(index,step);
}
async function init(){
  project=await loadProject(new URL('../project.json',import.meta.url),async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error('파일 로드 실패: '+url);return r.json();});
  document.title=project.title+' · Story Cut'+(project.release?' · '+project.release:'');
  $('project-release').textContent=[project.release,project.contentVersion].filter(Boolean).join(' · ');
  for(const c of project.chapters){const opt=document.createElement('option');opt.value=c.id;opt.textContent=c.id+' · '+c.title;$('chapters').append(opt);}
  const cap=project.caption??{};
  for(const [key,fallback] of [['fontSize',2.1],['bottom',6],['width',80]])$('stage').style.setProperty('--caption-'+key,(cap[key]??fallback)+(key==='fontSize'?'cqw':'%'));
  $('chapters').value=project.playback?.chapter??'all';$('speed').value=project.playback?.speed??1;$('loop').checked=project.playback?.loop??false;
  rebuild();
  const api={project,current:()=>({scene:scene(),stepIndex}),time,pause:()=>setPlaying(false),refresh,goto,seek};
  editor=await createEditor(api,{restore:!exportMode});rebuild();render();
  $('chapters').onchange=selectChapter;$('scenes').onchange=e=>move(Number(e.target.value));
  $('scrubber').oninput=e=>seek(Number(e.target.value));
  $('speed').onchange=()=>{if(!Number.isFinite(Number($('speed').value))||Number($('speed').value)<.1||Number($('speed').value)>4)$('speed').value=1;setPlaying(false);};
  $('next').onclick=next;$('previous').onclick=previous;$('play').onclick=()=>setPlaying(!playing);
  $('stage-next').onclick=next;$('stage-previous').onclick=previous;
  $('restart').onclick=()=>{setPlaying(false);move(0);};$('record').onclick=clean;
  $('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('screen').requestFullscreen();}catch(e){report(e);}};
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||/SELECT|INPUT|TEXTAREA|BUTTON/.test(e.target.tagName)||e.target.isContentEditable)return;
    const actions={Enter:next,ArrowRight:next,ArrowLeft:previous,' ':()=>setPlaying(!playing),r:()=>move(sceneIndex),h:clean,f:()=>$('fullscreen').click()};
    const fn=actions[e.key.length===1?e.key.toLowerCase():e.key];if(fn){e.preventDefault();fn();}
  });
  $('image').onerror=()=>{setPlaying(false);$('error').hidden=false;$('error').textContent='사진 경로를 확인해 주세요.';};$('image').onload=()=>{$('error').hidden=true;};
  window.addEventListener('resize',()=>{effectKey=null;render();});
  let last=0;function tick(t){if(t-last>80){updateClock();last=t;}else updateEffects();requestAnimationFrame(tick);}requestAnimationFrame(tick);
  window.storyEditor={
    frames:()=>timeline(allScenes(project)),config:()=>editor.config(),audioState:()=>editor.audioState(),
    async applyProject(edit){setPlaying(false);applyEdit(project,await editor.prepareEdit(edit));$('chapters').value='all';sceneIndex=0;stepIndex=0;elapsed=0;rebuild();render();},
    async showFrame(key,step,offset=0){setPlaying(false);goto(key,step);elapsed=offset;updateEffects();await $('image').decode();await document.fonts.ready;await new Promise(requestAnimationFrame);},
    async showTime(t){seek(t);await $('image').decode();if(effectOverlay)await Promise.all([...effectOverlay.querySelectorAll('img')].map(i=>i.decode()));await document.fonts.ready;await new Promise(requestAnimationFrame);},
    hasEffects:()=>allScenes(project).some(s=>s.steps.some(step=>step.style==='chapter-card')||(s.effects&&(s.effects.transition!=='none'||s.effects.motion!=='none'||s.effects.outro>0))),
    importFile:file=>editor.importProject(file)
  };
  if(exportMode){$('chapters').value='all';selectChapter();$('controls').hidden=true;$('screen').classList.add('clean');}
}
init().catch(e=>{$('error').hidden=false;$('error').textContent='불러오기 실패: '+e.message;report(e);});
