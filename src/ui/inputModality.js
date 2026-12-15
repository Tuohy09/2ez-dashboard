// Capture before React's handlers so keyboard-triggered surfaces are immediate.
export function trackInputModality() {
  const root = document.documentElement;
  const pointer = () => { root.dataset.input = 'pointer'; };
  const keyboard = () => { root.dataset.input = 'keyboard'; };
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('keydown', keyboard, true);
  return () => {
    document.removeEventListener('pointerdown', pointer, true);
    document.removeEventListener('keydown', keyboard, true);
  };
}
