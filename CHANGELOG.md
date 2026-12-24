# Changelog

## 0.16.1 (2026-12-24)

- Signing out finishes even when the page is closed right after the click

## 0.16.0 (2026-12-24): cloud sync

- Optional accounts: work on the same projects on several devices. Without an account the app never contacts the cloud
- A project changed on two devices at once is kept twice, so no work is lost
- Files are recognized on every device: import the same file, and a synced project finds it. Media itself is not uploaded
- A list of the files that are not on this device, in the Audio and Video Studio

## 0.15.0 (2026-12-23), Phase 15: optimization

- Large projects are much quicker: only clips on screen are drawn, and an edit redraws only what it changed
- Undo needs far less memory in large projects
- Smaller copies of 4K and other heavy videos for the preview, made in the background. Exports use the originals
- Choice of preview sharpness: full, half or quarter
- Earlier versions of a project, kept by themselves about every ten minutes, can be restored
- Performance tests with a project of 1200 clips on 24 tracks

## 0.14.0 (2026-12-23), Phase 14: AI Studio

- Nine optional helpers that run on the user's device, without an account, costs or keys
- Automatic subtitles in many languages, with translation to English and saving as text
- Removing pauses, cleaning up a voice, turning vocals down or keeping only them, and cutting to the beat
- Removing the background of photos and videos of people, and automatic reframing
- Splitting a finished video into its scenes, and improving light and color
- Two effects for the Audio Studio: Reduce vocals and Isolate voice

## 0.13.1 (2026-12-23)

- Fixed: a file with a long name pushed its buttons out of the Tools panel, so it could not be added to the timeline
- Fixed: dragging a picture in the preview could stop at once when text on the page was selected
- Files can be dropped straight onto the timeline or the preview, from the computer or from the list
- The timeline always shows a place for text, pictures and sound, also when it is empty
- Files in the Media Library have an “Add to timeline” button
- Text tracks can be added by hand
- The version number and credit are shown on every page, and an open page tells when a newer version is online

## 0.13.0 (2026-12-23), Phase 13: video export

- Export projects as MP4 or WebM, from 480p to 4K, whole or in part
- A queue for audio and video exports, with time left and a cancel button for each
- Finished videos can be watched in the Export Center
- Pages start at their top on phones
- Project format version 10. Older projects are converted when opened

## 0.12.0 (2026-12-23), Phase 12: music visualizer

- Thirteen designs and seventeen ready-made styles that move with the sound of the project
- Sensitivity, smoothness, frequency range, FFT size, colors, glow and speed, and a choice of the track to listen to
- Lyrics from text or files, and setting their times by ear
- Background images and videos, album covers and logos
- Project format version 9. Older projects are converted when opened

## 0.11.1 (2026-12-23)

- Small text in the preview is no longer moved onto whole pixels, so it matches the finished picture more closely

## 0.11.0 (2026-12-23), Phase 11: sound with picture

- Volume points on clips, which can be dragged on the timeline
- Lower music under speech
- Fill music to the end of the video
- Add files at the playhead
- Record a voiceover in Video Studio
- The sample project of the specification is part of the browser tests

## 0.10.0 (2026-12-23), Phase 10: text, transitions and effects

- Text tracks with titles, lower thirds, subtitles and watermarks, and six typefaces
- Import .srt and .vtt subtitles, and save them as .srt
- Sixteen transitions, and ways for pictures and text to appear and disappear
- Color settings, filters, .cube color files, blur, sharpen and green screen
- Keyframes for size, place, rotation and opacity
- Save the picture in the preview as a PNG
- Project format version 8. Older projects are converted when opened

## 0.9.0 (2026-12-23), Phase 9: video editing

- Move, resize and turn pictures by dragging them in the preview
- Crop, mirror, turn by 90°, fit or fill the canvas, and opacity
- Freeze frame
- The preview no longer reports a picture as final while the frame after a pause is still being decoded
- Project format version 7. Older projects are converted when opened

## 0.8.0 (2026-12-23), Phase 8: video preview and timeline

- Put videos, images and GIFs on video tracks, with pictures along each clip
- A preview that stays in sync with the sound, with frame steps and full screen
- Videos keep their own sound, which can be detached or switched off
- Use the sound of a video in Audio Studio
- Overlapping clips dissolve
- Project format version 6. Older projects are converted when opened

## 0.7.0 (2026-12-23), Phase 7: audio export

- Export WAV, MP3 and FLAC, and M4A or Ogg Opus where the browser supports it
- Full mix, single tracks or all tracks as files, for the whole project or a part
- Normalize, progress, cancel, and a warning when the mix is too loud
- Put an exported file back into the project
- Licenses of all libraries are listed in `/licenses.txt`
- Project format version 5. Older projects are converted when opened

## 0.6.0 (2026-12-23), Phase 6: effects, recording and analysis

- 15 effects for tracks and the whole mix, adjustable while playing
- Clip volume, normalize, speed and pitch
- Microphone recording onto the timeline, with pause, play along and a level meter
- Sound analysis: spectrum, spectrogram, loudness, clipping, pauses and tempo
- Project format version 4. Older projects are converted when opened

## 0.5.0 (2026-12-23), Phase 5: multitrack audio

- Up to 32 audio tracks that can be named, reordered and deleted
- Mute, solo, lock, volume and pan, all changeable while playing
- Drag clips between tracks, and snap to the time grid
- More room for the timeline on phones
- Project format version 3. Older projects are converted when opened

## 0.4.0 (2026-12-23), Phase 4: audio editing

- Move, trim, split, join, cut, copy, paste, duplicate, delete, silence, reverse and fade clips
- Select part of a sound, and crossfade by overlapping two clips
- Undo and redo, editing shortcuts, a Clip panel and an editing guide
- Replace a missing file without losing edits
- Changed: deleting a clip now moves the following clips up. Use Silence to keep the gap
- Fixed: removing a file that is used on the timeline showed the wrong reason
- Project format version 2. Older projects are converted when opened

## 0.3.0 (2026-12-23), Phase 3: audio playback and waveforms

- Audio Studio has a timeline: add audio files, play, pause, jump, scrub and zoom
- Waveforms for mono and stereo sound, saved so they appear at once next time
- Playback keys: Space, Home, End, arrows, plus, minus and Delete
- The timeline also shows in the other editors
- Database version 3. Projects and media from earlier versions are kept

## 0.2.0 (2026-12-23), Phase 2: media library

- Import audio, video and images, with content checks, progress and cancel
- Thumbnails, details, preview, search, filters, rename and delete
- Media added to a project while it is open, with missing files shown
- Project backups: save and open `.mcsproj` files
- Database version 2. Projects from 0.1.0 are kept
- Fixed: opening the site during an update could leave it broken until the browser cache was cleared
- Added Mediabunny for reading media files

## 0.1.0 (2026-12-23), Phase 1: foundation

- Dashboard, project creation screen and project library
- Six workspaces with their planned features, and a resizable editor layout
- Project format version 1 with validation and migrations
- Saving to IndexedDB
- Error screens for crashes, blocked storage and damaged data
- Unit tests, browser tests, and automatic checks for GitHub
- Cloudflare Pages setup with security headers
