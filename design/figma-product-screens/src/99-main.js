// ---------------------------------------------------------------------------
// Plugin entry point. Creates only tagged frames on the dedicated page and
// never edits or deletes other pages, frames, components or styles.
// ---------------------------------------------------------------------------
async function loadFonts() {
  const styles = ['Regular', 'Medium', 'Semi Bold', 'Bold'];
  for (let i = 0; i < styles.length; i++) {
    await figma.loadFontAsync({ family: 'Inter', style: styles[i] });
  }
}

async function main() {
  await loadFonts();
  if (typeof figma.loadAllPagesAsync === 'function') {
    await figma.loadAllPagesAsync();
  }

  let page = null;
  const pages = figma.root.children;
  for (let i = 0; i < pages.length; i++) {
    if (pages[i].type === 'PAGE' && pages[i].name === PAGE_NAME) page = pages[i];
  }
  if (!page) {
    page = figma.createPage();
    page.name = PAGE_NAME;
  }
  // With documentAccess: "dynamic-page", Figma requires the async setter.
  if (typeof figma.setCurrentPageAsync === 'function') {
    await figma.setCurrentPageAsync(page);
  } else {
    figma.currentPage = page;
  }

  // Idempotent re-runs: replace only frames created by this plugin.
  const previous = page.children.filter(function (n) {
    return n.getPluginData('generator') === GENERATOR;
  });
  previous.forEach(function (n) {
    n.remove();
  });

  const defs = [
    { name: '13.1 · Project workbench', x: 0, y: 0, w: 1440, h: 900, build: buildWorkbench },
    { name: '13.1S · Workbench states', x: 0, y: 980, w: 1440, h: 232, build: buildWorkbenchStates },
    { name: '13.2 · Workflow builder', x: 1520, y: 0, w: 1440, h: 900, build: buildBuilder },
    { name: '13.2S · Builder states', x: 1520, y: 980, w: 1440, h: 232, build: buildBuilderStates },
    { name: '13.3 · Run workspace', x: 3040, y: 0, w: 1440, h: 900, build: buildRun },
    { name: '13.3S · Run states', x: 3040, y: 980, w: 1440, h: 232, build: buildRunStates },
  ];

  const created = [];
  defs.forEach(function (def) {
    const frame = figma.createFrame();
    page.appendChild(frame);
    frame.name = def.name;
    frame.resize(def.w, def.h);
    frame.x = def.x;
    frame.y = def.y;
    frame.setPluginData('generator', GENERATOR);
    frame.setPluginData('generatorVersion', GENERATOR_VERSION);
    def.build(frame);
    created.push(frame);
  });

  if (typeof figma.viewport !== 'undefined' && figma.viewport.scrollAndZoomIntoView) {
    figma.viewport.scrollAndZoomIntoView(created);
  }
  return created.length;
}

main().then(function (count) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens ready on “' + PAGE_NAME + '” (' + count + ' frames). Existing pages were not changed.');
  }
  figma.closePlugin();
}).catch(function (err) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens failed: ' + String(err), { error: true });
  }
  figma.closePlugin(String(err));
});
