# Gaming PC

The dashboard has a native **Gaming PC** page at `/#pc`, plus an optional live Home widget. The existing PC Command Centre service remains responsible for SSH, wake, power transitions, connection settings, UpSnap credentials, and activity history. Its standalone app remains available on HTTPS port 8443.

## Using it

Open Gaming PC in the sidebar (More on mobile), or use the existing PC Command Centre service card. Sign in with the existing command-centre password. The page includes:

- Overview: reachability, uptime, CPU/GPU/temperature readings where supported, memory, home-filesystem capacity, network traffic, and four power controls.
- Terminal: a separately labelled SSH session on the gaming PC, including resizing and mobile keys. The dashboard's header terminal still opens the Ubuntu host shell.
- Activity: controller events and their observed/unconfirmed results; terminal commands are not recorded.
- Settings: PC connection fields, saved-connection testing, and UpSnap connection/testing/disconnection.

On Home, choose Add widget → Services → PC Command Centre for live status, CPU/GPU readings, Open PC, and Wake when unreachable. Existing quick-link widgets and saved layouts are preserved. Modified service-link clicks and the Standalone app link still open the original app.

Power actions use the controller's confirmation payloads. Suspend, restart, and shutdown also require a confirmation dialog. While a transition is pending, further power actions are disabled. A transport failure after a power request shows unconfirmed delivery and requires checking the PC before re-enabling controls; requests are never automatically resent. Unreachable means SSH cannot be reached, not that the machine is definitely off. Missing readings display as unavailable, not zero.

Status is shared by the widget and page, polled every ten seconds while visible, and refreshed on reconnection. Offline or failed checks disable power controls and mark retained readings stale. Activity loads when opened or after a mutation. The controller continues observing pending transitions even when the dashboard is closed.

## Service configuration

The dashboard backend uses these server-only settings, included in Compose and `.env.example`:

```dotenv
PC_COMMAND_BASE=http://127.0.0.1:3081
PC_COMMAND_ORIGIN=https://2ez.dinosaur-banana.ts.net:8443
```

`PC_COMMAND_BASE` is the controller's HTTP origin, without a path. The actual local deployment uses port 3081, although the controller's example configuration defaults to 3080. Both containers use host networking. `PC_COMMAND_ORIGIN` must exactly match the controller's `APP_ORIGIN`; the proxy uses it for validated upstream mutations and WebSocket upgrades. No controller environment changes, new SSH dependencies, copied SSH keys, or copied UpSnap credentials are required.

Vite proxies `/pc-api` HTTP and WebSocket requests to the dashboard backend. Set `PC_PROXY_TARGET` when using a different development backend port. Include the Vite origin in the backend's `DASHBOARD_ORIGINS`, as for the other integrations.

## Authentication and routing

`pc-proxy.js` exposes only supported controller endpoints under `/pc-api`. Mutations require the dashboard access boundary, a matching browser origin, and `X-2ez-pc: 1`. Only the mapped controller session cookie is forwarded upstream; other browser cookies are discarded.

Each browser remembers its login with an opaque HttpOnly, SameSite=Strict cookie scoped to `/pc-api`. The upstream session is saved in the persistent `pc-command-sessions` Docker volume (`PC_COMMAND_SESSION_FILE`), with private file permissions. The browser cookie is Secure on the Tailscale host; loopback HTTP development is supported. Passwords are forwarded for sign-in and are not stored by the dashboard. Both the dashboard and controller retain remembered devices across restarts. Browser cookies last 400 days (the browser maximum) and renew on use; server sessions renew daily while active. Sign-in is needed again after signing out, clearing browser data, changing browsers, changing the controller password, or leaving the device unused for 400 days. Logout revokes the local session and closes its PC terminals, including when the upstream service is unavailable. Upstream login failures and rate limits are preserved without retries.

`websocket-router.js` dispatches `/terminal` to the host terminal and `/pc-api/terminal` to the authenticated PC proxy. The latter validates the session upstream before opening SSH, limits concurrent PC terminals to three, checks heartbeat/expiry, bounds buffering, and preserves controller terminal closure. The frontend PC adapter handles the controller's JSON/base64 output protocol, distinct from the host terminal's raw output. Demo terminal output is plain text and is visibly labelled.

| Dashboard HTTP endpoint | Controller endpoint |
| --- | --- |
| `GET /pc-api/session` | `GET /api/session` |
| `POST /pc-api/login`, `/logout` | `POST /api/login`, `/api/logout` |
| `GET /pc-api/status`, `/activity` | `GET /api/status`, `/api/activity` |
| `GET`, `PUT /pc-api/config` | `GET`, `PUT /api/config` |
| `POST /pc-api/test` | `POST /api/test` |
| `POST /pc-api/actions/{wake,suspend,restart,shutdown}` | Matching `/api/actions/*` route |
| `POST /pc-api/upsnap/{connect,test,disconnect}` | Matching `/api/upsnap/*` route |

## Validation

Run:

```sh
npm run lint
node --test tests/*.test.js
npm run build
npm audit --omit=dev
```

`tests/pc-proxy.test.js` covers session isolation/expiry, origin and route restrictions, action confirmations and status preservation, no retries after unconfirmed delivery, upstream rejection, durable dashboard restart and logout during outages, settings, login throttling, terminal limits, and independent host/PC WebSocket routing.

`tests/pc.browser.mjs` uses simulated API and WebSocket responses. Run it against Vite using `DASHBOARD_TEST_URL`; `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` can select an existing Playwright/Chromium installation. It covers sign-in, power confirmation and pending states, unconfirmed delivery, settings/UpSnap, terminal interaction and cleanup, activity escaping, Home widget navigation, session expiry, and Light/Dark/OLED layouts from 320 to 1440 pixels. Screenshots in `artifacts/pc-*.png` contain simulated readings.

The implementation was also checked against an isolated instance of the actual controller in explicit demo mode, with a temporary data directory and separate ports. Session mapping, status/activity, a simulated power action, and its real WebSocket protocol passed. No live PC power commands or SSH terminal commands were executed during implementation.
