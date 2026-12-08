// 极简 DOM 垫片：仅够驱动 src/ui 的模块冒烟测试，无第三方依赖
class Node {
  constructor(tag) {
    this.tagName = (tag || '').toUpperCase();
    this.children = [];
    this.attributes = {};
    this.style = {};
    this.className = '';
    this._listeners = {};
    this.textContent = '';
    this._value = '';
    this.innerHTML = '';
  }
  get value() {
    if (this.tagName === 'SELECT' && !this._value && this.children.length) {
      return this.children[0].attributes.value;
    }
    return this._value;
  }
  set value(v) { this._value = v; }
  get classList() {
    return {
      add: (c) => { if (!this.className.split(' ').includes(c)) this.className = `${this.className} ${c}`.trim(); },
      remove: (c) => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); },
      contains: (c) => this.className.split(' ').includes(c),
    };
  }
  appendChild(c) { this.children.push(c); return c; }
  setAttribute(k, v) { this.attributes[k] = v; if (k === 'class') this.className = v; }
  getAttribute(k) { return this.attributes[k]; }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  removeEventListener() {}
  dispatch(event) {
    (this._listeners[event.type] || []).forEach((fn) => fn(event));
  }
  click() { this.dispatch({ type: 'click', target: this }); }
  querySelectorAll(sel) {
    if (sel.startsWith('input[name=')) return this._radios || [];
    return [];
  }
  getContext() {
    return {
      fillRect() {}, clearRect() {}, fillStyle: '',
    };
  }
  get clientWidth() { return 600; }
}

export function installDom() {
  global.__ids = global.__ids || {};
  const ids = global.__ids;
  const INPUT_IDS = new Set(['plateSel', 'operator', 'sectionRow', 'dx', 'dy', 'handoffTo', 'delayTicks']);
  const byId = (id) => {
    if (!ids[id]) ids[id] = new Node(INPUT_IDS.has(id) ? 'input' : 'div');
    if (id === 'plateSel' || id === 'operator' || id === 'handoffTo') ids[id].tagName = 'SELECT';
    return ids[id];
  };
  const created = [];
  const radios = [
    Object.assign(new Node('input'), { name: 'commission', value: 'far_legibility', checked: true, disabled: false }),
    Object.assign(new Node('input'), { name: 'commission', value: 'cut_marks', checked: false, disabled: false }),
  ];
  radios.forEach((r) => r.addEventListener('change', () => {
    radios.forEach((x) => { x.checked = x === r; });
  }));
  byId('body')._radios = radios;
  byId('plateSel')._value = 'light';
  byId('handoffTo')._value = 'printmaker-b';
  global.document = {
    createElement: (t) => { const n = new Node(t); created.push(n); return n; },
    createElementNS: (_ns, t) => new Node(t),
    createTextNode: (t) => ({ text: t }),
    getElementById: byId,
    querySelectorAll: (sel) => (sel.startsWith('input[name=') ? radios : []),
    body: byId('body'),
  };
  global.location = global.location || { search: '?id=order-001' };
  const listeners = {};
  global.window = {
    open() { return null; },
    addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
  };
  global.localStorage = global.__ls || (() => {
    const m = new Map();
    global.__ls = {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
    };
    return global.__ls;
  })();
  global.setInterval = () => 0;
  global.setTimeout = (fn) => 0;
  return { byId, created };
}
