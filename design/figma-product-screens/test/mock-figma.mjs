// Minimal Figma Plugin API mock used to execute code.js in Node and to render
// an HTML preview. It implements only the surface the plugin uses.
import vm from 'node:vm';

let nextId = 1;
function id() {
  return `mock:${nextId++}`;
}

// Only these node types implement ChildrenMixin in the real Figma API; leaf
// nodes (TEXT, RECTANGLE, ELLIPSE, …) have no `children` property at all.
const CONTAINERS = new Set(['DOCUMENT', 'PAGE', 'FRAME', 'GROUP', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'SECTION']);

class Node {
  constructor(type) {
    this.id = id();
    this.type = type;
    this.name = type;
    this.parent = null;
    this.children = CONTAINERS.has(type) ? [] : undefined;
    this.x = 0;
    this.y = 0;
    this.width = 0;
    this.height = 0;
    this.fills = [];
    this.strokes = [];
    this.strokeWeight = 1;
    this.strokeAlign = 'INSIDE';
    this.cornerRadius = 0;
    this.clipsContent = false;
    this.effects = [];
    this._pluginData = new Map();
  }
  appendChild(child) {
    const containers = new Set(['DOCUMENT', 'PAGE', 'FRAME', 'GROUP', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'SECTION']);
    if (!containers.has(this.type)) {
      throw new Error(`${this.type} cannot contain children (tried to append ${child.type})`);
    }
    if (child.parent) {
      child.parent.children = child.parent.children.filter((c) => c !== child);
    }
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
  resize(w, h) {
    this.width = w;
    this.height = h;
  }
  setPluginData(key, value) {
    this._pluginData.set(key, String(value));
  }
  getPluginData(key) {
    return this._pluginData.get(key) || '';
  }
  get reactions() {
    return this._reactions || [];
  }
  set reactions(v) {
    this._reactions = v;
  }
  setReactionsAsync(reactions) {
    this._reactions = reactions;
    return Promise.resolve();
  }

  getReactionsAsync() {
    return Promise.resolve(this._reactions || []);
  }
}

class TextNode extends Node {
  constructor() {
    super('TEXT');
    this.characters = '';
    this.fontName = { family: 'Inter', style: 'Regular' };
    this.fontSize = 12;
    this.lineHeight = { unit: 'AUTO' };
    this.letterSpacing = { unit: 'PIXELS', value: 0 };
    this.textAutoResize = 'WIDTH_AND_HEIGHT';
    this.textAlignHorizontal = 'LEFT';
    this.textAlignVertical = 'TOP';
  }
}

export class MockFigma {
  constructor(options = {}) {
    this.fontsLoaded = new Set();
    this.notifications = [];
    this.closed = false;
    this.closeMessage = null;
    this.viewport = { scrolledTo: null };
    const root = new Node('DOCUMENT');
    const page = new Node('PAGE');
    page.name = 'Page 1';
    for (const name of options.existingFrames || ['Existing canonical frame']) {
      const frame = new Node('FRAME');
      frame.name = name;
      frame.resize(1440, 900);
      page.appendChild(frame);
    }
    root.appendChild(page);
    this.root = root;
    this.currentPage = page;
    this.dynamicPage = true;

    const self = this;
    this.api = {
      root: this.root,
      get currentPage() {
        return self.currentPage;
      },
      set currentPage(page) {
        if (self.dynamicPage) {
          throw new Error('in set_currentPage: Cannot call with documentAccess: dynamic-page. Use figma.setCurrentPageAsync instead.');
        }
        self.currentPage = page;
      },
      async setCurrentPageAsync(page) {
        self.currentPage = page;
      },
      viewport: this.viewport,
      createPage() {
        const p = new Node('PAGE');
        self.root.appendChild(p);
        return p;
      },
      createFrame() {
        const n = new Node('FRAME');
        n.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
        return n;
      },
      createRectangle() {
        return new Node('RECTANGLE');
      },
      createEllipse() {
        return new Node('ELLIPSE');
      },
      createText() {
        return new TextNode();
      },
      loadFontAsync(font) {
        self.fontsLoaded.add(`${font.family}:${font.style}`);
        return Promise.resolve();
      },
      loadAllPagesAsync() {
        return Promise.resolve();
      },
      notify(msg, opts) {
        self.notifications.push({ msg, opts: opts || {} });
      },
      closePlugin(msg) {
        self.closed = true;
        self.closeMessage = msg || null;
        if (self._resolveClose) self._resolveClose(msg || null);
      },
    };
  }

  run(code) {
    this.closed = false;
    this.closeMessage = null;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Plugin did not call figma.closePlugin()')), 5000);
      this._resolveClose = (msg) => {
        clearTimeout(timer);
        if (msg) reject(new Error('Plugin closed with message: ' + msg));
        else resolve();
      };
      const sandbox = {
        figma: this.api,
        console,
        setTimeout,
        clearTimeout,
        Promise,
      };
      try {
        vm.runInNewContext(code, sandbox, { filename: 'code.js' });
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
  }
}
