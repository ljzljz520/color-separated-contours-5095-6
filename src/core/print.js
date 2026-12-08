// 上墨与揭印：软件光栅化、洇纸、黑边来源、套准误差
import {
  GRID_W, GRID_H, RAISED, LIGHT, KEY, INK,
  PAPER_BLEED, BLEED_SPREAD, BLEED_DESAT,
  BLACK_OVERPRINT, BLACK_KEY_ONLY,
} from './constants.js';
import { classifyBlackCells } from './plates.js';

const CELL_PX = 8;

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function rgbKey(rgb) {
  return rgb.join(',');
}

// 单张印样的逐格渲染结果（屏幕显示与盲读共用同一份数据）
export function rasterize(order, options = {}) {
  const paper = options.paper || order.paperKind;
  const { dx, dy } = order.registration;
  const cells = [];
  const bleed = paper === PAPER_BLEED;

  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const kx = x - dx;
      const ky = y - dy;
      const inKey = kx >= 0 && ky >= 0 && kx < GRID_W && ky < GRID_H;
      const lightRaised = order.plates[LIGHT][y][x] === RAISED;
      const keyRaised = inKey && order.plates[KEY][ky][kx] === RAISED;

      let rgb = INK.paper.slice();
      let origin = 'paper';

      if (lightRaised) {
        rgb = bleed
          ? mix(INK.paper, INK.light, 1 - BLEED_DESAT)
          : INK.light.slice();
        origin = 'light';
      }
      if (keyRaised) {
        if (lightRaised) {
          // 上下两块叠印：黑墨压住浅墨，屏幕上仍是同一个黑
          rgb = INK.key.slice();
          origin = BLACK_OVERPRINT;
        } else {
          rgb = INK.key.slice();
          origin = BLACK_KEY_ONLY;
        }
      }

      cells.push({ x, y, rgb, origin, lightRaised, keyRaised });
    }
  }

  return {
    cells,
    width: GRID_W,
    height: GRID_H,
    cellPx: CELL_PX,
    bleed,
    spread: bleed ? BLEED_SPREAD : 0,
  };
}

export function renderToCanvas(canvas, proof) {
  canvas.width = proof.width * proof.cellPx;
  canvas.height = proof.height * proof.cellPx;
  const ctx = canvas.getContext('2d');
  for (const c of proof.cells) {
    ctx.fillStyle = `rgb(${c.rgb.join(',')})`;
    ctx.fillRect(c.x * proof.cellPx, c.y * proof.cellPx, proof.cellPx, proof.cellPx);
  }
  return canvas;
}

// 翻版时两处黑在屏幕上无异：叠印黑边与单版压痕黑边 RGB 完全相同，仅来源不同
export function blackEdgesAreScreenIdentical(order) {
  const proof = rasterize(order);
  const classes = classifyBlackCells(order);
  const at = (x, y) => proof.cells[y * GRID_W + x];
  const over = classes.overprint.map((p) => at(p.x, p.y));
  const solo = classes.keyOnly.map((p) => at(p.x, p.y));
  if (over.length === 0 || solo.length === 0) {
    return { identical: false, reason: '缺少其中一类黑边', overprint: over, keyOnly: solo };
  }
  const keyRgb = rgbKey(over[0].rgb);
  const sameColor = [...over, ...solo].every((c) => rgbKey(c.rgb) === keyRgb);
  const distinctOrigin = over.every((c) => c.origin === BLACK_OVERPRINT)
    && solo.every((c) => c.origin === BLACK_KEY_ONLY);
  return {
    identical: sameColor && distinctOrigin,
    rgb: keyRgb,
    overprintCount: over.length,
    keyOnlyCount: solo.length,
  };
}

// 套准误差：主版偏移后落在纸面空白或浅版刻槽外的单元数
export function misregistrationCells(order) {
  const { dx, dy } = order.registration;
  if (dx === 0 && dy === 0) return 0;
  let n = 0;
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const kx = x - dx;
      const ky = y - dy;
      const inKey = kx >= 0 && ky >= 0 && kx < GRID_W && ky < GRID_H;
      const keyRaised = inKey && order.plates[KEY][ky][kx] === RAISED;
      if (!keyRaised) continue;
      // 主版单元未落在浅版留版区，说明两版错位（纯黑单版区除外）
      if (order.plates[LIGHT][y][x] !== RAISED && order.plates[KEY][y]?.[x] !== RAISED) n += 1;
    }
  }
  return n;
}
