import {allScenes,sceneKey,timeline,formatTime} from './edit-model.mjs';
import {imageForStep} from './project.mjs';

const $=id=>document.getElementById(id);
const clamp=n=>Math.max(0,Math.min(1,n));
export function recordingFormat(Recorder=globalThis.MediaRecorder){
  if(!Recorder)return null;
  for(const mime of ['video/mp4;codecs=avc1.42E028,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm'])
    if(Recorder.isTypeSupported(mime))return {mime,extension:mime.startsWith('video/mp4')?'mp4':'webm'};
  return null;
}
function aborted(signal){if(signal.aborted)throw new DOMException('영상 저장을 취소했습니다.','AbortError');}
function imageFrom(url,signal){
  return new Promise((resolve,reject)=>{
    const image=new Image();
    const cancel=()=>{image.src='';reject(new DOMException('영상 저장을 취소했습니다.','AbortError'));};
    signal.addEventListener('abort',cancel,{once:true});
    const done=()=>signal.removeEventListener('abort',cancel);
    image.onload=async()=>{try{await image.decode();done();resolve(image);}catch(error){done();reject(error);}};
    image.onerror=()=>{done();reject(new Error('영상 이미지를 준비하지 못했습니다.'));};
    image.src=url;
  });
}
// Preserve the current layout (including scrolled chat history) without capturing editor controls.
function inlineNode(node){
  if(node.nodeType!==1)return node.cloneNode();
  const copy=node.cloneNode(false),style=getComputedStyle(node);
  copy.removeAttribute('id');
  for(const key of style)copy.style.setProperty(key,style.getPropertyValue(key));
  for(const child of node.childNodes){
    const cloned=inlineNode(child);
    if(node.scrollTop&&cloned.nodeType===1){
      const transform=cloned.style.transform;
      cloned.style.transform=`translateY(${-node.scrollTop}px) ${transform==='none'?'':transform}`;
    }
    copy.append(cloned);
  }
  return copy;
}
export async function rasterOverlay(width,height,signal,{blankLine=false}={}){
  const stage=$('stage'),w=stage.clientWidth,h=stage.clientHeight;
  const root=document.createElement('div');
  root.setAttribute('xmlns','http://www.w3.org/1999/xhtml');
  root.style.cssText=`position:relative;width:${w}px;height:${h}px;overflow:hidden;background:transparent`;
  for(const id of ['chat','caption','evidence-source']){
    const node=$(id);if(node.hidden)continue;
    const copy=inlineNode(node);
    if(id==='caption'){
      copy.style.opacity='1';
      const line=copy.querySelector('p');if(line)line.style.opacity=blankLine?'0':'1';
    }
    root.append(copy);
  }
  const xml=new XMLSerializer().serializeToString(root);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}">${xml}</foreignObject></svg>`;
  const image=await imageFrom('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg),signal);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  canvas.getContext('2d').drawImage(image,0,0);
  // PNG blobs keep the preparation cache compressed, rather than retaining a canvas per subtitle.
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('자막 이미지를 만들지 못했습니다.')),'image/png'));
  canvas.width=canvas.height=0;aborted(signal);return blob;
}
function drawPhoto(ctx,image,fit,width,height,scale){
  const ratio=(fit==='cover'?Math.max:Math.min)(width/image.naturalWidth,height/image.naturalHeight);
  const w=image.naturalWidth*ratio,h=image.naturalHeight*ratio;
  ctx.save();ctx.translate(width/2,height/2);ctx.scale(scale,scale);ctx.drawImage(image,-w/2,-h/2,w,h);ctx.restore();
}
export function drawPreparedFrame(ctx,frame,assets,local,width,height){
  const s=frame.scene,t=frame.sceneOffset+local,duration=frame.sceneDuration;
  const amount=s.effects?.amount??.04,p=clamp(t/duration);
  const scale=s.effects?.motion==='zoom-in'?1+amount*p:s.effects?.motion==='zoom-out'?1+amount-amount*p:1;
  ctx.globalAlpha=1;ctx.fillStyle='#08070b';ctx.fillRect(0,0,width,height);
  drawPhoto(ctx,assets.photo,s.fit,width,height,scale);
  if(frame.step.style==='chapter-card'){
    const fade=Math.min(.6,frame.duration/2),alpha=clamp((frame.duration-local)/fade),intro=clamp(local/Math.min(.3,frame.duration/2));
    ctx.globalAlpha=alpha;ctx.drawImage(assets.blank,0,0,width,height);
    ctx.globalAlpha=alpha*intro;ctx.drawImage(assets.overlay,0,0,width,height);
  }else ctx.drawImage(assets.overlay,0,0,width,height);
  ctx.globalAlpha=1;
}
function download(blob,name){
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();
  return url;
}

export function setupVideoExport(api,{config,blobs}){
  let active=false,controller,resultURL;
  const format=recordingFormat();
  $('video-format').textContent=format?`${format.extension.toUpperCase()} · 최대 30fps · 자막·채팅·효과·음악 포함`:'이 브라우저는 영상 저장을 지원하지 않습니다. 최신 Chrome 또는 Edge를 사용해 주세요.';
  $('export-video').disabled=!format;
  $('cancel-video').onclick=()=>controller?.abort();
  $('video-dialog').addEventListener('cancel',e=>{if(active){e.preventDefault();controller.abort();}});
  $('video-dialog').addEventListener('keydown',e=>e.stopPropagation());
  $('close-video').onclick=()=>$('video-dialog').close();
  $('export-video').onclick=()=>run().catch(error=>{
    $('video-status').textContent=error.name==='AbortError'?'영상 저장을 취소했습니다.':`저장 실패: ${error.message}`;
  });
  async function run(){
    if(active)return;
    const width=Number($('video-resolution').value),height=width*9/16,fps=30;
    const edit=config(),savedTime=api.time(),chapter=api.current().scene.chapter,selectedChapter=$('chapters').value;
    const scope=$('video-scope').value;
    const scenes=allScenes(api.project).filter(s=>scope!=='chapter'||s.chapter===chapter);
    const frames=timeline(scenes).map(f=>{
      const s=scenes[f.sceneIndex];return {...f,scene:s,step:s.steps[f.stepIndex],sceneOffset:s.steps.slice(0,f.stepIndex).reduce((n,v)=>n+v.duration,0),sceneDuration:s.steps.reduce((n,v)=>n+v.duration,0)};
    });
    const total=frames.at(-1).start+frames.at(-1).duration;
    for(const clip of edit.audio)if(!blobs.has(clip.file)){
      $('editor-status').textContent='음악 파일이 없습니다: '+clip.name+'. 같은 파일을 다시 추가해 주세요.';return;
    }
    controller=new AbortController();const {signal}=controller;
    active=true;api.pause();
    if(resultURL){URL.revokeObjectURL(resultURL);resultURL=null;}
    $('video-download').hidden=true;$('close-video').hidden=true;$('cancel-video').hidden=false;
    $('video-progress').value=0;$('video-status').textContent='장면을 준비하고 있습니다.';
    $('video-dialog').showModal();
    const canvas=$('video-canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
    let audioContext,recorder,stream,wakeLock,recordingDone,recordingStarted=false,encoderError;
    const temporaryURLs=[],photos=new Map(),prepared=[],sources=[];
    const offset=timeline(allScenes(api.project)).find(f=>f.key===frames[0].key).start;
    const loadBlob=async blob=>{const url=URL.createObjectURL(blob);temporaryURLs.push(url);return imageFrom(url,signal);};
    try{
      // Start the audio context in the button's user gesture; all music is mixed into a separate stream.
      audioContext=new AudioContext();await audioContext.resume();
      const mixed=audioContext.createMediaStreamDestination();
      const silent=audioContext.createConstantSource(),silentGain=audioContext.createGain();
      silentGain.gain.value=0;silent.connect(silentGain).connect(mixed);silent.start();sources.push(silent);
      const decoded=new Map();
      for(const clip of edit.audio){
        aborted(signal);
        if(!decoded.has(clip.file))decoded.set(clip.file,await audioContext.decodeAudioData(await blobs.get(clip.file).arrayBuffer()));
      }
      // Keep the clock stopped during preparation and when the page is hidden.
      await audioContext.suspend();
      for(let i=0;i<frames.length;i++){
        aborted(signal);const f=frames[i];
        await window.storyEditor.showFrame(f.key,f.stepIndex,Math.min(.8,f.duration/2));
        const image=imageForStep(f.scene,f.stepIndex);
        if(!photos.has(image))photos.set(image,await imageFrom(image,signal));
        const overlay=await rasterOverlay(width,height,signal);
        const blank=f.step.style==='chapter-card'?await rasterOverlay(width,height,signal,{blankLine:true}):null;
        prepared.push({photo:photos.get(image),overlay,blank});
        $('video-progress').value=(i+1)/frames.length*25;
        $('video-status').textContent=`장면 준비 ${i+1} / ${frames.length}`;
      }
      aborted(signal);
      let index=0,assets,nextAssets,previous;
      const decodeAssets=async i=>({...prepared[i],overlay:await loadBlob(prepared[i].overlay),blank:prepared[i].blank?await loadBlob(prepared[i].blank):null});
      assets=await decodeAssets(0);if(frames.length>1)nextAssets=decodeAssets(1);
      const previousCanvas=document.createElement('canvas');previousCanvas.width=width;previousCanvas.height=height;
      const previousCtx=previousCanvas.getContext('2d');
      const paint=(f,a,local)=>{
        drawPreparedFrame(ctx,f,a,local,width,height);
        const t=f.sceneOffset+local,fx=f.scene.effects;
        if(fx&&fx.transition!=='none'&&t<Math.min(fx.duration,f.sceneDuration)){
          ctx.globalAlpha=1-clamp(t/Math.min(fx.duration,f.sceneDuration));
          if(fx.transition==='dissolve'&&previous)ctx.drawImage(previousCanvas,0,0);
          else {ctx.fillStyle='#08070b';ctx.fillRect(0,0,width,height);}
        }
        ctx.globalAlpha=clamp((t-(f.sceneDuration-(fx?.outro??0)))/(fx?.outro||1));
        if(ctx.globalAlpha>0){ctx.fillStyle='#08070b';ctx.fillRect(0,0,width,height);}
        ctx.globalAlpha=1;
      };
      paint(frames[0],assets,0);
      try{wakeLock=await navigator.wakeLock?.request('screen');}catch{}
      await audioContext.resume();aborted(signal);
      stream=canvas.captureStream(fps);for(const track of mixed.stream.getAudioTracks())stream.addTrack(track);
      recorder=new MediaRecorder(stream,{mimeType:format.mime,videoBitsPerSecond:width===1920?8000000:5000000,audioBitsPerSecond:192000});
      const chunks=[];
      recordingDone=new Promise((resolve,reject)=>{
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        recorder.onstop=()=>resolve();recorder.onerror=e=>reject(e.error??new Error('브라우저 인코더 오류'));
      });
      // Handle encoder failures immediately, even while the animation loop is awaiting a frame.
      recordingDone.catch(error=>{encoderError=error;controller.abort();});
      const start=audioContext.currentTime+.05;
      for(const clip of edit.audio){
        const lo=Math.max(clip.start,offset),hi=Math.min(clip.start+clip.out-clip.in,offset+total);
        if(hi<=lo)continue;
        const buffer=decoded.get(clip.file),source=audioContext.createBufferSource(),gain=audioContext.createGain();
        const sourceOffset=clip.in+lo-clip.start,length=hi-lo;
        if(sourceOffset+length>buffer.duration+.05)throw new Error('음악 사용 구간이 원본 길이를 넘습니다: '+clip.name);
        source.buffer=buffer;gain.gain.value=clip.volume;source.connect(gain).connect(mixed);
        source.start(start+lo-offset,sourceOffset,Math.min(length,buffer.duration-sourceOffset));sources.push(source);
      }
      let visibilityWork=Promise.resolve();
      const visibility=()=>{
        visibilityWork=visibilityWork.then(async()=>{
          if(signal.aborted||!recordingStarted||recorder.state==='inactive')return;
          if(document.hidden){
            await audioContext.suspend();if(recorder.state==='recording')recorder.pause();
            $('video-status').textContent='다른 탭으로 이동하여 잠시 멈췄습니다. 이 탭으로 돌아오면 계속 저장합니다.';
          }else {await audioContext.resume();if(recorder.state==='paused')recorder.resume();}
        }).catch(error=>{encoderError=error;controller.abort();});
        return visibilityWork;
      };
      document.addEventListener('visibilitychange',visibility);
      try{
        aborted(signal);recorder.start(1000);recordingStarted=true;
        await visibility();
        await new Promise((resolve,reject)=>{
          let raf;
          const cancel=()=>{cancelAnimationFrame(raf);reject(new DOMException('영상 저장을 취소했습니다.','AbortError'));};
          signal.addEventListener('abort',cancel,{once:true});
          const tick=async()=>{
            try{
              aborted(signal);
              if(document.hidden||recorder.state==='paused'){raf=requestAnimationFrame(tick);return;}
              const t=Math.max(0,audioContext.currentTime-start);
              if(t>=total){signal.removeEventListener('abort',cancel);resolve();return;}
              while(t>=frames[index].start+frames[index].duration&&index+1<frames.length){
                const old=frames[index];
                if(frames[index+1].key!==old.key){drawPreparedFrame(previousCtx,old,assets,old.duration,width,height);previous=true;}
                index++;assets=await nextAssets;aborted(signal);
                nextAssets=index+1<frames.length?decodeAssets(index+1):null;
              }
              paint(frames[index],assets,Math.min(frames[index].duration,t-frames[index].start));
              $('video-progress').value=25+75*t/total;
              $('video-status').textContent=`영상 저장 중 ${formatTime(t)} / ${formatTime(total)} · ${format.extension.toUpperCase()}`;
              raf=requestAnimationFrame(tick);
            }catch(error){signal.removeEventListener('abort',cancel);reject(error);}
          };
          raf=requestAnimationFrame(tick);
        });
      }finally{document.removeEventListener('visibilitychange',visibility);await visibilityWork;}
      recorder.stop();await recordingDone;aborted(signal);
      const blob=new Blob(chunks,{type:recorder.mimeType});
      if(!blob.size)throw new Error('영상 파일이 비어 있습니다.');
      const name=`story-${scope==='chapter'?chapter:'full'}.${format.extension}`;
      resultURL=download(blob,name);
      $('video-download').href=resultURL;$('video-download').download=name;$('video-download').hidden=false;
      $('video-progress').value=100;$('video-status').textContent=`저장 완료 · ${name} · ${(blob.size/1024/1024).toFixed(1)}MB`;
    }catch(error){throw encoderError??error;}finally{
      active=false;
      if(recorder&&recorder.state!=='inactive')recorder.stop();
      if(recordingStarted)await recordingDone.catch(()=>{});
      for(const source of sources)try{source.stop();}catch{}
      stream?.getTracks().forEach(t=>t.stop());
      await audioContext?.close();await wakeLock?.release();
      temporaryURLs.forEach(url=>URL.revokeObjectURL(url));
      $('cancel-video').hidden=true;$('close-video').hidden=false;
      if($('chapters').value!==selectedChapter){$('chapters').value=selectedChapter;$('chapters').dispatchEvent(new Event('change'));}
      api.seek(savedTime);
    }
  }
}
