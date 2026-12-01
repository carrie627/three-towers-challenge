"use client";

import type { GameState, TowerIndex } from "../engine";
import { DISK_COLORS } from "../scene/layout";

interface FlatStageProps {
  readonly state: GameState;
  readonly onTower: (tower: TowerIndex) => void;
}

const TOWERS = [0, 1, 2] as const;
/** One disk's height as a share of the stage height. */
const UNIT = 8.5;

/**
 * 2.5D DOM/CSS board used when WebGL is unavailable. Same engine, same rules,
 * tap-to-select / tap-to-place.
 */
export function FlatStage({ state, onTower }: FlatStageProps) {
  const n = state.diskCount;
  const rodLevels = Math.max(n, 3) + 0.6;

  return (
    <div
      className="relative mx-auto flex h-full w-full max-w-3xl items-end gap-2 px-2 pb-10 sm:gap-4 sm:px-6"
      role="group"
      aria-label="Game board"
    >
      {TOWERS.map((t) => {
        const stack = state.towers[t];
        const isSelected = state.selected === t;
        const rejected = state.rejection?.tower === t;
        return (
          <button
            key={t}
            type="button"
            onClick={() => onTower(t)}
            aria-label={`Tower ${t + 1}, ${stack.length} ${
              stack.length === 1 ? "disk" : "disks"
            }${isSelected ? ", top disk lifted" : ""}`}
            className="group relative flex h-full min-h-0 flex-1 touch-manipulation flex-col justify-end rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
          >
            <div
              key={rejected ? state.rejection?.nonce : "ok"}
              className={`relative flex h-[92%] w-full flex-col justify-end ${
                rejected ? "tt-shake" : ""
              }`}
            >
              {/* rod */}
              <div
                className="absolute bottom-[3%] left-1/2 w-2 -translate-x-1/2 rounded-full bg-gradient-to-r from-slate-400 via-slate-200 to-slate-500 shadow-[0_0_12px_rgba(0,0,0,0.5)]"
                style={{ height: `${rodLevels * UNIT}%` }}
              />
              {/* disks, bottom to top */}
              <div className="absolute inset-x-0 bottom-[3%] top-0 flex flex-col-reverse items-center">
                {stack.map((disk, level) => {
                  const lifted = isSelected && level === stack.length - 1;
                  const t01 = n <= 1 ? 1 : (disk - 1) / (n - 1);
                  const width = 40 + 56 * t01;
                  return (
                    <div
                      key={disk}
                      className="rounded-full transition-transform duration-300 ease-out"
                      style={{
                        width: `${width}%`,
                        height: `${UNIT}%`,
                        minHeight: 12,
                        background: `linear-gradient(180deg, ${DISK_COLORS[(disk - 1) % DISK_COLORS.length]} 0%, color-mix(in srgb, ${DISK_COLORS[(disk - 1) % DISK_COLORS.length]} 70%, black) 100%)`,
                        boxShadow: lifted
                          ? "0 0 0 2px rgba(242,193,78,0.85), 0 10px 24px rgba(0,0,0,0.5)"
                          : "inset 0 1px 0 rgba(255,255,255,0.35), 0 3px 6px rgba(0,0,0,0.4)",
                        transform: lifted
                          ? `translateY(-${(rodLevels - level + 0.4) * 100}%)`
                          : undefined,
                      }}
                    />
                  );
                })}
              </div>
              {/* base */}
              <div
                className={`absolute inset-x-0 bottom-0 h-[3%] min-h-2 rounded-full transition-colors ${
                  isSelected ? "bg-amber-300/80" : "bg-slate-600/70"
                }`}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}
