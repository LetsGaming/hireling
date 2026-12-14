/**
 * Loads the new version once it has taken over, and looks for one whenever the app comes back to the
 * front. Unsent changes are on the device, so a reload loses nothing.
 */
export function followUpdates(): void {
  const worker = navigator.serviceWorker;
  if (!worker) return;
  // The very first worker also "takes over"; that is no update.
  let had = worker.controller !== null;
  worker.addEventListener("controllerchange", () => {
    if (had) location.reload();
    had = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void worker.getRegistration().then((r) => r?.update());
  });
}
