# 2ez dashboard · Night Room

Selected on 2026-10-18: “Impliment Night Room”. This replaces the previous light 2ez appearance as the dashboard default. The original design specification is preserved in [docs/design-2ez-original.md](docs/design-2ez-original.md).

## Accepted reference

The Night room direction in [interactive comparison](artifacts/tuohy-dashboard/preview.html) and [desktop study](artifacts/tuohy-dashboard/night.png). Its arrangement, typography and palette are the reference, not just its colours. Light workbench and Signal desk remain unselected studies.

## Composition

- A 178px dark navigation rail. Keep all production destinations, appearance controls, alerts and settings reachable.
- A bounded workspace with a 43px upright Manrope heading and compact metadata.
- First row: a broad network activity panel on the left, a two-by-two group of system readings on the right.
- Second row: three columns of service tiles on the left; current downloads and Gaming PC on the right.
- Keep recent/frequent services and the user's custom widgets below this overview. If Gaming PC is already a custom widget, retain it there instead of duplicating it.
- Narrow layouts stack network, metrics, services and activity. Preserve the existing mobile bottom navigation and access to every page.

## Tokens

| Role | Value |
| --- | --- |
| Canvas | #151f21 |
| Surface | #1e2b2e |
| Network stage | #253539 |
| Inset | #263539 |
| Rail | #111a1c |
| Text / secondary | #ecf0e8 / #a0b0ae |
| Border / stage border | #354448 / #405354 |
| Primary | #d1bb87 |
| Healthy | #bad799 |
| Sending / transfers | #8ab8c0 |
| Warning / failure | #e2b975 / #ee968a |

Use the bundled Manrope faces at their actual weights for display/body, and DM Mono regular for small readings and metadata. Typical radii: 17px panels, 14–15px cards, 7–9px small controls. Borders and surface tone provide depth. No ornamental gradients or glass.

## Real behavior

Read from the existing system, qBittorrent and PC integrations. Preserve unavailable, permission-denied, loading and empty states. Unavailable readings must never appear as healthy zeroes. Container status describes only the observed container, not application health. Keep LAN and Tailscale series and history ranges.

Service search filters the pinned shelf. Service links retain internal navigation and modifier/new-tab behavior. Downloads open the full existing qBittorrent controls; PC opens the existing authenticated command centre. Do not substitute simulated data or automatic power/download operations.

## Feedback and accessibility

Soft presses use 140ms settling and 0.975 scale. Screen opacity settles over 180ms with cancellable motion; dialogs enter over 220ms and exit over 140ms. Use the shared curves in `src/ui/interactions.css`. Keyboard navigation and reduced motion remain immediate. Preserve immediate actions and stable layout while polling. Keyboard focus must remain visible. Settings, alerts, widget and layout editors, and the terminal use native dialogs; More and Notifications use native popovers with Escape and outside-tap dismissal. Mobile controls use comfortable touch targets, 16px inputs, dynamic viewport heights and safe-area padding. See [interaction audit](docs/interaction-audit.md) for the changes and verification.

## Appearance persistence

Night Room is the default and a named appearance/preset. First load of this design migrates the saved appearance once; its previous value is retained under `2ez-theme-before-night-room`. Subsequent Light, Dark, OLED, preset or custom choices persist. Apply the matching initial canvas before JavaScript renders to avoid a light flash.

## Evidence

Implementation: `src/night-room.css`, the overview/theme components in `src/App.jsx`, and the compact form of `src/pc/PcWidget.jsx`. Browser verification: `tests/night-room.browser.mjs`. Rendered implementation screenshots: `artifacts/night-room/desktop.png` and `artifacts/night-room/mobile.png`; screenshot data is mocked for repeatable checks. No browser preview is a claim about real service uptime.
