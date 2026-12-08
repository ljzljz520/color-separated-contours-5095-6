// 订件工厂与仓储
import {
  STAGE, PAPER_BLEED, COMMISSION, STORAGE_KEY, TEMPLATE_KEY, SESSION_KEY,
} from './constants.js';
import { defaultPlates } from './plates.js';
import { defaultConstraintTemplate } from './handoff.js';

let seq = 0;

export function createOrder(partial = {}) {
  seq += 1;
  const now = partial.nowIso || new Date(0).toISOString();
  const plates = partial.plates || defaultPlates();
  const sheets = partial.sheets ?? 4;
  const paperKind = partial.paperKind || PAPER_BLEED;
  return {
    id: partial.id || `order-${String(seq).padStart(3, '0')}`,
    title: partial.title || '两色活动海报',
    stage: STAGE.DRAFT,
    plates,
    knifeMarks: [],
    registration: partial.registration || { dx: 0, dy: 0 },
    paperKind,
    proofs: Array.from({ length: sheets }, (_, i) => ({
      id: `sheet-${i + 1}`,
      paper: paperKind,
      used: false,
      usedAs: null,
    })),
    commissionMode: partial.commissionMode || COMMISSION.FAR_LEGIBILITY,
    operatorId: partial.operatorId || 'printmaker-a',
    trial: null,
    inking: null,
    finalPull: null,
    blindResult: null,
    settlement: null,
    evidenceSeal: null,
    handoffs: [],
    handoffFee: false,
    retouches: 0,
    audit: [],
    createdAt: now,
  };
}

export function markCarved(order) {
  if (order.stage !== STAGE.DRAFT) throw new Error('只有草稿阶段可确认刻版完成');
  order.stage = STAGE.PLATES_CARVED;
  return order;
}

function memoryStore() {
  const data = new Map();
  return {
    get(key) { return data.has(key) ? data.get(key) : null; },
    set(key, value) { data.set(key, JSON.parse(JSON.stringify(value))); },
    remove(key) { data.delete(key); },
  };
}

export function createRepository(storage) {
  const backend = storage || memoryStore();
  const read = (key, fallback) => {
    const raw = backend.get(key);
    if (raw === null || raw === undefined) return fallback;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  };
  return {
    listOrders() {
      return read(STORAGE_KEY, []);
    },
    saveOrder(order) {
      const all = read(STORAGE_KEY, []);
      const i = all.findIndex((o) => o.id === order.id);
      const clone = JSON.parse(JSON.stringify(order));
      if (i >= 0) all[i] = clone; else all.push(clone);
      backend.set(STORAGE_KEY, all);
      return clone;
    },
    getOrder(id) {
      return read(STORAGE_KEY, []).find((o) => o.id === id) || null;
    },
    listTemplates() {
      return read(TEMPLATE_KEY, []);
    },
    saveTemplate(tpl) {
      const all = read(TEMPLATE_KEY, []);
      const i = all.findIndex((t) => t.id === tpl.id);
      const clone = JSON.parse(JSON.stringify(tpl));
      if (i >= 0) all[i] = clone; else all.push(clone);
      backend.set(TEMPLATE_KEY, all);
      return clone;
    },
    getSession() {
      return read(SESSION_KEY, { operatorId: 'printmaker-a', tick: 0 });
    },
    saveSession(session) {
      backend.set(SESSION_KEY, session);
    },
    _raw: backend,
  };
}

export function seedTemplate(repo, nowIso) {
  const existing = repo.listTemplates();
  if (existing.length) return existing[0];
  const tpl = defaultConstraintTemplate(nowIso);
  return repo.saveTemplate(tpl);
}

// 浏览器 localStorage 适配
export function browserStorage() {
  if (typeof localStorage === 'undefined') return null;
  return {
    get: (k) => localStorage.getItem(k),
    set: (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)),
    remove: (k) => localStorage.removeItem(k),
  };
}
