'use client';
import { useWorkspace } from './WorkspaceContext';
import { Splitter } from './Splitter';
import { DataPanel } from './DataPanel';
import { GeneratePanel } from './GeneratePanel';
import { EditPanel } from './EditPanel';
import { ValidatePanel } from './ValidatePanel';
import { HistoryPanel } from './HistoryPanel';
import { LayersSection } from './LayersSection';
import { Icon } from './icons';
import ui from './ui.module.css';
import styles from './workspace.module.css';

/**
 * Right dock. The rail is the only switcher for its content; Layers is a fixed section in every category.
 * Stays mounted when hidden so an in-flight generation Worker survives panel toggles.
 */
export function Dock() {
  const ws = useWorkspace();
  const { workspace } = ws;
  const category = ws.activeCategory, panelOpen = ws.dockVisible;
  const world = workspace === 'sandbox';
  const title = category === 'Edit' ? 'Properties' : category === 'Data' ? (world ? 'World' : 'Data') : category === 'Validate' && !ws.advanced ? 'Issues' : category;
  return <>
    {ws.narrow && panelOpen && <div className={styles.drawerScrim} onClick={ws.closeDock} aria-hidden="true" />}
    <aside id="workspace-properties" className={styles.dock} data-float="right" hidden={!panelOpen} aria-label="Contextual properties and layers" style={{ ['--dock-w' as string]: `${ws.dockWidth}px` }}>
      {!ws.narrow && <Splitter orientation="vertical" label="Resize panel" value={ws.dockWidth} min={264} max={() => Math.min(520, Math.round(window.innerWidth * 0.5))} onChange={ws.setDockWidth} />}
      <div className={styles.dockHead}>
        <h2>{title}</h2>
        <button className={`${ui.iconBtn} ${ui.iconBtnSm}`} aria-label="Close panel" title="Close panel" onClick={ws.closeDock}><Icon name="close" /></button>
      </div>
      <div className={styles.dockBody}>
        {category === 'Data' && <DataPanel />}
        {/* The world generator stays mounted (hidden) so an in-flight generation Worker survives switching panels. */}
        {(category === 'Generate' || world) && <div hidden={category !== 'Generate'}><GeneratePanel /></div>}
        {category === 'Edit' && <EditPanel />}
        {category === 'Validate' && <ValidatePanel />}
        {category === 'History' && <HistoryPanel />}
        <LayersSection />
      </div>
    </aside>
  </>;
}
