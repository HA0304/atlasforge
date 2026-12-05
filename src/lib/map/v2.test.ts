import {describe,expect,it} from 'vitest';
import {createEmptyMapDocument,serializeMapDocument} from './serialization';
import {sampleMap} from './sampleMap';
import {migrateV1,validateV2,editorView,mergeEditorView,terrainHash,encodeTerrain,verifyInlineTerrain} from './v2';
import {commitDocument} from '../editor/transactions';
import {undoHistory} from '../editor/history';
import {diffDocuments} from '../cloud/diff';

describe('v2 compatibility and editor adapter',()=>{
 it('preserves all canonical legacy geometry/IDs/styles without inventing provenance',async()=>{
  const doc=await migrateV1(sampleMap);
  expect(doc.version).toBe(2);expect(doc.generation).toBeNull();
  expect(serializeMapDocument(editorView(doc))).toBe(serializeMapDocument(sampleMap));
  expect(await migrateV1(doc)).toEqual(doc);
 });
 it('round-trips 8-bit terrain exactly and verifies corruption',async()=>{
  const bytes=Uint8Array.from({length:256*256},(_,i)=>i%256);
  const doc=await migrateV1({...createEmptyMapDocument(),terrain:{resolution:256,preset:'continents',seed:42,seaLevel:128,elevations:encodeTerrain(bytes)}});
  expect(doc.terrain?.data.sha256).toBe(await terrainHash(bytes));await expect(verifyInlineTerrain(doc)).resolves.toBeUndefined();
  const bad={...doc,terrain:{...doc.terrain!,data:{kind:'inline' as const,encoding:'height8-v1' as const,elevations:encodeTerrain(bytes),sha256:'0'.repeat(64)}}};
  await expect(verifyInlineTerrain(bad)).rejects.toThrow(/checksum/);
 });
 it('does not lose v2 metadata/settlement types through editing, importing and undo',async()=>{
  const doc=validateV2({...await migrateV1(sampleMap),theme:'parchment',features:[{kind:'settlement',id:'port',layerId:'default',name:'Port',position:{x:50,y:50},color:'#000',radius:8,settlementKind:'port'}]});
  const view=editorView(doc),changed={...view,name:'Changed'};
  expect((await mergeEditorView(changed,doc)).features[0]).toEqual(doc.features[0]);
  const imported=editorView(await migrateV1(createEmptyMapDocument('Imported')));
  const history=commitDocument(view,imported);
  const restored=undoHistory(history).present;
  expect(await mergeEditorView(restored,restored.sourceV2??null)).toEqual(doc);
 });
 it('rejects unknown keys, malformed references and layer IDs',async()=>{
  const doc=await migrateV1(sampleMap);
  expect(()=>validateV2({...doc,unknown:true})).toThrow(/Unknown/);
  expect(()=>validateV2({...doc,features:[{...doc.features[0],layerId:'missing'}]})).toThrow(/layer/);
  expect(()=>validateV2({...doc,features:[{...doc.features[0],geometry:[]}]})).toThrow(/Unknown/);
 });
 it('diffs stable IDs/key ordering, geometry and metadata without comparing asset identities',async()=>{
  const doc=await migrateV1(sampleMap);
  const changed={...doc,name:'Changed',features:[{...doc.features[0],name:'Renamed'},...doc.features.slice(2)]};
  const diff=diffDocuments(doc,changed);
  expect(diff.removed).toEqual([doc.features[1].id]);expect(diff.changed).toEqual([doc.features[0].id]);expect(diff.metadataChanged).toEqual(['name']);
  expect(diffDocuments(doc,JSON.parse(JSON.stringify(doc)))).toEqual({added:[],removed:[],changed:[],metadataChanged:[]});
 });
});

it('rejects excessive raw input before quadratic geometry validation', async () => {
 const {preflightDocumentLimits}=await import('./v2');
 expect(()=>preflightDocumentLimits({...sampleMap,features:[{...sampleMap.features[0],points:Array.from({length:10001},()=>({x:1,y:1}))}]})).toThrow(/vertex limit/);
});
it('does not permit long UI strings by matching the terrain base64 value', async () => {
 const {preflightDocumentLimits}=await import('./v2');
 const elevations=encodeTerrain(new Uint8Array(256*256));
 expect(()=>preflightDocumentLimits({name:elevations,terrain:{data:{elevations}}},true)).toThrow(/String/);
});
it('filters external paints only at rendering without corrupting the stored document', async () => {
 const {safePaint}=await import('./styles');
 expect(safePaint('url(https://attacker.test/image.svg)')).toBe('#353F39');
 expect(safePaint('#123abc')).toBe('#123abc');
});

it('retains local private work on session expiry and clears only on verified account switches', async () => {
 const {accountChanged}=await import('../cloud/client');
 expect(accountChanged('owner-a',null)).toBe(false);
 expect(accountChanged('owner-a','owner-a')).toBe(false);
 expect(accountChanged('owner-a','owner-b')).toBe(true);
});
