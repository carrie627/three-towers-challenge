import assert from "node:assert/strict";
import {
  DEFAULT_DISKS,
  MAX_DISKS,
  MIN_DISKS,
  checkMove,
  clampDiskCount,
  createGame,
  gameReducer,
  minMoves,
  parseDiskCount,
  solveMoves,
  type GameAction,
  type GameState,
  type TowerIndex,
} from "../features/game/engine.ts";

const T: TowerIndex[] = [0, 1, 2];
const run = (s: GameState, ...a: GameAction[]) => a.reduce(gameReducer, s);
const tap = (tower: TowerIndex): GameAction => ({ type: "tap", tower });

function invariants(s: GameState) {
  const all = s.towers.flat().sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: s.diskCount }, (_, i) => i + 1));
  for (const t of s.towers) {
    for (let i = 1; i < t.length; i++) assert.ok(t[i - 1] > t[i], "tower order");
  }
}

// --- min moves & clamping ---------------------------------------------
assert.deepEqual([3, 4, 5, 6, 7].map(minMoves), [7, 15, 31, 63, 127]);
assert.equal(MIN_DISKS, 3);
assert.equal(MAX_DISKS, 7);
assert.equal(clampDiskCount(8), 7);
assert.equal(clampDiskCount(99), 7);
assert.equal(clampDiskCount(0), 3);
assert.equal(clampDiskCount(1), 3);
assert.equal(clampDiskCount(-3), 3);
assert.equal(clampDiskCount(Number.NaN), DEFAULT_DISKS);
assert.equal(createGame(50).diskCount, 7);
assert.equal(gameReducer(createGame(4), { type: "set-disks", count: 12 }).diskCount, 7);
for (const [raw, want] of [
  [null, 4], [undefined, 4], ["", 4], ["abc", 4], ["3.5", 4], ["1e2", 4],
  ["5", 5], ["0", 3], ["1", 3], ["2", 3], ["9", 7], ["-2", 3], [" 6 ", 6],
] as const) {
  assert.equal(parseDiskCount(raw), want, `parseDiskCount(${raw})`);
}
console.log("ok  min moves, clamping, URL parsing");

// --- optimal solve through the reducer, every disk count --------------
for (let n = 3; n <= 7; n++) {
  let s = createGame(n);
  const plan = solveMoves(n);
  assert.equal(plan.length, minMoves(n));
  plan.forEach(([from, to], i) => {
    assert.equal(s.completed, false, `n=${n} completed early at ${i}`);
    s = run(s, tap(from), tap(to));
    assert.equal(s.moves, i + 1);
    assert.equal(s.selected, null);
    invariants(s);
  });
  assert.equal(s.completed, true, `n=${n} should be complete`);
  assert.equal(s.moves, minMoves(n));
  assert.deepEqual(s.towers[2], Array.from({ length: n }, (_, i) => n - i));
  // Further input is ignored once solved.
  assert.equal(run(s, tap(2), tap(0)), s);
}
console.log("ok  optimal solve + completion for 3..7 disks");

// --- exhaustive: every reachable state up to 5 disks, all 9 tower pairs ---
// Cross-checks the reducer against an independent statement of the rules.
for (let n = 3; n <= 5; n++) {
  const seen = new Set<string>();
  const queue: GameState[] = [createGame(n)];
  seen.add(JSON.stringify(queue[0].towers));
  let checked = 0;
  while (queue.length) {
    const s = queue.pop()!;
    for (const from of T) {
      for (const to of T) {
        const tf = s.towers[from];
        const tt = s.towers[to];
        const legal =
          from !== to &&
          tf.length > 0 &&
          (tt.length === 0 || tt[tt.length - 1] > tf[tf.length - 1]);
        assert.equal(checkMove(s.towers, from, to).ok, legal);

        const after = tf.length === 0 ? s : run(s, tap(from), tap(to));
        checked++;
        if (tf.length === 0) {
          assert.equal(after.selected, null);
          continue;
        }
        if (from === to) {
          assert.equal(after.moves, s.moves);
          assert.equal(after.selected, null);
        } else if (legal) {
          assert.equal(after.moves, s.moves + 1);
          assert.equal(after.towers[to].at(-1), tf.at(-1));
          assert.equal(after.towers[from].length, tf.length - 1);
          invariants(after);
          const key = JSON.stringify(after.towers);
          if (!seen.has(key) && !after.completed) {
            seen.add(key);
            queue.push({ ...after, selected: null });
          } else seen.add(key);
        } else {
          // Illegal: board untouched, count untouched, disk stays lifted, feedback set.
          assert.equal(after.moves, s.moves);
          assert.deepEqual(after.towers, s.towers);
          assert.equal(after.selected, from);
          assert.equal(after.rejection?.tower, to);
          assert.equal(after.rejection?.reason, "larger-on-smaller");
          assert.ok(after.rejection!.nonce > s.nonce);
        }
      }
    }
  }
  assert.equal(seen.size, 3 ** n, `n=${n}: reachable states`);
  console.log(`ok  n=${n}: ${seen.size} states (3^${n}), ${checked} move checks`);
}

// --- selection semantics ----------------------------------------------
{
  let s = createGame(3);
  s = run(s, tap(1)); // empty tower: nothing selected
  assert.equal(s.selected, null);
  s = run(s, tap(0));
  assert.equal(s.selected, 0);
  s = run(s, tap(0)); // tap again deselects
  assert.equal(s.selected, null);
  s = run(s, tap(0), tap(2), tap(0)); // 1 → T3, select T1 (disk 2)
  s = run(s, tap(2)); // 2 onto 1: illegal
  assert.equal(s.moves, 1);
  assert.equal(s.selected, 0);
  assert.equal(s.rejection?.tower, 2);
  const n1 = s.rejection!.nonce;
  s = run(s, tap(2)); // same illegal drop again re-triggers feedback
  assert.ok(s.rejection!.nonce > n1);
  s = run(s, tap(1)); // legal move clears feedback
  assert.equal(s.rejection, null);
  assert.equal(s.moves, 2);
}
console.log("ok  tap select / deselect / reject");

// --- drag semantics (grab on pointer-down, release on pointer-up) --------
{
  let s = createGame(3);
  s = run(s, { type: "grab", tower: 0 });
  assert.equal(s.selected, 0);
  // Quick tap: released on the same tower in the same gesture → stays lifted.
  s = run(s, { type: "release", tower: 0, grabbed: true });
  assert.equal(s.selected, 0);
  // Dragged back to its own tower → put down.
  s = run(s, { type: "release", tower: 0, grabbed: false });
  assert.equal(s.selected, null);
  // Drag to another tower.
  s = run(s, { type: "grab", tower: 0 }, { type: "release", tower: 1, grabbed: false });
  assert.equal(s.moves, 1);
  assert.deepEqual(s.towers[1], [1]);
  // Drag onto a smaller disk: rejected, still lifted.
  s = run(s, { type: "grab", tower: 0 }, { type: "release", tower: 1, grabbed: false });
  assert.equal(s.moves, 1);
  assert.equal(s.selected, 0);
  // Malformed tower index is ignored.
  const bad = run(s, { type: "tap", tower: 7 as TowerIndex });
  assert.equal(bad, s);
}
console.log("ok  drag grab / release");

// --- restart & disk change reset everything ------------------------------
{
  const s = run(createGame(5), tap(0), tap(2), tap(0));
  assert.equal(s.moves, 1);
  const e = s.epoch;
  const r = run(s, { type: "restart" });
  assert.equal(r.moves, 0);
  assert.equal(r.selected, null);
  assert.equal(r.completed, false);
  assert.equal(r.diskCount, 5);
  assert.deepEqual(r.towers[0], [5, 4, 3, 2, 1]);
  assert.ok(r.epoch > e);
  const c = run(s, { type: "set-disks", count: 3 });
  assert.equal(c.diskCount, 3);
  assert.equal(c.moves, 0);
  assert.deepEqual(c.towers, [[3, 2, 1], [], []]);
  assert.ok(c.epoch > e);
  // Restart works after completion.
  let done = createGame(3);
  for (const [f, t] of solveMoves(3)) done = run(done, tap(f), tap(t));
  assert.equal(done.completed, true);
  assert.equal(run(done, { type: "restart" }).completed, false);
}
console.log("ok  restart / set-disks");
console.log("\nAll engine checks passed.");
