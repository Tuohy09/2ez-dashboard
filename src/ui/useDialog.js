import { useCallback, useEffect, useRef } from 'react';

// Keep the native focus trap, Escape behavior, and top layer. CSS owns motion;
// retain the node only while its own exit transitions finish.
export default function useDialog(onClose) {
  const ref = useRef(null);
  const closing = useRef(false);
  const alive = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    alive.current = true;
    dialog.showModal();
    return () => {
      alive.current = false;
      dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const dialog = ref.current;
    dialog.close();
    const transitions = dialog.getAnimations().filter(animation => animation.effect?.target === dialog);
    if (!transitions.length) { onClose(); return; }
    Promise.allSettled(transitions.map(animation => animation.finished)).then(() => {
      if (alive.current) onClose();
    });
  }, [onClose]);

  const onCancel = event => { event.preventDefault(); close(); };
  const onBackdropClick = event => {
    if (event.target !== event.currentTarget || !event.detail) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
  };
  return { ref, close, onCancel, onBackdropClick };
}
