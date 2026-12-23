# Features

Status: **Done** means built and tested. **Planned** means not built.

## Done (Phase 1)

| Feature | Notes |
|---|---|
| Dashboard | Start from a format, recent projects, workspaces, browser feature check |
| Create a project | Name, canvas (5 presets or custom), frame rate, sample rate, starting workspace |
| Project library | Search, sort, open, rename, duplicate, delete with confirmation |
| Rename in the top bar | Enter saves, Escape cancels |
| Project settings | Editable from the editor workspaces, saved at once |
| Saving on this device | IndexedDB, with honest saved, saving and failed states |
| Project format v1 | Validated, versioned, ready for migrations |
| Six workspaces | Open from the top bar, or the bottom bar on phones. Each lists its planned tools |
| Editor panels | Resize, collapse and remember sizes on large screens. Stacked on small screens |
| Error handling | Crashed screens, blocked storage, damaged projects, unknown pages |

## Done (Phase 2)

| Feature | Notes |
|---|---|
| Import | MP3, WAV, FLAC, Ogg, AAC/M4A, MP4, MOV, WebM, MKV, PNG, JPEG, WebP, GIF, AVIF. File picker or drag and drop |
| Content checks | Files are recognized by content, not name. Limit of 4 GB each. Free space is checked first |
| Background reading | In a Web Worker, one file at a time, with progress and cancel |
| Thumbnails | Videos and images |
| Details and preview | Length, dimensions, frame rate, codecs, and playback with the browser's own player |
| Search, filter, sort, rename, delete | Deleting warns when projects use the file |
| Duplicate detection | The same file is stored once |
| Project media | Each project has its own set, taken from the shared library. Missing files are shown |
| Storage use | Library size and free space |
| Project backup | Save and open a `.mcsproj` file with the project and its media |

## Done (Phase 3)

| Feature | Notes |
|---|---|
| Audio timeline | Add a project's audio files one after another on one track. Remove a clip. Saved with the project |
| Playback | Play, pause, jump and scrub. Decoded a few seconds ahead, so long files start quickly |
| Seamless joins | No gaps or clicks between blocks or neighbouring clips, also when sample rates differ |
| Waveforms | Mono and stereo, made in a Web Worker and saved on the device |
| Playhead and clock | Follow the sound itself, and the view turns pages while playing |
| Zoom | Buttons, `Ctrl` + mouse wheel, and Fit |
| Playback keys | `Space`, `Home`, `End`, arrows (`Shift` for 5 seconds), `+`, `-`, `Delete` |

## Pending (part of the interface, not built yet)

| Feature | Phase |
|---|---|
| Undo and redo | 4 |
| Keyboard shortcuts for editing | 4 |
| Beginner onboarding tour | 4 |
| Replace a missing file with a new copy | 4 |
| HEIC photos, album art from audio files | Not scheduled |

## Planned

| Area | Phase |
|---|---|
| Audio editing | 4 |
| Multitrack audio | 5 |
| Audio effects, recording, analysis | 6 |
| Audio export | 7 |
| Video preview and timeline | 8 |
| Video editing | 9 |
| Text, transitions, effects | 10 |
| Combined audio and video editing | 11 |
| Music visualizer | 12 |
| Video rendering and export | 13 |
| AI Studio | 14 |
| Optimization, optional cloud sync | 15 |
