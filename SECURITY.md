# Security Policy

PulseBoard runs entirely in the browser and makes no network requests. Data is stored only in your browser's `localStorage`.

- Imported JSON is validated before use and rendered with HTML escaping to prevent script injection from crafted files.
- If you find a vulnerability (for example an XSS path via imported data), please open a GitHub issue describing it, or contact the maintainer privately through GitHub if disclosure would put users at risk.
- Only the latest version on the `main` branch is supported.
