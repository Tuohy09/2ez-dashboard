# Interaction and mobile audit · 2026-10-20

Applied the attached Emil design engineering, motion and UI skills to the React web dashboard. The native skill was reviewed for applicability; this project has no React Native, Expo or Swift UI. Preserved the selected Night Room composition, typography, themes, saved layouts, service integrations and action confirmations. No new dependencies.

| Before | After | Why |
| --- | --- | --- |
| Some screens replayed `page-fade` keyframes; integration screens changed abruptly | One cancellable 180ms opacity transition from 0.7 to 1 in [Screen.jsx](../src/ui/Screen.jsx) | Bridges screen changes without transforming fixed headers or waiting for an outgoing screen. Rapid navigation cancels the previous animation. |
| A new screen could inherit the previous screen's scroll position | New screens start at the top; keyboard navigation moves focus into the workspace | Keeps the new page's heading and controls reachable. |
| More navigation mounted instantly and only dismissed through its controls | Native auto popover with 180ms entrance / 140ms exit, bottom-right origin, outside-tap and Escape dismissal | The menu opens from its trigger and reverses smoothly when toggled quickly. |
| Notifications used an entrance keyframe and mouse-only outside dismissal | Native popover with top-right origin, explicit close control, bounded height and resize/scroll positioning | Supports touch, keyboard and narrow viewports using browser dismissal behavior. |
| Alerts, Add Widget, Edit Layout and Terminal were non-modal div overlays | Native dialogs with focus containment, Escape/outside dismissal, scroll containment and restored trigger focus | Users can operate overlays without accidentally reaching the page behind them. |
| Settings had an entrance animation; the common service dialog appeared immediately | Shared 220ms entrance / 140ms exit transitions in [interactions.css](../src/ui/interactions.css) and [useDialog.js](../src/ui/useDialog.js) | Consistent centered dialog motion and spatially appropriate sheet motion. Successful actions and child-owned Cancel actions remain immediate. Busy service dialogs reject dismissal. |
| Small header controls, 28px range controls, and 11–12px editable inputs | 44px header and action targets, 40px history range targets, 16px mobile/coarse-pointer inputs | Easier tapping and readable input without disabling pinch zoom. |
| Safe-area CSS lacked `viewport-fit=cover`; some overlays used `vh` | Viewport configuration in [index.html](../index.html), safe-area padding, `dvh` dialog bounds, scrollable landscape menu | Keeps controls within the available screen and supports changing browser/keyboard viewport sizes. |
| Hover styles could stick after a tap across shell and service views | Hover effects gated by `(hover: hover) and (pointer: fine)` | Touch uses press feedback; mouse users retain hover feedback. |
| PC buttons compounded a transform press with the shared scale press | One shared 0.975 scale press | Consistent, restrained feedback. |
| Enter in service search always opened Google, even with a service match | Enter opens the first matching service; Arrow Down reaches the results; fields have labels and keyboard hints | Makes the service search behave as its label suggests. Keyboard/reduced-motion results do not smooth-scroll. |
| Keyboard commands inherited pointer animation | Input modality is captured before React events; keyboard surfaces and screen changes are immediate | Keeps repeated keyboard use responsive. Reduced motion removes movement and transitions. |

Implementation lives in the shared `src/ui` layer, `src/App.jsx`, `src/qbittorrent/Modal.jsx`, viewport metadata, and pointer-capability rules in existing service styles.

## Verification

- `npm run lint` and `npm run build`.
- `tests/interactions.browser.mjs`: rapid menu reversal, screen transition cancellation, scroll reset, focus restoration, pointer dialog exits, native popover dismissal, drawer position, minimum header touch targets, 16px input text, mobile search, keyboard navigation, reduced motion, desktop resize dismissal, and no service mutations.
- Browser layouts at 320, 390, 600, 767, 1024 and 1440px; mobile landscape at 667×375.
- Existing Night Room, PC, qBittorrent layouts, file browser, Docker manager and Sonarr/Radarr browser suites.

Run the browser checks against a local Vite server with `DASHBOARD_TEST_URL=http://127.0.0.1:5198 node tests/interactions.browser.mjs`. The runner accepts `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` for an existing browser installation. All browser service data and mutations are intercepted fixtures.

Screenshots: [desktop](../artifacts/interaction-polish/desktop.png), [mobile full page](../artifacts/interaction-polish/mobile.png), [mobile More menu](../artifacts/interaction-polish/mobile-menu.png). They show repeatable test data, not live service health.

## Limits

Chromium browser checks and screenshot inspection verify layout and interaction behavior. Real-phone software keyboards, notches, sticky hover, touch feel and device frame rates still need hardware verification. No dropped-frame performance claim is made. Older browsers without discrete display/overlay transitions fall back to immediate exits.

## Live deployment · 2026-10-21

Rebuilt the image with Docker Compose and recreated only `2ez-dashboard`. Docker reports healthy; `/healthz` returns `{"ok":true}`. Both loopback and the normal HTTPS URL serve `index-YqTzv5Bz.js` and the updated mobile viewport metadata. The existing backend source matches the previous container.

Lint and all 73 backend tests passed. The interaction suite passed against the deployed production build, followed by an unmocked HTTPS smoke check covering desktop Notifications, mobile More/Settings, Escape dismissal, page overflow and browser exceptions. Previous image retained locally as `2ez-dashboard-rollback:20261021-ui-polish`.

The dependency audit separately reports two existing high-severity findings involving `http-proxy` and `follow-redirects`, with no fix currently offered by npm. No dependencies changed in this UI update.

Native surface behavior follows the platform patterns documented by [MDN's Popover API guide](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using) and [starting-style reference](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@starting-style).
