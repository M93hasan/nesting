import {useEffect,useId,useRef} from 'react';

export interface AdminConfirmRequest {
  title: string;
  description: string;
  detail?: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => Promise<void> | void;
}

export default function AdminConfirmDialog({
  request,
  busy = false,
  onClose,
}: {
  request: AdminConfirmRequest | null;
  busy?: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (request) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [request]);

  // Safari fallback for native closedby="any" light-dismiss behavior.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
    const onBackdropClick = (event: MouseEvent) => {
      if (busy || event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', onBackdropClick);
    return () => dialog.removeEventListener('click', onBackdropClick);
  }, [busy]);

  return (
    <dialog
      ref={dialogRef}
      className="admin-confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...({ closedby: busy ? 'none' : 'any' } as Record<string, string>)}
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
      onClose={() => {
        if (request && !busy) onClose();
      }}
    >
      {request && (
        <div className="admin-confirm-body">
          <h2 id={titleId}>{request.title}</h2>
          <p id={descId}>{request.description}</p>
          {request.detail && <div className="admin-confirm-detail">{request.detail}</div>}
          <div className="admin-confirm-actions">
            <button type="button" disabled={busy} onClick={() => dialogRef.current?.close()}>
              Vazgeç
            </button>
            <button
              type="button"
              className={request.tone === 'danger' ? 'danger-button' : 'primary'}
              disabled={busy}
              onClick={() => void request.onConfirm()}
            >
              {busy ? 'İşleniyor…' : request.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
