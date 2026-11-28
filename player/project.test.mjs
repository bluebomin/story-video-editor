import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {loadProject} from './project.mjs';
const root = new URL('../project.json',import.meta.url);
const read = async url => JSON.parse(await readFile(url,'utf8'));

test('existing chapters, scenes, and image files survive migration',async () => {
  const project = await loadProject(root,read);
  assert.equal(project.chapters.length,10);
  const scenes = project.chapters.flatMap(c=>c.scenes);
  assert.equal(scenes.length,59);
  assert.equal(scenes.filter(s=>s.type==='chat').length,3);
  assert.equal(scenes[0].steps[0].duration,8);
  await Promise.all(scenes.map(s=>access(new URL(s.image))));
});

const sample = {
  defaults:{duration:5,chatDuration:4},
  chapters:[{id:'b',file:'b/chapter.json'},{id:'a',file:'a/chapter.json'},{id:'off',file:'missing',enabled:false}]
};
const chapter = {defaults:{duration:3},scenes:[
  {id:'one',image:'images/one.png',steps:['첫 대사',{text:'둘째',duration:2}]},
  {id:'off',enabled:false}
]};
const fixture = config => loadProject(new URL('https://example.test/project.json'),
  async url => url.pathname === '/project.json' ? structuredClone(config) : structuredClone(chapter));
test('order, disabled chapters/scenes, relative paths, shorthand, duration precedence',async () => {
  const result = await fixture(sample);
  assert.deepEqual(result.chapters.map(c=>c.id),['b','a']);
  assert.equal(result.chapters[0].scenes.length,1);
  const scene = result.chapters[0].scenes[0];
  assert.equal(scene.image,'https://example.test/b/images/one.png');
  assert.deepEqual(scene.steps,[{text:'첫 대사',duration:3},{text:'둘째',duration:2}]);
});
test('invalid timing and unavailable start chapters are rejected',async () => {
  await assert.rejects(fixture({...sample,playback:{speed:0}}),/speed/);
  await assert.rejects(fixture({...sample,playback:{chapter:'off'}}),/시작 챕터/);
  await assert.rejects(fixture({...sample,defaults:{duration:-1}}).then(()=>loadProject(
    new URL('https://example.test/project.json'),
    async url => url.pathname === '/project.json' ? sample : {scenes:[{id:'bad',image:'a.png',steps:[{duration:0}]}]}
  )),/duration/);
});
