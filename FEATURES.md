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

## Done (Phase 4)

| Feature | Notes |
|---|---|
| Undo and redo | Every timeline edit, up to 200 steps, until the project is closed or reloaded |
| Move and trim | By dragging. Edges snap to other clips and the playhead. Exact start times in the Clip panel |
| Split and join | A split cannot be heard. Join works on touching pieces of the same recording |
| Time selection | Drag across a waveform, or set both ends at the playhead |
| Cut, copy, paste, duplicate, delete | On a clip or a selection. Pasting and deleting move what follows. Works between projects |
| Silence, keep selection | Silence keeps the time empty |
| Fade in and out | By dragging, with a button, or as exact seconds |
| Crossfade | Overlap two clips, or use the button |
| Reverse | A clip or a selection |
| Editing keys and guide | `S`, `Ctrl` + `Z`/`Y`/`X`/`C`/`V`/`D`/`A`, `Delete`, `[`, `]`, `Esc`. The **?** button explains everything |
| Replace a missing file | Keeps all edits |

## Done (Phase 5)

| Feature | Notes |
|---|---|
| Multiple audio tracks | Up to 32. Rename, reorder by dragging or menu, delete |
| Mute, solo and lock | A locked track refuses every edit and says why |
| Volume and pan | -60 to +12 dB. Heard at once while dragging. Double-click resets |
| Clips between tracks | By dragging or in the Clip panel |
| Snap to grid | Follows the zoom level |

## Done (Phase 6)

| Feature | Notes |
|---|---|
| Effects | 15, on a track or the whole mix, in any order: graphic and parametric equalizer, high-pass, low-pass, amplify, compressor, limiter, noise gate, reverb, echo, delay, chorus, flanger, stereo width, noise reduction |
| Live preview | Sliders are heard while dragging. Each effect can be switched off to compare |
| Clip sound | Volume, normalize, speed from 25% to 400% with or without changing the pitch, and pitch by up to 12 semitones |
| Recording | Mono or stereo, choice of microphone, pause and continue, play along with the project, hear yourself. Saved as 24-bit WAV |
| Level meters | For the mix and the microphone, with a light that stays on after clipping |
| Analysis | Spectrum, spectrogram, peak, RMS, loudness (LUFS), clipping, pauses and tempo, for a clip, a selection or the whole mix |

## Done (Phase 7)

| Feature | Notes |
|---|---|
| Audio export | WAV (16, 24, 32-bit float), MP3, FLAC. M4A and Ogg Opus where the browser can make them |
| What to export | Full mix, one track, or every track as its own file, for the whole project or a part |
| Options | Quality, stereo or mono, normalize, artist name. Remembered per project |
| Background export | Progress and cancel. Work on in other workspaces meanwhile |
| Clipping warning | After an export whose peaks were cut off |
| Add to project media | Use an export as a new sound, for example to join different recordings |

## Done (Phase 8)

| Feature | Notes |
|---|---|
| Video and images on the timeline | Several video tracks in front of each other. Move, trim, split, join, copy, delete, reverse, speed and undo work as for sound |
| Adding files | Drop them on a track, on the preview or on the list, from the computer or from the list. Buttons do the same |
| Layers | Text, video and audio each have their place on the timeline from the start. Add as many tracks as needed |
| Preview | Follows the sound, while playing, jumping and dragging the playhead. Frame by frame, and full screen |
| Pictures on clips | Made in the background, only for what is on screen |
| Sound of videos | Stays with its picture. Detach it to edit it by itself, switch it off, or use only the sound in Audio Studio |
| Dissolve | Where two clips overlap |
| Animated GIFs | Move and repeat, in browsers with ImageDecoder. Others show the first picture |
| Browsers without frame decoding | Fall back to the built-in player, with fewer frames per second |

## Done (Phase 9)

| Feature | Notes |
|---|---|
| Move, resize and turn a picture | By dragging in the preview, or with sliders in the Clip panel. Sticks to the middle and to right angles |
| Crop, mirror, turn by 90°, opacity | In the Clip panel |
| Fit inside or fill the canvas | In the picture's own shape, never stretched |
| Freeze frame | Holds the picture under the playhead. Any length |
| Speed, reverse, split, trim, duplicate | For picture and sound together. Backwards the preview is less sharp |

## Done (Phase 10)

| Feature | Notes |
|---|---|
| Titles, lower thirds, subtitles, watermarks | On their own tracks, always in front. Six typefaces, outline, shadow and box. Text can appear letter by letter |
| Subtitle files | Reads .srt and .vtt, writes .srt. Formatting inside the text is left out |
| Transitions | Dissolve, fade, wipe, slide, push, zoom and circle, where two clips overlap |
| Appear and disappear | For every picture and text, with its own length |
| Colors | Exposure, brightness, contrast, saturation, white balance, shadows, highlights, two-color tone and seven filters |
| Color files (LUT) | Three-dimensional .cube files, saved in the project |
| Blur, sharpen, green screen | Needs WebGL 2, like all color effects |
| Keyframes | For size, place, rotation and opacity |
| Save the current picture | As a PNG in the full size of the project |

## Done (Phase 11)

| Feature | Notes |
|---|---|
| Volume over time | Points on the clip, set with the diamond next to Volume or dragged on the timeline. Heard in playback and in exported audio |
| Lower music under speech | Finds where someone speaks on one track and turns another one down there. Sets ordinary volume points |
| Background music | Repeats or shortens a sound to end with the pictures, with a fade out |
| Sound effects and overlays | Any file can be added at the playhead, on a track with room |
| Voiceover | The recorder is in Video Studio too, and the picture plays along |

## Done (Phase 12)

| Feature | Notes |
|---|---|
| Thirteen visualizer designs | Frequency bars, circular spectrum, radial bars, horizontal spectrum, waveform, oscilloscope, particles, geometric shapes, equalizer lights, moving background, album cover, dancing text, lyrics |
| Seventeen ready-made styles | Every setting can be changed afterwards |
| Reaction to sound | Bass, midrange and treble sensitivity, smoothness, frequency range, FFT size 1024 to 16384. Listens to the whole mix or to one track |
| Colors and movement | Three-color gradient by place or loudness, glow, animation speed |
| Lyrics | Typed, or from .lrc, .srt, .vtt and .txt files. Times can be set by pressing a button along with the song |
| Background and logo | An image or a silent, repeated video behind everything, an image in the corner |
| Visualizers are clips | They can be cut, trimmed, moved, layered, animated and graded like other pictures |

Saved pictures are full size, up to 4K.

## Done (Phase 13)

| Feature | Notes |
|---|---|
| Video export | MP4 (H.264) and WebM (VP9), with text, transitions, effects, visualizers and the whole mix. Uses other codecs where a browser lacks these |
| Sizes | The project's own, 480p, 720p, 1080p, 1440p and 4K, in the shape of the project. Only sizes that the browser can make |
| Quality | Three levels, with an estimate of the file size |
| Part of a project | From one time to another, or what is selected on the timeline |
| Progress | Percent and time left. Editing can go on meanwhile |
| Queue | Audio and video exports wait for each other. Each can be cancelled |
| Watch the result | The finished file plays in the Export Center, and can be added to the project |

## Done (Phase 14)

Everything runs on the user's device. Nothing is uploaded, and the rest of the app does not depend on it.

| Feature | Notes |
|---|---|
| Automatic subtitles | From speech, for a track or everything. Twenty languages to choose from, or found out. Best in English, and clearly weaker in languages such as Bengali. Can translate to English and save as text |
| Remove pauses | Finds silence with adjustable limits, shows how much would go, and cuts all tracks alike so that they stay together |
| Clean up a voice | Finds a moment without speech, learns the noise and adds the effects against it |
| Vocals | Turns down or keeps what is in the middle of a stereo song. Not a full separation of instruments |
| Cut to the beat | Makes the clips of a track last a number of beats |
| Remove the background | People in photos and videos. The result is a new file; the sound and the original stay |
| Automatic reframing | Fills the project's shape and follows people, or movement if there are none, with keyframes |
| Split into scenes | Finds cuts to the exact frame |
| Improve light and color | Sets exposure, contrast and white balance with the usual sliders |
| Models | Downloaded once from this site, checked, kept on the device, and removable |

## Done (Phase 15)

| Feature | Notes |
|---|---|
| Large projects | Tested with 1200 clips on 24 tracks |
| Smaller copies of large videos | For anything clearly above Full HD at 60 pictures a second. Made while nothing plays or is exported. Can be turned off, which deletes them |
| Preview sharpness | Full, half or quarter |
| Earlier versions | Up to 30 for each project, about ten minutes of editing apart, in the menu of a project |

## Done (cloud sync)

| Feature | Notes |
|---|---|
| Accounts | Name and password, no email address. A recovery code replaces a forgotten password. Creating one needs a sign-up code |
| Synced projects | A few seconds after each edit, every two minutes, and when the app is opened or left |
| Changes in two places | Both are kept, as two projects |
| Files on another device | Not uploaded. Importing the same file is enough |

## Pending (part of the interface, not built yet)

| Feature | Phase |
|---|---|
| HEIC photos, album art from audio files | Not scheduled |

## Planned

| Area | Phase |
|---|---|
| Text to speech, sharper video from small files | Open. Free models are too large or not free for every use |
| Media files in the cloud | Needs Cloudflare R2 |
