"use client";

import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { RotateCcw } from "lucide-react";
import {
  createGame,
  gameReducer,
  minMoves,
  parseDiskCount,
  type MoveRejectionReason,
  type TowerIndex,
} from "../engine";
import { shareGame } from "../share";
import { CompletionDialog } from "./CompletionDialog";
import { DiskSelector } from "./DiskSelector";
import { Stage } from "./Stage";

const noopSubscribe = () => () => {};

/**
 * Renders the game only after hydration, so the initial disk count can come
 * from the URL (`?disks=n`) with no server/client markup mismatch.
 */
export function GameBoard() {
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  return hydrated ? <Game /> : <BoardSkeleton />;
}

function BoardSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" aria-hidden="true">
      <div className="h-[68px] rounded-2xl border border-white/5 bg-white/[0.03]" />
      <div className="min-h-0 flex-1 rounded-3xl border border-white/5 bg-white/[0.02]" />
      <div className="h-[52px] rounded-2xl border border-white/5 bg-white/[0.03]" />
    </div>
  );
}

const REJECTION_MESSAGES: Record<MoveRejectionReason, string> = {
  "larger-on-smaller": "A larger disk can’t rest on a smaller one.",
  "empty-tower": "That tower has no disks to move.",
  "same-tower": "Pick a different tower.",
};

function Game() {
  const [state, dispatch] = useReducer(gameReducer, undefined, () =>
    createGame(
      parseDiskCount(new URLSearchParams(window.location.search).get("disks")),
    ),
  );
  const [shownEpoch, setShownEpoch] = useState(-1);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const min = minMoves(state.diskCount);

  // Reveal the completion card once the celebration wave has played.
  useEffect(() => {
    if (!state.completed) return;
    const id = setTimeout(() => setShownEpoch(state.epoch), 1300);
    return () => clearTimeout(id);
  }, [state.completed, state.epoch]);
  const showCompletion = state.completed && shownEpoch === state.epoch;

  // Keyboard: 1 / 2 / 3 pick a tower, Esc puts the disk back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "1" || e.key === "2" || e.key === "3") {
        dispatch({ type: "tap", tower: (Number(e.key) - 1) as TowerIndex });
      } else if (e.key === "Escape") {
        dispatch({ type: "deselect" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const flashToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const onShare = useCallback(async () => {
    const result = await shareGame(state.diskCount);
    if (result === "copied") flashToast("Link copied to clipboard");
    else if (result === "failed") flashToast("Couldn’t copy the link");
  }, [state.diskCount, flashToast]);

  const hint = state.rejection
    ? REJECTION_MESSAGES[state.rejection.reason]
    : state.selected !== null
      ? "Now choose where to place it."
      : "Tap a tower to lift its top disk.";

  return (
    <>
      <section
        aria-label="Game stats"
        className="grid grid-cols-[1fr_1fr_auto] items-stretch gap-2 sm:gap-3"
      >
        <Stat label="Moves" value={state.moves} />
        <Stat label="Minimum" value={min} accent />
        <button
          type="button"
          onClick={() => dispatch({ type: "restart" })}
          className="flex min-w-[56px] touch-manipulation flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-slate-200 transition hover:bg-white/10 active:scale-[0.97] outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 sm:flex-row sm:gap-2 sm:px-5"
          aria-label="Restart puzzle"
        >
          <RotateCcw className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] sm:text-xs">
            Restart
          </span>
        </button>
      </section>

      <section
        aria-label="Puzzle board"
        className="relative min-h-0 flex-1 overflow-hidden rounded-3xl portrait:max-h-[80vw] border border-white/[0.07] bg-[radial-gradient(90%_70%_at_50%_30%,rgba(120,150,255,0.10),transparent_70%)]"
      >
        <Stage state={state} dispatch={dispatch} />

        <p
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute inset-x-0 bottom-3 text-center text-[13px] transition-colors ${
            state.rejection ? "text-rose-300" : "text-slate-400"
          }`}
        >
          {hint}
        </p>

        {showCompletion && (
          <CompletionDialog
            moves={state.moves}
            minMoves={min}
            onPlayAgain={() => dispatch({ type: "restart" })}
            onShare={onShare}
          />
        )}
      </section>

      <section aria-label="Difficulty" className="flex flex-col gap-1.5">
        <DiskSelector
          value={state.diskCount}
          onChange={(count) => {
            if (count !== state.diskCount) {
              dispatch({ type: "set-disks", count });
            }
          }}
        />
      </section>

      <div
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-0 bottom-16 z-30 flex justify-center px-4 transition-all duration-300 ${
          toast ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
        }`}
      >
        <span className="rounded-full border border-white/10 bg-[#141c33]/95 px-4 py-2 text-sm text-slate-100 shadow-lg backdrop-blur">
          {toast}
        </span>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: number;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5">
      <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
        {label}
      </div>
      <div
        className={`text-[26px] font-semibold leading-tight tabular-nums ${
          accent ? "text-amber-300" : "text-white"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
