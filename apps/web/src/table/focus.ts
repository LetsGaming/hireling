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
