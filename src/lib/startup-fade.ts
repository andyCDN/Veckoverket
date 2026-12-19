export function startFade(layer: HTMLElement, finish: () => void) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let timer: ReturnType<typeof setTimeout>;
  const start = () => {
    cancelAnimationFrame(frame);
    if (motion.matches) {
      finish();
      return;
    }
    if (document.hidden || layer.dataset.reveal) return;
    // Give the newly mounted plan a paint before starting the fade.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (document.hidden) return;
        layer.dataset.reveal = "running";
        // Some mobile browsers omit animationend when switching apps.
        timer = setTimeout(finish, 1700);
      });
    });
  };
  document.addEventListener("visibilitychange", start);
  motion.addEventListener("change", start);
  start();
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", start);
    motion.removeEventListener("change", start);
    delete layer.dataset.reveal;
  };
}
