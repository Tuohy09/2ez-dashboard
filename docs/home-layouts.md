# Customizable Home layouts

Home has three interchangeable arrangements: **Flexible grid**, **Section shelves**, and **Live columns**. The Home layout selector switches between them. Each arrangement keeps its own blocks, ordering, sizes, headings, density and spacing, and survives a reload on the same browser/device.

Use **Edit layout** to rearrange blocks by dragging their handles or using the earlier/later arrows. The sliders on each block change its title, width (or detail size in columns), and its section/column. **Add blocks** includes every original home section plus the existing system, service, tool and quick-link widgets. Hidden blocks keep their settings and position. The services block also lets you choose its favourite services.

Sections and columns can be renamed, reordered, added and removed. Removing a container moves its blocks to the first remaining container. There must be at least one container; columns allow up to four and shelves up to twelve. Page options control the greeting, introduction, density, gaps and column proportions. Narrow screens adapt the saved widths to fit the viewport.

**Save layout** commits the draft. **Cancel** discards it, including library changes and resets. Save or cancel before switching arrangements. The dashboard inside the editor is inert, so rearranging a card cannot trigger its service controls. Closing a customization panel leaves the overall draft open until Save or Cancel.

Preferences are validated and stored in `2ez-home-layouts-v1`. The previous `2ez-home-widgets` selection is imported, in order, into each layout when no saved layout exists; the legacy key is kept. A saved PC service widget suppresses the default compact PC block during migration. Unknown widgets, duplicate entries and invalid saved settings are normalized. Storage failures leave the current session usable and show a save error.

Live readings, service navigation, network ranges, permission/error states and PC controls continue to use their existing components and data sources. Switching layouts does not change the selected appearance.

Validation:

```sh
node --test tests/home-layout.test.js
node tests/home-layout.browser.mjs
node tests/daylight-glass.browser.mjs
node tests/interactions.browser.mjs
npm run build
```

Browser checks use Playwright and an already running dashboard (`DASHBOARD_TEST_URL`, default port 5196 for the layout tests). `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` can point to an existing browser installation. Backend data is mocked; no live service mutations are issued.
