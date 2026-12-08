import { repo, el, toast, stageLabel } from './store.js';
export { repo };
import {
  createOrder, markCarved, seedTemplate,
  crossSection, rasterize, renderToCanvas, blackEdgesAreScreenIdentical,
  verifyEvidence, editConstraintTemplate, lockConstraintTemplate,
  GRID_W,
} from '../core/index.js';

const session = repo.getSession();
const operatorSel = document.getElementById('operator');
['printmaker-a', 'printmaker-b'].forEach((id) => {
  operatorSel.appendChild(el('option', { value: id, text: id }));
});
operatorSel.value = session.operatorId;
operatorSel.addEventListener('change', () => {
  const s = repo.getSession();
  s.operatorId = operatorSel.value;
  repo.saveSession(s);
  render();
});

let selectedId = null;
let animating = true;
let animTimer = null;

function currentOrder() {
  return selectedId ? repo.getOrder(selectedId) : null;
}

function drawSection(order) {
  const svg = document.getElementById('sectionSvg');
  svg.innerHTML = '';
  if (!order) return;
  const row = Math.min(GRID_W - 1, Math.max(0, Number(document.getElementById('sectionRow').value) || 0));
  const section = crossSection(order, row);
  const W = svg.clientWidth || 600;
  const cellW = W / GRID_W;
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  };
  svg.appendChild(mk('rect', { x: 0, y: 0, width: W, height: 170, fill: '#fff' }));
  // 纸面基线
  svg.appendChild(mk('line', { x1: 0, y1: 120, x2: W, y2: 120, stroke: '#888', 'stroke-dasharray': '4 3' }));
  section.runs.forEach((r) => {
    const isKey = r.plate === 'key';
    svg.appendChild(mk('rect', {
      x: r.x0 * cellW + 1,
      y: isKey ? 30 : 75,
      width: (r.x1 - r.x0 + 1) * cellW - 2,
      height: isKey ? 42 : 40,
      fill: isKey ? '#12100f' : '#d24a30',
      opacity: 0.92,
    }));
  });
  const label = mk('text', { x: 6, y: 160, 'font-size': 12, fill: '#5a5148' });
  label.textContent = `第 ${row} 行剖面：浅色版 ${section.runs.filter(r => r.plate === 'light').length} 段，主版 ${section.runs.filter(r => r.plate === 'key').length} 段`;
  svg.appendChild(label);
}

function drawPreview(order) {
  const canvas = document.getElementById('previewCanvas');
  const verdict = document.getElementById('blackVerdict');
  if (!order) {
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    verdict.textContent = '尚无订件';
    return;
  }
  const proof = rasterize(order);
  renderToCanvas(canvas, proof);
  if (animating) canvas.classList.add('pulse'); else canvas.classList.remove('pulse');
  const r = blackEdgesAreScreenIdentical(order);
  verdict.innerHTML = r.identical
    ? `翻版校验：<b>两处黑边屏幕 RGB 同为 rgb(${r.rgb})</b>，但来源分别是 ${r.overprintCount} 格叠印、${r.keyOnlyCount} 格单版压痕。`
    : `翻版校验失败：${r.reason || '黑边不齐全'}`;
}

function renderOrders() {
  const tbody = document.getElementById('orderRows');
  tbody.innerHTML = '';
  const orders = repo.listOrders();
  if (!orders.length) {
    tbody.appendChild(el('tr', {}, el('td', { colspan: 5, class: 'muted', text: '还没有订件' })));
    return;
  }
  orders.forEach((o) => {
    const ev = o.evidenceSeal ? verifyEvidence(o) : null;
    const tr = el('tr', {
      style: selectedId === o.id ? 'background:#efe7d6' : '',
      onclick: () => { selectedId = o.id; render(); },
    }, [
      el('td', { text: `${o.id} · ${o.title}` }),
      el('td', { text: stageLabel(o.stage) }),
      el('td', { text: o.operatorId }),
      el('td', { text: o.commissionMode === 'far_legibility' ? '远看识字' : '近看刀痕' }),
      el('td', {}, ev
        ? el('span', { class: ev.ok ? 'tag ok' : 'tag err', text: ev.ok ? '证据完好' : '证据被换' })
        : el('span', { class: 'muted', text: '未封版' })),
    ]);
    tbody.appendChild(tr);
  });
}

function renderEvidence() {
  const box = document.getElementById('evidenceBox');
  box.innerHTML = '';
  const order = currentOrder();
  if (!order) {
    box.textContent = '选中订件后检验轮廓分色图是否被偷换。';
    box.className = 'muted';
    return;
  }
  if (!order.evidenceSeal) {
    box.textContent = '该订件尚未封版（揭纸后才可封版）。';
    box.className = 'muted';
    return;
  }
  const v = verifyEvidence(order);
  box.className = '';
  box.appendChild(el('div', { class: 'kv' }, [
    el('b', { text: '封版哈希' }), el('span', { text: v.sealedHash }),
    el('b', { text: '当前哈希' }), el('span', { text: v.currentHash }),
    el('b', { text: '审计链' }), el('span', { text: v.chainOk ? '完整' : '断裂' }),
    el('b', { text: '结论' }), el('span', { class: v.ok ? 'tag ok' : 'tag err', text: v.ok ? '现场证据未被替换' : '检测到证据篡改' }),
  ]));
}

function renderTemplate() {
  const box = document.getElementById('templateBox');
  box.innerHTML = '';
  const tpl = repo.listTemplates()[0] || seedTemplate(repo, new Date().toISOString());
  const kv = el('div', { class: 'kv' }, [
    el('b', { text: '样本编号' }), el('span', { text: tpl.id }),
    el('b', { text: '纸张' }), el('span', { text: tpl.paperKind === 'bleed' ? '易洇纸' : '常规纸' }),
    el('b', { text: '张数' }), el('span', { text: String(tpl.sheets) }),
    el('b', { text: '委托' }), el('span', { text: tpl.commissionMode === 'far_legibility' ? '远看识字' : '近看刀痕' }),
    el('b', { text: '版本' }), el('span', { text: `rev ${tpl.revision}` }),
  ]);
  box.appendChild(kv);

  if (tpl.editable) {
    const notes = el('textarea', { rows: 2, style: 'width:100%;margin-top:8px' });
    notes.value = tpl.notes;
    const mode = el('select', {}, [
      el('option', { value: 'far_legibility', text: '远看识字' }),
      el('option', { value: 'cut_marks', text: '近看保留刻刀痕' }),
    ]);
    mode.value = tpl.commissionMode;
    const sheets = el('input', { type: 'number', min: '1', max: '12', value: tpl.sheets, style: 'width:80px' });
    box.appendChild(el('div', { class: 'row' }, [el('span', { text: '委托' }), mode, el('span', { text: '张数' }), sheets]));
    box.appendChild(notes);
    box.appendChild(el('div', { class: 'row' }, [
      el('button', {
        text: '保存修改',
        onclick: () => {
          editConstraintTemplate(tpl, {
            commissionMode: mode.value,
            sheets: Number(sheets.value),
            notes: notes.value,
          }, new Date().toISOString());
          repo.saveTemplate(tpl);
          toast('约束样本已更新（revision +1）');
          renderTemplate();
        },
      }),
      el('button', {
        class: 'secondary', text: '锁定样本',
        onclick: () => { lockConstraintTemplate(tpl); repo.saveTemplate(tpl); toast('样本已锁定'); renderTemplate(); },
      }),
    ]));
  } else {
    box.appendChild(el('p', {}, el('span', { class: 'tag err', text: '样本已锁定，不可再编辑' })));
  }
}

function render() {
  renderOrders();
  drawSection(currentOrder());
  drawPreview(currentOrder());
  renderEvidence();
}

document.getElementById('drawSection').addEventListener('click', () => drawSection(currentOrder()));
document.getElementById('togglePoster').addEventListener('click', () => {
  animating = !animating;
  drawPreview(currentOrder());
});

document.getElementById('newOrder').addEventListener('click', () => {
  const tpl = repo.listTemplates()[0] || seedTemplate(repo, new Date().toISOString());
  const order = createOrder({
    nowIso: new Date().toISOString(),
    paperKind: tpl.paperKind,
    sheets: tpl.sheets,
    commissionMode: tpl.commissionMode,
    operatorId: repo.getSession().operatorId,
  });
  markCarved(order);
  repo.saveOrder(order);
  selectedId = order.id;
  render();
  window.open(`order.html?id=${encodeURIComponent(order.id)}`, `ink-${order.id}`, 'width=1080,height=820');
  toast(`已另开分油墨订件窗口：${order.id}`);
});

document.getElementById('openSelected').addEventListener('click', () => {
  const order = currentOrder();
  if (!order) return toast('请先选中一个订件', false);
  window.open(`order.html?id=${encodeURIComponent(order.id)}`, `ink-${order.id}`, 'width=1080,height=820');
});

// 订件窗口保存后，切回视窗即可看到最新状态
window.addEventListener('focus', render);
setInterval(render, 1500);

renderTemplate();
render();
