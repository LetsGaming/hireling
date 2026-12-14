/** A loopback name points at the machine itself, so a phone following such an address would find nothing. */
export const loopback = (): boolean => /^(localhost|.*\.localhost|127\..*|\[::1\]|0\.0\.0\.0)$/.test(location.hostname);
