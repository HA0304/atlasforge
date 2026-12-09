'use client';
import { useWorkspace } from './WorkspaceContext';
import { Icon, type IconName } from './icons';
import { categories, type Category } from './useWorkspaceController';
import styles from './workspace.module.css';

const icons: Record<Category, IconName> = { Data: 'data', Generate: 'generate', Edit: 'edit', Validate: 'validate', History: 'history' };

export function Rail() {
  const ws = useWorkspace();
  return <nav className={styles.rail} aria-label="Editor categories">
    {categories.map(item => <button key={item} data-category={item} aria-pressed={ws.category === item && ws.panelOpen} onClick={() => {
      ws.setCategory(item); ws.setPanelOpen(true);
      if (item === 'Validate') { ws.setTray('QA'); }
    }}>
      <Icon name={icons[item]} size={18} />
      <span>{item}</span>
      {item === 'Validate' && ws.report.diagnosticCount > 0 && <span className={styles.badge} aria-label={`${ws.report.diagnosticCount} diagnostics`}>{ws.report.diagnosticCount}</span>}
    </button>)}
  </nav>;
}
