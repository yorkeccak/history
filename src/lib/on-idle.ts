/** Run non-urgent work once the page has loaded and the browser is idle. */
export function onIdle(callback: () => void) {
  const schedule = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(callback, { timeout: 4000 });
    } else {
      setTimeout(callback, 200);
    }
  };

  if (document.readyState === 'complete') {
    schedule();
  } else {
    window.addEventListener('load', schedule, { once: true });
  }
}
