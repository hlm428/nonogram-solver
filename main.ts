// Nonogram solver: exact line DP to a fixed point, then depth-first search that
// branches on the placements of the most constrained line. All decisions are made
// from a work budget (line solves spent), never from the wall clock, so two runs
// on the same set write byte-identical outputs.
//
// Usage: node main.ts   (reads /input/<id>/puzzle.txt, writes /output/<id>/solution.txt)
//   MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR override the directories (local runs).
//   node main.ts --selftest   verifies the line solver against brute force.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// ---------------------------------------------------------------- puzzle input

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].trim().split(/\s+/).map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  return {
    width,
    height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}

// ---------------------------------------------------------------- line solver
//
// solveLine(line, clue, out): every placement of the blocks consistent with the
// known cells is weighed; out[i] is FILLED when every placement fills i, EMPTY
// when every placement leaves i empty, UNKNOWN when both are possible. Returns
// false when no placement fits (a contradiction).
//
// Forward table fwd[j][i]: the first j blocks fit inside cells [0, i).
// Backward table bwd[j][i]: blocks j..k-1 fit inside cells [i, L).
// A cell can be empty when some split (j blocks before it, the rest after it)
// works; it can be filled when some block placed over it works.

function solveLine(line, clue, out, scratch) {
  const L = line.length;
  const k = clue.length;
  const { fwd, bwd, emptyBefore, filledBefore } = scratch;
  const W1 = L + 1;
  const W2 = L + 1;
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  emptyBefore[0] = 0;
  filledBefore[0] = 0;
  const noEmpty = (a, b) => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a, b) => filledBefore[b] - filledBefore[a] === 0;

  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W1;
    const prev = (j - 1) * W1;
    fwd[base + 0] = 0;
    for (let i = 1; i <= L; i++) {
      let ok = 0;
      // cell i-1 stays empty: first j blocks fit in [0, i-1)
      if (line[i - 1] !== FILLED && fwd[base + i - 1]) ok = 1;
      // block j-1 ends exactly at i, occupying [i-len, i)
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) {
          if (fwd[s]) ok = 1;
        } else if (s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1]) {
          ok = 1;
        }
      }
      fwd[base + i] = ok;
    }
  }
  if (!fwd[k * W1 + L]) return false;

  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W2;
    const next = (j + 1) * W2;
    bwd[base + L] = 0;
    for (let i = L - 1; i >= 0; i--) {
      let ok = 0;
      // cell i stays empty: blocks j.. fit in [i+1, L)
      if (line[i] !== FILLED && bwd[base + i + 1]) ok = 1;
      // block j starts exactly at i, occupying [i, i+len)
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) {
          if (bwd[k * W2 + e]) ok = 1;
        } else if (e < L && line[e] !== FILLED && bwd[next + e + 1]) {
          ok = 1;
        }
      }
      bwd[base + i] = ok;
    }
  }

  // canEmpty[c]: some j with first j blocks before c and the rest after c.
  // canFill[c]: some block j placed over c with both sides fitting.
  for (let c = 0; c < L; c++) {
    let canEmpty = 0;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] && bwd[j * W2 + c + 1]) {
        canEmpty = 1;
        break;
      }
    }
    let canFill = 0;
    for (let j = 0; j < k && !canFill; j++) {
      const len = clue[j];
      const sMin = Math.max(0, c - len + 1);
      const sMax = Math.min(c, L - len);
      for (let s = sMin; s <= sMax; s++) {
        const e = s + len;
        if (!noEmpty(s, e)) continue;
        const left =
          j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
        if (!left) continue;
        const right =
          j === k - 1
            ? bwd[k * W2 + e] === 1
            : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
        if (!right) continue;
        canFill = 1;
        break;
      }
    }
    if (line[c] === FILLED && !canFill) return false;
    if (line[c] === EMPTY && !canEmpty) return false;
    if (!canFill && !canEmpty) return false;
    out[c] = line[c] !== UNKNOWN ? line[c] : canFill && canEmpty ? UNKNOWN : canFill ? FILLED : EMPTY;
  }
  return true;
}

function makeScratch(maxLen, maxBlocks) {
  return {
    fwd: new Uint8Array((maxBlocks + 1) * (maxLen + 1)),
    bwd: new Uint8Array((maxBlocks + 1) * (maxLen + 1)),
    emptyBefore: new Int32Array(maxLen + 1),
    filledBefore: new Int32Array(maxLen + 1),
  };
}

// ------------------------------------------------------- fixed-point propagation

// Propagates line solving to a fixed point, changing grid in place. dirtyR/dirtyC
// name the lines to (re)solve first; every line changed by a solve marks its
// crossing lines dirty. Passing a single dirty line makes a trial cheap: only
// the lines the change touches are re-solved. Returns 'solved' | 'stuck' |
// 'contradiction'. work counts the line solves spent (shared budget object).
// Whether a fully known line's cells match its clue (one scan, no allocation).
function lineMatches(cells, len, clue) {
  let bi = 0;
  let run = 0;
  for (let i = 0; i < len; i++) {
    if (cells[i] === FILLED) run++;
    else if (run > 0) {
      if (bi >= clue.length || clue[bi] !== run) return false;
      bi++;
      run = 0;
    }
  }
  if (run > 0) {
    if (bi >= clue.length || clue[bi] !== run) return false;
    bi++;
  }
  return bi === clue.length;
}

function propagate(pz, grid, scratch, budget, initRows = null, initCols = null) {
  const { width: W, height: H, rows, cols } = pz;
  const rowDirty = new Uint8Array(H);
  const colDirty = new Uint8Array(W);
  if (initRows === null && initCols === null) {
    rowDirty.fill(1);
    colDirty.fill(1);
  } else {
    if (initRows) rowDirty.set(initRows);
    if (initCols) colDirty.set(initCols);
  }
  const rowBuf = new Int8Array(W);
  const rowOut = new Int8Array(W);
  const colBuf = new Int8Array(H);
  const colOut = new Int8Array(H);
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) {
        // Fully known and dirty: verify the clue directly, so a placement
        // that breaks a line is caught here instead of much later.
        if (!lineMatches(rowBuf, W, rows[y])) return 'contradiction';
        continue;
      }
      if (++budget.used > budget.limit) return 'stuck';
      if (!solveLine(rowBuf, rows[y], rowOut, scratch)) return 'contradiction';
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x];
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) {
        if (!lineMatches(colBuf, H, cols[x])) return 'contradiction';
        continue;
      }
      if (++budget.used > budget.limit) return 'stuck';
      if (!solveLine(colBuf, cols[x], colOut, scratch)) return 'contradiction';
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y];
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(pz, grid) ? 'solved' : 'contradiction';
}

function lineClueOf(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function verify(pz, grid) {
  const { width: W, height: H, rows, cols } = pz;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const line = new Array(Math.max(W, H));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) line[x] = grid[y * W + x];
    if (!same(lineClueOf(line.slice(0, W)), rows[y])) return false;
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) line[y] = grid[y * W + x];
    if (!same(lineClueOf(line.slice(0, H)), cols[x])) return false;
  }
  return true;
}

// ------------------------------------------------------------------ the search

// A trial: grid copied, one cell set, propagated with only that cell's row and
// column dirty (the rest of the grid is already at a fixed point). Returns the
// copy and its status.
function trial(pz, grid, cell, value, scratch, budget) {
  const { width: W, height: H } = pz;
  const g = grid.slice();
  g[cell] = value;
  const dirtyR = new Uint8Array(H);
  const dirtyC = new Uint8Array(W);
  dirtyR[(cell / W) | 0] = 1;
  dirtyC[cell % W] = 1;
  const status = propagate(pz, g, scratch, budget, dirtyR, dirtyC);
  return { grid: g, status };
}

// Probing on grid (changed in place): line solving, then every unknown cell
// tried filled and empty. A value that contradicts is ruled out (the other one
// is set, with all the propagation that setting brings); the cells both trials
// agree on are set; it goes on until a full pass moves nothing. Returns
// 'solved' | 'stuck' | 'contradiction'.
function probe(pz, grid, scratch, budget) {
  const r = propagate(pz, grid, scratch, budget);
  if (r !== 'stuck' || budget.used > budget.limit) return r;
  for (let moved = true; moved; ) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      const a = trial(pz, grid, cell, FILLED, scratch, budget);
      if (budget.used > budget.limit) return 'stuck';
      if (a.status === 'solved') {
        grid.set(a.grid);
        return 'solved';
      }
      const b = trial(pz, grid, cell, EMPTY, scratch, budget);
      if (budget.used > budget.limit) return 'stuck';
      if (b.status === 'solved' && a.status === 'contradiction') {
        grid.set(b.grid);
        return 'solved';
      }
      if (a.status === 'contradiction' && b.status === 'contradiction') return 'contradiction';
      let changed = false;
      if (a.status === 'contradiction') {
        grid.set(b.grid);
        changed = true;
      } else if (b.status === 'contradiction') {
        grid.set(a.grid);
        changed = true;
      } else {
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
            grid[i] = a.grid[i];
            changed = true;
          }
        }
        if (changed) {
          const rr = propagate(pz, grid, scratch, budget);
          if (rr !== 'stuck') return rr;
          if (budget.used > budget.limit) return 'stuck';
        }
      }
      if (changed) moved = true;
    }
  }
  return 'stuck';
}

// First unknown cell of the line with the fewest unknown cells.
function firstUnknownCell(pz, grid) {
  const { width: W, height: H } = pz;
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  return best;
}

// Depth-first search on grid (the caller owns the copy it passes): probe at
// every node, then branch on one cell, filled first. Returns a solved grid
// copy, or null when the tree is exhausted or the work budget runs out.
function dfs(pz, grid, scratch, budget) {
  const status = probe(pz, grid, scratch, budget);
  if (budget.used > budget.limit) return null;
  if (status === 'contradiction') return null;
  if (status === 'solved') return grid.slice();
  const cell = firstUnknownCell(pz, grid);
  if (cell < 0) return null;
  for (const v of [FILLED, EMPTY]) {
    if (budget.used > budget.limit) return null;
    const g = grid.slice();
    g[cell] = v;
    const solved = dfs(pz, g, scratch, budget);
    if (solved) return solved;
  }
  return null;
}

// ---------------------------------------------------------------------- driver

// Per-puzzle line-solve budget by area: small puzzles get room to search deeply,
// large ones lean on the line solver and a bounded search. The global budget is
// shared across the set in input order, so easy puzzles leave work for hard ones.
function puzzleCap(pz) {
  const area = pz.width * pz.height;
  if (area <= 1200) return 40000;
  if (area <= 2600) return 150000;
  return 30000;
}

const GLOBAL_WORK_LIMIT = 400000;

function solvePuzzle(pz, globalBudget) {
  const maxLen = Math.max(pz.width, pz.height);
  const maxBlocks = Math.max(
    ...pz.rows.map((c) => c.length),
    ...pz.cols.map((c) => c.length),
  );
  const scratch = makeScratch(maxLen, maxBlocks);
  const grid = new Int8Array(pz.width * pz.height);
  const cap = Math.min(puzzleCap(pz), globalBudget.limit - globalBudget.used);
  const budget = { used: 0, limit: Math.max(0, cap) };
  const solved = dfs(pz, grid, scratch, budget);
  globalBudget.used += budget.used;
  if (solved) return { grid: solved, solved: true, work: budget.used };
  // Fallback: the root fixed point, unknowns written as empty (valid format).
  const fallback = new Int8Array(pz.width * pz.height);
  const fb = { used: 0, limit: 100000 };
  propagate(pz, fallback, scratch, fb);
  return { grid: fallback, solved: false, work: budget.used };
}

function gridText(pz, grid) {
  const rows = [];
  for (let y = 0; y < pz.height; y++) {
    let s = '';
    for (let x = 0; x < pz.width; x++) s += grid[y * pz.width + x] === FILLED ? '#' : '.';
    rows.push(s);
  }
  return rows.join('\n') + '\n';
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const globalBudget = { used: 0, limit: GLOBAL_WORK_LIMIT };
  for (const id of readdirSync(I).sort()) {
    const pz = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
    const { grid } = solvePuzzle(pz, globalBudget);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), gridText(pz, grid));
  }
}

// -------------------------------------------------------------------- selftest

function bruteLine(line, clue) {
  const L = line.length;
  const out = new Int8Array(L).fill(UNKNOWN);
  const seen = new Uint8Array(L);
  let any = false;
  const cells = new Int8Array(L);
  const rec = (i) => {
    if (i === L) {
      if (lineClueOf(cells).join(',') !== clue.join(',')) return;
      for (let j = 0; j < L; j++) {
        const v = cells[j] === 1 ? FILLED : EMPTY;
        if (line[j] !== UNKNOWN && line[j] !== v) return;
      }
      any = true;
      for (let j = 0; j < L; j++) {
        const v = cells[j] === 1 ? FILLED : EMPTY;
        if (!seen[j]) {
          seen[j] = 1;
          out[j] = v;
        } else if (out[j] !== v) {
          out[j] = UNKNOWN;
        }
      }
      return;
    }
    cells[i] = 0;
    rec(i + 1);
    cells[i] = 1;
    rec(i + 1);
  };
  rec(0);
  return { any, out };
}

function selftest() {
  // Deterministic pseudo-random: xorshift with a fixed seed (test only).
  let s = 0x12345678;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const scratch = makeScratch(12, 6);
  let checked = 0;
  for (let t = 0; t < 4000; t++) {
    const L = 1 + Math.floor(rnd() * 11);
    const clue = [];
    let remaining = L;
    while (remaining > 0 && rnd() < 0.6) {
      const len = 1 + Math.floor(rnd() * Math.min(4, remaining));
      clue.push(len);
      remaining -= len + 1;
    }
    const line = new Int8Array(L);
    for (let i = 0; i < L; i++) {
      const r = rnd();
      line[i] = r < 0.3 ? UNKNOWN : r < 0.65 ? FILLED : EMPTY;
    }
    const out = new Int8Array(L);
    const ok = solveLine(line, clue, out, scratch);
    const brute = bruteLine(line, clue);
    if (ok !== brute.any) {
      console.log('MISMATCH ok', { L, clue, line: [...line], ok, bruteAny: brute.any });
      process.exit(1);
    }
    if (ok) {
      for (let i = 0; i < L; i++) {
        if (out[i] !== brute.out[i]) {
          console.log('MISMATCH cell', { L, clue, line: [...line], i, got: out[i], want: brute.out[i] });
          process.exit(1);
        }
      }
    }
    checked++;
  }
  console.log(`selftest ok: ${checked} random lines match brute force`);
}

if (process.argv[2] === '--selftest') selftest();
else main();
