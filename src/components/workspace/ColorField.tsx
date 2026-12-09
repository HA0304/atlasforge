'use client';
import { useState } from 'react';
import ui from './ui.module.css';
import styles from './workspace.module.css';

const HEX = /^#[0-9a-f]{6}$/i;

/** Swatch + hex text. Commits once on blur/Enter (one undo entry), rejecting malformed hex inline. */
export function ColorField({ label, value, disabled, onCommit }: { label: string; value: string; disabled?: boolean; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [prior, setPrior] = useState(value);
  if (value !== prior) { setPrior(value); setDraft(value); }
  const valid = HEX.test(draft) || !/^#/.test(draft);
  const commit = () => { if (draft !== value && valid && draft.trim()) onCommit(draft.trim()); else setDraft(value); };
  const id = `color-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return <div className={ui.field}>
    <label htmlFor={id}><span>{label}</span></label>
    <div className={styles.colorField}>
      <input type="color" aria-label={`${label} picker`} value={HEX.test(draft) ? draft : HEX.test(value) ? value : '#000000'} disabled={disabled}
        onChange={e => setDraft(e.target.value)} onBlur={commit} />
      <input id={id} className={`${ui.input} ${ui.mono}`} value={draft} disabled={disabled} aria-invalid={!valid} aria-describedby={valid ? undefined : `${id}-err`}
        onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    </div>
    {!valid && <span id={`${id}-err`} className={`${ui.hint} ${ui.err}`}>Use a 6-digit hex colour such as #26756b.</span>}
  </div>;
}
