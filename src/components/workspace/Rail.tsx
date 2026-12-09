'use client';
import { useWorkspace } from './WorkspaceContext';
import { Icon, type IconName } from './icons';
import type { Category } from './useWorkspaceController';
import styles from './workspace.module.css';

const icons: Record<Category, IconName> = { Data: 'data', Generate: 'generate', Edit: 'edit', Validate: 'validate', History: 'history' };

/** Rail labels follow the workspace and mode: world-builders see plain words, the specialist workspace keeps its vocabulary. */
function labelFor(item: Category, world: boolean, advanced: boolean): string {
  if (item === 'Data') return world ? 'World' : 'Data';
  if (item === 'Validate') return advanced ? 'Validate' : 'Issues';
  return item;
}

export function Rail() {
  const ws = useWorkspace();
  const world = ws.workspace === 'sandbox';
  return <nav className={styles.rail} data-float="left" aria-label="Editor categories" data-collapsed={ws.railCollapsed}>
    {ws.visibleCategories.map(item => {
      const label = labelFor(item, world, ws.advanced);
      return <button key={item} data-category={item} aria-label={ws.railCollapsed ? label : undefined} title={ws.railCollapsed ? label : undefined}
        aria-pressed={ws.activeCategory === item && ws.dockVisible} onClick={() => {
          ws.openCategory(item);
          if (item === 'Validate' && ws.advanced) ws.setTray('QA');
        }}>
        <Icon name={icons[item]} size={18} />
        <span className={styles.railLabel}>{label}</span>
        {item === 'Validate' && ws.report.diagnosticCount > 0 && <span className={styles.badge} aria-label={`${ws.report.diagnosticCount} ${ws.advanced ? 'diagnostics' : 'issues'}`}>{ws.report.diagnosticCount}</span>}
      </button>;
    })}
    <span className={styles.spacer} />
    <button className={styles.railToggle} aria-label={ws.railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={ws.railCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      aria-expanded={!ws.railCollapsed} onClick={() => ws.setRailCollapsed(!ws.railCollapsed)}>
      <Icon name={ws.railCollapsed ? 'chevronRight' : 'chevronLeft'} size={16} />
    </button>
  </nav>;
}
