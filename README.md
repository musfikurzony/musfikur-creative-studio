# Musfikur Creative Studio

Create. Edit. Visualize.

A browser-based audio and video editor, built one tested milestone at a time.
**Current release: 0.16.0, optional cloud sync.** You can create projects, import media, record, add effects, and cut, arrange, fade, mix and export audio on
several tracks with undo. Videos and images can be put on the timeline and watched in sync with the sound, and cropped, moved, resized, turned and frozen, with titles, subtitles, transitions, color effects and movement. Music can follow the picture and get quieter under speech. Projects can be exported as MP4 or WebM up to 4K. Optional AI helpers write subtitles, remove pauses and backgrounds, and more, all on the user's own device.
See [FEATURES.md](FEATURES.md) for what works today and [ROADMAP.md](ROADMAP.md) for what comes next.

## Run it on your Windows computer

1. Install **Node.js 24 LTS** from <https://nodejs.org> (22.22 or newer also works). Accept the default options.
2. Open the `musfikur-creative-studio` folder in File Explorer.
3. Click the address bar at the top of the window, type `cmd` and press Enter. A black window opens in the right folder.
4. Run these commands one at a time:

```bat
npm install
```

```bat
npm run dev
```

5. Open <http://localhost:5173> in Chrome or Edge.

To stop the app, click the black window and press `Ctrl` + `C`. Next time you only need `npm run dev`.

## Check that everything works

| Command | What it does |
|---|---|
| `npm run check` | Code rules, unit tests and a production build |
| `npx playwright install chromium` | Downloads the test browser. Needed once |
| `npm run e2e` | Opens a real browser and tests the app on desktop and mobile sizes |
| `npm run preview` | Runs the production build with cloud sync at <http://localhost:4173>. Run `npm run build` first. The sign-up code there is `local-test` |

## Put it online (Cloudflare Pages)

First time only, log in. A browser window opens and asks for permission:

```bat
npx wrangler login
```

Then, every time you want to publish:

```bat
npm run deploy
```

The Cloudflare project already exists, so this only uploads a new version. The address is <https://musfikur-creative-studio.pages.dev>. The project name is set in `wrangler.toml`.

This also updates the cloud database (Cloudflare D1), whose tables are described in `migrations`.

People need a sign-up code to create an account. To change it, run this and type the new code when asked, then publish again:

```bat
npx wrangler pages secret put SIGNUP_CODE
```

This project uses *Direct Upload*: publishing happens when you run the command. Cloudflare cannot switch a Direct Upload
project to automatic GitHub publishing later. If you want that, create a new Pages project connected to GitHub, with
build command `npm run build` and output folder `dist`.

To run the browser tests against the live site:

```bat
set E2E_BASE_URL=https://musfikur-creative-studio.pages.dev&& npx playwright test
```

The tests of cloud sync are skipped there unless `E2E_SIGNUP_CODE` is set too. They delete the accounts they create.

## Get the code from GitHub

Install Git from <https://git-scm.com>, open `cmd` in the folder where you keep your work, then run:

```bat
git clone https://github.com/musfikurzony/musfikur-creative-studio.git
```

To send your own changes back, run these inside the project folder, one at a time:

```bat
git add -A
```

```bat
git commit -m "Describe what you changed"
```

```bat
git push
```

GitHub runs all the checks on every push (`.github/workflows/ci.yml`). Pushing does not publish the site; `npm run deploy` does.

## Where your projects are kept

In this browser, on this device (IndexedDB). Nothing is uploaded. Importing makes a copy, so your original files are never
changed. Clearing the browser's site data deletes your projects and media, and they do not appear in other browsers.

**Make backups.** On the Projects page, open a project's three-dot menu and choose *Save backup*. You get one `.mcsproj` file
with the project and its media. *Open backup* restores it here or on another computer.

## More documentation

- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organized, and why
- [CHANGELOG.md](CHANGELOG.md): what changed in each release
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): open-source licenses

## Credits

Designed and owned by Musfikur Rahman. © 2026 Musfikur Rahman. All rights reserved.

The open-source parts the app uses keep their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
