/**
 * Pure Tower of Hanoi engine.
 *
 * No React, no DOM, no Three.js — the renderer is a view over this state.
 * Disks are numbered 1 (smallest) to n (largest). Each tower is a stack
 * listed bottom → top, so a legal tower is always strictly decreasing.
 *
 * Kept free of enums / parameter properties / path aliases so the verify
 * script can run it directly with Node's built-in TypeScript stripping.
 */

export const MIN_DISKS = 3;
export const MAX_DISKS = 7;
export const DEFAULT_DISKS = 4;
export const TOWER_COUNT = 3;
export const START_TOWER = 0;
export const GOAL_TOWER = 2;

export type TowerIndex = 0 | 1 | 2;
export type Towers = readonly [
  readonly number[],
  readonly number[],
  readonly number[],
];

export type MoveRejectionReason =
  | "empty-tower"
  | "larger-on-smaller"
  | "same-tower";

export interface Rejection {
  /** Tower the player tried to drop onto (or pick from). */
  readonly tower: TowerIndex;
  readonly reason: MoveRejectionReason;
  /** Strictly increasing, so repeated identical rejections still re-trigger feedback. */
  readonly nonce: number;
}

export interface LastMove {
  readonly disk: number;
  readonly from: TowerIndex;
  readonly to: TowerIndex;
}

export interface GameState {
  readonly diskCount: number;
  readonly towers: Towers;
  /** Tower whose top disk is currently lifted, or null. */
  readonly selected: TowerIndex | null;
  /** Number of legal moves made. */
  readonly moves: number;
  readonly completed: boolean;
  readonly rejection: Rejection | null;
  readonly lastMove: LastMove | null;
  /** Bumped on restart / disk-count change so the view can remount cleanly. */
  readonly epoch: number;
  /** Monotonic counter feeding Rejection.nonce; survives restarts. */
  readonly nonce: number;
}

export type GameAction =
  /** Pointer down: lift the top disk of a tower if nothing is lifted yet. */
  | { readonly type: "grab"; readonly tower: TowerIndex }
  /**
   * Pointer up: drop the lifted disk on `tower`. If released on the tower it
   * was lifted from, it stays lifted when this same gesture grabbed it
   * (a tap), and is put back down otherwise.
   */
  | {
      readonly type: "release";
      readonly tower: TowerIndex;
      readonly grabbed: boolean;
    }
  /** Select / deselect / move in a single step (keyboard, click fallback). */
  | { readonly type: "tap"; readonly tower: TowerIndex }
  | { readonly type: "deselect" }
  | { readonly type: "restart" }
  | { readonly type: "set-disks"; readonly count: number };

export type MoveCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: MoveRejectionReason };

export function isTowerIndex(value: unknown): value is TowerIndex {
  return value === 0 || value === 1 || value === 2;
}

/** Clamp to the supported range. Non-finite input falls back to the default. */
export function clampDiskCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DISKS;
  return Math.min(MAX_DISKS, Math.max(MIN_DISKS, Math.trunc(value)));
}

/** Parse a `?disks=` query value. Anything unparseable → default; out of range → clamped. */
export function parseDiskCount(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || !/^\s*-?\d+\s*$/.test(raw)) {
    return DEFAULT_DISKS;
  }
  return clampDiskCount(Number.parseInt(raw, 10));
}

/** Minimum number of moves for n disks: 2^n − 1. */
export function minMoves(diskCount: number): number {
  return 2 ** clampDiskCount(diskCount) - 1;
}

export function createGame(
  diskCount: number,
  previous?: Pick<GameState, "epoch" | "nonce">,
): GameState {
  const n = clampDiskCount(diskCount);
  const start = Array.from({ length: n }, (_, i) => n - i);
  return {
    diskCount: n,
    towers: [start, [], []],
    selected: null,
    moves: 0,
    completed: false,
    rejection: null,
    lastMove: null,
    epoch: (previous?.epoch ?? -1) + 1,
    nonce: previous?.nonce ?? 0,
  };
}

export function topDisk(towers: Towers, tower: TowerIndex): number | undefined {
  return towers[tower][towers[tower].length - 1];
}

/** Validate a move against the three rules without applying it. */
export function checkMove(
  towers: Towers,
  from: TowerIndex,
  to: TowerIndex,
): MoveCheck {
  if (from === to) return { ok: false, reason: "same-tower" };
  const moving = topDisk(towers, from);
  if (moving === undefined) return { ok: false, reason: "empty-tower" };
  const resting = topDisk(towers, to);
  if (resting !== undefined && resting < moving) {
    return { ok: false, reason: "larger-on-smaller" };
  }
  return { ok: true };
}

/** All disks stacked on the goal tower (legal moves guarantee the order). */
export function isSolved(towers: Towers, diskCount: number): boolean {
  return towers[GOAL_TOWER].length === diskCount;
}

function moved(towers: Towers, from: TowerIndex, to: TowerIndex): Towers {
  const next: [number[], number[], number[]] = [
    [...towers[0]],
    [...towers[1]],
    [...towers[2]],
  ];
  const disk = next[from].pop();
  if (disk === undefined) return towers;
  next[to].push(disk);
  return next;
}

function attemptMove(
  state: GameState,
  from: TowerIndex,
  to: TowerIndex,
): GameState {
  const check = checkMove(state.towers, from, to);
  if (!check.ok) {
    const nonce = state.nonce + 1;
    return {
      ...state,
      nonce,
      rejection: { tower: to, reason: check.reason, nonce },
    };
  }
  const disk = topDisk(state.towers, from);
  if (disk === undefined) return state;
  const towers = moved(state.towers, from, to);
  return {
    ...state,
    towers,
    selected: null,
    moves: state.moves + 1,
    completed: isSolved(towers, state.diskCount),
    rejection: null,
    lastMove: { disk, from, to },
  };
}

function select(state: GameState, tower: TowerIndex): GameState {
  if (state.towers[tower].length === 0) return state;
  return { ...state, selected: tower, rejection: null };
}

function deselect(state: GameState): GameState {
  if (state.selected === null && state.rejection === null) return state;
  return { ...state, selected: null, rejection: null };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "restart":
      return createGame(state.diskCount, state);
    case "set-disks":
      return createGame(action.count, state);
    default:
      break;
  }

  // Every other action is ignored once the puzzle is solved or if malformed.
  if (state.completed) return state;
  if ("tower" in action && !isTowerIndex(action.tower)) return state;

  switch (action.type) {
    case "grab":
      return state.selected === null ? select(state, action.tower) : state;
    case "release": {
      if (state.selected === null) return state;
      if (action.tower !== state.selected) {
        return attemptMove(state, state.selected, action.tower);
      }
      return action.grabbed ? state : deselect(state);
    }
    case "tap": {
      if (state.selected === null) return select(state, action.tower);
      if (state.selected === action.tower) return deselect(state);
      return attemptMove(state, state.selected, action.tower);
    }
    case "deselect":
      return deselect(state);
    default:
      return state;
  }
}

/** Optimal solution (2^n − 1 moves). Used by the verify script. */
export function solveMoves(
  diskCount: number,
): ReadonlyArray<readonly [TowerIndex, TowerIndex]> {
  const out: Array<readonly [TowerIndex, TowerIndex]> = [];
  const go = (k: number, from: TowerIndex, to: TowerIndex, via: TowerIndex) => {
    if (k === 0) return;
    go(k - 1, from, via, to);
    out.push([from, to]);
    go(k - 1, via, to, from);
  };
  go(clampDiskCount(diskCount), START_TOWER, GOAL_TOWER, 1);
  return out;
}
