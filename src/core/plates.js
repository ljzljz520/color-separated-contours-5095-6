// 双版木刻版式：刻版、刀痕、剖面遮罩
import { GRID_W, GRID_H, RAISED, CARVED, LIGHT, KEY } from './constants.js';

export function makeGrid(fill) {
  return Array.from({ length: GRID_H }, () => Array(GRID_W).fill(fill));
}

function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
}

// 默认订件版式：
// - 浅色版整版留底，仅刻出中心留白与底部一条刻槽
// - 主版刻外框与中心字口；顶部黑边由两版叠印，底部黑边只由主版压出
export function defaultPlates() {
  const light = makeGrid(RAISED);
  const key = makeGrid(CARVED);

  // 浅色版：中心 6x6 刻除（留白圆窗），底行刻除（让底边只剩主版）
  for (let y = 5; y <= 10; y += 1) {
    for (let x = 5; x <= 10; x += 1) light[y][x] = CARVED;
  }
  for (let x = 0; x < GRID_W; x += 1) light[GRID_H - 1][x] = CARVED;

  // 主版：外框（含顶边与底边）
  for (let x = 0; x < GRID_W; x += 1) {
    key[0][x] = RAISED;
    key[GRID_H - 1][x] = RAISED;
  }
  for (let y = 0; y < GRID_H; y += 1) {
    key[y][0] = RAISED;
    key[y][GRID_W - 1] = RAISED;
  }

  // 主版：中心「工」字口
  const bar = (y, x0, x1) => {
    for (let x = x0; x <= x1; x += 1) key[y][x] = RAISED;
  };
  bar(6, 6, 9);
  bar(8, 7, 8);
  bar(10, 6, 9);

  return {
    [LIGHT]: light,
    [KEY]: key,
  };
}

export function targetGlyph(plates) {
  // 远看要识读的字形 = 主版留版单元（含框与字口）
  return plates[KEY].map((row) => row.map((cell) => cell === RAISED));
}

export function carveCell(order, plateName, x, y, operatorId, tick) {
  if (!inBounds(x, y)) throw new Error('刻点越界');
  const plate = order.plates[plateName];
  const before = plate[y][x];
  plate[y][x] = CARVED;
  order.knifeMarks.push({ x, y, plate: plateName, action: 'carve', from: before, operatorId, tick });
  return order;
}

export function recutCell(order, plateName, x, y, operatorId, tick) {
  if (!inBounds(x, y)) throw new Error('刻点越界');
  const plate = order.plates[plateName];
  const before = plate[y][x];
  plate[y][x] = RAISED;
  order.knifeMarks.push({ x, y, plate: plateName, action: 'recut', from: before, operatorId, tick });
  return order;
}

// 剖面遮罩：某一横截面上两版各自的留版段（供版画师对版用）
export function crossSection(order, row) {
  if (row < 0 || row >= GRID_H) throw new Error('剖面行越界');
  const runs = [];
  const pushRuns = (plateName) => {
    const grid = order.plates[plateName];
    let start = null;
    for (let x = 0; x <= GRID_W; x += 1) {
      const raised = x < GRID_W && grid[row][x] === RAISED;
      if (raised && start === null) start = x;
      if (!raised && start !== null) {
        runs.push({ plate: plateName, x0: start, x1: x - 1 });
        start = null;
      }
    }
  };
  pushRuns(LIGHT);
  pushRuns(KEY);
  return { row, runs };
}

// 找出两类黑边单元：叠印黑边 vs 单版压痕黑边
export function classifyBlackCells(order) {
  const overprint = [];
  const keyOnly = [];
  const { dx, dy } = order.registration;
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const kx = x - dx;
      const ky = y - dy;
      const keyRaised = inBounds(kx, ky) && order.plates[KEY][ky][kx] === RAISED;
      if (!keyRaised) continue;
      const lightRaised = order.plates[LIGHT][y][x] === RAISED;
      if (lightRaised) overprint.push({ x, y });
      else keyOnly.push({ x, y });
    }
  }
  return { overprint, keyOnly };
}
