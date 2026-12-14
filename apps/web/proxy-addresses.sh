#!/bin/sh
# Run by the nginx image before it starts. PROXY_ADDRESSES names the proxies in front of this one, so
# that the address a client is counted by is its own and not theirs.
set -eu

conf=/etc/nginx/conf.d/00-proxy-addresses.conf
rm -f "$conf"
[ -n "${PROXY_ADDRESSES:-}" ] || exit 0

for address in $(echo "$PROXY_ADDRESSES" | tr ',' ' '); do
  case $address in
    *[!0-9a-fA-F.:/]*) echo "PROXY_ADDRESSES: not an address or range: $address" >&2; exit 1 ;;
  esac
  echo "set_real_ip_from $address;" >> "$conf"
done
printf 'real_ip_header X-Forwarded-For;\nreal_ip_recursive on;\n' >> "$conf"
