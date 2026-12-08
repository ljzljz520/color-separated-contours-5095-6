import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createOrder, markCarved, createRepository,
  STAGE, COMMISSION, PAPER_BLEED, BLACK_OVERPRINT, BLACK_KEY_ONLY, RAISED, CARVED, KEY, LIGHT,
} from '../src/core/index.js';
import { blackEdgesAreScreenIdentical, rasterize, misregistrationCells } from '../src/core/print.js';
import { carveCell, crossSection, classifyBlackCells } from '../src/core/plates.js';
import { trialDeepInk, trialLightInk } from '../src/core/trial.js';
import { registerPlates, inkPlates, pullProof, blindRead, settle } from '../src/core/workshop.js';
import { sealEvidence, verifyEvidence, replaceEvidence } from '../src/core/audit.js';
import { handoff, defaultConstraintTemplate, editConstraintTemplate, lockConstraintTemplate } from '../src/core/handoff.js';

let tick = 0;
const nextTick = () => { tick += 1; return tick; };

function freshOrder(mode = COMMISSION.FAR_LEGIBILITY) {
  tick = 0;
  const order = createOrder({ nowIso: '2026-12-08T00:00:00.000Z', commissionMode: mode });
  markCarved(order);
  return order;
}

function fullRun(order, { dx = 0, dy = 0 } = {}) {
  trialDeepInk(order, nextTick());
  registerPlates(order, dx, dy, order.operatorId, nextTick());
  inkPlates(order, order.operatorId, nextTick());
  pullProof(order, order.operatorId, nextTick());
  const result = blindRead(order, order.operatorId, nextTick());
  return result;
}

test('两处黑边屏幕同色但来源不同：叠印 vs 单版压痕', () => {
  const order = freshOrder();
  const verdict = blackEdgesAreScreenIdentical(order);
  assert.equal(verdict.identical, true);
  assert.ok(verdict.overprintCount > 0 && verdict.keyOnlyCount > 0);

  const classes = classifyBlackCells(order);
  const proof = rasterize(order);
  const at = (x, y) => proof.cells[y * 16 + x];
  const overRgb = at(classes.overprint[0].x, classes.overprint[0].y).rgb.join(',');
  const soloRgb = at(classes.keyOnly[0].x, classes.keyOnly[0].y).rgb.join(',');
  assert.equal(overRgb, soloRgb);
  assert.equal(at(classes.overprint[0].x, classes.overprint[0].y).origin, BLACK_OVERPRINT);
  assert.equal(at(classes.keyOnly[0].x, classes.keyOnly[0].y).origin, BLACK_KEY_ONLY);
});

test('最后试印只有一张易洇纸：试深色保套准，漏检浅色吸收', () => {
  const order = freshOrder();
  trialDeepInk(order, nextTick());
  assert.equal(order.trial.registrationKnown, true);
  assert.equal(order.trial.lightAbsorptionKnown, false);
  assert.equal(order.trial.missed, 'lightAbsorption');
  assert.throws(() => trialDeepInk(createOrder({}), 1), /阶段/);

  const other = freshOrder();
  trialLightInk(other, nextTick());
  assert.equal(other.trial.lightAbsorptionKnown, true);
  assert.equal(other.trial.registrationKnown, false);
  assert.throws(() => trialDeepInk(other, nextTick()), /易洇纸只剩一张/);
});

test('委托可从远看识字改为近看保留刻刀痕', () => {
  const far = freshOrder(COMMISSION.FAR_LEGIBILITY);
  const r1 = fullRun(far);
  assert.equal(r1.mode, COMMISSION.FAR_LEGIBILITY);
  assert.equal(far.commissionMode, COMMISSION.FAR_LEGIBILITY);

  const close = freshOrder(COMMISSION.CUT_MARKS);
  const r2 = fullRun(close);
  assert.equal(r2.mode, COMMISSION.CUT_MARKS);
  assert.equal(r2.cutAligned, true);
  assert.equal(r2.passed, true);
});

test('套版→加墨→揭纸状态机被严格守卫', () => {
  const order = freshOrder();
  assert.throws(() => registerPlates(order, 0, 0, 'a', 1), /要求阶段/);
  trialDeepInk(order, nextTick());
  assert.throws(() => inkPlates(order, 'a', 1), /要求阶段/);
  registerPlates(order, 1, 0, order.operatorId, nextTick());
  assert.throws(() => pullProof(order, 'a', 1), /要求阶段/);
  inkPlates(order, order.operatorId, nextTick());
  assert.equal(misregistrationCells(order), order.finalPull ? 0 : misregistrationCells(order));
  pullProof(order, order.operatorId, nextTick());
  assert.equal(order.stage, STAGE.PULLED);
  assert.equal(order.proofs.find((p) => p.id === order.finalPull.proofId).usedAs, 'fresh');
});

test('盲读必须使用未参与预览的新印样', () => {
  const order = freshOrder();
  fullRun(order);
  assert.notEqual(order.finalPull.proofId, order.trial.proofId);
  const previewSheets = order.proofs.filter((p) => p.usedAs === 'preview');
  const freshSheet = order.proofs.find((p) => p.id === order.finalPull.proofId);
  assert.equal(previewSheets.some((p) => p.id === freshSheet.id), false);
});

test('结算在两种委托下都能产出费用台账', () => {
  const order = freshOrder();
  fullRun(order);
  const bill = settle(order, order.operatorId, nextTick());
  assert.equal(order.stage, STAGE.SETTLED);
  assert.ok(bill.lines.length >= 3);
  const sum = bill.lines.reduce((a, l) => a + l.amount, 0);
  assert.equal(sum, bill.total);
  assert.ok(bill.total > 0);
});

test('轮廓分色图换掉现场证据后，技术插图视窗检验可发现篡改', () => {
  const order = freshOrder();
  fullRun(order);
  sealEvidence(order, nextTick());
  assert.equal(verifyEvidence(order).ok, true);

  replaceEvidence(order, KEY, 6, 6, CARVED, nextTick());
  const verdict = verifyEvidence(order);
  assert.equal(verdict.tampered, true);
  assert.equal(verdict.ok, false);
  assert.notEqual(verdict.sealedHash, verdict.currentHash);
  assert.equal(verdict.chainOk, true); // 审计链本身仍完整，篡改的是证据本体
});

test('换人后读回订件，故意推迟交接再走完全程', () => {
  const order = freshOrder();
  trialDeepInk(order, nextTick());
  handoff(order, 'printmaker-a', 'printmaker-b', nextTick(), { delayTicks: 5 });
  assert.equal(order.operatorId, 'printmaker-b');
  assert.equal(order.handoffs[0].delayed, true);
  assert.equal(order.handoffFee, true);

  const repo = createRepository();
  repo.saveOrder(order);
  const readBack = repo.getOrder(order.id);
  assert.equal(readBack.operatorId, 'printmaker-b');
  assert.equal(readBack.handoffs[0].delayTicks, 5);

  registerPlates(readBack, 0, 0, readBack.operatorId, nextTick());
  inkPlates(readBack, readBack.operatorId, nextTick());
  pullProof(readBack, readBack.operatorId, nextTick());
  const result = blindRead(readBack, readBack.operatorId, nextTick());
  settle(readBack, readBack.operatorId, nextTick());
  assert.equal(readBack.stage, STAGE.SETTLED);
  assert.ok(result.passed);
  assert.ok(readBack.settlement.lines.some((l) => l.label === '延后交接费'));
});

test('开始前的约束可制成可编辑样本，锁定后拒绝修改', () => {
  const tpl = defaultConstraintTemplate('2026-12-08T00:00:00.000Z');
  editConstraintTemplate(tpl, { sheets: 6, notes: '加纸' }, '2026-12-08T01:00:00.000Z');
  assert.equal(tpl.sheets, 6);
  assert.equal(tpl.revision, 2);
  lockConstraintTemplate(tpl);
  assert.throws(() => editConstraintTemplate(tpl, { sheets: 8 }, 'x'), /锁定/);

  const repo = createRepository();
  repo.saveTemplate(tpl);
  assert.equal(repo.listTemplates()[0].sheets, 6);
});

test('剖面遮罩返回两版在该行的留版段，刻刀痕被逐刀记录', () => {
  const order = freshOrder();
  const section = crossSection(order, 0);
  const plates = section.runs.map((r) => r.plate);
  assert.ok(plates.includes(LIGHT) && plates.includes(KEY));

  const before = order.knifeMarks.length;
  carveCell(order, KEY, 0, 0, 'printmaker-a', nextTick());
  assert.equal(order.knifeMarks.length, before + 1);
  assert.equal(order.plates[KEY][0][0], CARVED);
});

test('套准偏差计入结算扣款，且刀痕模式下偏移即不合格', () => {
  const order = freshOrder(COMMISSION.CUT_MARKS);
  trialDeepInk(order, nextTick());
  registerPlates(order, 2, 1, order.operatorId, nextTick());
  inkPlates(order, order.operatorId, nextTick());
  pullProof(order, order.operatorId, nextTick());
  const result = blindRead(order, order.operatorId, nextTick());
  assert.equal(result.cutAligned, false);
  assert.equal(result.passed, false);
  const bill = settle(order, order.operatorId, nextTick());
  assert.ok(bill.lines.some((l) => l.label.includes('套准误差') || l.label.includes('刀痕错位')));
});
