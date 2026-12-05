import { describe, expect, it } from 'vitest';
import { sampleMap } from './sampleMap';
import { editorView, migrateV1 } from './v2';
import { featureIsEditable, visibleFeatures } from './layers';
import { commitDocument } from '../editor/transactions';
import { serializeMapToSvg } from '../export/mapSvg';

describe('layer data integrity', () => {
  it('hides artwork without removing saved geometry and rejects locked edits/deletion', async () => {
    const doc = await migrateV1(sampleMap);
    doc.layers[0].visible = false;
    const hidden = editorView(doc);
    expect(visibleFeatures(hidden)).toEqual([]);
    expect(hidden.features).toHaveLength(sampleMap.features.length);
    expect(serializeMapToSvg(hidden)).not.toContain('<text ');
    doc.layers[0].visible = true;
    doc.layers[0].locked = true;
    const locked = editorView(doc);
    expect(featureIsEditable(locked, doc.features[0].id)).toBe(false);
    expect(() => commitDocument(locked, { ...locked, features: locked.features.slice(1) })).toThrow(/locked/i);
    expect(() => commitDocument(locked, { ...locked, name: 'Renamed' })).not.toThrow();
    expect(() => commitDocument(locked, { ...locked, features: [...locked.features, {...locked.features[0],id:'new'}] })).toThrow(/unlocked/i);
  });
  it('renders newly drawn features before saving their v2 metadata',async()=>{
    const doc=await migrateV1(sampleMap),view=editorView(doc);
    const added={kind:'label' as const,id:'new-label',text:'New unsaved label',position:{x:10,y:10},fontSize:12,color:'#000'};
    const candidate={...view,features:[...view.features,added]};
    expect(visibleFeatures(candidate)).toContain(added);
    expect(serializeMapToSvg(candidate)).toContain('New unsaved label');
  });
});
