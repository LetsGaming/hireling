/**
 * Loads the new version once it has taken over, and looks for one whenever the app comes back to the
 * front. Unsent changes are on the device, so a reload loses nothing.
 */
/** A reload drops text that was typed and not yet saved, so it waits until the field is left. */
function reloadWhenIdle(): void {
  const field = document.activeElement;
  const typing = (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && field.value !== "";
  if (!typing) return location.reload();
  // After a pause: the tap that left the field may be on the button that saves what was typed.
  field.addEventListener("blur", () => setTimeout(() => location.reload(), 2000), { once: true });
}

export function followUpdates(): void {
  const worker = navigator.serviceWorker;
  if (!worker) return;
  // The very first worker also "takes over"; that is no update.
  let had = worker.controller !== null;
  worker.addEventListener("controllerchange", () => {
    if (had) reloadWhenIdle();
    had = true;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void worker.getRegistration().then((r) => r?.update());
  });
}
