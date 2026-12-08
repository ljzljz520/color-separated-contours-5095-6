// 亲自操作的工作台：套版 → 加墨 → 揭纸 → 新印样盲读 → 结算
import {
  STAGE, COMMISSION, PROOF_FRESH, GRID_W, GRID_H, RAISED, KEY,
  FAR_BLOCKS, LEGIBILITY_PASS, CUT_ALIGN_TOLERANCE, FEE,
} from './constants.js';
import { rasterize, misregistrationCells } from './print.js';
import { targetGlyph } from './plates.js';
import { appendAudit } from './audit.js';

function requireStage(order, expected, verb) {
  if (order.stage !== expected) {
    throw new Error(`「${verb}」要求阶段 ${expected}，当前为 ${order.stage}`);
  }
}

// 套版：主版相对浅版微调（亲手对版）
export function registerPlates(order, dx, dy, operatorId, tick) {
  requireStage(order, STAGE.TRIAL_PRINTED, '套版');
  if (!Number.isInteger(dx) || !Number.isInteger(dy)) throw new Error('套准量必须为整数格');
  order.registration = { dx, dy };
  appendAudit(order, { event: 'register', dx, dy, operatorId, tick });
  order.stage = STAGE.REGISTERED;
  return order;
}

// 加墨：两版分别上墨
export function inkPlates(order, operatorId, tick) {
  requireStage(order, STAGE.REGISTERED, '加墨');
  order.inking = {
    light: 'inked',
    key: 'inked',
    operatorId,
    tick,
  };
  appendAudit(order, { event: 'ink', operatorId, tick });
  order.stage = STAGE.INKED;
  return order;
}

// 揭纸：压印后揭开，必须使用一张从未参与预览的印样
export function pullProof(order, operatorId, tick) {
  requireStage(order, STAGE.INKED, '揭纸');
  const sheet = order.proofs.find((p) => !p.used && p.paper === order.paperKind)
    || order.proofs.find((p) => !p.used);
  if (!sheet) throw new Error('没有未使用的纸张可揭印');
  sheet.used = true;
  sheet.usedAs = PROOF_FRESH;
  sheet.tick = tick;

  const proof = rasterize(order);
  order.finalPull = {
    proofId: sheet.id,
    paper: sheet.paper,
    cells: proof.cells,
    misregCells: misregistrationCells(order),
    operatorId,
    tick,
  };
  appendAudit(order, { event: 'pull', proofId: sheet.id, operatorId, tick });
  order.stage = STAGE.PULLED;
  return order;
}

// 距离渲染：把印样降采样为远看块，计算与目标字形的可识读度
function distanceRaster(order) {
  const target = targetGlyph(order.plates);
  const proof = rasterize(order);
  const darkAt = (x, y) => proof.cells[y * GRID_W + x].keyRaised;
  const bw = GRID_W / FAR_BLOCKS;
  const bh = GRID_H / FAR_BLOCKS;
  let matched = 0;
  const blocks = [];
  for (let by = 0; by < FAR_BLOCKS; by += 1) {
    for (let bx = 0; bx < FAR_BLOCKS; bx += 1) {
      let dark = 0;
      let glyph = 0;
      let total = 0;
      for (let y = Math.floor(by * bh); y < Math.floor((by + 1) * bh); y += 1) {
        for (let x = Math.floor(bx * bw); x < Math.floor((bx + 1) * bw); x += 1) {
          total += 1;
          if (darkAt(x, y)) dark += 1;
          if (target[y][x]) glyph += 1;
        }
      }
      const printedDark = dark / total >= 0.5;
      const targetDark = glyph / total >= 0.5;
      if (printedDark === targetDark) matched += 1;
      blocks.push({ printedDark, targetDark });
    }
  }
  return { legibility: matched / (FAR_BLOCKS * FAR_BLOCKS), blocks };
}

// 近看：最终印样上主版黑格与实际刀痕的对齐偏差
function cutMarkAlignment(order) {
  const proof = rasterize(order);
  let deviations = 0;
  let checked = 0;
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      if (order.plates[KEY][y][x] !== RAISED) continue;
      checked += 1;
      const { dx, dy } = order.registration;
      const px = x + dx;
      const py = y + dy;
      const cell = proof.cells[py * GRID_W + px];
      if (!cell || !cell.keyRaised) {
        deviations += 1;
      } else if (Math.abs(dx) > CUT_ALIGN_TOLERANCE || Math.abs(dy) > CUT_ALIGN_TOLERANCE) {
        deviations += 1;
      }
    }
  }
  return { deviations, checked, aligned: deviations === 0 };
}

// 盲读：从目标距离（不看版式、只看新印样）验收
export function blindRead(order, operatorId, tick) {
  requireStage(order, STAGE.PULLED, '盲读');
  if (order.finalPull.proofId === order.trial?.proofId) {
    throw new Error('盲读必须使用未参与预览的印样');
  }
  const previewIds = new Set(order.proofs.filter((p) => p.usedAs === 'preview').map((p) => p.id));
  if (previewIds.has(order.finalPull.proofId)) {
    throw new Error('该印样已用于预览，不能盲读');
  }

  const far = distanceRaster(order);
  const cut = cutMarkAlignment(order);
  const mode = order.commissionMode;

  let passed = false;
  if (mode === COMMISSION.FAR_LEGIBILITY) {
    passed = far.legibility >= LEGIBILITY_PASS;
  } else {
    passed = cut.aligned;
  }

  const result = {
    mode,
    operatorId,
    tick,
    proofId: order.finalPull.proofId,
    legibility: far.legibility,
    legibilityPass: far.legibility >= LEGIBILITY_PASS,
    cutDeviations: cut.deviations,
    cutChecked: cut.checked,
    cutAligned: cut.aligned,
    passed,
  };
  order.blindResult = result;
  appendAudit(order, { event: 'blind_read', passed, operatorId, tick });
  order.stage = STAGE.BLIND_READ;
  return result;
}

// 结算：实际操作的费用与扣款
export function settle(order, operatorId, tick) {
  requireStage(order, STAGE.BLIND_READ, '结算');
  const lines = [];
  let total = 0;
  const add = (label, amount) => {
    lines.push({ label, amount });
    total += amount;
  };

  add('基础工费', FEE.base);
  add('加墨（双版）', FEE.inkPerPull);
  add(order.paperKind === 'bleed' ? '易洇纸' : '常规纸',
    order.paperKind === 'bleed' ? FEE.bleedPaper : FEE.stablePaper);

  const misreg = order.finalPull.misregCells;
  if (misreg > 0) add(`套准误差扣款（${misreg} 格）`, -misreg * FEE.misregPenaltyPerCell);

  if (order.blindResult.mode === COMMISSION.FAR_LEGIBILITY) {
    if (order.blindResult.legibilityPass) add('远看识字达标奖金', FEE.legibilityBonus);
    else add('远看识字未达标扣款', -FEE.failedCommissionPenalty);
  } else {
    if (order.blindResult.cutAligned) add('刀痕保留奖金', FEE.cutMarkBonus);
    else add('刀痕错位扣款', -FEE.failedCommissionPenalty);
  }
  if (order.handoffFee) add('延后交接费', FEE.delayHandoffFee);
  if (order.retouches > 0) add(`轮廓返修（${order.retouches} 次）`, order.retouches * FEE.retouchFee);

  order.settlement = {
    lines,
    total,
    passed: order.blindResult.passed,
    operatorId,
    tick,
  };
  appendAudit(order, { event: 'settle', total, operatorId, tick });
  order.stage = STAGE.SETTLED;
  return order.settlement;
}
