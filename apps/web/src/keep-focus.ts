/**
 * A control that is removed after it was used, like Undo or a condition's cross, leaves the focus on
 * the page body, so that a keyboard or screen reader starts again from the top. It goes to the
 * closest part of the page that is still there instead.
 */
export function keepFocus(root: Document = document): void {
  let path: Element[] = [];
  root.addEventListener("focusin", (event) => {
    path = [];
    // Up to, not including, the app's own root: it has no name, and a heading is the better place.
    for (let node = event.target as Element | null; node && node !== root.body && node.id !== "app"; node = node.parentElement) {
      path.push(node);
    }
  });
  // Whoever points at something else has chosen where the focus is.
  root.addEventListener("pointerdown", () => (path = []), true);
  // Focus on its way to another control is not lost, even while what it came from is being removed.
  // Heard before the component's own handler, which may remove that and have the DOM updated at once.
  root.addEventListener(
    "focusout",
    (event) => {
      if (event.relatedTarget) path = [];
    },
    true,
  );
  new MutationObserver(() => {
    const last = path[0];
    if (!last || last.isConnected || root.activeElement !== root.body) return;
    const near = path.find((node): node is HTMLElement => node.isConnected && node instanceof HTMLElement);
    path = [];
    if (!near) return;
    if (!near.hasAttribute("tabindex")) near.setAttribute("tabindex", "-1");
    near.focus({ preventScroll: true });
  }).observe(root.body, { childList: true, subtree: true });
}
