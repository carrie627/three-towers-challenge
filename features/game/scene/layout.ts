import type { TowerIndex } from "../engine";

/**
 * World-space layout shared by the 3D scene (and its hit-testing).
 * Units are arbitrary; the camera is fitted to the resulting bounds.
 */
export const TOWER_SPACING = 2.45;
export const TOWER_X: Readonly<Record<TowerIndex, number>> = {
  0: -TOWER_SPACING,
  1: 0,
  2: TOWER_SPACING,
};

export const DISK_HEIGHT = 0.27;
export const DISK_GAP = 0.004;
export const DISK_R_MAX = 1.0;
export const DISK_R_MIN = 0.4;
export const HOLE_R = 0.125;
export const ROD_R = 0.085;

export const PLATFORM_H = 0.22;
export const PLATFORM_W = TOWER_SPACING * 2 + 2.9;
export const PLATFORM_D = 2.7;
export const BASE_H = 0.09;
export const BASE_R = 1.2;
/** Y of the surface disks rest on. */
export const BASE_TOP = PLATFORM_H + BASE_H;

/** Muted, tasteful palette: index = disk number − 1 (smallest first). */
export const DISK_COLORS = [
  "#e8b84a",
  "#e2725b",
  "#cf5c8a",
  "#8f6fc9",
  "#5a79d6",
  "#35a7a0",
  "#7fb77e",
] as const;

export function diskRadius(disk: number, diskCount: number): number {
  if (diskCount <= 1) return 0.8;
  const t = (disk - 1) / (diskCount - 1);
  return DISK_R_MIN + (DISK_R_MAX - DISK_R_MIN) * t;
}

/** Centre Y of a disk resting at `level` (0 = bottom) on a tower. */
export function restY(level: number): number {
  return BASE_TOP + DISK_HEIGHT * (level + 0.5) + DISK_GAP * level;
}

export function rodTop(diskCount: number): number {
  return BASE_TOP + Math.max(diskCount, 3) * (DISK_HEIGHT + DISK_GAP) + 0.55;
}

/** Centre Y of a lifted disk: clear of the rod tip, also the travel height. */
export function liftY(diskCount: number): number {
  return rodTop(diskCount) + DISK_HEIGHT / 2 + 0.25;
}
