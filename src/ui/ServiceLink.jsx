import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import useDialog from "./useDialog";
import "./service-link.css";

function ServiceMenu({ service, position, onVisit, onClose }) {
  const { ref, close, onCancel, onBackdropClick } = useDialog(onClose);
  const options = [
    ["Local", service.localUrl],
    ["Tailscale", service.tailscaleUrl || service.url],
  ];
  return createPortal(
    <dialog ref={ref} className="service-menu" aria-label={service.name}
      style={{ "--x": position.x + "px", "--y": position.y + "px" }}
      onCancel={onCancel} onClick={onBackdropClick}>
      <strong>{service.name}</strong>
      {options.map(([label, url]) => url ?
        <a key={label} href={url} target="_blank" rel="noopener noreferrer"
          onClick={() => { onVisit(service.id); close(); }}>
          Open via {label} ↗
          <small>{url.replace(/^https?:\/\//, "")}</small>
        </a> :
        <span key={label} aria-disabled="true">Local unavailable</span>
      )}
      <button onClick={close}>Cancel</button>
    </dialog>, document.body
  );
}

export default function ServiceLink({ service, onOpen, onVisit, ...props }) {
  const [position, setPosition] = useState(null);
  const bindTouch = useCallback(node => {
    let timer, start, held;
    const clear = () => { clearTimeout(timer); start = null; };
    function begin(event) {
      clear();
      held = false;
      if (event.touches.length !== 1 || event.target.closest("[data-drag-handle]")) return;
      start = event.touches[0];
      timer = setTimeout(() => {
        held = true;
        setPosition({ x: start.clientX, y: start.clientY });
      }, 450);
    }
    function move(event) {
      const touch = event.touches[0];
      if (start && (event.touches.length !== 1 ||
        Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) > 10)) clear();
    }
    function end(event) {
      // Cancel Safari's synthetic link click only after a completed hold.
      if (held && event.cancelable) event.preventDefault();
      clear();
    }
    const controller = new AbortController();
    const { signal } = controller;
    node.addEventListener("touchstart", begin, { signal, passive: true });
    node.addEventListener("touchmove", move, { signal, passive: true });
    node.addEventListener("touchend", end, { signal, passive: false });
    node.addEventListener("touchcancel", clear, { signal });
    return () => { clear(); controller.abort(); };
  }, []);

  return <>
    <a {...props} ref={bindTouch} data-service={service.id} href={service.url}
      target="_blank" rel="noopener noreferrer" aria-haspopup="dialog"
      onClick={event => position ? event.preventDefault() : onOpen(event, service.id)}
      onContextMenu={event => {
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        setPosition({ x: event.clientX || rect.left, y: event.clientY || rect.top });
      }} />
    {position && <ServiceMenu service={service} position={position} onVisit={onVisit} onClose={() => setPosition(null)} />}
  </>;
}
