// PulseBoard core library — pure functions, no DOM, no network.
// Used by the web app and covered by node --test unit tests.

export const STATUSES = ["operational", "degraded", "down", "maintenance"];
export const INCIDENT_STATUSES = ["investigating", "identified", "monitoring", "resolved"];

export const WINDOWS = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

/** Uptime percentage (0–100, 2dp) for checks inside [now-windowMs, now]. null if no checks. */
export function uptimePercent(checks, windowMs, now = Date.now()) {
  if (!Array.isArray(checks)) return null;
  const from = now - windowMs;
  let total = 0;
  let ok = 0;
  for (const c of checks) {
    if (c && typeof c.t === "number" && c.t >= from && c.t <= now) {
      total += 1;
      if (c.ok) ok += 1;
    }
  }
  if (total === 0) return null;
  return Math.round((ok / total) * 10000) / 100;
}

/** Average response time (ms, rounded) of successful checks in window. null if none. */
export function avgResponseMs(checks, windowMs, now = Date.now()) {
  const vals = responseValues(checks, windowMs, now);
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
}

/** 95th percentile response time (ms) of successful checks in window. null if none. */
export function p95ResponseMs(checks, windowMs, now = Date.now()) {
  const vals = responseValues(checks, windowMs, now).sort((a, b) => a - b);
  if (!vals.length) return null;
  const idx = Math.min(vals.length - 1, Math.ceil(0.95 * vals.length) - 1);
  return vals[idx];
}

function responseValues(checks, windowMs, now) {
  if (!Array.isArray(checks)) return [];
  const from = now - windowMs;
  const out = [];
  for (const c of checks) {
    if (c && c.ok && typeof c.ms === "number" && c.ms >= 0 && c.t >= from && c.t <= now) out.push(c.ms);
  }
  return out;
}

/** Latest check (by timestamp) or null. */
export function latestCheck(checks) {
  if (!Array.isArray(checks) || !checks.length) return null;
  return checks.reduce((a, b) => (b.t > a.t ? b : a));
}

/**
 * Current status of a service.
 * Priority: manual override > active incident (down if any incident is
 * investigating/identified, degraded if monitoring) > latest check.
 */
export function currentStatus(service, incidents = []) {
  if (!service) return "down";
  if (STATUSES.includes(service.manualStatus)) return service.manualStatus;
  const active = incidents.filter(
    (i) => i && i.serviceId === service.id && i.status !== "resolved"
  );
  if (active.some((i) => i.status === "investigating" || i.status === "identified")) return "down";
  if (active.some((i) => i.status === "monitoring")) return "degraded";
  const last = latestCheck(service.checks);
  if (!last) return "maintenance";
  if (!last.ok) return "down";
  if (typeof last.ms === "number" && last.ms >= 1500) return "degraded";
  return "operational";
}

const SEVERITY = { operational: 0, maintenance: 1, degraded: 2, down: 3 };

/** Worst status across services ("operational" for an empty list). */
export function aggregateStatus(services, incidents = []) {
  let worst = "operational";
  for (const s of services || []) {
    const st = currentStatus(s, incidents);
    if (SEVERITY[st] > SEVERITY[worst]) worst = st;
  }
  return worst;
}

/** Incident duration in ms. Uses resolvedAt, or `now` if still open. null if invalid. */
export function incidentDurationMs(incident, now = Date.now()) {
  if (!incident || typeof incident.startedAt !== "number") return null;
  const end = typeof incident.resolvedAt === "number" ? incident.resolvedAt : now;
  return Math.max(0, end - incident.startedAt);
}

/** Mean time to resolve (ms) across resolved incidents. null if none resolved. */
export function mttrMs(incidents) {
  const done = (incidents || []).filter(
    (i) => i && i.status === "resolved" && typeof i.resolvedAt === "number" && typeof i.startedAt === "number"
  );
  if (!done.length) return null;
  const total = done.reduce((sum, i) => sum + Math.max(0, i.resolvedAt - i.startedAt), 0);
  return Math.round(total / done.length);
}

/** Human duration: "45m", "2h 10m", "1d 3h". */
export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** Summary object used by dashboard cards and the public preview. */
export function summarize(data, now = Date.now()) {
  const services = data?.services ?? [];
  const incidents = data?.incidents ?? [];
  const counts = { operational: 0, degraded: 0, down: 0, maintenance: 0 };
  for (const s of services) counts[currentStatus(s, incidents)] += 1;
  const allChecks = services.flatMap((s) => s.checks || []);
  return {
    overall: aggregateStatus(services, incidents),
    counts,
    totalServices: services.length,
    activeIncidents: incidents.filter((i) => i.status !== "resolved").length,
    uptime24h: uptimePercent(allChecks, WINDOWS["24h"], now),
    uptime7d: uptimePercent(allChecks, WINDOWS["7d"], now),
    uptime30d: uptimePercent(allChecks, WINDOWS["30d"], now),
    mttr: mttrMs(incidents),
  };
}

/** Validate imported JSON. Returns { ok, errors[] } — never throws. */
export function validateData(data) {
  const errors = [];
  if (!data || typeof data !== "object") return { ok: false, errors: ["Root value must be an object."] };
  if (!Array.isArray(data.services)) errors.push("services must be an array.");
  if (!Array.isArray(data.incidents)) errors.push("incidents must be an array.");
  if (errors.length) return { ok: false, errors };

  const ids = new Set();
  data.services.forEach((s, i) => {
    const at = `services[${i}]`;
    if (!s || typeof s !== "object") return errors.push(`${at} must be an object.`);
    if (!s.id || typeof s.id !== "string") errors.push(`${at}.id must be a non-empty string.`);
    else if (ids.has(s.id)) errors.push(`${at}.id "${s.id}" is duplicated.`);
    else ids.add(s.id);
    if (!s.name || typeof s.name !== "string") errors.push(`${at}.name must be a non-empty string.`);
    if (s.manualStatus != null && !STATUSES.includes(s.manualStatus))
      errors.push(`${at}.manualStatus must be one of ${STATUSES.join(", ")} or null.`);
    if (!Array.isArray(s.checks)) errors.push(`${at}.checks must be an array.`);
    else
      s.checks.forEach((c, j) => {
        if (!c || typeof c.t !== "number" || typeof c.ok !== "boolean")
          errors.push(`${at}.checks[${j}] needs numeric t and boolean ok.`);
        if (c && c.ms != null && (typeof c.ms !== "number" || c.ms < 0))
          errors.push(`${at}.checks[${j}].ms must be a non-negative number.`);
      });
  });

  data.incidents.forEach((inc, i) => {
    const at = `incidents[${i}]`;
    if (!inc || typeof inc !== "object") return errors.push(`${at} must be an object.`);
    if (!inc.id || typeof inc.id !== "string") errors.push(`${at}.id must be a non-empty string.`);
    if (!inc.title || typeof inc.title !== "string") errors.push(`${at}.title must be a non-empty string.`);
    if (!INCIDENT_STATUSES.includes(inc.status))
      errors.push(`${at}.status must be one of ${INCIDENT_STATUSES.join(", ")}.`);
    if (typeof inc.startedAt !== "number") errors.push(`${at}.startedAt must be a timestamp number.`);
    if (inc.resolvedAt != null && typeof inc.resolvedAt !== "number")
      errors.push(`${at}.resolvedAt must be a timestamp number or null.`);
    if (inc.serviceId != null && !ids.has(inc.serviceId))
      errors.push(`${at}.serviceId "${inc.serviceId}" does not match any service.`);
    if (!Array.isArray(inc.updates)) errors.push(`${at}.updates must be an array.`);
  });

  return { ok: errors.length === 0, errors };
}

/** Deterministic sample dataset (fictional services), generated relative to `now`. */
export function sampleData(now = Date.now()) {
  const H = 3600_000;
  // Small seeded PRNG so the sample looks organic but is stable per load day.
  let seed = 42;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const mkChecks = (baseMs, failRate, slowRate) => {
    const checks = [];
    for (let h = 30 * 24; h >= 0; h -= 3) {
      const r = rand();
      const ok = r > failRate;
      const ms = ok ? Math.round(baseMs * (0.7 + rand() * 0.8) * (rand() < slowRate ? 4 : 1)) : null;
      checks.push({ t: now - h * H, ok, ms });
    }
    return checks;
  };
  const services = [
    { id: "sample-web", name: "SAMPLE — Website", description: "Fictional marketing site (sample data)", url: "https://example.com", manualStatus: null, checks: mkChecks(180, 0.01, 0.02) },
    { id: "sample-api", name: "SAMPLE — API", description: "Fictional REST API (sample data)", url: "https://api.example.com", manualStatus: null, checks: mkChecks(240, 0.03, 0.05) },
    { id: "sample-payments", name: "SAMPLE — Payments", description: "Fictional checkout service (sample data)", url: "https://pay.example.com", manualStatus: null, checks: mkChecks(320, 0.015, 0.03) },
    { id: "sample-media", name: "SAMPLE — Media CDN", description: "Fictional media delivery (sample data)", url: "https://cdn.example.com", manualStatus: "maintenance", checks: mkChecks(90, 0.005, 0.01) },
  ];
  const incidents = [
    {
      id: "sample-inc-1", serviceId: "sample-api", title: "SAMPLE — Elevated API error rate",
      status: "monitoring", startedAt: now - 5 * H, resolvedAt: null,
      updates: [
        { t: now - 5 * H, message: "Sample update: investigating elevated 5xx responses." },
        { t: now - 3 * H, message: "Sample update: faulty deploy rolled back, error rate falling." },
        { t: now - 1 * H, message: "Sample update: monitoring recovery before resolving." },
      ],
    },
    {
      id: "sample-inc-2", serviceId: "sample-payments", title: "SAMPLE — Checkout timeouts",
      status: "resolved", startedAt: now - 4 * 24 * H, resolvedAt: now - 4 * 24 * H + 95 * 60000,
      updates: [
        { t: now - 4 * 24 * H, message: "Sample update: checkout requests timing out." },
        { t: now - 4 * 24 * H + 95 * 60000, message: "Sample update: connection pool raised, checkout healthy." },
      ],
    },
  ];
  return { sample: true, services, incidents };
}
