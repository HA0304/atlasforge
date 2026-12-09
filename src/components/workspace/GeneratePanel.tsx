'use client';
import { useWorkspace } from './WorkspaceContext';
import { WorldGeneration } from '../WorldGeneration';
import ui from './ui.module.css';

export function GeneratePanel() {
  const ws = useWorkspace();
  return <>
    {ws.workspace === 'studio' && <section className={ui.section} aria-label="Synthetic dataset">
      <h3 className={ui.sectionTitle}>Synthetic districts</h3>
      <div className={ui.stack}>
        <p className={ui.hint}>Seeded, attributed polygons. The same seed and count always produce the same dataset.</p>
        <label className={ui.field}><span>Seed</span><input className={`${ui.input} ${ui.mono}`} type="number" value={ws.seed} min={0} max={4294967295} onChange={e => ws.setSeed(Number(e.target.value))} /></label>
        <label className={ui.field}><span>Feature count (1–500)</span><input className={`${ui.input} ${ui.mono}`} type="number" value={ws.count} min={1} max={500} onChange={e => ws.setCount(Number(e.target.value))} /></label>
        <button className={ui.btnPrimary} onClick={() => void ws.generateSynthetic()}>Generate dataset</button>
        <a href="/sandbox">Open procedural World Sandbox</a>
      </div>
    </section>}
    {ws.workspace === 'sandbox' && <section className={ui.section} aria-label="Procedural world" hidden={ws.category !== 'Generate'}>
      <WorldGeneration advanced={ws.advanced} aiConfigured={ws.capabilities.aiConfigured} aiKnown={ws.capabilities.loaded}
        getDocument={() => ws.getDocument()} applyDocument={ws.commit} onStatus={ws.notify} />
    </section>}
  </>;
}
