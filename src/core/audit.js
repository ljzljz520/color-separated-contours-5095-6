// 审计链：现场证据快照、哈希链、篡改检测
import { KEY, LIGHT, RAISED } from './constants.js';

// FNV-1a 32 位，无依赖确定性哈希
export function fnv1a(input) {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// 轮廓分色图证据：两版留版轮廓 + 刀痕 + 最终印样的可序列化快照
export function snapshotEvidence(order) {
  const outline = (plateName) => order.plates[plateName].map((row, y) =>
    row.map((cell, x) => (cell === RAISED ? { x, y } : null)).filter(Boolean));
  return {
    orderId: order.id,
    plates: {
      [LIGHT]: outline(LIGHT),
      [KEY]: outline(KEY),
    },
    knifeMarks: order.knifeMarks.map((k) => ({ ...k })),
    registration: { ...order.registration },
    finalProofId: order.finalPull?.proofId ?? null,
    finalCells: order.finalPull?.cells?.map((c) => ({
      x: c.x, y: c.y, origin: c.origin, rgb: c.rgb.join(','),
    })) ?? null,
  };
}

export function hashEvidence(snapshot) {
  return fnv1a(JSON.stringify(snapshot));
}

// 追加审计事件并链接上一条哈希
export function appendAudit(order, event) {
  const prevHash = order.audit.length ? order.audit[order.audit.length - 1].hash : '0'.repeat(8);
  const entry = { ...event, prevHash };
  entry.hash = fnv1a(prevHash + JSON.stringify(event));
  order.audit.push(entry);
  return entry;
}

function expectedHash(entry) {
  const { hash, prevHash, ...event } = entry;
  return fnv1a(prevHash + JSON.stringify(event));
}

// 封版：揭纸后固化现场证据
export function sealEvidence(order, tick) {
  const snap = snapshotEvidence(order);
  order.evidenceSeal = {
    tick,
    snapshot: snap,
    hash: hashEvidence(snap),
  };
  appendAudit(order, { event: 'evidence_sealed', evidenceHash: order.evidenceSeal.hash, tick });
  return order.evidenceSeal;
}

// 从技术插图视窗检验：重新计算并与封版哈希比对
export function verifyEvidence(order) {
  if (!order.evidenceSeal) return { ok: false, reason: '尚无封版证据' };
  const current = snapshotEvidence(order);
  const currentHash = hashEvidence(current);
  const chainOk = order.audit.every((e, i) => {
    const prev = i === 0 ? '0'.repeat(8) : order.audit[i - 1].hash;
    return e.prevHash === prev && e.hash === expectedHash(e);
  });
  return {
    ok: currentHash === order.evidenceSeal.hash && chainOk,
    sealedHash: order.evidenceSeal.hash,
    currentHash,
    chainOk,
    tampered: currentHash !== order.evidenceSeal.hash,
  };
}

// 在轮廓分色图里替换现场证据（模拟有人事后换掉证据），不重算封版
export function replaceEvidence(order, plateName, x, y, value, tick) {
  order.plates[plateName][y][x] = value;
  order.retouches = (order.retouches || 0) + 1;
  appendAudit(order, {
    event: 'evidence_replaced',
    plate: plateName, x, y, value, tick,
  });
  return order;
}
