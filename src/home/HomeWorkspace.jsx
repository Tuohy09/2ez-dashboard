import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useDialog from '../ui/useDialog';
import HOME_WORKSPACE_CSS from './home-workspace.css?raw';
import { BLOCK_WIDTHS, HOME_LAYOUT_KEY, HOME_LAYOUT_MODES, cloneLayout, createLayout, loadHomeLayouts, moveBlock, removeContainer } from './layout';

const ICONS = {
  plus: 'M12 5v14M5 12h14', edit: 'm15 5 4 4M4 20l4-1L20 7l-3-3L5 16l-1 4Z',
  sliders: 'M5 3v7m0 4v7M12 3v12m0 4v2M19 3v2m0 4v12M2 10h6m1 5h6m1-10h6',
  close: 'm6 6 12 12M6 18 18 6', up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6', check: 'm5 12 4 4L19 6',
  grip: 'M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01',
};
function Icon({ name }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'grip' ? 4 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}
function HomeDialog({ title, onClose, children }) {
  const { ref, close, onCancel, onBackdropClick } = useDialog(onClose);
  return createPortal(<dialog ref={ref} className="home-editor-dialog motion-dialog" aria-label={title} onCancel={onCancel} onClick={onBackdropClick} onKeyDown={event => {
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])')].filter(el => el.getClientRects().length);
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
  }}>
    <header className="home-editor-head"><h2>{title}</h2><button className="home-control home-icon-control" onClick={close} aria-label="Close panel"><Icon name="close" /></button></header>
    {children(close)}
  </dialog>, document.body);
}

export default function HomeWorkspace({ catalog, renderBlock, onInspectSystem }) {
  const [preferences, setPreferences] = useState(() => {
    try { return loadHomeLayouts(catalog, window.localStorage); } catch { return loadHomeLayouts(catalog, { getItem: () => null }); }
  });
  const [draft, setDraft] = useState(null);
  const [panel, setPanel] = useState(null);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [dragged, setDragged] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const editButton = useRef(null);
  const mode = preferences.mode;
  const layout = draft || preferences.layouts[mode];
  const editing = draft !== null;
  const visible = layout.blocks.filter(block => block.visible);
  const definition = id => catalog.find(item => item.id === id);
  const label = block => block.title || definition(block.id)?.label || block.id;
  const scope = mode === 'sections' ? 'group' : mode === 'columns' ? 'lane' : null;
  const containerKey = mode === 'sections' ? 'groups' : 'lanes';

  function commit(next, message) {
    setPreferences(next);
    try {
      window.localStorage.setItem(HOME_LAYOUT_KEY, JSON.stringify(next));
      setFeedback({ message, error: false });
    } catch {
      setFeedback({ message: 'This browser could not save your layout. Changes will last until this page closes.', error: true });
    }
  }
  function beginEdit() { if (!editing) { setDraft(cloneLayout(layout)); setFeedback(null); } }
  function updateDraft(update) { setDraft(current => update(current || cloneLayout(layout))); }
  function updateBlock(id, changes) { updateDraft(current => ({ ...current, blocks: current.blocks.map(block => block.id === id ? { ...block, ...changes } : block) })); }
  function save() { commit({ ...preferences, layouts: { ...preferences.layouts, [mode]: draft } }, 'Layout saved on this device.'); setDraft(null); }
  function cancel() { setDraft(null); setFeedback({ message: 'Draft changes discarded.', error: false }); }
  function showPanel(next) { setPanel({ ...next, token: crypto.randomUUID() }); }
  function openPanel(next) { beginEdit(); setSearch(''); showPanel(next); }
  function moveStep(block, direction) {
    const siblings = visible.filter(item => !scope || item[scope] === block[scope]);
    const target = siblings[siblings.findIndex(item => item.id === block.id) + direction];
    if (target) updateDraft(current => moveBlock(current, block.id, target.id, mode, { after: direction > 0 }));
  }
  function moveContainer(id, direction) {
    updateDraft(current => {
      const list = [...current[containerKey]], index = list.findIndex(item => item.id === id), target = index + direction;
      if (target < 0 || target >= list.length) return current;
      [list[index], list[target]] = [list[target], list[index]];
      return { ...current, [containerKey]: list };
    });
  }
  function addContainer() {
    updateDraft(current => ({ ...current, [containerKey]: [...current[containerKey], { id: `custom-${crypto.randomUUID()}`, title: mode === 'sections' ? 'New section' : 'New column' }] }));
  }
  function drop(event, targetId, containerId) {
    event.preventDefault(); event.stopPropagation();
    if (dragged) updateDraft(current => moveBlock(current, dragged, targetId, mode, { containerId }));
    setDragged(null); setDropTarget(null);
  }
  function renderCard(block) {
    const item = definition(block.id), siblings = visible.filter(other => !scope || other[scope] === block[scope]);
    const index = siblings.findIndex(other => other.id === block.id);
    return <section key={block.id} className={`home-block${item?.metric ? ' home-reading' : ''}${editing ? ' is-editing' : ''}${dragged === block.id ? ' is-dragging' : ''}${dropTarget === block.id ? ' is-drop-target' : ''}`} data-block-id={block.id} data-width={block.width} aria-label={`${label(block)} block`} style={{ '--home-block-span': BLOCK_WIDTHS.find(width => width.id === block.width)?.span || 4 }}
      onDragOver={event => { if (dragged && dragged !== block.id) { event.preventDefault(); event.stopPropagation(); setDropTarget(block.id); } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(current => current === block.id ? null : current); }}
      onDrop={event => drop(event, block.id)}>
      {editing && <div className="home-block-controls">
        <button type="button" className="home-control home-icon-control home-block-grip" draggable onDragStart={event => { setDragged(block.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', block.id); }} onDragEnd={() => { setDragged(null); setDropTarget(null); }} aria-label={`Drag ${label(block)} to move`} title="Drag to move"><Icon name="grip" /></button>
        <span className="home-controls-spacer" />
        <button type="button" className="home-control home-icon-control" disabled={index === 0} onClick={() => moveStep(block, -1)} aria-label={`Move ${label(block)} earlier`} title="Move earlier"><Icon name="up" /></button>
        <button type="button" className="home-control home-icon-control" disabled={index === siblings.length - 1} onClick={() => moveStep(block, 1)} aria-label={`Move ${label(block)} later`} title="Move later"><Icon name="down" /></button>
        <button type="button" className="home-control home-icon-control" onClick={() => showPanel({ type: 'block', id: block.id })} aria-label={`Customize ${label(block)}`} title="Customize block"><Icon name="sliders" /></button>
        <button type="button" className="home-control home-icon-control" onClick={() => { updateBlock(block.id, { visible: false }); editButton.current?.focus(); }} aria-label={`Hide ${label(block)}`} title="Hide block"><Icon name="close" /></button>
      </div>}
      <div className="home-block-body" inert={editing ? true : undefined}>
        {!block.id.startsWith('home:') && block.title && <h2 className="home-custom-block-title">{block.title}</h2>}
        {renderBlock(block, label(block))}
      </div>
    </section>;
  }
  function renderContainer(container, index) {
    const blocks = visible.filter(block => block[scope] === container.id);
    return <section className={`home-${mode === 'sections' ? 'shelf' : 'lane'}`} key={container.id} aria-label={container.title} data-container-id={container.id}
      onDragOver={event => { if (dragged) event.preventDefault(); }} onDrop={event => drop(event, null, container.id)}>
      <header className="home-container-head"><h2>{container.title}</h2><span className="home-container-line" /><span className="home-container-count">{blocks.length} {blocks.length === 1 ? 'block' : 'blocks'}</span>
        {editing && <div className="home-container-controls">
          <button className="home-control home-icon-control" disabled={index === 0} onClick={() => moveContainer(container.id, -1)} aria-label={`Move ${container.title} earlier`}><Icon name="up" /></button>
          <button className="home-control home-icon-control" disabled={index === layout[containerKey].length - 1} onClick={() => moveContainer(container.id, 1)} aria-label={`Move ${container.title} later`}><Icon name="down" /></button>
          <button className="home-control home-icon-control" onClick={() => showPanel({ type: 'container', id: container.id })} aria-label={`Rename ${container.title}`}><Icon name="edit" /></button>
          <button className="home-control home-icon-control" disabled={layout[containerKey].length <= 1} onClick={() => updateDraft(current => removeContainer(current, mode, container.id))} aria-label={`Remove ${container.title}`} title="Move its blocks into the first remaining group"><Icon name="close" /></button>
        </div>}
      </header>
      <div className="home-container-blocks">{blocks.map(renderCard)}</div>
      {!blocks.length && <div className="home-container-empty">{editing ? 'Drop a block here or choose this location in its settings.' : 'No blocks here.'}</div>}
    </section>;
  }
  const selectedBlock = panel?.type === 'block' ? layout.blocks.find(block => block.id === panel.id) : null;
  const selectedItem = selectedBlock && definition(selectedBlock.id);
  const selectedContainer = panel?.type === 'container' ? layout[containerKey].find(container => container.id === panel.id) : null;
  const categories = [...new Set(catalog.map(item => item.category))];

  return <div className="home-workspace">
    <style>{HOME_WORKSPACE_CSS}</style>
    {layout.greeting && <div className="overview-heading home-greeting"><div><p className="eyebrow">YOUR HOMELAB, YOUR WAY</p><h1>{layout.title}</h1>{layout.subtitle && <p className="overview-date">{layout.subtitle}</p>}</div><button className="overview-primary" onClick={onInspectSystem}>Inspect system <span aria-hidden="true">↗</span></button></div>}
    <div className="home-layout-toolbar">
      <div className="home-layout-choice"><label htmlFor="home-layout-mode">Home layout</label><select id="home-layout-mode" value={mode} disabled={editing} aria-describedby="home-layout-help" onChange={event => commit({ ...preferences, mode: event.target.value }, `Switched to ${HOME_LAYOUT_MODES.find(item => item.id === event.target.value).label}.`)}>{HOME_LAYOUT_MODES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></div>
      <div className="home-layout-actions"><button className="home-control" onClick={() => openPanel({ type: 'page' })}><Icon name="sliders" />Page options</button><button className="home-control" onClick={() => openPanel({ type: 'library' })}><Icon name="plus" />Add blocks</button><button ref={editButton} className="home-control home-control-primary" onClick={editing ? save : beginEdit}><Icon name={editing ? 'check' : 'edit'} />{editing ? 'Save layout' : 'Edit layout'}</button></div>
    </div>
    <p className="home-layout-help" id="home-layout-help">{editing ? 'Save or cancel your changes before switching layouts.' : 'Switch anytime. Each layout keeps its own blocks and arrangement.'}</p>
    {editing && <div className="home-edit-notice"><span>Drag to move blocks. Arrows also work with touch and keyboard. Use sliders to resize or change placement.</span><button className="home-control" onClick={cancel}>Cancel</button></div>}
    {feedback && <p className={`home-layout-feedback${feedback.error ? ' is-error' : ''}`} role="status">{feedback.message}</p>}
    <div className={`home-layout-board home-layout-${mode}`} data-density={layout.density} data-balance={layout.columnBalance} style={{ '--home-layout-gap': `${layout.gap}px`, '--home-lane-count': layout.lanes.length }}>
      {!visible.length ? <div className="home-layout-empty"><h2>Your Home, a clean slate.</h2><p>Add the blocks you want to see here.</p><button className="home-control home-control-primary" onClick={() => openPanel({ type: 'library' })}>Add your first block</button></div> : mode === 'grid' ? visible.map(renderCard) : layout[containerKey].map(renderContainer)}
    </div>
    {editing && mode !== 'grid' && layout[containerKey].length < (mode === 'columns' ? 4 : 12) && <button className="home-control home-add-container" onClick={addContainer}><Icon name="plus" />Add {mode === 'sections' ? 'section' : 'column'}</button>}
    <div className="home-layout-footnote"><span>{visible.length} blocks · {layout.blocks.length - visible.length} hidden</span><span>{HOME_LAYOUT_MODES.find(item => item.id === mode).description}</span></div>

    {panel?.type === 'library' && <HomeDialog key={panel.token} title="Add blocks" onClose={() => setPanel(null)}>{close => <>
      <div className="home-editor-body"><p className="home-editor-description">Every part of Home is a block. Hidden blocks keep their size, title and position.</p><label className="home-editor-field">Find a block<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search readings, services, tools…" /></label>
        {categories.map(category => {
          const items = catalog.filter(item => item.category === category && `${item.label} ${category}`.toLowerCase().includes(search.trim().toLowerCase()));
          return items.length ? <fieldset className="home-library-category" key={category}><legend>{category}</legend>{items.map(item => {
            const block = layout.blocks.find(block => block.id === item.id);
            return <button key={item.id} type="button" className="home-library-item" aria-pressed={block.visible} onClick={() => updateBlock(item.id, { visible: !block.visible })}><span>{item.label}</span><span>{block.visible ? '✓ Added' : '+ Add'}</span></button>;
          })}</fieldset> : null;
        })}
        {!catalog.some(item => `${item.label} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase())) && <p className="home-editor-description">No blocks match your search.</p>}
      </div><footer className="home-editor-footer"><button className="home-control home-control-primary" onClick={close}>Done</button></footer>
    </>}</HomeDialog>}

    {selectedBlock && <HomeDialog key={panel.token} title="Customize block" onClose={() => setPanel(null)}>{close => <form onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      updateBlock(selectedBlock.id, { title: String(data.get('title')).trim() === selectedItem.label ? '' : String(data.get('title')).trim().slice(0, 80), width: data.get('width'), ...(scope ? { [scope]: data.get('placement') } : {}), ...(selectedItem.choices ? { serviceIds: data.getAll('service') } : {}) }); close();
    }}><div className="home-editor-body">
      <label className="home-editor-field">Block title<input name="title" defaultValue={label(selectedBlock)} maxLength={80} required /></label>
      <label className="home-editor-field">{mode === 'columns' ? 'Detail size' : 'Block width'}<select aria-label={mode === 'columns' ? 'Detail size' : 'Block width'} name="width" defaultValue={selectedBlock.width}>{BLOCK_WIDTHS.map(width => <option key={width.id} value={width.id}>{mode === 'columns' ? ({ small: 'Compact', medium: 'Standard', half: 'Expanded', wide: 'Expanded', full: 'Detailed' })[width.id] : `${width.label} · ${width.span} columns`}</option>)}</select></label>
      {scope && <label className="home-editor-field">{mode === 'sections' ? 'Section' : 'Column'}<select aria-label={mode === 'sections' ? 'Section' : 'Column'} name="placement" defaultValue={selectedBlock[scope]}>{layout[containerKey].map(container => <option key={container.id} value={container.id}>{container.title}</option>)}</select></label>}
      {selectedItem.choices && <fieldset className="home-service-choices"><legend>Favourite services</legend>{selectedItem.choices.map(choice => <label key={choice.id}><input type="checkbox" name="service" value={choice.id} defaultChecked={selectedBlock.serviceIds.includes(choice.id)} />{choice.label}</label>)}</fieldset>}
    </div><footer className="home-editor-footer"><button className="home-control" type="button" onClick={close}>Cancel</button><button className="home-control home-control-primary" type="submit">Apply changes</button></footer></form>}</HomeDialog>}

    {panel?.type === 'page' && <HomeDialog key={panel.token} title="Page options" onClose={() => setPanel(null)}>{close => <form onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      updateDraft(current => ({ ...current, title: String(data.get('title')).trim().slice(0, 100), subtitle: String(data.get('subtitle')).trim().slice(0, 180), greeting: data.has('greeting'), density: data.get('density'), gap: Number(data.get('gap')), columnBalance: data.get('balance') || current.columnBalance })); close();
    }}><div className="home-editor-body">
      <label className="home-editor-field">Page heading<input name="title" defaultValue={layout.title} maxLength={100} required /></label>
      <label className="home-editor-field">Introduction<input name="subtitle" defaultValue={layout.subtitle} maxLength={180} /></label>
      <label className="home-editor-check"><input name="greeting" type="checkbox" defaultChecked={layout.greeting} />Show the greeting and introduction</label>
      <label className="home-editor-field">Density<select aria-label="Density" name="density" defaultValue={layout.density}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
      <label className="home-editor-field">Space between blocks<select aria-label="Space between blocks" name="gap" defaultValue={layout.gap}><option value="10">Tight · 10px</option><option value="16">Balanced · 16px</option><option value="24">Airy · 24px</option></select></label>
      {mode === 'columns' && <label className="home-editor-field">Column proportions<select aria-label="Column proportions" name="balance" defaultValue={layout.columnBalance}><option value="wide">Wide main column</option><option value="equal">Equal columns</option></select></label>}
      <button className="home-control home-reset-layout" type="button" onClick={() => {
        // Keep every currently selected service/tool widget when resetting the composition.
        const extras = layout.blocks.filter(block => block.visible && !block.id.startsWith('home:')).map(block => block.id);
        setDraft(createLayout(mode, catalog, extras)); close();
      }}>Restore this layout's starting arrangement</button>
      <p className="home-editor-description">Changes apply to {HOME_LAYOUT_MODES.find(item => item.id === mode).label}. Your other layouts keep their settings.</p>
    </div><footer className="home-editor-footer"><button className="home-control" type="button" onClick={close}>Cancel</button><button className="home-control home-control-primary" type="submit">Apply changes</button></footer></form>}</HomeDialog>}

    {selectedContainer && <HomeDialog key={panel.token} title={`Rename ${mode === 'sections' ? 'section' : 'column'}`} onClose={() => setPanel(null)}>{close => <form onSubmit={event => {
      event.preventDefault(); const title = String(new FormData(event.currentTarget).get('title')).trim();
      if (title) updateDraft(current => ({ ...current, [containerKey]: current[containerKey].map(container => container.id === selectedContainer.id ? { ...container, title } : container) })); close();
    }}><div className="home-editor-body"><label className="home-editor-field">Name<input name="title" defaultValue={selectedContainer.title} required maxLength={80} /></label></div><footer className="home-editor-footer"><button className="home-control" type="button" onClick={close}>Cancel</button><button type="submit" className="home-control home-control-primary">Apply name</button></footer></form>}</HomeDialog>}
  </div>;
}
