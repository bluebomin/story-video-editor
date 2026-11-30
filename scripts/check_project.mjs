import {readFile,access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {loadProject,imageForStep} from '../player/project.mjs';
import {snapshotProject,allScenes,timeline} from '../player/edit-model.mjs';
import {unpackBundle} from '../player/bundle.mjs';
const root=new URL('../',import.meta.url),read=async p=>JSON.parse(await readFile(p,'utf8'));
const p=await loadProject(new URL('project.json',root),read),snapshot=snapshotProject(p),edit=await read(new URL('editor.json',root));
if(JSON.stringify(edit)!==JSON.stringify(snapshot))throw Error('editor.json is out of sync with chapter sources');
const manifest=await read(new URL('shared-state.json',root));
if(manifest.revision!==p.revision||manifest.editorSha256!==createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'))throw Error('Shared manifest does not match sources');
const release=await read(new URL(`releases/${p.release}/editor.json`,root));
const entries=await unpackBundle(new Blob([await readFile(new URL(`exports/${p.release}.zip`,root))]));
if(JSON.stringify(release)!==JSON.stringify(edit)||JSON.stringify(JSON.parse(await entries.get('editor.json').text()))!==JSON.stringify(edit))throw Error('Release JSON/ZIP differs from current source');
await Promise.all(allScenes(p).flatMap(s=>s.steps.map((_,i)=>access(fileURLToPath(imageForStep(s,i))))));
for(const clip of edit.audio){
 const data=await readFile(new URL(clip.file,root));
 const bundled=entries.get(clip.file);
 if(!bundled||!Buffer.from(await bundled.arrayBuffer()).equals(data))throw Error('Missing or mismatched bundled audio: '+clip.file);
}
const frames=timeline(allScenes(p));if(manifest.duration!==frames.at(-1).start+frames.at(-1).duration)throw Error('Duration mismatch');
console.log(`PASS: chapters = editor.json = release ZIP; ${manifest.sceneCount} scenes, ${manifest.duration}s, ${manifest.revision}`);
