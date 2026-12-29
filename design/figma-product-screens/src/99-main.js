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
  const failures = [];
  // Build frames one at a time, yielding to Figma's event loop between each so
  // the plugin never blocks the UI long enough to be aborted as unresponsive.
  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    await tick();
    let frame = null;
    try {
      frame = figma.createFrame();
      page.appendChild(frame);
      frame.name = def.name;
      frame.resize(def.w, def.h);
      frame.x = def.x;
      frame.y = def.y;
      frame.setPluginData('generator', GENERATOR);
      frame.setPluginData('generatorVersion', GENERATOR_VERSION);
      await def.build(frame);
      created.push(frame);
      byName[def.name] = frame;
    } catch (e) {
      failures.push(def.name + ': ' + String(e && e.message ? e.message : e));
      // Keep a visible marker so a partial run is self-explanatory on canvas.
      try {
        if (frame) {
          const msg = figma.createText();
          frame.appendChild(msg);
          msg.fontName = { family: 'Inter', style: 'Regular' };
          msg.fontSize = 20;
          msg.characters = 'BUILD ERROR in ' + def.name + '\n' + String(e);
          msg.x = 40;
          msg.y = 40;
          created.push(frame);
          byName[def.name] = frame;
        }
      } catch (e2) {
        // Marker is optional; the frame is dropped if it cannot be annotated.
      }
    }
    if (typeof figma.notify === 'function') {
      figma.notify('Building ' + (i + 1) + '/' + defs.length + ' · ' + def.name, { timeout: 1000 });
    }
  }

  // Second pass: resolve prototype wiring destinations by frame name. Each
  // wired node recorded its target in plugin data; now that all frames exist we
  // point reactions at real node ids via setReactionsAsync. Per-node fault
  // isolation: one rejected wire never aborts the other nine.
  let wired = 0;
  for (let f = 0; f < created.length; f++) {
    const frame = created[f];
    const stack = [frame];
    while (stack.length) {
      const n = stack.pop();
      try {
        const targetName = typeof n.getPluginData === 'function' ? n.getPluginData('wireTo') : '';
        if (targetName) {
          const target = byName[targetName];
          if (target) {
            await applyWire(n, target.id, (typeof n.getPluginData === 'function' ? n.getPluginData('wireNav') : '') || 'NAVIGATE');
            // Read back to confirm the reaction actually landed before counting.
            const applied = (typeof n.getReactionsAsync === 'function')
              ? (await n.getReactionsAsync() || []).length
              : ((n.reactions && n.reactions.length) || 0);
            if (applied > 0) wired++;
          }
        }
      } catch (e) {
        // A single node's wiring failure is non-essential; keep going.
      }
      for (let i = 0; i < (n.children || []).length; i++) stack.push(n.children[i]);
    }
    await tick();
  }

  try {
    if (typeof figma.viewport !== 'undefined' && figma.viewport.scrollAndZoomIntoView) {
      figma.viewport.scrollAndZoomIntoView(created);
    }
  } catch (e) {
    // Viewport framing is cosmetic.
  }
  return { frames: created.length, wired: wired, failures: failures };
}

main().then(function (result) {
  if (typeof figma.notify === 'function') {
    let msg = 'Torveth product screens ready on “' + PAGE_NAME + '” (' + result.frames + ' frames, ' + result.wired + ' prototype links). Existing pages were not changed.';
    if (result.failures && result.failures.length) {
      msg += ' ' + result.failures.length + ' frame(s) failed: ' + result.failures.join(' · ');
    }
    figma.notify(msg, { error: !!(result.failures && result.failures.length) });
  }
  figma.closePlugin();
}).catch(function (err) {
  if (typeof figma.notify === 'function') {
    figma.notify('Torveth product screens failed: ' + String(err), { error: true });
  }
  figma.closePlugin(String(err));
});
