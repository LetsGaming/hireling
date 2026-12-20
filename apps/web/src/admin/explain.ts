import { useRoute, useRouter } from "vue-router";
import { ApiError } from "./api";

/** Said to a password holder whose right has ended, for example after the GM password was changed. */
export const NOT_MANAGING = "This phone does not manage this campaign now. Enter the GM password again from the character list.";

/** Turns a failed request into words. A lapsed admin session goes to sign-in, which leads back here. */
export function useExplain() {
  const router = useRouter();
  const route = useRoute();
  return (error: unknown): string => {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      // A password holder's screens are not behind the admin gate, and they have no admin password.
      if (route.meta["gate"] !== "admin") return NOT_MANAGING;
      if (error.status === 401) {
        void router.replace({ name: "sign-in", query: { next: route.fullPath } });
        return "";
      }
    }
    return error instanceof Error ? error.message : "Something failed that this page did not expect. Try again. If it repeats, read the server log.";
  };
}
