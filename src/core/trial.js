// 最后一次试印：只剩一张易洇纸，深浅检查不可兼得
import { STAGE, PAPER_BLEED, PAPER_STABLE, PROOF_PREVIEW } from './constants.js';
import { rasterize } from './print.js';

// 试深色：可保套准（检查主版错位），但错过浅色吸收检查
export function trialDeepInk(order, tick) {
  assertTrialAllowed(order);
  rasterize(order, { paper: PAPER_BLEED });
  order.trial = {
    paper: PAPER_BLEED,
    choice: 'deep',
    checked: 'registration',
    missed: 'lightAbsorption',
    lightAbsorptionKnown: false,
    registrationKnown: true,
    misregistrationSnapshot: misregFromProof(order),
    proofId: consumeOneProof(order, PAPER_BLEED, tick),
  };
    order.stage = STAGE.TRIAL_PRINTED;
  return order;
}

// 试浅色：可检查易洇纸上的吸收与扩散，但放弃套准确认
export function trialLightInk(order, tick) {
  assertTrialAllowed(order);
  const proof = rasterize(order, { paper: PAPER_BLEED });
  order.trial = {
    paper: PAPER_BLEED,
    choice: 'light',
    checked: 'lightAbsorption',
    missed: 'registration',
    lightAbsorptionKnown: true,
    registrationKnown: false,
    bleedSpreadObserved: proof.spread,
    proofId: consumeOneProof(order, PAPER_BLEED, tick),
  };
  order.stage = STAGE.TRIAL_PRINTED;
  return order;
}

// 常规纸试印：两项都可查，但本题的约束是只剩易洇纸，保留此入口用于对照
export function trialStablePaper(order, tick) {
  assertTrialAllowed(order);
  order.trial = {
    paper: PAPER_STABLE,
    choice: 'stable',
    checked: 'both',
    missed: null,
    lightAbsorptionKnown: true,
    registrationKnown: true,
    misregistrationSnapshot: misregFromProof(order),
    proofId: consumeOneProof(order, PAPER_STABLE, tick),
  };
  order.stage = STAGE.TRIAL_PRINTED;
  return order;
}

function assertTrialAllowed(order) {
  if (order.paperKind === PAPER_BLEED) {
    const usedBleed = order.proofs
      .filter((p) => p.paper === PAPER_BLEED && p.usedAs === PROOF_PREVIEW).length;
    if (usedBleed >= 1) throw new Error('易洇纸只剩一张，已用于先前试印');
  }
  if (order.stage !== STAGE.PLATES_CARVED) {
    throw new Error(`当前阶段 ${order.stage} 不能试印`);
  }
}

function consumeOneProof(order, paperKind, tick) {
  const sheet = order.proofs.find((p) => !p.used && p.paper === paperKind)
    || order.proofs.find((p) => !p.used);
  if (!sheet) throw new Error('没有可用纸张');
  sheet.used = true;
  sheet.usedAs = PROOF_PREVIEW;
  sheet.tick = tick;
  return sheet.id;
}

function misregFromProof(order) {
  const { dx, dy } = order.registration;
  return { dx, dy };
}
