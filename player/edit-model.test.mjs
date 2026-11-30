import {test} from 'node:test';
import assert from 'node:assert/strict';
import {timeline,clipPosition,validateEdit,applyEdit,migrateEdit,snapshotProject} from './edit-model.mjs';
import {packBundle,unpackBundle} from './bundle.mjs';
const project=()=>({chapters:[{scenes:[{chapter:'a',id:'s',steps:[{text:'a',duration:2},{text:'b',duration:3}]}]}]});

test('new evidence precedes closing cards in old and previously misordered drafts',()=>{
  const p=project();
  p.chapters[0].scenes.push({chapter:'a',id:'closing',steps:[{text:'last',duration:5,style:'closing-card'}]});
  const previous=snapshotProject(p),draft=structuredClone(previous);
  p.revision='new-evidence';
  p.chapters[0].scenes.splice(1,0,{chapter:'a',id:'evidence',steps:[{text:'data',duration:5}]});
  assert.deepEqual(migrateEdit(draft,p,previous).edit.order[0].keys,['a/s','a/evidence','a/closing']);
  const oldBug=structuredClone(previous);oldBug.order[0].keys=['a/s','a/closing','a/evidence'];
  oldBug.scenes['a/s'].steps[0].text='personal caption';
  const fixed=migrateEdit(oldBug,p,previous).edit;
  assert.deepEqual(fixed.order[0].keys,['a/s','a/evidence','a/closing']);
  assert.equal(fixed.scenes['a/s'].steps[0].text,'personal caption');
});
test('timeline recalculates cumulative timings and trims audio with exclusive end',()=>{
  assert.deepEqual(timeline(project().chapters[0].scenes).map(f=>f.start),[0,2]);
  const clip={start:4,in:10,out:12};
  assert.equal(clipPosition(clip,3.9),null);assert.equal(clipPosition(clip,4),10);
  assert.equal(clipPosition(clip,5.5),11.5);assert.equal(clipPosition(clip,6),null);
});
test('project changes validate before application and never accept bad timing',()=>{
  const p=project(),edit=snapshotProject(p,[]);
  edit.scenes['a/s'].steps[0]={text:'새 대사',duration:4};
  applyEdit(p,edit);assert.equal(timeline(p.chapters[0].scenes)[1].start,4);
  edit.scenes['a/s'].steps[0].duration=0;assert.throws(()=>validateEdit(edit,p),/표시 시간/);
  assert.equal(p.chapters[0].scenes[0].steps[0].duration,4);
});
test('revised defaults do not get overwritten by older saved scene copies',()=>{
  const p=project(),previous=snapshotProject(p),draft=structuredClone(previous);
  draft.scenes.removed={steps:[{duration:3,text:'old stranger'}]};
  p.revision='new-review';
  p.chapters[0].scenes.push({chapter:'a',id:'unaffected',steps:[{text:'old',duration:3}]});
  previous.scenes['a/unaffected']={steps:[{text:'old',duration:3}]};
  draft.scenes['a/unaffected']={steps:[{text:'personal edit',duration:3}]};
  p.chapters[0].scenes[0].steps[0].text='reviewed line';
  const result=migrateEdit(draft,p,previous);
  assert.ok(!result.edit.scenes['a/s']);
  assert.ok(!result.edit.scenes.removed);
  applyEdit(p,result.edit);
  assert.equal(p.chapters[0].scenes[0].steps[0].text,'reviewed line');
  assert.equal(p.chapters[0].scenes[1].steps[0].text,'personal edit');
  const conflict=structuredClone(previous);conflict.scenes['a/s'].steps[0].text='conflicting personal line';
  assert.ok(migrateEdit(conflict,p,previous).conflicts.includes('a/s'));
});
test('ZIP round-trips Korean JSON, binary audio, and catches damaged bytes',async()=>{
  const zip=await packBundle([['editor.json',new Blob(['{"text":"한국어"}'])],['audio/test.wav',new Blob([new Uint8Array([0,1,255])])]]);
  const read=await unpackBundle(zip);
  assert.equal(await read.get('editor.json').text(),'{"text":"한국어"}');
  assert.deepEqual(new Uint8Array(await read.get('audio/test.wav').arrayBuffer()),new Uint8Array([0,1,255]));
  const broken=new Uint8Array(await zip.arrayBuffer());broken[45]^=1;
  await assert.rejects(unpackBundle(new Blob([broken])));
});

test('scene order and effects survive save, apply and reject invalid orders atomically',()=>{
  const p=project();p.chapters[0].scenes.push({chapter:'a',id:'second',steps:[{text:'second',duration:4}]});
  const edit=snapshotProject(p);edit.order[0].keys.reverse();
  edit.scenes['a/s'].effects={transition:'dissolve',motion:'zoom-in',duration:0.8};
  applyEdit(p,edit);
  assert.equal(p.chapters[0].scenes[0].id,'second');
  assert.equal(timeline(p.chapters[0].scenes)[1].start,4);
  assert.deepEqual(snapshotProject(p).order,edit.order);
  assert.deepEqual(p.chapters[0].scenes[1].effects,edit.scenes['a/s'].effects);
  const bad=structuredClone(edit);bad.order[0].keys=['a/s','a/s'];
  assert.throws(()=>applyEdit(p,bad),/순서/);
  assert.equal(p.chapters[0].scenes[0].id,'second');
  bad.order=edit.order;bad.scenes['a/s'].effects.duration=NaN;
  assert.throws(()=>applyEdit(p,bad),/효과/);
});

test('citations round-trip, preserve legacy drafts, allow hiding and reject unsafe links atomically',async()=>{
  const p=project(),s=p.chapters[0].scenes[0];s.citation={label:'원래 출처',url:'https://example.org/old'};
  const legacy=snapshotProject(p);delete legacy.scenes['a/s'].citation;
  applyEdit(p,legacy);assert.equal(s.citation.label,'원래 출처');
  const edit=snapshotProject(p);edit.scenes['a/s'].citation={label:'수정 출처\n둘째 줄',url:'https://example.org/new'};
  const zip=await packBundle([['editor.json',new Blob([JSON.stringify(edit)])]]);
  const restored=JSON.parse(await (await unpackBundle(zip)).get('editor.json').text());
  applyEdit(p,restored);assert.deepEqual(s.citation,edit.scenes['a/s'].citation);
  const invalid=structuredClone(edit);invalid.scenes['a/s'].citation.url='javascript:alert(1)';
  assert.throws(()=>applyEdit(p,invalid),/출처 링크/);assert.equal(s.citation.url,'https://example.org/new');
  edit.scenes['a/s'].citation=null;applyEdit(p,edit);assert.equal(snapshotProject(p).scenes['a/s'].citation,null);
});
