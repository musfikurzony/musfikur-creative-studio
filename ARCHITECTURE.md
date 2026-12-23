# Architecture

## Layers

```
src/
  core/          Project format, time, browser feature checks. Plain TypeScript.
    time/          Integer microseconds and frame conversion
    project/       Schema, migrations, presets, create and duplicate
    capabilities/  Browser feature detection
  services/      Talks to the outside world
    storage/       ProjectRepository interface and its IndexedDB version
  stores/        Zustand. Connects services to the screen
  features/      Screens: dashboard, projects, workspaces
  components/ui/ Shared buttons, fields, dialogs
  app/           Router, page frame, error screens
tests/e2e/       Browser tests
```

Dependencies point downward: `app → features → stores → services → core`. ESLint fails the build if `core` imports from
any other layer, so the future audio and video engines can run in Web Workers and be tested without a screen.
One exception: `stores/uiStore` imports the `WorkspaceId` *type* from `features/workspaces`.

## Decisions

**Time is an integer number of microseconds.** Floating-point seconds drift after many splits and moves. Frame rates are
fractions (`30000/1001`), and a frame's time is always computed from its index, never by adding durations.
See `core/time/micros.ts`.

**One schema for types and validation.** `core/project/schema.ts` (zod) defines the project format once. TypeScript types
come from it, and `parseProject` is the only way stored data becomes a `Project`.

**Versioned from day one.** A saved project carries `schemaVersion`. Changing its shape means raising the version and
adding a step to `migrations.ts`. A project from a newer app is refused, not guessed at. A damaged record is reported
and never deleted.

**Tracks, clips, effects and the rest are defined but unused.** They exist so the format is complete. Expect to refine
them through migrations when Phases 3 to 10 use them.

**Edits never touch media.** Projects refer to media by asset ID. Media files will live in their own store (Phase 2).

**Updates are one database transaction.** `ProjectRepository.update` reads, changes and writes together, so two tabs
cannot erase each other's changes. A tab does not yet refresh itself when another tab saves.

**The address decides which project is open.** `/projects/:id/:workspace`. Refresh, back and separate tabs all work.

**Every change saves immediately.** There is no separate Save button to forget. When editing arrives, frequent changes
such as dragging will be grouped before saving.

**Only screens are split into separate downloads.** Heavy engines (FFmpeg.wasm, WebGL) must be loaded on demand too.

## Changes from the original specification

| Specification | Now | Reason |
|---|---|---|
| Undo and redo in the top bar | Not shown | Nothing to undo until Phase 4. No dead buttons |
| Mediabunny, FFmpeg.wasm, WebCodecs | Not installed | Added in the phase that first uses them |
| Workers, D1, R2 | Not set up | Optional cloud sync comes after local editing works |
| TypeScript, latest | 6.0 | typescript-eslint does not support 7 yet |

Added: `zod` (validation), `idb` (IndexedDB with promises), `react-router`, `react-resizable-panels`, `lucide-react`.

## Security

`public/_headers` sets a strict Content Security Policy for Cloudflare Pages: only the app's own scripts run, and `eval`
is blocked. zod is set to `jitless` because of this. FFmpeg.wasm will need `'wasm-unsafe-eval'`, and its multi-threaded
build also needs `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`. `npm run dev` and `npm run preview`
do not apply this file. To test with it, run `npm run build` then `npx wrangler pages dev`.

Optional cloud APIs should be Pages Functions in this project, so everything stays on the `pages.dev` address.
