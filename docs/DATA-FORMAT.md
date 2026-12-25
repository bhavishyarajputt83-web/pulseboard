# Data format

PulseBoard imports and exports a single JSON object:

```json
{
  "sample": false,
  "services": [
    {
      "id": "website",
      "name": "Website",
      "description": "Marketing site and blog",
      "url": "https://example.com",
      "manualStatus": null,
      "checks": [
        { "t": 1766707200000, "ok": true, "ms": 182 },
        { "t": 1766710800000, "ok": false, "ms": null }
      ]
    }
  ],
  "incidents": [
    {
      "id": "inc-1",
      "serviceId": "website",
      "title": "Elevated error rate",
      "status": "monitoring",
      "startedAt": 1766707200000,
      "resolvedAt": null,
      "updates": [
        { "t": 1766707200000, "message": "Investigating elevated 5xx responses." }
      ]
    }
  ]
}
```

## Fields

- `sample` — `true` only for the built-in fictional dataset; the UI shows a SAMPLE banner.
- `services[].id` — unique string. `manualStatus` is `null` (automatic) or one of `operational`, `degraded`, `down`, `maintenance`.
- `checks[].t` — Unix timestamp in milliseconds. `ok` — boolean. `ms` — response time in milliseconds, or `null` for failed checks.
- `incidents[].status` — one of `investigating`, `identified`, `monitoring`, `resolved`.
- `incidents[].serviceId` — must match a service `id`, or be `null` for a board-wide incident.

Imports are validated field by field; invalid files are rejected with specific error messages and your existing data is left untouched.
