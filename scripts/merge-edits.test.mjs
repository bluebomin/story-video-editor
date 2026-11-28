import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeIncoming} from './merge-edits.mjs';
test('old ZIP dialogue edits preserve newer per-step art, inserted scenes and untouched timing',()=>{
 const base={scene:{steps:[{text:'old',duration:3},{text:'same',duration:4}]}},current=structuredClone(base);
 current.scene.steps[0].image='reaction-v2.png';current.scene.steps[1].duration=5;current.walk={steps:[{text:'',duration:5}]};
 const incoming=structuredClone(base);incoming.scene.steps[0].text='new dialogue';
 const result=mergeIncoming(base,incoming,current);
 assert.equal(result.scene.steps[0].text,'new dialogue');assert.equal(result.scene.steps[0].image,'reaction-v2.png');
 assert.equal(result.scene.steps[1].duration,5);assert.deepEqual(result.walk,current.walk);
 incoming.scene.steps.splice(1,1);assert.equal(mergeIncoming(base,incoming,current).scene.steps.length,1);
});
