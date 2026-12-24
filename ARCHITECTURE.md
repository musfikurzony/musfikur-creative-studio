# Architecture

## Layers

```
src/
  core/          Project format, time, browser feature checks. Plain TypeScript.
    time/          Integer microseconds and frame conversion
    project/       Schema, migrations, presets, create and duplicate
    media/         File recognition and media details
    audio/         Waveforms and sample rate conversion
    timeline/      Clips, editing commands, undo history, fades, the time ruler
    capabilities/  Browser feature detection
  services/      Talks to the outside world
    storage/       The database, and one repository each for projects and media
    media/         Web Worker that reads imported files
    audio/         Decoding, the playback engine, the waveform worker
    video/         Frame decoding, the preview, the worker for pictures on clips
    backup/        The .mcsproj backup format
  stores/        Zustand. Connects services to the screen
  features/      Screens: dashboard, projects, media, timeline, workspaces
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
them through migrations when later phases use them. Phase 3 uses audio tracks and clips.

**Edits never touch media.** Projects refer to media by asset ID. Media files live in their own store.

**Updates are one database transaction.** `ProjectRepository.update` reads, changes and writes together, so two tabs
cannot erase each other's changes. A tab does not yet refresh itself when another tab saves.

**One media library, shared by all projects.** A file used in three projects is stored once. Each project keeps a short
description of its files, so it can say what is missing.

**Three stores per media file.** Details, original file and thumbnail are separate, so listing the library never loads
media. They are written in one transaction, so a failed import leaves nothing behind.

**Files are untrusted.** The first bytes decide what a file is. SVG is refused because it can contain scripts. HLS playlists
are refused because they can point to other sites. The type the browser claims is replaced with the detected one.

**One worker per imported file, one at a time.** Memory use stays flat, and cancelling stops the worker at once.

**Fingerprints are partial.** Duplicate detection hashes the size plus the first, middle and last megabyte. Hashing all of a
large video would take too long. Two different files matching by accident is not a practical concern.

**Backups use a simple container, not ZIP.** A JSON description followed by the files. It can be written and read without
loading media into memory, and has no 4 GB limit. The layout is described in `services/backup/projectBackup.ts`. Opening
one always creates a new project and never replaces anything.

**The audio clock is the only clock.** The playhead asks the engine where the sound is, allowing for the delay of the speakers.
The video preview follows the same clock. The playhead is drawn directly, not through React, because it moves on every frame.

**Editing commands are plain functions.** `core/timeline/edit.ts` takes a project and returns a changed copy, or throws an
`EditError` whose message is shown to the user. Buttons, keys and dragging all use the same commands. While dragging, the command
runs on every movement to draw a draft, and once more on the saved project when released. A test runs thousands of random edits
and checks the rules in `lane.ts` after each one.

**An overlap is a crossfade.** Neighbouring clips may overlap, and the shared part fades. Nothing else is stored, so moving clips
apart removes the crossfade. At most two clips overlap at a time, and no clip lies inside another.

**Undo stores the timeline before and after each edit.** This is simpler and safer than writing an opposite for every command, and
clip data is small. The name, settings and media list are left alone. If another tab changed the timeline, undo stops and shows
the new state, so it never overwrites work it does not know about.

**Splitting cannot be heard.** Clip edges become whole output samples from their own times, and `ClipStream` starts reading early
and passes the exact fractional position to the resampler. Reversed sound is decoded forwards in one-second pieces and turned
around.

**Each track is a gain and a pan node.** `core/timeline/mix.ts` works out the volume of every track from mute, solo and the
slider, so playback and export can share it. Mixing changes glide on the running nodes and never restart playback. Only a change
to the clips does.

**Sound is streamed, not loaded.** `ClipStream` decodes quarter-second blocks, and `PlaybackEngine` schedules them three seconds
ahead on exact sample positions. An hour of audio therefore needs no more memory than a minute. Three seconds covers
background tabs, where timers run only once a second.

**We convert sample rates ourselves.** Browsers convert each block separately, which leaves clicks where blocks meet.
`StreamResampler` keeps its state between blocks, so the result is the same however the sound is divided.

**Decoding uses WebCodecs, with a fallback.** Where a browser cannot decode a format that way, `decodeAudioData` loads the whole
file, up to 15 minutes. The browser tests cover playback this way, but not making waveforms.

**Waveforms are a cache.** Each stores the lowest and highest of every 128 samples. Coarser levels are derived in memory. They can
always be made again, so they are not part of backups, and failing to save one is not an error.

**The address decides which project is open.** `/projects/:id/:workspace`. Refresh, back and separate tabs all work.

**Every change saves immediately.** There is no separate Save button to forget. When editing arrives, frequent changes
such as dragging will be grouped before saving.

**Only screens are split into separate downloads.** Heavy engines (FFmpeg.wasm, WebGL) must be loaded on demand too.

**Missing files are a real 404, and nothing is cached unchecked.** For a few seconds after a deploy, Cloudflare can serve the
new page before its new scripts. By default Pages answers a missing script with the home page, and a long cache lifetime
would keep that wrong answer. So `_redirects` lists the app's addresses, `404.html` covers everything else (both are copies of the page made at build time), and files use
Pages' default caching (checked on each visit). **A new top-level address must be added to `public/_redirects`.**

**Effects are our own code, and the same code runs everywhere.** `core/dsp` is plain TypeScript without browser parts. It runs in an
AudioWorklet during playback, and in a Web Worker for analysis and export, so an export sounds like the preview. The
browser's own effect nodes differ between browsers and cannot run in a worker. Inner loops avoid destructuring and new objects, because
garbage collection in the audio thread is heard as crackling.

**Effects that need to look ahead delay everything else.** The limiter and noise reduction output late. The other tracks
wait the same time, so tracks stay together. Unknown effect types from a newer version are kept, but not heard.

**Speed and pitch belong to the clip.** A clip's duration is its length on the timeline. It uses duration × speed of its file.

**Recordings line up with what was heard.** The recording and playback share one audio clock. The output and input delays that
the browser reports are subtracted, so playing along lands in time. Samples are packed into blobs while recording, which browsers can move to disk.

**Export uses Mediabunny with two WebAssembly encoders.** Browsers cannot make MP3 or FLAC themselves, so LAME (LGPL) and libFLAC (BSD) come
from `@mediabunny/mp3-encoder` and `@mediabunny/flac-encoder` (MPL-2.0), loaded only when that format is chosen. FFmpeg.wasm would be a
much larger download for the same result. `scripts/licenses.mjs` collects every license into `public/licenses.txt` on each build.

**Exported files are written into blobs piece by piece**, so an hour of WAV does not have to fit in memory at once.

**A video keeps its own sound.** One clip on a video track is both picture and sound, so no edit can pull them apart, and every
editing command works for video without a second version. Detaching makes a normal audio clip and mutes the video.

**The preview never keeps time.** For every frame of the screen, `PreviewPlayer` asks where the sound is and shows the project frame that
belongs there. Frames are decoded a few ahead by WebCodecs, outside the page's main thread. When that is too slow, late frames are left
out. Clips are opened a second early so cuts do not wait. Decoded frames are closed as soon as they were shown, and at most a few wait.
Playing backwards decodes half a second at a time forwards and turns it around, in reduced size.

**The preview draws with Canvas 2D on the page.** Decoding is already in the background, and drawing a few pictures is cheap. `FramePainter`
also works in a worker, for video export.

**Still pictures** are clips with `still` set. They can be any length and have no sound.

**Placement is stored in fractions of the canvas**, so a project keeps its layout when its format changes. `geometryOf` in
`core/timeline/placement.ts` is the only place that turns it into positions. Drawing, dragging handles and clicking all use it.

**Dragging makes a draft.** The preview draws the draft at once, and one edit is saved when the mouse is released. That edit
is worked out from the saved project, so quick changes one after another cannot undo each other.

**One painter for everything.** `FramePainter` (`services/video/drawFrame.ts`) draws the preview, saved pictures and, later, finished
videos. Everything is measured in the project's canvas or in parts of the picture, never in pixels of the screen. The browser tests
compare the preview with the same frame saved in full size.

**Colors are changed on the graphics card.** `LookRenderer` puts one picture at a time through a WebGL 2 shader and hands it back to
Canvas 2D. Without WebGL 2, pictures are shown without color effects and the panel says so. Color tables are stored in `project.luts`,
so backups contain them.

**Movement belongs to the clip.** Keyframes are stored in the clip, counted from its start. Cutting a clip keeps the keyframes outside of
it, so what is left moves as before. The always empty `transitions` and `keyframes` lists of the project are gone.

**Transitions are plain functions** from progress to how the two pictures move, fade and are cut off (`core/timeline/motion.ts`).
A new one is a new entry there. A transition has no length of its own: it lasts as long as the two clips overlap.

**Text is drawn as letters, not as a stored picture**, so it is sharp at any size. The typefaces are part of the app, because the ones on
a computer differ and lines would break in other places.

**Lowering music under speech writes volume points** instead of listening while playing. What happens can be seen on the timeline and
changed by hand, and playback and exported files are the same without any extra code. The price is that it has to be done again after the
speech was moved. The limit between speech and silence follows the loudest parts of the recording (`core/timeline/duck.ts`).

**A visualizer is a clip whose picture is worked out from the sound around each frame** (`core/visualizer`). The usual way, an
AnalyserNode, only knows what the speakers play right now. A paused frame, a jump or a video made faster than it plays would then look
different. Here a frame depends only on its time, the sound and the settings: smoothing is the highest value of the last moments, each
lowered by its age, and particles are worked out from the moment they were born. So the preview, saved pictures and the coming video
export agree. The price is that the sound is mixed a second time, in a worker, in parts of 4 seconds of which at most 12 are kept
(`services/visualizer/SoundParts.ts`).

**Each design is a module of its own** in `core/visualizer/templates`. It lists its settings and draws one frame from a `Scene`. The
properties panel is built from that list. To add a design, write its module and add it to `registry.ts`; the project format does not change.

**A video is made in a worker, frame by frame, from the same code as saved pictures** (`services/video/ProjectRenderer.ts`). The preview
may leave frames out to keep up; an export never does. Each clip has a feed that decodes its frames in order, reversed clips a stretch at a
time. Sound is written half a second ahead of the picture, and both begin at the start of a frame, so they stay together however long the
video is. Every step waits for the encoder, so memory does not grow with the length.

**Colors are converted by the app** (`core/video/toVideoColors.ts`). Browsers turn a canvas into full-range video, which players and TVs that
do not expect it show with wrong contrast. The app writes the usual limited range of BT.709. This takes about 12 ms for a Full HD frame.

**MP4 files get MP3 sound where a browser cannot make AAC.** Chrome and Edge on Windows and Mac can. Room for the index is reserved at the
start of the file, so that a video can start playing while it is still being downloaded.

## AI Studio

**Every helper is a module of its own** (`features/ai/helpers.ts` lists them). A helper has a form, finds something out in a worker, and then
changes the project with the same commands as the editor, as one step that can be undone. No other part of the app knows about them.
What can be calculated without a browser is in `core/ai` and has unit tests.

**Models run on the user's device** with ONNX Runtime: Whisper base for speech and MODNet for people. There is no server, account or key.
`services/ai/models.json` pins their versions and SHA-256 sums. `npm run models` fetches them at build time into `public/models`, which is
not in git, in parts of 20 MB because a file on Cloudflare Pages may have 25 MB at most. The app downloads them from its own address when
they are first needed, checks them, and keeps them in the browser's cache storage. `npm run deploy` stops if they are missing.

**One helper works at a time** (`stores/aiStore.ts`), in a worker that is closed afterwards, which gives the memory of the model back.
The models use up to four processor cores. That needs `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`.
The version of ONNX Runtime for graphics cards is not used, as its file is over the limit of Cloudflare Pages.

**Long speech is cut at quiet moments** into pieces of up to 28 seconds, since the model hears 30 at a time. Silent pieces are skipped,
because the model invents words for them.

**A paid service could be added** by replacing a function in `services/ai/requests.ts`. It must go through a Pages Function that holds the
key as a secret and checks who is asking. A key must never be in the frontend.

## Large projects

**Storage gives new objects each time, so what did not change is swapped for the old ones** (`core/project/share.ts`). Components can then tell
by comparing references that a clip is the same, and steps that can be undone share everything but the difference.

**Only clips near the visible part of the timeline exist on the page** (`features/timeline/TrackRow.tsx`), sideways and by track. The scroll
position is passed on in steps of 256 pixels, so that most scrolling needs no work at all.

**The preview may use a smaller copy of a video** (`stores/smallCopyStore.ts`). It has the same frame times and pretends to be of the original's
size (`services/video/resized.ts`), so nothing else has to know. Saved pictures and exports open the original. Copies are a cache: they are
not part of backups and can be deleted at any time.

**Versions are kept in the same transaction as the change that follows them** (`indexedDbProjectRepository.ts`), as the record was stored. A
version is due ten minutes after the last one, or when the change comes after a pause of ten minutes. Media is not copied.

## Cloud sync

**The device stays in charge.** Projects are always edited in IndexedDB, and syncing runs beside that. The server is one Pages Function
(`functions/api`, with the code in `server`) in front of a D1 database, so everything stays on the `pages.dev` address. Without an account no
request is ever made.

**One table decides what happens to a project** (`core/cloud/plan.ts`): the revision here, the version there, and what both were when they
were last the same. Every upload names the version it builds on, and the database refuses it in the same statement if that is no longer the
newest. When both sides changed, the other one is added as a second project. A change always wins over a deletion.

**Steps that belong together share a transaction** (`syncRepository.ts`). A download is only stored if the project still has the revision it
had when syncing began, so an edit made in the meantime is not lost. The project on screen is not replaced while playing, recording or
exporting, and is never deleted.

**The server does not look inside projects.** They are compressed text of at most 1.4 MB. What comes back is checked like any imported file.

**Files have the same ID everywhere**, made from their content. For projects from before 0.16.0, a file with the same kind, size and length
takes the ID that is missing (`mediaStore.ts`).

**Passwords stay in the browser.** It sends a key made with 600,000 rounds of PBKDF2, and the server stores a salted hash of that. This also
fits the 10 ms of processor time of a free Worker. Sessions are random tokens in a `__Host-` cookie, stored as hashes. Changes need the
app's own `Origin`. Tries are counted for each address, and accounts need a sign-up code because the free limits are shared with everything
else in the owner's Cloudflare account.

## Changes from the original specification

| Specification | Now | Reason |
|---|---|---|
| FFmpeg.wasm | Not installed | Added in the phase that first uses them |
| R2 | Not set up | Media files stay on each device until the owner turns R2 on |
| TypeScript, latest | 6.0 | typescript-eslint does not support 7 yet |

Added: `zod` (validation), `idb` (IndexedDB with promises), `react-router`, `react-resizable-panels`, `lucide-react`.

## Security

`public/_headers` sets a strict Content Security Policy for Cloudflare Pages: only the app's own scripts run, and `eval`
is blocked. zod is set to `jitless` because of this. `'wasm-unsafe-eval'` allows only WebAssembly, for the MP3 and FLAC encoders and the AI models. `npm run dev` does not
apply this file, `npm run preview` does.

The cloud part has its own rules, see Cloud sync.
