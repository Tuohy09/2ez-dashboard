import { createPortal } from 'react-dom';
import useDialog from '../ui/useDialog';
export default function Modal({ title, children, onClose, busy = false }) {
  const { ref, close, onBackdropClick } = useDialog(onClose);
  return createPortal(<dialog className="qb-modal motion-dialog" ref={ref} aria-label={title} aria-busy={busy} onClick={event => { if (!busy) onBackdropClick(event); }} onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <header><h2>{title}</h2><button type="button" className="qb-icon-button" aria-label="Close dialog" disabled={busy} onClick={close}>×</button></header>{children}
  </dialog>, document.body);
}
