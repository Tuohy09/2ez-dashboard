import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME_BLOCKS, HOME_LAYOUT_KEY, HOME_LAYOUT_MODES, createLayout, loadHomeLayouts, moveBlock, normalizeLayout, removeContainer } from '../src/home/layout.js';
const catalog = [...HOME_BLOCKS.map(item => ({ ...item, ...(item.id === 'home:services' ? { choices: [{ id: 'jellyfin' }, { id: 'navidrome' }] } : {}) })), { id: 'sys:cpu', label: 'CPU' }, { id: 'svc:pc-command-centre', label: 'PC' }, { id: 'link:lrcgen', label: 'ezlrc' }];
const storage = values => ({ getItem: key => values[key] ?? null });

test('old widgets migrate into every mode in order, with PC shown once', () => {
  const original = ['link:lrcgen', 'sys:cpu', 'sys:cpu', 'invalid', 'home:cpu', 'svc:pc-command-centre'];
  const preferences = loadHomeLayouts(catalog, storage({ '2ez-home-widgets': JSON.stringify(original) }));
  assert.equal(preferences.mode, 'grid');
  for (const { id } of HOME_LAYOUT_MODES) {
    const visible = preferences.layouts[id].blocks.filter(block => block.visible);
    assert.deepEqual(visible.filter(block => !block.id.startsWith('home:')).map(block => block.id), ['link:lrcgen', 'sys:cpu', 'svc:pc-command-centre']);
    assert.ok(!visible.some(block => block.id === 'home:pc'));
  }
});

test('mode selection, empty layouts and independent saved arrangements survive reload', () => {
  const prefs = loadHomeLayouts(catalog, storage({}));
  prefs.mode = 'columns';
  prefs.layouts.grid.blocks.forEach(block => { block.visible = false; });
  prefs.layouts.columns.blocks[1].title = 'My traffic';
  const restored = loadHomeLayouts(catalog, storage({ [HOME_LAYOUT_KEY]: JSON.stringify(prefs) }));
  assert.equal(restored.mode, 'columns');
  assert.equal(restored.layouts.grid.blocks.filter(block => block.visible).length, 0);
  assert.equal(restored.layouts.columns.blocks[1].title, 'My traffic');
  assert.equal(restored.layouts.sections.blocks[1].title, '');
});

test('corrupt or unavailable storage recovers without losing the valid legacy selection', () => {
  const prefs = loadHomeLayouts(catalog, storage({ [HOME_LAYOUT_KEY]: '{broken', '2ez-home-widgets': '["sys:cpu"]' }));
  assert.ok(prefs.layouts.grid.blocks.find(block => block.id === 'sys:cpu').visible);
  assert.equal(loadHomeLayouts(catalog, { getItem() { throw Error('blocked'); } }).mode, 'grid');
});

test('saved data is normalized: unknown/duplicate blocks, invalid placement and service IDs', () => {
  const fallback = createLayout('grid', catalog);
  const loaded = normalizeLayout({ groups: [{ id: 'mine', title: 'My shelf' }], lanes: [{ id: 'one', title: 'One' }], blocks: [
    { id: 'home:network', visible: false, width: 'invalid', group: 'missing', lane: 'missing' },
    { id: 'home:network', visible: true }, { id: 'unknown' },
    { id: 'home:services', serviceIds: ['jellyfin', 'jellyfin', 'unknown'] },
  ] }, fallback, catalog);
  assert.equal(loaded.blocks.length, catalog.length);
  assert.equal(loaded.blocks[0].visible, false);
  assert.equal(loaded.blocks[0].width, 'wide');
  assert.ok(loaded.blocks.every(block => block.group === 'mine' && block.lane === 'one'));
  assert.deepEqual(loaded.blocks.find(block => block.id === 'home:services').serviceIds, ['jellyfin']);
  assert.deepEqual(normalizeLayout(null, fallback, catalog), fallback);
});

test('moves are immutable, honor before/after and support empty containers', () => {
  const layout = createLayout('sections', catalog);
  const moved = moveBlock(layout, 'home:cpu', 'home:services', 'sections');
  assert.equal(layout.blocks.find(block => block.id === 'home:cpu').group, 'monitor');
  assert.equal(moved.blocks.find(block => block.id === 'home:cpu').group, 'services');
  assert.equal(moved.blocks.findIndex(block => block.id === 'home:cpu') + 1, moved.blocks.findIndex(block => block.id === 'home:services'));
  const after = moveBlock(moved, 'home:cpu', 'home:services', 'sections', { after: true });
  assert.equal(after.blocks.findIndex(block => block.id === 'home:services') + 1, after.blocks.findIndex(block => block.id === 'home:cpu'));
  const empty = moveBlock(layout, 'home:cpu', null, 'columns', { containerId: 'activity' });
  assert.equal(empty.blocks.at(-1).id, 'home:cpu');
  assert.equal(empty.blocks.at(-1).lane, 'activity');
  assert.equal(moveBlock(layout, 'invalid', 'home:cpu', 'grid'), layout);
  assert.equal(moveBlock(layout, 'home:cpu', null, 'columns', { containerId: 'unknown' }), layout);
});

test('removing a container relocates visible and hidden blocks and keeps one container', () => {
  let layout = createLayout('sections', catalog);
  layout = removeContainer(layout, 'sections', 'monitor');
  assert.equal(layout.groups.length, 2);
  assert.ok(layout.blocks.every(block => block.group !== 'monitor'));
  layout = removeContainer(layout, 'sections', 'services');
  assert.equal(layout.groups.length, 1);
  assert.equal(removeContainer(layout, 'sections', 'activity'), layout);
});
