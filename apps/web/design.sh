#!/bin/sh
# Run by the nginx image before it starts. DESIGN names the design to serve: a folder of /designs
# (mounted in) or of the built-in designs, holding design.css. Empty: the default design.
set -eu

root=${WEB_ROOT:-/usr/share/nginx/html}
mounted=${DESIGN_MOUNT:-/designs}
active=$root/design

worker() {
  sed -i "s|^const DESIGN_FILES = .*;\$|const DESIGN_FILES = [$1];|;s|^const DESIGN_VERSION = .*;\$|const DESIGN_VERSION = \"$2\";|" "$root/design-sw.js"
}
# A look is no reason to keep the table from starting.
give_up() {
  echo "DESIGN: $1. The default design is used." >&2
  exit 0
}

# A restarted container keeps what an earlier start wrote.
rm -rf "$active"
mkdir -p "$active"
echo "/* The default design is built into the app. */" > "$active/design.css"
worker "" none

name=${DESIGN:-}
[ -n "$name" ] || exit 0
case $name in *[!a-z0-9-]*) give_up "a name holds only a-z, 0-9 and -, not '$name'" ;; esac
source=$mounted/$name
[ -f "$source/design.css" ] || source=$root/designs/$name
[ -f "$source/design.css" ] || give_up "there is no design '$name' with a design.css"

# What the service worker keeps for offline use.
files=$(cd "$source" && find . -type f \( -name '*.css' -o -name '*.woff2' -o -name '*.woff' -o -name '*.svg' \
  -o -name '*.png' -o -name '*.jpg' -o -name '*.webp' \) | sed 's|^\./||' | LC_ALL=C sort)
if printf '%s\n' "$files" | grep -q '[^A-Za-z0-9._/-]'; then
  give_up "file names in '$name' hold only letters, digits, . _ - and /"
fi

cp -R "$source/." "$active/"
chmod -R a+rX "$active"
version=$(cd "$active" && for file in $files; do echo "$file"; cat "$file"; done | sha256sum | cut -c1-12)
list=$(printf '%s\n' "$files" | sed 's|.*|"/design/&"|' | paste -sd, -)
worker "$list" "$name-$version"
echo "DESIGN: '$name' is in use."
