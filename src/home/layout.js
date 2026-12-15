export const HOME_LAYOUT_KEY = '2ez-home-layouts-v1';
export const LEGACY_WIDGET_KEY = '2ez-home-widgets';
export const HOME_LAYOUT_MODES = [
  { id: 'grid', label: 'Flexible grid', description: 'Arrange individual blocks and choose their widths.' },
  { id: 'sections', label: 'Section shelves', description: 'Organize blocks inside named, movable sections.' },
  { id: 'columns', label: 'Live columns', description: 'Keep your main content beside compact streams of readings and activity.' },
];
export const BLOCK_WIDTHS = [
  { id: 'small', label: 'Small', span: 2 },
  { id: 'medium', label: 'Medium', span: 4 },
  { id: 'half', label: 'Half', span: 6 },
  { id: 'wide', label: 'Wide', span: 8 },
  { id: 'full', label: 'Full width', span: 12 },
];
export const HOME_BLOCKS = [
  { id: 'home:status', label: 'System status', width: 'full', group: 'monitor', lane: 'main' },
  { id: 'home:network', label: 'Network activity', width: 'wide', group: 'monitor', lane: 'main' },
  { id: 'home:cpu', label: 'Processor', width: 'small', group: 'monitor', lane: 'readings', metric: true },
  { id: 'home:mem', label: 'Memory', width: 'small', group: 'monitor', lane: 'readings', metric: true },
  { id: 'home:fs', label: 'Storage', width: 'small', group: 'monitor', lane: 'readings', metric: true },
  { id: 'home:containers', label: 'Containers', width: 'small', group: 'monitor', lane: 'readings', metric: true },
  { id: 'home:services', label: 'Your services', width: 'wide', group: 'services', lane: 'main' },
  { id: 'home:downloads', label: 'Downloads', width: 'medium', group: 'activity', lane: 'activity' },
  { id: 'home:pc', label: 'Gaming PC', width: 'medium', group: 'activity', lane: 'activity' },
  { id: 'home:recent', label: 'Recently used', width: 'wide', group: 'services', lane: 'activity' },
  { id: 'home:frequent', label: 'Frequently used', width: 'full', group: 'services', lane: 'activity' },
];
const GROUPS = [{ id: 'monitor', title: 'Monitor' }, { id: 'services', title: 'Services' }, { id: 'activity', title: 'Activity' }];
const LANES = [{ id: 'main', title: 'Main stage' }, { id: 'readings', title: 'Readings' }, { id: 'activity', title: 'Activity' }];
const DEFAULT_SERVICES = ['jellyfin', 'navidrome', 'sonarr', 'radarr', 'nextcloud', 'qbt'];
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, fallback, limit = 80) => typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : fallback;
export const cloneLayout = layout => JSON.parse(JSON.stringify(layout));

export function createLayout(mode, catalog, legacyWidgets = [], hasHistory = false) {
  const known = new Set(catalog.map(item => item.id));
  const legacy = [...new Set((Array.isArray(legacyWidgets) ? legacyWidgets : []).filter(id => known.has(id) && !id.startsWith('home:')))];
  // Carry the old widget selection and order into every available arrangement.
  const ordered = [...catalog.filter(item => item.id.startsWith('home:')), ...legacy.map(id => catalog.find(item => item.id === id)), ...catalog.filter(item => !item.id.startsWith('home:') && !legacy.includes(item.id))];
  return {
    title: 'At home, in control.', subtitle: 'Your services, your media, your machines.', greeting: true,
    density: mode === 'columns' ? 'compact' : 'comfortable', gap: 16, columnBalance: 'wide',
    groups: cloneLayout(GROUPS), lanes: cloneLayout(LANES),
    blocks: ordered.map(item => ({
      id: item.id, title: '', visible: item.id.startsWith('home:') ? !(['home:recent', 'home:frequent'].includes(item.id) && !hasHistory) && !(item.id === 'home:pc' && legacy.includes('svc:pc-command-centre')) : legacy.includes(item.id),
      width: mode === 'sections' ? ({ 'home:network': 'full', 'home:services': hasHistory ? 'wide' : 'full', 'home:recent': 'medium', 'home:downloads': 'half', 'home:pc': 'half' }[item.id] || item.width || 'medium') : item.width || 'medium',
      group: item.group || 'services', lane: item.lane || 'activity',
      ...(item.id === 'home:services' ? { serviceIds: [...DEFAULT_SERVICES] } : {}),
    })),
  };
}

function normalizeContainers(value, fallback) {
  if (!Array.isArray(value)) return cloneLayout(fallback);
  const seen = new Set();
  const result = value.filter(item => isObject(item) && typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(item.id) && !seen.has(item.id) && seen.add(item.id))
    .slice(0, 12).map(item => ({ id: item.id, title: text(item.title, 'Untitled') }));
  return result.length ? result : cloneLayout(fallback);
}

export function normalizeLayout(value, fallback, catalog) {
  if (!isObject(value)) return cloneLayout(fallback);
  const groups = normalizeContainers(value.groups, fallback.groups);
  const lanes = normalizeContainers(value.lanes, fallback.lanes).slice(0, 4);
  const defaults = new Map(fallback.blocks.map(block => [block.id, block]));
  const seen = new Set();
  const blocks = [];
  for (const entry of Array.isArray(value.blocks) ? value.blocks : []) {
    if (!isObject(entry) || !defaults.has(entry.id) || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const base = defaults.get(entry.id);
    const choices = catalog.find(item => item.id === entry.id)?.choices;
    blocks.push({ ...base, title: typeof entry.title === 'string' ? entry.title.trim().slice(0, 80) : '', visible: typeof entry.visible === 'boolean' ? entry.visible : base.visible,
      width: BLOCK_WIDTHS.some(width => width.id === entry.width) ? entry.width : base.width,
      group: groups.some(group => group.id === entry.group) ? entry.group : groups[0].id,
      lane: lanes.some(lane => lane.id === entry.lane) ? entry.lane : lanes[0].id,
      ...(choices && Array.isArray(entry.serviceIds) ? { serviceIds: [...new Set(entry.serviceIds.filter(id => choices.some(choice => choice.id === id)))] } : {}),
    });
  }
  for (const block of fallback.blocks) if (!seen.has(block.id)) blocks.push({ ...block, group: groups.some(group => group.id === block.group) ? block.group : groups[0].id, lane: lanes.some(lane => lane.id === block.lane) ? block.lane : lanes[0].id });
  return {
    title: text(value.title, fallback.title, 100), subtitle: typeof value.subtitle === 'string' ? value.subtitle.slice(0, 180) : fallback.subtitle,
    greeting: typeof value.greeting === 'boolean' ? value.greeting : fallback.greeting,
    density: value.density === 'compact' ? 'compact' : 'comfortable', gap: [10, 16, 24].includes(value.gap) ? value.gap : 16,
    columnBalance: value.columnBalance === 'equal' ? 'equal' : 'wide', groups, lanes, blocks,
  };
}

export function loadHomeLayouts(catalog, storage) {
  let legacy = [], history = false, saved;
  try { const value = JSON.parse(storage.getItem(LEGACY_WIDGET_KEY)); if (Array.isArray(value)) legacy = value; } catch { /* Keep defaults when the old data is malformed. */ }
  try { const clicks = JSON.parse(storage.getItem('2ez-service-clicks')); history = isObject(clicks) && Object.keys(clicks).length > 0; } catch { /* Usage history is optional. */ }
  try { saved = JSON.parse(storage.getItem(HOME_LAYOUT_KEY)); } catch { /* Recover from unavailable or malformed storage. */ }
  const layouts = Object.fromEntries(HOME_LAYOUT_MODES.map(({ id }) => {
    const fallback = createLayout(id, catalog, legacy, history);
    return [id, normalizeLayout(saved?.version === 1 ? saved.layouts?.[id] : null, fallback, catalog)];
  }));
  return { version: 1, mode: HOME_LAYOUT_MODES.some(mode => mode.id === saved?.mode) ? saved.mode : 'grid', layouts };
}

// Reordering and cross-section/column moves share one immutable operation.
export function moveBlock(layout, id, targetId, mode, { after = false, containerId } = {}) {
  const source = layout.blocks.find(block => block.id === id);
  const target = layout.blocks.find(block => block.id === targetId);
  if (!source || source.id === target?.id || (!target && !containerId)) return layout;
  const field = mode === 'sections' ? 'group' : mode === 'columns' ? 'lane' : null;
  const containers = field === 'group' ? layout.groups : layout.lanes;
  const destination = containerId || (field && target?.[field]);
  if (field && !containers.some(container => container.id === destination)) return layout;
  const moved = { ...source, ...(field ? { [field]: destination } : {}) };
  const blocks = layout.blocks.filter(block => block.id !== id);
  const index = target ? blocks.findIndex(block => block.id === targetId) + (after ? 1 : 0) : blocks.length;
  blocks.splice(index, 0, moved);
  return { ...layout, blocks };
}

export function removeContainer(layout, mode, id) {
  const key = mode === 'sections' ? 'groups' : 'lanes', field = mode === 'sections' ? 'group' : 'lane';
  if (layout[key].length <= 1 || !layout[key].some(item => item.id === id)) return layout;
  const remaining = layout[key].filter(item => item.id !== id);
  return { ...layout, [key]: remaining, blocks: layout.blocks.map(block => block[field] === id ? { ...block, [field]: remaining[0].id } : block) };
}
