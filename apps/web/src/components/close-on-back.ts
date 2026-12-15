import { onUnmounted, watch } from "vue";

/** The browser types do not know it yet. */
type Watcher = { onclose: (() => void) | null; destroy(): void };
type WatcherType = new () => Watcher;

/**
 * Lets the phone's back button or gesture close what lies over a screen instead of leaving it, where
 * the browser offers a close watcher. Elsewhere back keeps leaving the screen.
 */
export function useCloseOnBack(open: () => boolean, close: () => void): void {
  const CloseWatcher = (window as unknown as { CloseWatcher?: WatcherType }).CloseWatcher;
  if (!CloseWatcher) return;
  let watcher: Watcher | undefined;
  const release = () => {
    watcher?.destroy();
    watcher = undefined;
  };
  watch(
    open,
    (shown) => {
      release();
      if (!shown) return;
      watcher = new CloseWatcher();
      watcher.onclose = close;
    },
    { immediate: true },
  );
  onUnmounted(release);
}
