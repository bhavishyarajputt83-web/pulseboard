# PulseBoard

![PulseBoard banner](assets/banner.svg)

**An open-source uptime and incident status board that runs entirely in the browser.** No backend, no account, no API keys, no tracking. Your data never leaves your device — it is stored in `localStorage` and can be exported or imported as JSON at any time.

PulseBoard is built for indie developers, small teams, and open-source maintainers who want a clean status page and incident timeline without paying for a hosted service or running a server.

## Features

- **Service status at a glance** — operational, degraded, down, or maintenance, derived from recorded checks and active incidents (with manual override when you need it).
- **Real uptime math** — 24h / 7d / 30d uptime percentages, average and p95 response times, and 30-day daily status bars, all computed from check history by a tested pure-function library.
- **Response-time charts** — dependency-free inline SVG charts with accessible labels and a data table.
- **Incident timeline** — investigating → identified → monitoring → resolved, with timestamped updates, durations, and mean-time-to-resolve (MTTR) across resolved incidents.
- **Public status page preview** — a clean, read-only view of exactly what visitors would see.
- **Import / export JSON** — validated on import; broken files are rejected with specific error messages, never silently swallowed.
- **Sample dataset** — fictional services, clearly labelled `SAMPLE`, generated locally so you can explore before adding your own data.
- **Accessible, responsive dark UI** — keyboard-focusable controls, aria labels, reduced-motion support, works on phones.

## Quick start

PulseBoard is a static site. Serve the folder with any static server:

```bash
git clone https://github.com/bhavishyarajputt83-web/pulseboard.git
cd pulseboard
npm run serve        # python3 -m http.server 8000
# open http://localhost:8000
```

Or deploy it to GitHub Pages: push to GitHub, then **Settings → Pages → Deploy from a branch → `main` / (root)**.

> Note: opening `index.html` via `file://` will not work in most browsers because the app uses ES modules. Use a local server or GitHub Pages.

## How checks work (honest scope)

PulseBoard deliberately makes **no network requests**. Browsers cannot reliably ping arbitrary services (CORS), and a status page that phones home would defeat the privacy point. Instead you:

1. Record checks manually (up/down + response time) from the service detail view, or
2. Import check history as JSON from your own monitoring script, cron job, or CI.

The JSON format is documented in [`docs/DATA-FORMAT.md`](docs/DATA-FORMAT.md). A tiny cron script that appends checks and commits the JSON to your Pages repo turns PulseBoard into a fully automated, zero-cost status page.

## Architecture

```
index.html          Page structure, dialogs
styles.css          Dark professional theme, responsive layout
app.js              UI rendering, localStorage, import/export
src/pulseboard.js   Pure library: uptime, status, MTTR, validation, sample data
test/               node --test unit tests for the library
docs/               Data format and roadmap
assets/             Original SVG logo and banner
```

The library has no DOM or network dependencies, so the same code that renders the board is unit-tested in Node:

```bash
npm test
```

## Status rules

Current status is decided in this order: **manual override → active incident** (investigating/identified = down, monitoring = degraded) **→ latest check** (failed = down, response ≥ 1500 ms = degraded, otherwise operational; no checks = maintenance).

## Privacy

Everything stays in your browser. There are no analytics, no external fonts, no CDNs, and no network calls in the app code.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please keep the zero-dependency, no-network principles intact.

## License

[MIT](LICENSE) © Bhavishya Rajput
