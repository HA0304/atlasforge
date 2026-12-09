'use client';
import { validateV2 } from '@/lib/map/v2';
import { workspaceStorageKey } from '@/lib/persistence/portable';
import { createHistory } from '@/lib/editor/history';
import { CloudMaps } from '../CloudMaps';
import { useWorkspace } from './WorkspaceContext';
import ui from './ui.module.css';
import styles from './workspace.module.css';

export function HistoryPanel() {
  const ws = useWorkspace();
  const { history, capabilities } = ws;
  return <>
    <section className={ui.section} aria-label="Local history">
      <h3 className={ui.sectionTitle}>Working copy</h3>
      <dl className={ui.kv}><dt>Undo steps</dt><dd>{history.past.length}</dd><dt>Redo steps</dt><dd>{history.future.length}</dd></dl>
      <p className={ui.hint} style={{ marginTop: 8 }}>Undo is local to this browser. Cloud commits are immutable; restoring never rewrites saved history.</p>
    </section>
    <section className={ui.section} aria-label="Cloud maps">
      <h3 className={ui.sectionTitle}>Private cloud maps</h3>
      {capabilities.loaded && !capabilities.cloudConfigured
        ? <p className={ui.hint}>Cloud storage is not configured on this server. Local editing, autosave and every export keep working.</p>
        : <div className={styles.cloud} style={{ padding: 0 }}>
          <CloudMaps embedded getDocument={async () => ws.getDocument()} getEditToken={() => ws.getDocument()}
            applyDocument={(candidate, mode, owner, clearCache) => {
              const checked = validateV2(candidate);
              if (ws.getOwner() && ws.getOwner() !== owner && clearCache) try { localStorage.removeItem(workspaceStorageKey(ws.workspace, ws.getOwner()!)); } catch { /* Never load private cache as guest. */ }
              ws.setOwner(owner ?? null);
              if (mode === 'restore') ws.commit(checked, 'Restored working copy; committed history preserved', true);
              else { ws.publish(createHistory(checked)); ws.notify('Opened map; local undo reset'); }
              ws.selectFeature(null);
            }} />
        </div>}
    </section>
  </>;
}
