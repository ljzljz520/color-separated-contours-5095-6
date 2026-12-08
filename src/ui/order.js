import { repo, el, toast, stageLabel } from './store.js';
export { repo };
import {
  carveCell, recutCell, rasterize, renderToCanvas, blackEdgesAreScreenIdentical,
  trialDeepInk, trialLightInk, registerPlates, inkPlates, pullProof, blindRead, settle,
  sealEvidence, verifyEvidence, replaceEvidence, handoff,
  RAISED, CARVED, KEY, LIGHT, STAGE, COMMISSION, GRID_W, GRID_H,
} from '../core/index.js';

const params = new URLSearchParams(location.search);
export const currentOrderId = params.get('id');
const orderId = currentOrderId;
let order = repo.getOrder(orderId);
if (!order) {
  document.body.innerHTML = '<p style="padding:30px">订件不存在，请从技术插图视窗新建。</p>';
  throw new Error('order not found');
}

const tick = () => {
  const s = repo.getSession();
  s.tick += 1;
  repo.saveSession(s);
  return s.tick;
};
const refresh = () => {
  const latest = repo.getOrder(orderId);
  if (latest) order = latest;
  return order;
};
const save = () => { repo.saveOrder(order); refresh(); render(); };
const guard = (fn) => () => {
  try { fn(); } catch (err) { toast(err.message, false); }
};

document.getElementById('orderTitle').textContent = `${order.id} · ${order.title}`;

// ---------- 刻版编辑器 ----------
function renderEditor() {
  const editor = document.getElementById('editor');
  editor.innerHTML = '';
  const plateName = document.getElementById('plateSel').value;
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const cell = order.plates[plateName][y][x];
      const other = order.plates[plateName === KEY ? LIGHT : KEY][y][x];
      let cls = 'cell';
      if (plateName === KEY && cell === RAISED) cls += other === RAISED ? ' overprint' : ' key';
      if (plateName === LIGHT && cell === RAISED) cls += ' light';
      editor.appendChild(el('div', {
        class: cls,
        title: `(${x},${y}) ${cell}`,
        onclick: guard(() => {
          if (order.stage !== STAGE.DRAFT && order.stage !== STAGE.PLATES_CARVED) {
            throw new Error('当前阶段已锁定刻版');
          }
          const op = repo.getSession().operatorId;
          if (cell === RAISED) carveCell(order, plateName, x, y, op, tick());
          else recutCell(order, plateName, x, y, op, tick());
          save();
        }),
      }));
    }
  }
}
document.getElementById('plateSel').addEventListener('change', renderEditor);

// ---------- 印样渲染 ----------
function renderProof() {
  const proof = rasterize(order);
  renderToCanvas(document.getElementById('proofCanvas'), proof);
  const r = blackEdgesAreScreenIdentical(order);
  const info = document.getElementById('originInfo');
  info.innerHTML = r.identical
    ? `翻版：屏幕同色 rgb(${r.rgb})<br>叠印黑边 ${r.overprintCount} 格 · 单版压痕 ${r.keyOnlyCount} 格<br><span class="muted">点格可查来源（见标题提示）</span>`
    : '黑边不齐（检查版式）';
  // 远看距离渲染：用 6x6 块放大
  const far = document.getElementById('farCanvas');
  const fctx = far.getContext('2d');
  const blocks = 6;
  const bw = GRID_W / blocks;
  const bh = GRID_H / blocks;
  for (let by = 0; by < blocks; by += 1) {
    for (let bx = 0; bx < blocks; bx += 1) {
      let dark = 0;
      let n = 0;
      for (let y = Math.floor(by * bh); y < Math.floor((by + 1) * bh); y += 1) {
        for (let x = Math.floor(bx * bw); x < Math.floor((bx + 1) * bw); x += 1) {
          n += 1;
          if (proof.cells[y * GRID_W + x].keyRaised) dark += 1;
        }
      }
      fctx.fillStyle = dark / n >= 0.5 ? '#12100f' : '#f5f0e6';
      fctx.fillRect(bx * 8, by * 8, 8, 8);
    }
  }
}

// ---------- 状态与信息 ----------
function renderStatus() {
  document.getElementById('stageTag').textContent = stageLabel(order.stage);
  document.getElementById('operatorName').textContent = order.operatorId;
  document.querySelectorAll('input[name=commission]').forEach((radio) => {
    radio.checked = radio.value === order.commissionMode;
    radio.disabled = order.stage !== STAGE.DRAFT && order.stage !== STAGE.PLATES_CARVED;
  });
  document.getElementById('dx').value = order.registration.dx;
  document.getElementById('dy').value = order.registration.dy;

  const trial = document.getElementById('trialInfo');
  trial.innerHTML = order.trial
    ? `已用印样 <b>${order.trial.proofId}</b>：检查「${order.trial.checked}」，错过「${order.trial.missed || '无'}」，浅色吸收${order.trial.lightAbsorptionKnown ? '已知' : '<b class="deadline">未知</b>'}`
    : '尚未试印。';

  const used = order.proofs.filter((p) => p.used).length;
  document.getElementById('paperInfo').innerHTML =
    `纸张 ${used}/${order.proofs.length} 已用：` +
    order.proofs.map((p) => `${p.id}(${p.usedAs || '未用'})`).join('，');

  const blind = document.getElementById('blindInfo');
  if (order.blindResult) {
    const b = order.blindResult;
    blind.innerHTML = `模式：${b.mode === COMMISSION.FAR_LEGIBILITY ? '远看识字' : '近看刀痕'}<br>`
      + `可识读度 ${(b.legibility * 100).toFixed(0)}% · 刀痕偏差 ${b.cutDeviations}/${b.cutChecked}<br>`
      + (b.passed ? '<span class="tag ok">盲读通过</span>' : '<span class="tag err">盲读未通过</span>');
  } else blind.textContent = order.stage === STAGE.PULLED ? '可以盲读了。' : '揭纸后才能盲读。';

  const bill = document.getElementById('billBox');
  bill.innerHTML = '';
  if (order.settlement) {
    bill.appendChild(el('table', { style: 'margin-top:8px' }, [
      el('thead', {}, el('tr', {}, [el('th', { text: '项目' }), el('th', { text: '金额' })])),
      el('tbody', {}, order.settlement.lines.map((l) => el('tr', {}, [
        el('td', { text: l.label }),
        el('td', { text: String(l.amount), style: l.amount < 0 ? 'color:#b3352b' : '' }),
      ]))),
      el('tfoot', {}, el('tr', {}, [el('th', { text: '合计' }), el('th', { text: String(order.settlement.total) })])),
    ]));
  }

  const ev = document.getElementById('evidenceInfo');
  if (order.evidenceSeal) {
    const v = verifyEvidence(order);
    ev.innerHTML = `封版哈希 ${v.sealedHash} → 当前 ${v.currentHash}<br>`
      + (v.ok ? '<span class="tag ok">证据完好</span>' : '<span class="tag err">证据已被偷换</span>')
      + ` · 审计链${v.chainOk ? '完整' : '断裂'}`;
  } else ev.textContent = '揭纸封版后可固化证据。';

  document.getElementById('handoffInfo').innerHTML = order.handoffs.length
    ? order.handoffs.map((h) => `${h.from} → ${h.to}，推迟 ${h.delayTicks} tick（${h.delayed ? '已计延后交接费' : '无延迟'}）`).join('<br>')
    : '尚未交接。';

  document.getElementById('auditLog').innerHTML = order.audit
    .map((e) => `<div><span class="muted">#${e.prevHash}</span> ${e.event} ${JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => !['event', 'prevHash', 'hash'].includes(k))))}</div>`)
    .join('');
}

function render() {
  refresh();
  renderEditor();
  renderProof();
  renderStatus();
}

// ---------- 委托切换 ----------
document.querySelectorAll('input[name=commission]').forEach((radio) => {
  radio.addEventListener('change', () => {
    if (radio.checked) {
      order.commissionMode = radio.value;
      save();
      toast(`委托已改为${radio.value === COMMISSION.FAR_LEGIBILITY ? '远看识字' : '近看保留刻刀痕'}`);
    }
  });
});

// ---------- 试印 ----------
document.getElementById('trialDeep').addEventListener('click', guard(() => {
  trialDeepInk(order, tick()); save(); toast('试深色：套准可保，浅色吸收未知');
}));
document.getElementById('trialLight').addEventListener('click', guard(() => {
  trialLightInk(order, tick()); save(); toast('试浅色：吸收已查，套准未确认');
}));

// ---------- 套版/加墨/揭纸 ----------
document.getElementById('btnRegister').addEventListener('click', guard(() => {
  const dx = Number(document.getElementById('dx').value);
  const dy = Number(document.getElementById('dy').value);
  registerPlates(order, dx, dy, order.operatorId, tick());
  save(); toast('套版完成');
}));
document.getElementById('btnInk').addEventListener('click', guard(() => {
  inkPlates(order, order.operatorId, tick()); save(); toast('双版已加墨');
}));
document.getElementById('btnPull').addEventListener('click', guard(() => {
  pullProof(order, order.operatorId, tick());
  sealEvidence(order, tick());
  save(); toast(`已揭纸（新印样 ${order.finalPull.proofId}）并封版`);
}));

// ---------- 盲读 ----------
document.getElementById('btnBlind').addEventListener('click', guard(() => {
  const result = blindRead(order, order.operatorId, tick());
  save();
  toast(result.passed ? '盲读通过' : '盲读未通过', result.passed);
}));

// ---------- 结算 ----------
document.getElementById('btnSettle').addEventListener('click', guard(() => {
  settle(order, order.operatorId, tick()); save(); toast('订件已结算');
}));

// ---------- 证据 ----------
document.getElementById('btnSeal').addEventListener('click', guard(() => {
  if (order.stage === STAGE.DRAFT || order.stage === STAGE.PLATES_CARVED) throw new Error('揭纸后才能封版');
  sealEvidence(order, tick()); save(); toast('证据已封版');
}));
document.getElementById('btnTamper').addEventListener('click', guard(() => {
  replaceEvidence(order, KEY, 6, 6, CARVED, tick());
  save(); toast('已在轮廓分色图里偷换证据，回技术插图视窗检验', false);
}));
document.getElementById('btnVerify').addEventListener('click', guard(() => {
  if (!order.evidenceSeal) throw new Error('尚未封版');
  const v = verifyEvidence(order);
  save();
  toast(v.ok ? '检验通过：证据完好' : `检验失败：检测到篡改（${v.sealedHash} ≠ ${v.currentHash}）`, v.ok);
}));

// ---------- 交接 ----------
document.getElementById('btnHandoff').addEventListener('click', guard(() => {
  const to = document.getElementById('handoffTo').value;
  const delayTicks = Number(document.getElementById('delayTicks').value);
  handoff(order, order.operatorId, to, tick(), { delayTicks });
  const s = repo.getSession();
  s.operatorId = to;
  repo.saveSession(s);
  save();
  toast(`已推迟 ${delayTicks} tick 交接给 ${to}，请以新身份走完全程`);
}));

render();
