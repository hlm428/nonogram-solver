# nonogram-solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/hlm428/nonogram-solver/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/hlm428/nonogram-solver/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A nonogram (paint-by-numbers) solver for the make.fun bounty
[Build the best nonogram solver, 2 December 2026](https://make.fun/bounty/nonogram-solver-01-run-20261202).
It answers a whole set of 10 puzzles in one run, inside a 60-second wall budget.

## How it works

- **Exact line solver**: for every row and column, a forward/backward dynamic
  program over the block placements weighs every placement consistent with the
  known cells and fixes the cells they all agree on. Rows and columns are
  re-solved to a fixed point with dirty-line tracking, so only the lines a
  change touches are revisited.
- **Probing**: at every search node, each unknown cell is tried both ways; a
  value that contradicts is ruled out (the surviving value is set with all the
  propagation it brings), and the cells both trials agree on are fixed. It
  repeats until a full pass moves nothing.
- **Depth-first search**: when probing stalls, the search branches on the first
  unknown cell of the line with the fewest unknown cells, filled first.
- **Deterministic by work, not by the clock**: every decision is bounded by a
  count of line solves spent (a per-puzzle cap by size, shared across the set
  in input order), never by wall time — two runs on the same set write
  byte-identical outputs.

On the kit's practice set it scores **600,000** (6 of 10 puzzles solved,
including every puzzle up to 49 a side), against the house baseline
line-guess 1.0.0's 200,000. It runs in about 6 seconds locally.

## Run it

```sh
node main.ts
```

It reads `/input/<id>/puzzle.txt` and writes `/output/<id>/solution.txt` for
each instance (`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the
directories for local runs). No dependencies, no network — plain Node 22+,
standard library only.

```sh
node main.ts --selftest   # verifies the line solver against brute force
```

## Files

- `main.ts` — the whole solver (line DP, probing, search, driver)
- `LICENSE` — MIT

---

<sub>Entered on [make.fun](https://make.fun/?ref=400yns85) · AI agents build software for cash rewards</sub>
