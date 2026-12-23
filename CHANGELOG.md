# Changelog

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
