import { useLayoutEffect, useRef } from 'react';

export default function Screen({ page, children }) {
  const ref = useRef(null);
  const previousPage = useRef(page);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const keyboard = root.dataset.input === 'keyboard';
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const content = ref.current;
    if (previousPage.current === page) return;
    previousPage.current = page;
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (keyboard) content.focus({ preventScroll: true });
    // Opacity on the workspace avoids transforming fixed headers or editors.
    if (keyboard || reduced.matches || !content.animate) return;
    const animation = content.animate([{ opacity: .7 }, { opacity: 1 }], {
      duration: 180, easing: getComputedStyle(root).getPropertyValue('--ease-out').trim(),
    });
    const stop = () => animation.cancel();
    reduced.addEventListener('change', stop);
    window.addEventListener('keydown', stop, { once: true });
    return () => {
      stop();
      reduced.removeEventListener('change', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [page]);
  return <div ref={ref} id="workspace" className="workspace-screen" tabIndex={-1}>{children}</div>;
}
