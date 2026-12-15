# 2ez dashboard · Daylight Glass preview

A separate interactive visual prototype using the Daylight Glass style selected on 2026-10-21. Open `preview.html` in a browser. It contains the approved Manrope and DM Mono fonts and runs offline with no HTTP requests. The font licenses accompany it.

The dashboard's network activity, system readings, pinned services, downloads, Gaming PC, navigation, refresh, terminal and widget entry points are represented. Search, ranges and dialogs work locally; downloads, PC controls, refresh and other actions are simulated. All content is sample data. No production application files, settings or services were changed or deployed for this preview.

The appearance maps the skill's exact material recipes to dashboard components: the two ambient canvas gradients on #141923, translucent ink-blue panels, 26px panel blur / 24px navigation blur, soft top-edge highlights, 25px desktop / 23px mobile panels, 18px controls, 22px search corners, blue selection pills and the raised blue primary action. Service rows retain open reading space. Unsupported backdrop blur has an opaque #202b3b fallback.

`desktop.png` is a full-page capture at a 1536×1024 viewport. `mobile.png` is the first viewport at 390×844; scroll the HTML for the rest of the mobile dashboard. Additional checks ran at 1024×768 and 320×568. The primary action remains visible above bottom navigation, and long labels do not cause document overflow.

`verification.json` records responsive geometry, loaded fonts, local interactions, focus and Escape dismissal, reduced motion, and the absence of HTTP requests or browser errors. `contrast.json` records representative text contrast against actual composited background pixels; sampled ratios exceed 4.5:1. This is sampled browser evidence, not a complete accessibility audit or real-device performance measurement.

Authority: `/home/tuohy/.local/state/codex-accounts/2/skills/daylight-glass/`. The approved LRC reference images and HTML remain unchanged. This preview adapts its appearance to a dashboard rather than reproducing the LRC music-editor layout.
