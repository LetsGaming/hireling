import { useRoute, useRouter } from "vue-router";
import { ApiError } from "./api";

/** Turns a failed request into words. A lapsed session goes to sign-in, which leads back here. */
export function useExplain() {
  const router = useRouter();
  const route = useRoute();
  return (error: unknown): string => {
    if (error instanceof ApiError && error.status === 401) {
      void router.replace({ name: "sign-in", query: { next: route.fullPath } });
      return "";
    }
    return error instanceof Error ? error.message : "Something failed that this page did not expect. Try again. If it repeats, read the server log.";
  };
}
