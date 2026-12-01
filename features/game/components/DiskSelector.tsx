"use client";

import { useRef, type KeyboardEvent } from "react";
import { MAX_DISKS, MIN_DISKS } from "../engine";

interface DiskSelectorProps {
  readonly value: number;
  readonly onChange: (count: number) => void;
}

const OPTIONS = Array.from(
  { length: MAX_DISKS - MIN_DISKS + 1 },
  (_, i) => MIN_DISKS + i,
);

/** Segmented 1–7 radio group. Arrow keys move selection, per WAI-ARIA. */
export function DiskSelector({ value, onChange }: DiskSelectorProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    let next = index;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = index + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = OPTIONS.length - 1;
    else return;
    e.preventDefault();
    next = (next + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next]);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Number of disks"
      className="grid grid-cols-5 gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1"
    >
      {OPTIONS.map((n, i) => {
        const active = n === value;
        return (
          <button
            key={n}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${n} ${n === 1 ? "disk" : "disks"}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(n)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`h-11 touch-manipulation rounded-xl text-[15px] font-semibold tabular-nums transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
              active
                ? "bg-amber-300 text-slate-900 shadow-[0_4px_16px_-4px_rgba(251,191,36,0.6)]"
                : "text-slate-300 hover:bg-white/10 active:bg-white/15"
            }`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
