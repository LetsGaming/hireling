/** A loopback name points at the machine itself, so a phone following such an address would find nothing. */
export const loopback = (): boolean => /^(localhost|.*\.localhost|127\..*|\[::1\]|0\.0\.0\.0)$/.test(location.hostname);

/** What to do about it, with the port the app is served on. */
export const reachAdvice = (): string =>
  `Phones cannot reach this address: it points at this computer only. Open the app by this computer's network address instead, such as ${location.protocol}//192.168.1.20${location.port ? `:${location.port}` : ""}. The network settings of this computer show its address. Signing in as admin there needs HTTPS, or the server setting COOKIE_SECURE=false.`;
