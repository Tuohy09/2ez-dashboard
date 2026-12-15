# 2ez dashboard · Daylight Glass

Selected for implementation on 2026-10-22 after the user reviewed the separate [dashboard preview](artifacts/daylight-glass-dashboard/preview.html) and said “implement”. This replaces Night Room as the default appearance once. The previous specification is preserved in [docs/design-night-room.md](docs/design-night-room.md); earlier design notes remain in [docs/design-2ez-original.md](docs/design-2ez-original.md).

## Approved appearance

The dashboard [desktop study](artifacts/daylight-glass-dashboard/desktop.png) and [mobile study](artifacts/daylight-glass-dashboard/mobile.png) establish the selected composition. The Daylight Glass skill's frozen LRC reference establishes material, corners, typography and control treatment. These reference artifacts remain unchanged.

- Canvas: `#141923`, with the exact broad ambient gradients from the skill.
- Panels: `linear-gradient(155deg, rgba(57,74,101,.45), rgba(25,34,49,.76) 56%)`; 26px blur at 125% saturation, translucent blue borders, quiet inset sheen and bounded shadow.
- Navigation: 230px rail with the reference navigation gradient and 24px blur. Preserve all production destinations and appearance controls.
- Primary text / secondary: `#f3f6ff` / `#bdc9df`. Blue accent `#88a9ff`; selected text `#c6d7ff`. Keep success, warning and failure meanings distinct.
- Primary action: the approved raised blue gradient, dark `#101b32` text and soft highlight. Ordinary controls use the quieter glass recipe.
- Corners: 25px desktop panels, 23px mobile panels, 18px controls and selected navigation, 22px search, 15px service rows, 14px segmented options.
- Typography: bundled upright variable Manrope at actual weights; DM Mono for short readings and metadata. Keep the corresponding font licenses in `public/fonts`.

## Dashboard composition

Network activity sits beside a two-by-two group of system readings. Below, favourites use a readable glass service list with genuine container memory/state where available. Downloads and Gaming PC form the supporting column. Preserve all four LAN/Tailscale series and the Live/1h/24h controls. Keep the user's custom widgets and recently/frequently used services below the overview. If Gaming PC is a custom widget, retain it there without duplication.

On narrow screens, stack network, metrics, services and supporting information. The full Inspect system action remains above bottom navigation. Keep 44px header touch targets, safe-area padding, readable inputs and the current bottom navigation. Existing tablet breakpoints follow the working dashboard shell. The installed iOS app uses a translucent fullscreen status bar so the header material reaches behind it, with controls padded below the top safe area. Mobile navigation has a 56px control row plus its border and `max(8px, safe-area-bottom - 12px)` clearance: 79px total with a 34px bottom inset. Content and More menus share that height, avoiding extra bottom gaps. Synthetic browser safe-area checks cover geometry; physical iOS confirmation is still required.

## Behavior and appearance persistence

Use the current real system, qBittorrent, PC, Docker, files, media and Unmanic integrations. Keep unavailable/denied/loading/empty states honest; a failed reading must not become a healthy zero. Preserve service URLs, modifier/new-tab behavior, confirmations, unsaved Compose protection and backend authentication. Settings → Data & assets → Refresh dashboard clears response/asset caches and reloads the current screen without deleting settings or cookies. Page headers do not contain refresh controls. Status, failure and retry controls stay inside the Settings dialog so they remain visible and usable while it is open.

On the first load of this release, preserve the previous appearance under `2ez-theme-before-daylight-glass`, apply Daylight Glass, and mark `2ez-appearance-version=daylight-glass-v1`. Subsequent explicit choices persist. Night Room, Light, Dark, OLED and the existing presets remain available. Saved widgets, card sizes, ordering, notifications and sessions are not part of this migration. Apply the saved canvas before React mounts to prevent an appearance flash.

Daylight material and geometry live in `src/daylight-glass.css`, scoped to `data-appearance=daylight-glass`. Existing appearances retain their own surfaces. Use opaque `#202b3b` fallbacks when backdrop blur is unsupported.

## Motion and verification

Retain the accepted soft 140ms press, cancellable 180ms screen fade, native dialog/popover focus and dismissal, and immediate keyboard/reduced-motion behavior. Avoid moving live readings or animating filters and glass while polling.

Verification: `tests/daylight-glass.browser.mjs` checks the real components with intercepted service data, appearance migration/persistence, old themes, navigation, dialogs, ranges, empty/error/denied states and responsive sizes. Existing interaction, refresh, PC, files, Docker, qBittorrent, Sonarr/Radarr and Unmanic suites cover the service flows. `tests/night-room.browser.mjs` explicitly starts in Night Room to retain coverage of that appearance.

Rendered implementation checks are saved in `artifacts/daylight-glass-live/`. Screenshots use repeatable fixtures, not live service-health claims. Browser testing does not establish real-phone blur performance, keyboard or safe-area behavior.

## Logo, selected 2026-10-22

The user approved applying the Daylight Glass logo with rounded matching “Dashboard” lettering. The preserved source is `artifacts/daylight-glass-logo/2ez-dashboard-daylight-glass-logo-v3.png`. Sidebar and Settings show the approved image; `public/logo.png` also retains the full-resolution source. Explicit 32/48px favicons, a 180px Apple touch icon and 192/512px manifest icons use versioned URLs. The page no longer replaces the favicon after React mounts. `site.webmanifest` names the app 2ez Dashboard and opens it in standalone mode. The refresh inventory includes the manifest and icon assets. Existing iOS Home Screen icons may need re-adding to pick up branding.
