# Contributing to PulseBoard

Thanks for your interest! PulseBoard is intentionally small: zero dependencies, no build step, no network calls.

## Principles

1. **No backend, no tracking.** The app must never make network requests.
2. **Pure library, thin UI.** Calculations live in `src/pulseboard.js` as pure functions with unit tests; `app.js` only renders and persists.
3. **Honest data.** Sample data stays clearly labelled `SAMPLE`. Never add fake metrics, badges, or testimonials.
4. **Accessible by default.** Keyboard focus, aria labels, sufficient contrast, reduced-motion support.

## Getting started

```bash
npm run serve   # http://localhost:8000
npm test        # node --test
```

## Pull requests

- Add or update tests for any library change.
- Keep the UI dependency-free (plain HTML/CSS/JS, inline SVG).
- Describe what changed and how you verified it.
