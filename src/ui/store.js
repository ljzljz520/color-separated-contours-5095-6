// 浏览器端共享：仓储、会话、小工具
import { createRepository, browserStorage } from '../core/order.js';

export const repo = createRepository(browserStorage());

export function state() {
  const session = repo.getSession();
  session.tick = (session.tick || 0) + 1;
  repo.saveSession(session);
  return session;
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== null && v !== undefined) node.setAttribute(k, v);
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function toast(message, ok = true) {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = message;
  box.className = ok ? 'toast show ok' : 'toast show err';
  setTimeout(() => box.classList.remove('show'), 2600);
}

export function stageLabel(stage) {
  return {
    draft: '草稿',
    plates_carved: '刻版完成',
    trial_printed: '已试印',
    registered: '已套版',
    inked: '已加墨',
    pulled: '已揭纸',
    blind_read: '已盲读',
    settled: '已结算',
  }[stage] || stage;
}

export function originLabel(origin) {
  return {
    paper: '纸面',
    light: '浅版单色',
    overprint: '双版叠印黑边',
    'key-only': '单版压痕黑边',
  }[origin] || origin;
}
