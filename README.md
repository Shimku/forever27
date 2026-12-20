# Forever27

Live at https://forever27.vercel.app

![Forever27 wall in light mode](docs/screenshots/board-light.png)

![Forever27 wall in dark mode](docs/screenshots/board-dark.png)

![Inspect view of a starter widget](docs/screenshots/inspect-luxor.png)

Forever27 is a public wall for 2027. You get one prompt to make a widget, and once you lock it in, it stays on the wall for good. It was built for Merry Shipmas 2026 (Open Build, with Shelled AI and Luxor Agent Cloud).

## What it does

- The wall is a 52 x 39 grid, 2,027 playable cells, with a few starter widgets already on it: Snake 27, Milo, the Mechanical Synth Pad, Voxel Stack and more. Pan and zoom around, and click any widget to play with it.
- Hit **Pick a plot** and drag a box on the empty grid. Plots go from 1x1 up to 5x5.
- Describe the widget you want. The model writes a self-contained HTML/JS widget for that plot.
- You see it as a live preview first. You get 3 tries, and every try is saved as a draft, so the **Try 1**, **Try 2** and **Try 3** pills let you flip back to an earlier one.
- Drag the preview to move it to a different spot, then hit **Lock in forever** to put it on the wall permanently.
- No sign-in. Visitors are recognised by a cookie.
- Light snow drifts over the board. Tap the FOREVER27 logo for a small winter surprise.

Every widget runs in a sandboxed iframe with a strict Content Security Policy, and nothing reaches a preview or the wall until it passes the checks below.

## Luxor Agent Cloud verification

Every generated widget is run in headless Chrome through Playwright inside an isolated Luxor Agent Cloud sandbox before it is shown as a preview or committed to the wall. The sandbox receipt on each tile shows the Luxor sandbox id and the check results.

Where to look:

| File | What it does |
| --- | --- |
| [`lib/verify/luxor.ts`](lib/verify/luxor.ts) | Talks to Luxor. `luxorConfigured()` checks for a Luxor key. `verifyInLuxor()` calls `sandbox.createAndWait()` with `snapshotId` set to `LUXOR_CHROME_SNAPSHOT_ID`, so the sandbox boots from a snapshot that already has Chrome and `playwright-core` installed, with `allowInbound: false`. It writes the job, `harness.html` and `verify.mjs` into the sandbox, runs `node /home/tenki/verify/verify.mjs`, reads back the JSON result and the preview screenshot, and closes the session. Boot, run and total time are recorded. |
| [`scripts/bake-luxor-snapshot.mjs`](scripts/bake-luxor-snapshot.mjs) | Builds that snapshot (`npm run bake:luxor`). It starts a builder sandbox, installs Google Chrome and `playwright-core`, smoke tests a headless launch, then calls `createSnapshotAndWait()` and prints the snapshot id. |
| [`lib/verify/verify.mjs`](lib/verify/verify.mjs) | The runtime check itself. It serves `harness.html`, loads the widget into a sandboxed iframe through `srcdoc`, and runs it twice: once at the size it has on the grid, once at its larger modal size. |
| [`lib/verify/index.ts`](lib/verify/index.ts) | `verifyWidget()` sends the job to Luxor when a key is set. If Luxor errors, or no key is set, it falls back to the same `verify.mjs` run locally (`lib/verify/local.ts`), and the result is marked `local_preflight` instead of `luxor`. |
| [`lib/scan.ts`](lib/scan.ts) | `scanHtml()` is the static scan that runs before the browser check. It rejects external scripts and stylesheets, `fetch`, `XMLHttpRequest`, `WebSocket`, storage and cookie access, `alert`/`confirm`/`prompt`, `window.open`, reaching into the parent page, incomplete documents and unclosed script tags. Widgets that pass get a strict CSP and a small guard script injected. |
| [`app/api/preview/route.ts`](app/api/preview/route.ts) | The preview endpoint. It checks the plot, rate limits and the 3-try quota, then calls `runPreview()` in [`lib/pipeline.ts`](lib/pipeline.ts). |
| [`lib/pipeline.ts`](lib/pipeline.ts) | `runPreview()` runs the full pipeline: generate, static scan, Luxor verification, one repair attempt if a check fails, then verification again. Only a widget that passes is saved as a draft and returned as a preview. |
| [`app/api/commit/route.ts`](app/api/commit/route.ts) | **Lock in forever**. It only accepts a draft that already passed verification, and copies it onto the wall at the chosen spot. |

The 7 checks, run at both sizes:

1. `loaded`: the widget iframe loaded.
2. `noConsoleErrors`: no `console.error` calls.
3. `noPageErrors`: no uncaught errors or unhandled promise rejections.
4. `nonBlank`: the widget actually drew something.
5. `noOverflow`: nothing spills outside the plot.
6. `noNetwork`: no network requests were attempted.
7. `interactive`: clicking, dragging or pressing Space changes the widget, judged by a DOM and screenshot diff.

Playwright clicks the middle of the widget, then its buttons and other controls, then tries a drag and the Space key. A widget passes only if all 7 checks pass at both sizes.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. Without `DATABASE_URL`, local development uses SQLite in `data/`. Without an LLM key, it falls back to built-in demo widgets. Without a Luxor key, verification runs the same checks in a local headless Chrome.

## Environment variables

Copy `.env.example` and fill in what you need. Names only, no values here.

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string. Required in production. |
| `COOKIE_SECRET` | At least 16 characters. Required in production. |
| `ANTHROPIC_API_KEY` | Generates the widgets. |
| `LUXOR_API_KEY` | Runs verification in Luxor Agent Cloud sandboxes. |
| `LUXOR_CHROME_SNAPSHOT_ID` | The Chrome + Playwright snapshot to boot sandboxes from. |
| `ADMIN_SECRET` | Optional admin access. |

`.env.example` lists a few more optional tuning knobs, such as daily caps and the model name.

To set up the database:

```bash
npm run db:push
npm run db:seed
```

## Checks

```bash
npm run typecheck
npm run lint:emdash
npm run build
```

## Lab

`/lab` shows 104 widgets generated during testing, with pass rates and repair counts from `data/lab-board.json`.
