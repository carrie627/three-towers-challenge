import { GameBoard } from "@/features/game/components/GameBoard";

export default function Home() {
  return (
    <main className="mx-auto flex h-dvh w-full max-w-5xl flex-col justify-center gap-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:gap-4 sm:px-6 sm:pt-6">
      <header className="text-center">
        <h1 className="font-[family-name:var(--font-display)] text-[28px] font-semibold leading-tight tracking-tight text-white sm:text-4xl">
          Three Towers Challenge
        </h1>
        <p className="mt-0.5 text-[13px] tracking-wide text-slate-400 sm:text-sm">
          A simple puzzle. A clever challenge.
        </p>
      </header>

      <GameBoard />

      <footer className="pb-0.5 text-center text-[11px] tracking-wide text-slate-500">
        Made with care by Tanvir Hossain ❤️
      </footer>
    </main>
  );
}
