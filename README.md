# Three Towers Challenge

A calm, premium 3D Tower of Hanoi puzzle. Next.js (App Router) · TypeScript · Tailwind CSS v4 · Three.js · Lucide.
100 % client-side: no backend, database, auth, APIs or tracking — it deploys as a static site.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Other scripts:

| Command             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `npm test`          | Verifies the game engine (all rules, 3–7 disks, exhaustive states)  |
| `npm run typecheck` | `tsc --noEmit`                                                      |
| `npm run lint`      | ESLint (Next.js core-web-vitals + TypeScript)                       |
| `npm run build`     | Production build (the route is prerendered static)                  |

Try a difficulty directly: `http://localhost:3000/?disks=6` (values are clamped to 3–7).

## Deploy to Vercel (Hobby / free)

1. Push the project to a GitHub repository (`git add -A && git commit -m "Three Towers Challenge" && git push`).
2. Go to <https://vercel.com/new>, sign in with GitHub and **Import** the repository.
3. Leave every setting at its default (Framework Preset: *Next.js*, build command `next build`). No environment variables are required.
4. Click **Deploy**. In about a minute you get `https://<project>.vercel.app`.
5. Optional: set a custom domain under *Project → Settings → Domains*.
6. Share the URL on your Facebook Page. The preview card image is generated automatically
   (`app/opengraph-image.tsx`). If Facebook shows an old preview after you change it,
   re-scrape the URL at <https://developers.facebook.com/tools/debug/>.

CLI alternative: `npm i -g vercel && vercel --prod`.

The share link, Open Graph URLs and `?disks=` links all use the real domain automatically
(Vercel sets `VERCEL_PROJECT_PRODUCTION_URL`; set `NEXT_PUBLIC_SITE_URL` to override, e.g. for a custom domain).

## Architecture

```
features/game/
  engine.ts               Pure rules + reducer. No React/DOM/Three. (Single source of truth)
  share.ts                Web Share API → clipboard → execCommand fallback; ?disks=n URLs
  scene/
    layout.ts             World-space constants, palette, disk geometry maths
    HanoiScene.ts         Imperative Three.js view: diffs engine state into animations
    webgl.ts              WebGL capability probe
  components/
    GameBoard.tsx         Client shell (mounts after hydration → URL param is hydration-safe)
    Stage.tsx             Hosts the canvas; pointer tap / drag → engine actions
    FlatStage.tsx         DOM/CSS 2.5D fallback when WebGL is unavailable
    DiskSelector.tsx · CompletionDialog.tsx
scripts/verify-engine.mts Engine verification (`npm test`)
```

Key decisions

- **Rules live only in the reducer.** The scene never decides legality; it animates whatever state it is given, so a bug in rendering can't break the rules.
- **On-demand rendering.** A `requestAnimationFrame` loop runs only while something moves. An idle board uses zero frames (measured: 0 rAF calls in 1.5 s).
- **Raw `three`, not React Three Fiber.** Fewer dependencies, no reconciler in the hot path, simpler cleanup. Geometries/materials/textures are tracked and disposed; the canvas and WebGL context are released on unmount.
- **Forgiving input.** Taps resolve to the *nearest tower column*, not pixel-perfect hits — important for fingers. Tap-select/tap-place and drag-and-drop share the same engine actions. Animations never block input: new moves restart from the disk's current position.
- **Accessibility.** Keys `1` `2` `3` select towers, `Esc` puts a disk back; live-region status text; radio-group semantics on the disk selector; `prefers-reduced-motion` speeds animations up.
