# Set up and run Hireling

Hireling runs as four containers: `web`, `api`, `importer` and `postgres`. You need Docker with Compose. The backup script also needs Node.js 24 on the server.

## Install

No release and no image are published yet. Install from source: clone the repository, then run `docker compose up -d --build`. The backup script is `scripts/backup.mjs`.

After the first release you can also install without the source:

1. Put the `compose.yaml` and `backup.mjs` of the [release](https://github.com/LetsGaming/hireling/releases) into one folder.
2. In that folder, write a line `POSTGRES_PASSWORD=` into the file `.env`, followed by a long random value of letters and digits. A release does not start without it.
3. Run `docker compose up -d`.

Read the one-time setup code and open http://localhost:8080/admin:

```sh
docker compose logs api
```

Enter the code and choose an admin password of at least 10 characters. Each restart prints a new code until an admin exists.

### Settings

Put settings into a file named `.env` next to `compose.yaml`.

| Setting | Default | Meaning |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | none in a release, `hireling-dev` from source | Database password. Set it before the first start: a later change does not change the database. Use letters and digits only. |
| `WEB_PORT` | `8080` | Port of the interface. `127.0.0.1:8080` accepts connections from the server alone. |
| `COOKIE_SECURE` | empty | See below. |
| `IMPORTER_MEMORY` | `2g` | Memory limit of the importer. |
| `PROXY_ADDRESSES` | empty | Addresses or ranges of the proxies in front of Hireling, separated by commas. See below. |
| `DESIGN` | empty | Another look for the whole app. See [designs.md](designs.md). |

## Who can read your books

**Everyone who can reach the server can read the text of every imported rulebook.** The start screen lists the books under **Rulebooks**, and reading needs no sign-in, code or campaign. On a server that is reachable from the internet the text is public, and search engines may index it. Keep such a server on a private network (see below) unless you may publish the books.

GM-only and setting chapters stay hidden until the reader accepts a warning. This prevents spoilers. It does not keep anyone out. The uploaded PDF and what a campaign changed or added are not part of the library.

The library allows 240 requests a minute for each client address, separately for searching and for reading. Behind a proxy, name it in `PROXY_ADDRESSES` (see [Reverse proxy](#reverse-proxy)), or all readers share that limit.

## HTTPS or plain HTTP

Hireling serves plain HTTP. Use HTTPS for anything but a trial.

Over plain HTTP, players can join and play on a home network. Browsers do not allow these on plain HTTP: installing the app, using it offline, keeping the screen on and the copy buttons.

The admin sign-in needs HTTPS or `localhost` (some browsers, for example Safari, need HTTPS there too). To sign in over plain HTTP on a private network, set `COOKIE_SECURE=false`. Then anyone on the network path can read the password and the cookies.

| `COOKIE_SECURE` | Admin cookies | Player cookies |
| --- | --- | --- |
| empty | HTTPS or `localhost` only | follow the protocol of the page |
| `true` | HTTPS or `localhost` only | HTTPS or `localhost` only |
| `false` | also plain HTTP | also plain HTTP |

### Reverse proxy

Set `WEB_PORT=127.0.0.1:8080` when the proxy runs on the same server. With [Caddy](https://caddyserver.com), which gets a certificate for a public name by itself:

```
hireling.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

Another proxy must pass the `Host` header and WebSocket upgrades, set `X-Forwarded-Proto`, and accept uploads of 151 MB.

Sign-in and join attempts are limited to 10 a minute for each client address and action. Behind a proxy, name it in `PROXY_ADDRESSES`, or everyone counts as the proxy and shares one limit:

```
PROXY_ADDRESSES=192.168.1.10
```

A proxy on the same server reaches Hireling through Docker. Its address is therefore not `127.0.0.1` but the gateway address of the Compose network. Put that address into `PROXY_ADDRESSES`. This command shows it:

```
docker network inspect hireling_default -f '{{(index .IPAM.Config 0).Gateway}}'
```

`hireling` is the Compose project, by default the name of the folder. The address can change when the network is made again, for example after `docker compose down`.

Name every proxy between the clients and Hireling, also a service such as Cloudflare with all its [ranges](https://www.cloudflare.com/ips/). Hireling takes the client address from `X-Forwarded-For`, which each of them must pass on. Name only your own proxies and services: whoever is named can claim any client address.

### Private network

A VPN such as WireGuard or Tailscale keeps the server off the internet. A VPN address over `http://` is still plain HTTP for the browser, with the limits above.

For HTTPS inside the network, use a reverse proxy with a certificate that the phones trust. Tailscale can provide one (HTTPS certificates must be enabled for your tailnet):

```sh
tailscale serve --bg localhost:8080
```

## Back up

Run this in the folder of `compose.yaml`:

```sh
node backup.mjs backup
```

It writes `hireling-backup-<time>.tar.gz` with the database and the books volume. `api` and `web` stop while it runs. Name the file yourself with `node backup.mjs backup my-file.tar.gz`. If you start Compose with `-p`, `-f` or `--env-file`, give the same options to the script.

The archive holds password hashes and the text of your books. Keep it private. It does not hold `.env` (copy that yourself) or imports that are still being read.

## Restore

```sh
node backup.mjs restore hireling-backup-<time>.tar.gz
```

This works on a stopped instance and on a new server with only `compose.yaml` and `.env`. Then run `docker compose up -d`.

The script refuses an instance that holds data. `--force` replaces the whole database and all books. Restore with the same release as the backup, or a newer one.

## Upgrade

1. Back up.
2. From a release: replace `compose.yaml` and `backup.mjs` with the files of the new release, then run `docker compose up -d`.
   From source: `git pull`, then `docker compose up -d --build`.
3. Read `docker compose logs api`.

The database is migrated when `api` starts. A line that begins with `Incompatible definition` names a stored system that this release no longer accepts. Nothing is changed or deleted. Import or install that system again, then select **Update to the new version** on the campaign's admin page.

To go back to an older release, restore the backup that you made with it. An older release refuses a newer database.

## Campaigns

**Start one.** The admin, or a person with an invite code, gives a name, a rulebook and a GM password of at least 10 characters. The campaign page then lists what can be prepared: an adventure, pre-made characters and the invite link with its QR code. Players open the link, give their name and pick or make a character.

**GM password.** Whoever has it can manage the campaign on any phone and take the GM seat. Players pick **I run this game** on the character list; a phone that manages finds **Manage campaign** in the menu. To hand a game over, tell the new GM the password. Changing it ends management and the GM seat on every other phone.

**GM material without the GM seat.** On the campaign page, **Open GM material** shows the adventure and the GM's rules after a warning, for reading and for editing rules. Scenes are run from the GM seat only.

**Several campaigns.** A phone keeps every campaign it joined, listed on the start screen. **Remove** there frees the seat; the character stays.

**Campaigns from an older release** have no GM password. Set one on the campaign page as the admin. Until then seated phones keep working, and nobody else can manage the campaign or take an empty GM seat.

## Admin tasks

**Help.** **Help** in the header of `/admin` (on a phone under **Menu**) sums up these tasks.

**Change the admin password.** Open `/admin`, then **Change password** in the header (on a phone under **Menu**). Enter the current password and the new one, at least 10 characters. Every other browser is signed out, and invite codes that were not used yet stop working: make new ones where needed. Campaigns, their GM passwords and players are not affected, and a phone that manages a campaign keeps doing so: if the password leaked, change the GM passwords too.

**Invite codes.** **Make an invite code** on the checklist also lists the codes that are not used yet, each with the time it was made and until when it works. A code cannot be shown again, only revoked.

**Free a seat** when a phone is lost or no longer used: open the campaign, then **Free the seat** beside the character, or **Free the GM seat**. That device is signed out of the campaign and has to join with the room code again. The character, its sheet and its notes stay, and the PIN of a character is deleted. Anyone with the room code can then take the character and read its notes, also the private ones. For the GM seat, enter the campaign's GM password on the new device and take the seat; what only the GM may see stays hidden.

**Reset a GM password** when it is forgotten: open the campaign, then **Change or reset the password**.

## Reset the admin password

When the password is forgotten. This needs shell access to the server:

```sh
docker compose exec api node dist/reset-admin.js
```

It removes the admin and all admin sessions, and prints a new one-time setup code. Open `/admin` and choose a new password. Campaigns, characters and books stay.

## Try it without a book of your own

The repository holds five invented books of real size in `fixtures/standin/`: a rulebook, an adventure, a
setting guide, premade characters and handouts. With a clone of the repository and Node 24:

```sh
ADMIN_PASSWORD=... CAMPAIGN_PASSWORD=... node scripts/seed-standin.mjs http://localhost:8080
```

This reads the rulebook as a system and makes one campaign with everything attached. `CAMPAIGN_PASSWORD`
becomes its GM password and must differ from the admin password. A server that was never set up also needs
`SETUP_CODE`. See [fixtures/standin/README.md](../fixtures/standin/README.md).

## More

- [Add a system](adding-a-system.md)
- [Write an extraction profile](writing-a-profile.md)
