"use client";

import { useEffect, useRef } from "react";
import { RotateCcw, Share2 } from "lucide-react";

interface CompletionDialogProps {
  readonly moves: number;
  readonly minMoves: number;
  readonly onPlayAgain: () => void;
  readonly onShare: () => void;
}

export function CompletionDialog({
  moves,
  minMoves,
  onPlayAgain,
  onShare,
}: CompletionDialogProps) {
  const playRef = useRef<HTMLButtonElement>(null);
  const perfect = moves === minMoves;

  useEffect(() => {
    playRef.current?.focus();
  }, []);

  return (
    <div
      className="tt-fade-in absolute inset-0 z-20 flex items-center justify-center bg-[#050914]/55 p-5 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tt-complete-title"
    >
      <div className="tt-pop-in w-full max-w-sm rounded-3xl border border-white/10 bg-gradient-to-b from-[#1a2440]/95 to-[#0e1528]/95 p-6 text-center shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-300/15 ring-1 ring-amber-300/40">
          <svg
            viewBox="0 0 24 24"
            className="h-6 w-6 text-amber-300"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <h2
          id="tt-complete-title"
          className="font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-white"
        >
          Puzzle Completed!
        </h2>
        <p className="mt-1.5 text-sm text-slate-400">
          {perfect
            ? "A perfect solution — not a move wasted."
            : `Can you do it in ${minMoves}?`}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
              Your moves
            </dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums text-white">
              {moves}
            </dd>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3">
            <dt className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
              Minimum
            </dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums text-amber-300">
              {minMoves}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            ref={playRef}
            type="button"
            onClick={onPlayAgain}
            className="flex h-12 touch-manipulation items-center justify-center gap-2 rounded-xl bg-amber-300 text-[15px] font-semibold text-slate-900 shadow-[0_8px_24px_-8px_rgba(251,191,36,0.7)] transition active:scale-[0.98] hover:bg-amber-200 outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Play again
          </button>
          <button
            type="button"
            onClick={onShare}
            className="flex h-12 touch-manipulation items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] text-[15px] font-semibold text-white transition active:scale-[0.98] hover:bg-white/10 outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            Share with a friend
          </button>
        </div>
      </div>
    </div>
  );
}
