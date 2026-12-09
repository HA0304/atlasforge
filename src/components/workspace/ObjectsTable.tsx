'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureV2 } from '@/lib/map/v2';
import { useWorkspace } from './WorkspaceContext';
import { featureLabel } from './featureBounds';
import { Icon } from './icons';
import ui from './ui.module.css';
import styles from './workspace.module.css';

const ROW = 28, OVERSCAN = 6;
type SortKey = 'name' | 'kind' | 'identity' | `p:${string}`;

/** Windowed, sortable, filterable feature table. Only visible rows are in the DOM (2,000-feature cap). */
export function ObjectsTable() {
  const ws = useWorkspace();
  const { doc, rows, propertyKeys, selectedId, advanced, queryResult } = ws;
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const [filter, setFilter] = useState('');
  const [scrollTop, setScrollTop] = useState(0), [height, setHeight] = useState(240);
  const box = useRef<HTMLDivElement>(null);
  const meta = useMemo(() => new Map(doc.dataset?.features.map(f => [f.id, f.properties])), [doc.dataset]);
  const value = (f: FeatureV2, key: SortKey): string | number => {
    if (key === 'name') return featureLabel(f).toLowerCase();
    if (key === 'kind') return f.kind;
    if (key === 'identity') return f.id;
    const v = meta.get(f.id)?.[key.slice(2)];
    return typeof v === 'number' ? v : v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v).toLowerCase();
  };
  const shown = useMemo(() => {
    let list = rows;
    const term = filter.trim().toLowerCase();
    if (term) list = list.filter(f => featureLabel(f).toLowerCase().includes(term) || f.kind.includes(term) || propertyKeys.some(k => String(meta.get(f.id)?.[k] ?? '').toLowerCase().includes(term)));
    if (sort) { const { key, dir } = sort; list = [...list].sort((a, b) => { const x = value(a, key), y = value(b, key); return (x < y ? -1 : x > y ? 1 : 0) * dir; }); }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, sort, meta, propertyKeys]);

  useEffect(() => {
    const el = box.current; if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el); setHeight(el.clientHeight);
    return () => observer.disconnect();
  }, []);

  const start = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
  const end = Math.min(shown.length, Math.ceil((scrollTop + height) / ROW) + OVERSCAN);
  const columns = 2 + (advanced ? propertyKeys.length + 1 : 0);
  const toggle = (key: SortKey) => setSort(current => current?.key !== key ? { key, dir: 1 } : current.dir === 1 ? { key, dir: -1 } : null);
  const header = (key: SortKey, label: string) => {
    const active = sort?.key === key;
    return <th scope="col" aria-sort={active ? (sort!.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => toggle(key)}>{label}{active && <Icon name={sort!.dir === 1 ? 'chevronUp' : 'chevronDown'} size={12} />}</button>
    </th>;
  };
  function onRowKey(event: React.KeyboardEvent, index: number) {
    const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? shown.length - 1 : null;
    if (next === null || next < 0 || next >= shown.length) return;
    event.preventDefault();
    const target = shown[next];
    ws.selectFeature(target.id, { reveal: true });
    const el = box.current; if (el) { const top = next * ROW; if (top < el.scrollTop) el.scrollTop = top; else if (top + ROW > el.scrollTop + el.clientHeight - ROW) el.scrollTop = top - el.clientHeight + ROW * 2; }
    // Wait for the windowed rows to re-render around the new scroll position, then restore focus.
    const id = target.id;
    requestAnimationFrame(() => requestAnimationFrame(() => box.current?.querySelector<HTMLButtonElement>(`tr[data-row-id="${CSS.escape(id)}"] button`)?.focus()));
  }

  return <>
    <div className={ui.row} style={{ padding: '6px 12px', borderBottom: '1px solid var(--rule)' }}>
      <input className={`${ui.input} ${styles.filter}`} type="search" aria-label={advanced ? 'Filter features' : 'Filter objects'} placeholder={advanced ? 'Filter by name, kind or property' : 'Filter objects'} value={filter} onChange={e => setFilter(e.target.value)} />
      <span className={`${ui.hint} ${ui.mono}`}>{shown.length === doc.features.length ? `${shown.length} ${advanced ? 'features' : 'objects'}` : `${shown.length} of ${doc.features.length}`}</span>
      {queryResult && queryResult.op !== 'validate' && <span className={`${ui.chip} ${ui.chipFlag}`}>Query result <button className={ui.link} onClick={ws.clearQuery}>Clear</button></span>}
    </div>
    <div ref={box} onScroll={e => setScrollTop(e.currentTarget.scrollTop)} style={{ flex: '1 1 auto', minHeight: 0, overflow: 'auto' }} data-objects-scroll>
      {doc.features.length === 0
        ? <div className={ui.empty}><strong>No features</strong>Import, generate or draw features to see them here.</div>
        : shown.length === 0
          ? <div className={ui.empty}><strong>No matches</strong>No feature matches “{filter}”.</div>
          : <table className={styles.table} aria-rowcount={shown.length + 1}>
            <thead><tr aria-rowindex={1}>{header('name', advanced ? 'Feature' : 'Name')}{header('kind', advanced ? 'Geometry' : 'Type')}{advanced && propertyKeys.map(k => header(`p:${k}`, k))}{advanced && header('identity', 'Identity')}</tr></thead>
            <tbody>
              {start > 0 && <tr aria-hidden="true" style={{ height: start * ROW }}><td colSpan={columns} style={{ height: start * ROW, padding: 0, border: 0 }} /></tr>}
              {shown.slice(start, end).map((f, i) => {
                const index = start + i, props = meta.get(f.id);
                return <tr key={f.id} data-row-id={f.id} aria-selected={selectedId === f.id} aria-rowindex={index + 2}>
                  <td><button onClick={() => ws.selectFeature(f.id, { reveal: true })} onKeyDown={e => onRowKey(e, index)}>{featureLabel(f)}</button></td>
                  <td>{f.kind}</td>
                  {advanced && propertyKeys.map(k => <td key={k} className={ui.mono}>{typeof props?.[k] === 'object' ? JSON.stringify(props?.[k]) : String(props?.[k] ?? '—')}</td>)}
                  {advanced && <td className={ui.mono}>{f.id}</td>}
                </tr>;
              })}
              {end < shown.length && <tr aria-hidden="true" style={{ height: (shown.length - end) * ROW }}><td colSpan={columns} style={{ height: (shown.length - end) * ROW, padding: 0, border: 0 }} /></tr>}
            </tbody>
          </table>}
    </div>
  </>;
}
