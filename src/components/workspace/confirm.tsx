'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import ui from './ui.module.css';

export interface ConfirmOptions { title: string; body?: string; confirmLabel?: string; destructive?: boolean }
type Confirm = (options: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<Confirm | null>(null);

/** Non-blocking replacement for window.confirm: focus-trapped, Escape cancels, Cancel is the default. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (value: boolean) => void; theme: string; skin: string }) | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  const confirm = useCallback<Confirm>(options => new Promise(resolve => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Tokens are scoped to [data-theme]; the dialog renders outside the workspace root, so carry the theme across.
    const root = document.querySelector('[data-theme]');
    const theme = root?.getAttribute('data-theme') ?? 'light';
    const skin = root?.getAttribute('data-skin') ?? 'sheet';
    setPending({ ...options, resolve, theme, skin });
  }), []);
  const settle = useCallback((value: boolean) => {
    setPending(current => { current?.resolve(value); return null; });
    returnFocus.current?.focus?.();
  }, []);

  useEffect(() => { if (pending) cancelButton.current?.focus(); }, [pending]);
  useEffect(() => {
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); settle(false); return; }
      if (event.key !== 'Tab' || !dialog.current) return;
      const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>('button'));
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pending, settle]);

  return <ConfirmContext.Provider value={confirm}>
    {children}
    {pending && <div className={ui.scrim} data-theme={pending.theme} data-skin={pending.skin} onMouseDown={event => { if (event.target === event.currentTarget) settle(false); }}>
      <div ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" className={ui.dialog}>
        <h2 id="confirm-title" className={ui.dialogTitle}>{pending.title}</h2>
        {pending.body && <p id="confirm-body" className={ui.dialogBody}>{pending.body}</p>}
        <div className={ui.dialogActions}>
          <button ref={cancelButton} className={ui.btn} onClick={() => settle(false)}>Cancel</button>
          <button className={pending.destructive ? ui.btnDanger : ui.btnPrimary} onClick={() => settle(true)}>{pending.confirmLabel ?? 'Continue'}</button>
        </div>
      </div>
    </div>}
  </ConfirmContext.Provider>;
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm requires ConfirmProvider.');
  return confirm;
}
