# Service access and maintenance

The Node service binds only to `127.0.0.1:3080`. Caddy forwards the existing
`https://2ez.dinosaur-banana.ts.net` dashboard to it. Incoming forwarded clients
must have a Tailscale IPv4 or IPv6 address; LAN/public forwarded addresses are
rejected. The local host remains trusted. This preserves the private tailnet
access model; there is no additional dashboard login or per-user role system.
Tailnet ACLs should grant dashboard access only to administrators: its terminal
and Docker management have host authority.

`DASHBOARD_ORIGINS` is a comma-separated list of exact origins, including scheme
and port. It constrains HTTP hosts, browser origins, and WebSocket upgrades.
Only a loopback reverse proxy is trusted, with the immediate client in the last
`X-Forwarded-For` position (Caddy's default behavior). Do not expose the backend
through a proxy that omits or accepts spoofed client-address headers.

For local development, include `http://localhost:5173` and/or
`http://127.0.0.1:5173` in the backend's `DASHBOARD_ORIGINS`; Vite preserves the
browser Host/Origin when forwarding requests. Alternative backend ports also
need their own exact origin configured.

Terminal upgrades require an allowed Origin and access through this boundary.
Each backend allows four simultaneous terminals, limits incoming messages to
16 KiB, bounds resize dimensions, checks heartbeat responses, and disconnects
clients that accumulate excessive output. Legacy `/sys-api/docker/*` mutations
return HTTP 410. Use `/docker-api` for lifecycle changes.

Widget credentials are server-only `.env`/Compose variables:
`JELLYFIN_API_KEY`, `NAVIDROME_AUTH_PARAMS`, and `SPEEDTEST_API_TOKEN`.
Read-only `/widget-api` endpoints forward fixed requests, cache responses briefly,
and combine concurrent requests. Credentials are not included in the frontend
build. Existing credentials were retained during migration; moving them does
not revoke earlier copies. Rotate them at their source if old bundles or repository
history were distributed outside the trusted admin group.

Raw file transfers use a 30-second header/read-idle timeout rather than a total
30-second deadline. Browser disconnection cancels the upstream transfer.
Filesystem usage is sampled asynchronously and cached for 10 seconds; process
snapshots are shared for 2 seconds. Heavy pages and xterm load on demand.
Hashed frontend assets are immutable for one year; HTML is revalidated.

Installed iOS web apps use `apple-mobile-web-app-status-bar-style=black-translucent`
with `viewport-fit=cover` so the header background can reach behind the status
bar. Existing Home Screen installations made before this setting was added on
2026-10-22 may retain their original status-bar mode even after reload/relaunch.
[WebKit issue 316008](https://bugs.webkit.org/show_bug.cgi?id=316008) reports that
reinstalling the Home Screen app is required in this case. Verify whether the
user has re-added it before changing CSS again. Removing an installed web app
can remove its local preferences/session state; preserve needed settings first.
If a fresh installation still has the strip, obtain the iOS version and inspect
the actual standalone viewport before claiming the safe-area behavior is fixed.

Settings → Data & assets → Refresh dashboard clears the dashboard's widget,
Sonarr/Radarr library/settings and filesystem/process response caches. The
same-origin `POST /dashboard-api/refresh` requires the `X-2ez-refresh: 1` header;
it returns `Clear-Site-Data: "cache"` and an allowlisted inventory of built
scripts, styles, fonts and images. The browser deletes dashboard-owned Cache Storage entries (`2ez-dashboard-` prefix),
fetches every listed asset and the HTML with `cache: reload`, then reloads the
current screen. This also replaces the page's in-memory data. Cookies, sign-ins,
appearance, layouts and network history are retained. Existing unsaved Compose
edits still trigger the browser's leave-page warning. Failed refreshes leave the
page usable and offer a retry. The static inventory provides an explicit reload
fallback for browsers that do not implement the cache directive in
[Clear-Site-Data](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Clear-Site-Data).

Run `npm run lint`, `node --test tests/*.test.js`, `npm run build`, and `npm audit`.
`docker compose build` now builds the frontend itself using the lockfile, so it
cannot accidentally ship stale local `dist` files. `docker compose up -d --no-deps
2ez-dashboard` recreates only the dashboard. `/healthz` and the Docker healthcheck
verify the HTTP service; connected upstreams have their own status/error states.
File Browser sessions remain in the existing named volume across replacement.

Gaming PC is integrated through an allowlisted `/pc-api` HTTP/WebSocket proxy.
`PC_COMMAND_BASE` defaults to the local controller on port 3081;
`PC_COMMAND_ORIGIN` must match its `APP_ORIGIN`. Its separate login is retained;
PC sessions are held in memory and require sign-in after either service restarts.
The `/terminal` host shell and `/pc-api/terminal` gaming-PC SSH shell have separate
handlers behind one upgrade dispatcher. See [Gaming PC](pc-command-centre.md).
