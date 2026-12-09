'use client';

import type { DragEvent } from 'react';
import { MapViewport } from './MapViewport';
import type { Workspace } from '@/lib/editor/workspace';
import { ConfirmProvider } from './workspace/confirm';
import { Dock } from './workspace/Dock';
import { EmptyState, ErrorBanner, ToastView } from './workspace/Feedback';
import { Rail } from './workspace/Rail';
import { StatusStrip } from './workspace/StatusStrip';
import { TitleBars } from './workspace/TitleBars';
import { ToolStrip } from './workspace/ToolStrip';
import { Tray } from './workspace/Tray';
import { WorkspaceContext } from './workspace/WorkspaceContext';
import { useWorkspaceController } from './workspace/useWorkspaceController';
import styles from './workspace/workspace.module.css';
import ui from './workspace/ui.module.css';

export function EditorWorkspace({ workspace = 'studio', preview = false }: { workspace?: Workspace; preview?: boolean }) {
  return <ConfirmProvider><WorkspaceRoot workspace={workspace} preview={preview} /></ConfirmProvider>;
}

/** Hidden file input behind the Import buttons; kept separate so the shell never handles the element ref itself. */
function ImportInput({ register, onFile }: { register: (el: HTMLInputElement | null) => void; onFile: (file: File | undefined) => Promise<void> }) {
  return <input ref={register} type="file" accept=".json,.geojson,application/json,application/geo+json" hidden aria-label="Import map file" onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />;
}

function WorkspaceRoot({ workspace, preview }: { workspace: Workspace; preview: boolean }) {
  const ws = useWorkspaceController(workspace, preview);
  const { mapCallbacks: cb } = ws;
  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes('Files');
  return <WorkspaceContext.Provider value={ws}>
    <main className={styles.root} data-theme={ws.theme} data-mode={ws.interfaceMode} data-workspace={workspace} data-panel-open={ws.panelOpen} data-storage-ready={ws.storageReady}>
      <a className={styles.skip} href="#map-canvas">Skip to map</a>
      <h1 className={ui.srOnly}>{workspace === 'studio' ? 'Developer Studio' : 'World Sandbox'} — {ws.doc.name}</h1>
      <TitleBars />
      <div className={styles.body}>
        <Rail />
        <section className={styles.stage} aria-label="Map workspace">
          <div className={styles.canvasRow}>
            <ToolStrip />
            <div id="map-canvas" tabIndex={-1} className={`${styles.canvas} ${ws.dragOver ? styles.dropping : ''}`}
              onDragOver={event => { if (hasFiles(event)) { event.preventDefault(); ws.setDragOver(true); } }}
              onDragLeave={event => { if (event.currentTarget === event.target) ws.setDragOver(false); }}
              onDrop={event => { if (!hasFiles(event)) return; event.preventDefault(); ws.setDragOver(false); void ws.importFile(event.dataTransfer.files[0]); }}>
              <MapViewport
                map={ws.view}
                appearance={workspace === 'studio' || ws.doc.dataset ? 'studio' : 'sandbox'}
                mode={ws.tool === 'settlement' ? 'text' : ws.tool}
                drawingPoints={ws.drawing}
                selectedFeatureId={ws.selectedId ?? undefined}
                invalidFeatureIds={ws.invalidIds}
                highlightedFeatureIds={ws.highlightedIds}
                onController={ws.attachViewport}
                readout={ws.readout}
                onFinishDrawing={cb.onFinishDrawing}
                onCancelInteraction={cb.onCancelInteraction}
                onSelectFeature={cb.onSelectFeature}
                onCanvasClick={cb.onCanvasClick}
                onMoveFeature={cb.onMoveFeature}
                onMoveVertex={cb.onMoveVertex}
                onRejectedPoint={cb.onRejectedPoint}
                onDeleteFeature={cb.onDeleteFeature}
              />
              <ErrorBanner />
              <EmptyState />
              <ToastView />
            </div>
          </div>
          <Tray />
        </section>
        <Dock />
      </div>
      <StatusStrip />
      <ImportInput register={ws.setImportInput} onFile={ws.importFile} />
    </main>
  </WorkspaceContext.Provider>;
}
