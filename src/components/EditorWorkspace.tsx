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
import { NO_INSETS, type Insets } from './workspace/viewportReveal';
import { useWorkspaceController } from './workspace/useWorkspaceController';
import styles from './workspace/workspace.module.css';
import ui from './workspace/ui.module.css';

/** Visual skin. 'aero' (Meridian Glass, floating panels over a full-bleed map) is the default; 'sheet' is the earlier docked Survey Sheet, kept for comparison. */
export type Skin = 'sheet' | 'aero';

export function EditorWorkspace({ workspace = 'studio', preview = false, skin = 'aero' }: { workspace?: Workspace; preview?: boolean; skin?: Skin }) {
  return <ConfirmProvider><WorkspaceRoot workspace={workspace} preview={preview} skin={skin} /></ConfirmProvider>;
}

/** Hidden file input behind the Import buttons; kept separate so the shell never handles the element ref itself. */
function ImportInput({ register, onFile }: { register: (el: HTMLInputElement | null) => void; onFile: (file: File | undefined) => Promise<void> }) {
  return <input ref={register} type="file" accept=".json,.geojson,application/json,application/geo+json" hidden aria-label="Import map file" onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />;
}

/** How much of the canvas is covered by floating panels right now (they are marked data-float). Read on demand, never during render. */
function measureInsets(): Insets {
  const canvas = document.getElementById('map-canvas');
  if (!canvas) return NO_INSETS;
  // At <= 900 px panels are docked in rows around the canvas, not floating over it.
  if (window.innerWidth <= 900) return NO_INSETS;
  const c = canvas.getBoundingClientRect();
  const insets = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const el of document.querySelectorAll<HTMLElement>('[data-float]')) {
    if (el.getClientRects().length === 0) continue;
    const r = el.getBoundingClientRect(), side = el.dataset.float;
    if (side === 'left') insets.left = Math.max(insets.left, r.right - c.left);
    else if (side === 'right') insets.right = Math.max(insets.right, c.right - r.left);
    else if (side === 'top') insets.top = Math.max(insets.top, r.bottom - c.top);
    else if (side === 'bottom') insets.bottom = Math.max(insets.bottom, c.bottom - r.top);
  }
  const cap = (value: number, total: number) => Math.min(Math.max(0, value), total * 0.4);
  return { left: cap(insets.left, c.width), right: cap(insets.right, c.width), top: cap(insets.top, c.height), bottom: cap(insets.bottom, c.height) };
}

function WorkspaceRoot({ workspace, preview, skin }: { workspace: Workspace; preview: boolean; skin: Skin }) {
  const ws = useWorkspaceController(workspace, preview);
  const { mapCallbacks: cb } = ws;
  const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes('Files');
  return <WorkspaceContext.Provider value={ws}>
    <main className={styles.root} data-theme={ws.theme} data-skin={skin} data-mode={ws.interfaceMode} data-workspace={workspace} data-panel-open={ws.panelOpen} data-storage-ready={ws.storageReady}>
      <a className={styles.skip} href="#map-canvas">Skip to map</a>
      <h1 className={ui.srOnly}>{workspace === 'studio' ? 'Developer Studio' : 'World Studio'} — {ws.doc.name}</h1>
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
                getInsets={measureInsets}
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
