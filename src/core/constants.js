// 木刻套色工坊：领域常量

export const GRID_W = 16;
export const GRID_H = 16;

export const LIGHT = 'light'; // 浅色版（套色）
export const KEY = 'key';     // 深色/主版（黑墨）

// 木刻语义：raised = 留版上墨，carved = 刻除不沾墨
export const RAISED = 'raised';
export const CARVED = 'carved';

// 纸张
export const PAPER_STABLE = 'stable'; // 常规纸：吸收可预期
export const PAPER_BLEED = 'bleed';   // 易洇纸：只能试印一张，深色保套准但漏检浅色吸收

// 黑边来源
export const BLACK_OVERPRINT = 'overprint'; // 上下两块叠印产生的黑边
export const BLACK_KEY_ONLY = 'key-only';   // 单版压痕产生的黑边

// 订件状态机
export const STAGE = Object.freeze({
  DRAFT: 'draft',
  PLATES_CARVED: 'plates_carved',
  TRIAL_PRINTED: 'trial_printed',
  REGISTERED: 'registered',
  INKED: 'inked',
  PULLED: 'pulled',
  BLIND_READ: 'blind_read',
  SETTLED: 'settled',
});

export const STAGE_ORDER = [
  STAGE.DRAFT,
  STAGE.PLATES_CARVED,
  STAGE.TRIAL_PRINTED,
  STAGE.REGISTERED,
  STAGE.INKED,
  STAGE.PULLED,
  STAGE.BLIND_READ,
  STAGE.SETTLED,
];

// 委托验收标准
export const COMMISSION = Object.freeze({
  FAR_LEGIBILITY: 'far_legibility', // 远看识字
  CUT_MARKS: 'cut_marks',           // 近看保留刻刀痕
});

// 油墨（RGB）
export const INK = Object.freeze({
  paper: [245, 240, 230],
  light: [210, 74, 48],   // 朱砂套色
  key: [18, 16, 15],      // 主版黑墨
});

// 洇纸使浅色油墨扩散、饱和度下降
export const BLEED_SPREAD = 0.4;
export const BLEED_DESAT = 0.35;

// 预览用掉的印样不可再用于盲读验收
export const PROOF_PREVIEW = 'preview';
export const PROOF_FRESH = 'fresh';

// 刀痕：与目标字形的刻除偏差容差（近距离对齐用）
export const CUT_ALIGN_TOLERANCE = 1;

// 远看识字：距离渲染的降采样块数
export const FAR_BLOCKS = 6;
export const LEGIBILITY_PASS = 0.72;

// 费用
export const FEE = Object.freeze({
  base: 80,
  inkPerPull: 12,
  stablePaper: 6,
  bleedPaper: 10,
  cutMarkBonus: 18,
  legibilityBonus: 22,
  misregPenaltyPerCell: 2,
  failedCommissionPenalty: 30,
  delayHandoffFee: 8,
  retouchFee: 9,
});

export const STORAGE_KEY = 'woodcut.inkOrders.v1';
export const TEMPLATE_KEY = 'woodcut.constraintTemplates.v1';
export const SESSION_KEY = 'woodcut.session.v1';
