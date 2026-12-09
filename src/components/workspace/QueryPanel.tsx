'use client';
import { useState } from 'react';
import { useWorkspace } from './WorkspaceContext';
import ui from './ui.module.css';

type Operator = 'eq' | 'gt' | 'gte' | 'lt' | 'lte';
const operators: [Operator, string][] = [['eq', '='], ['gt', '>'], ['gte', '≥'], ['lt', '<'], ['lte', '≤']];

/** Structured spatial query builder over the existing select/count/validate AST. Results highlight on the sheet. */
export function QueryPanel() {
  const ws = useWorkspace();
  const { doc, propertyKeys, queryResult } = ws;
  const [op, setOp] = useState<'select' | 'count' | 'validate'>('select');
  const [property, setProperty] = useState(''), [operator, setOperator] = useState<Operator>('eq'), [value, setValue] = useState('');
  const [bbox, setBbox] = useState(['', '', '', '']);
  const [question, setQuestion] = useState('');
  const [command, setCommand] = useState('');

  if (!doc.dataset) return <section className={ui.section} aria-label="Query">
    <h3 className={ui.sectionTitle}>Query</h3>
    <p className={ui.hint}>Queries run on geographic datasets. Fictional maps use document coordinates, not geography, so they cannot be queried.</p>
  </section>;

  const sample = property ? doc.dataset.features.map(f => f.properties?.[property]).find(v => v !== undefined && v !== null) : undefined;
  const coerce = (): string | number | boolean => {
    if (operator !== 'eq') return Number(value);
    if (typeof sample === 'number') return Number(value);
    if (typeof sample === 'boolean') return value === 'true';
    return value;
  };
  const build = () => {
    const ast: Record<string, unknown> = { version: 1, op };
    if (op !== 'validate') {
      if (property && value !== '') ast.where = { property, operator, value: coerce() };
      if (bbox.some(v => v !== '')) ast.bbox = bbox.map(Number);
    }
    return ast;
  };
  const run = () => { const ast = build(); setCommand(JSON.stringify(ast)); ws.runQuery(ast); };
  const aiReason = !ws.capabilities.loaded ? 'Checking server capabilities…' : !ws.capabilities.aiConfigured ? 'AI planning is not configured on this server. Structured queries work offline.' : null;
  const matches = queryResult && queryResult.op !== 'validate' ? ws.doc.features.filter(f => queryResult.ids.includes(f.id)).slice(0, 8) : [];

  return <section className={ui.section} aria-label="Query">
    <h3 className={ui.sectionTitle}>Query</h3>
    <div className={ui.stack}>
      <label className={ui.field}><span>Operation</span>
        <select className={ui.select} value={op} onChange={e => setOp(e.target.value as typeof op)}>
          <option value="select">Select matching features</option><option value="count">Count matching features</option><option value="validate">Validate dataset</option>
        </select></label>
      {op !== 'validate' && <>
        <div className={ui.field}><span>Where property</span>
          <div className={ui.grid2} style={{ gridTemplateColumns: '1fr auto 1fr' }}>
            <select className={ui.select} aria-label="Property" value={property} onChange={e => setProperty(e.target.value)}><option value="">(any)</option>{propertyKeys.map(k => <option key={k} value={k}>{k}</option>)}</select>
            <select className={ui.select} aria-label="Operator" value={operator} onChange={e => setOperator(e.target.value as Operator)}>{operators.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input className={`${ui.input} ${ui.mono}`} aria-label="Value" value={value} onChange={e => setValue(e.target.value)} placeholder="value" />
          </div>
        </div>
        <div className={ui.field}><span>Bounding box (lon/lat, optional)</span>
          <div className={ui.grid2}>
            {['min lon', 'min lat', 'max lon', 'max lat'].map((label, i) =>
              <input key={label} className={`${ui.input} ${ui.mono}`} aria-label={label} placeholder={label} inputMode="decimal" value={bbox[i]} onChange={e => setBbox(bbox.map((v, j) => j === i ? e.target.value : v))} />)}
          </div>
          <button className={ui.link} style={{ alignSelf: 'flex-start' }} onClick={() => setBbox(doc.dataset!.bounds.map(String))}>Use dataset bounds</button>
          <span className={ui.hint}>Matches use bounding-box overlap, not exact intersection.</span>
        </div>
      </>}
      <button className={ui.btnPrimary} onClick={run}>Run query</button>
      {queryResult && <div role="status" className={ui.stack}>
        <div className={ui.row}>
          <span className={`${ui.chip} ${ui.chipFlag}`}>{queryResult.op === 'validate' ? `${queryResult.diagnostics.length} issues` : `${queryResult.count} matches`}</span>
          <button className={ui.link} onClick={ws.clearQuery}>Clear</button>
        </div>
        {queryResult.op !== 'validate' && queryResult.count > 0 && <p className={ui.hint}>Highlighted on the sheet and filtered in Objects.</p>}
        {queryResult.op !== 'validate' && queryResult.count === 0 && <p className={ui.hint}>No features match. Check the property, operator and bounding box.</p>}
        {matches.map(f => <button key={f.id} className={ui.rowButton} onClick={() => ws.selectFeature(f.id, { reveal: true })}>{f.kind === 'label' ? f.text : f.name}</button>)}
        {queryResult.op !== 'validate' && queryResult.count > matches.length && <p className={ui.hint}>+ {queryResult.count - matches.length} more in Objects.</p>}
      </div>}
      <hr style={{ border: 0, borderTop: '1px solid var(--rule)', width: '100%', margin: '4px 0' }} />
      <label className={ui.field}><span>Ask in words</span>
        <input className={ui.input} value={question} maxLength={2000} disabled={!!aiReason} placeholder="e.g. parks with score above 50" onChange={e => setQuestion(e.target.value)} /></label>
      <button className={ui.btn} disabled={!!aiReason || ws.queryBusy || !question.trim()} onClick={() => void ws.askQuery(question).then(ast => { if (ast) setCommand(JSON.stringify(ast)); })}>{ws.queryBusy ? 'Planning…' : 'Plan & run'}</button>
      {aiReason && <p className={ui.hint}>{aiReason}</p>}
      {ws.advanced && <details><summary className={ui.hint}>Structured command (JSON)</summary>
        <div className={ui.stack}>
          <textarea className={ui.textarea} rows={3} aria-label="Structured command" value={command || JSON.stringify(build())} onChange={e => setCommand(e.target.value)} />
          <button className={ui.btn} onClick={() => { try { ws.runQuery(JSON.parse(command || JSON.stringify(build()))); } catch { ws.notify('Invalid command JSON.'); } }}>Run deterministic command</button>
        </div></details>}
    </div>
  </section>;
}
