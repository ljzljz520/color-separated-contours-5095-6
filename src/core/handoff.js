// 换人交接：故意推迟交接，再由新版画师走完全程
import { STAGE } from './constants.js';
import { appendAudit } from './audit.js';

export function handoff(order, fromOperator, toOperator, tick, { delayTicks = 0 } = {}) {
  if (!toOperator) throw new Error('必须指定接手的版画师');
  if (fromOperator === toOperator) throw new Error('交接双方不能是同一人');
  if (order.stage === STAGE.SETTLED) throw new Error('订件已结算，不能再交接');

  const delayed = delayTicks > 0;
  order.handoffs = order.handoffs || [];
  order.handoffs.push({
    from: fromOperator,
    to: toOperator,
    requestedTick: tick,
    delayTicks,
    effectiveTick: tick + delayTicks,
    delayed,
  });
  if (delayed) order.handoffFee = true;
  order.operatorId = toOperator;
  appendAudit(order, {
    event: 'handoff',
    from: fromOperator,
    to: toOperator,
    delayed,
    delayTicks,
    tick: tick + delayTicks,
  });
  return order;
}

// 开始前留下的约束，制成可编辑样本
export function defaultConstraintTemplate(nowIso) {
  return {
    id: `tpl-${nowIso}`,
    title: '木刻套色分油墨订件 · 约束样本',
    paperKind: 'bleed',
    sheets: 4,
    registration: { dx: 0, dy: 0 },
    commissionMode: 'far_legibility',
    notes: '易洇纸仅余一张；试深色保套准即放弃浅色吸收检查',
    editable: true,
    revision: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function editConstraintTemplate(tpl, patch, nowIso) {
  if (!tpl.editable) throw new Error('该样本已锁定，不可编辑');
  const allowed = ['title', 'paperKind', 'sheets', 'registration', 'commissionMode', 'notes'];
  for (const key of allowed) {
    if (key in patch) tpl[key] = patch[key];
  }
  tpl.revision += 1;
  tpl.updatedAt = nowIso;
  return tpl;
}

export function lockConstraintTemplate(tpl) {
  tpl.editable = false;
  return tpl;
}
