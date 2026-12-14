import { nextTick } from "vue";
import { isNavigationFailure, NavigationFailureType, type Router } from "vue-router";

/** For a control that goes away with its screen: without this the focus falls to the page body. */
export function focusNextScreen(router: Router): void {
  const stop = router.afterEach((_to, _from, failure) => {
    stop();
    if (failure && !isNavigationFailure(failure, NavigationFailureType.duplicated)) return;
    void nextTick(() => document.querySelector<HTMLElement>("h1")?.focus());
  });
}

/** Scrolls to a heading on this screen and puts the focus on it; it needs `tabindex="-1"`. */
export function jumpTo(id: string): void {
  const heading = document.getElementById(id);
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView();
}
