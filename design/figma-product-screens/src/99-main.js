// ---------------------------------------------------------------------------
// Plugin entry point. Creates only tagged frames on the dedicated page and
// never edits or deletes other pages, frames, components or styles.
// v2: 10 frames (3 screens + 3 state strips + 4 supporting spec frames) with
// prototype wiring between primary navigation targets.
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
    // Row 1 — primary screens
    { name: '13.1 · Project workbench', x: 0, y: 0, w: 1440, h: 900, build: buildWorkbench },
    { name: '13.1D · Task detail', x: 1520, y: 0, w: 1440, h: 900, build: buildTaskDetail },
    { name: '13.1M · Start run dialog', x: 3040, y: 0, w: 1440, h: 900, build: buildTaskIntakeDialog },
    // Row 2 — builder
    { name: '13.2 · Workflow builder', x: 0, y: 1080, w: 1440, h: 900, build: buildBuilder },
    { name: '13.2V · Inspector variants', x: 1520, y: 1080, w: 1440, h: 900, build: buildBuilderInspectorVariants },
    { name: '13.2M · Publish & conflict dialogs', x: 3040, y: 1080, w: 1440, h: 900, build: buildBuilderDialogs },
    // Row 3 — run workspace
    { name: '13.3 · Run workspace', x: 0, y: 2160, w: 1440, h: 900, build: buildRun },
    { name: '13.3F · Failure & decision flows', x: 1520, y: 2160, w: 1440, h: 900, build: buildRunFailureFlow },
    { name: '13.3M · Run dialogs', x: 3040, y: 2160, w: 1440, h: 900, build: buildRunDialogs },
    // Row 4 — state strips (specification boards)
    { name: '13.1S · Workbench states', x: 0, y: 3140, w: 1440, h: 232, build: buildWorkbenchStates },
    { name: '13.2S · Builder states', x: 1520, y: 3140, w: 1440, h: 232, build: buildBuilderStates },
    { name: '13.3S · Run states', x: 3040, y: 3140, w: 1440, h: 232, build: buildRunStates },
  ];

  const created = [];
  const byName = {};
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
    byName[def.name] = frame;
  });

  // Second pass: resolve prototype wiring destinations by frame name. The
  // wire() helper stored destinationNodeName; now that all frames exist we can
  // point reactions at real node ids. Best-effort: skipped when the Figma
  // version does not support prototype node reactions from plugins.
  let wired = 0;
  try {
    created.forEach(function (frame) {
      const stack = [frame];
      while (stack.length) {
        const n = stack.pop();
        if (n.reactions && n.reactions.length && n.reactions[0].action && n.reactions[0].action.destinationNodeName) {
          const target = byName[n.reactions[0].action.destinationNodeName];
          if (target) {
            n.reactions = [
              {
                action: { type: 'NODE', destinationId: target.id, navigation: 'NAVIGATE', transition: null, preserveScrollPosition: true },
                trigger: { type: 'ON_CLICK' },
              },
            ];
            wired++;
          } else {
            n.reactions = [];
          }
        }
        for (let i = 0; i < n.children.length; i++) stack.push(n.children[i]);
      }
    });
  } catch (e) {
    wired = 0;
  }

  if (typeof figma.viewport !== 'undefined' && figma.viewport.scrollAndZoomIntoView) {
    figma.viewport.scrollAndZoomIntoView(created);
  }
  return { frames: created.length, wired: wired };
}

main().then(function (result) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens ready on “' + PAGE_NAME + '” (' + result.frames + ' frames, ' + result.wired + ' prototype links). Existing pages were not changed.');
  }
  figma.closePlugin();
}).catch(function (err) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens failed: ' + String(err), { error: true });
  }
  figma.closePlugin(String(err));
});
