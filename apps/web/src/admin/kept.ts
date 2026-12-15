import { adminApi } from "./api";

/**
 * Why a sign-in the server accepted did not last: the browser drops a Secure cookie that arrives
 * over plain HTTP, and nothing else says so.
 */
export async function lost(): Promise<string> {
  const state = await adminApi.state().catch(() => null);
  return !state || state.signedIn
    ? ""
    : "The password is right, but this browser did not keep the sign-in. Open the page over HTTPS or on localhost. " +
        "On a private network you can instead set COOKIE_SECURE=false, as the setup guide explains.";
}
