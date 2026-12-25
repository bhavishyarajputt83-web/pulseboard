import { test } from "node:test";
import assert from "node:assert/strict";
import {
  uptimePercent, avgResponseMs, p95ResponseMs, latestCheck, currentStatus,
  aggregateStatus, incidentDurationMs, mttrMs, formatDuration, summarize,
  validateData, sampleData, WINDOWS,
} from "../src/pulseboard.js";

const NOW = 1_800_000_000_000;
const H = 3600_000;
const checks = [
  { t: NOW - 1 * H, ok: true, ms: 100 },
  { t: NOW - 2 * H, ok: true, ms: 200 },
  { t: NOW - 3 * H, ok: false, ms: null },
  { t: NOW - 30 * H, ok: true, ms: 300 },
];

test("uptimePercent respects window and rounds to 2dp", () => {
  assert.equal(uptimePercent(checks, WINDOWS["24h"], NOW), 66.67);
  assert.equal(uptimePercent(checks, WINDOWS["7d"], NOW), 75);
  assert.equal(uptimePercent([], WINDOWS["24h"], NOW), null);
  assert.equal(uptimePercent(null, WINDOWS["24h"], NOW), null);
});

test("avg and p95 response ignore failures and out-of-window checks", () => {
  assert.equal(avgResponseMs(checks, WINDOWS["24h"], NOW), 150);
  assert.equal(p95ResponseMs(checks, WINDOWS["24h"], NOW), 200);
  assert.equal(avgResponseMs([{ t: NOW, ok: false, ms: null }], WINDOWS["24h"], NOW), null);
});

test("latestCheck picks max timestamp", () => {
  assert.equal(latestCheck(checks).t, NOW - H);
  assert.equal(latestCheck([]), null);
});

test("currentStatus priority: manual > incident > latest check", () => {
  const svc = { id: "a", name: "A", manualStatus: null, checks };
  assert.equal(currentStatus(svc, []), "operational");
  assert.equal(currentStatus({ ...svc, manualStatus: "maintenance" }, []), "maintenance");
  const inc = [{ id: "i1", serviceId: "a", title: "x", status: "investigating", startedAt: NOW, resolvedAt: null, updates: [] }];
  assert.equal(currentStatus(svc, inc), "down");
  assert.equal(currentStatus(svc, [{ ...inc[0], status: "monitoring" }]), "degraded");
  assert.equal(currentStatus(svc, [{ ...inc[0], status: "resolved" }]), "operational");
  assert.equal(currentStatus({ id: "b", name: "B", checks: [{ t: NOW, ok: false, ms: null }] }, []), "down");
  assert.equal(currentStatus({ id: "c", name: "C", checks: [{ t: NOW, ok: true, ms: 2000 }] }, []), "degraded");
  assert.equal(currentStatus({ id: "d", name: "D", checks: [] }, []), "maintenance");
});

test("aggregateStatus returns worst", () => {
  const a = { id: "a", name: "A", checks: [{ t: NOW, ok: true, ms: 50 }] };
  const b = { id: "b", name: "B", manualStatus: "degraded", checks: [] };
  assert.equal(aggregateStatus([a, b], []), "degraded");
  assert.equal(aggregateStatus([], []), "operational");
});

test("incident duration and MTTR", () => {
  const open = { startedAt: NOW - 2 * H, resolvedAt: null, status: "monitoring" };
  assert.equal(incidentDurationMs(open, NOW), 2 * H);
  const done = [
    { startedAt: 0, resolvedAt: 60 * 60000, status: "resolved" },
    { startedAt: 0, resolvedAt: 120 * 60000, status: "resolved" },
    { startedAt: 0, resolvedAt: null, status: "investigating" },
  ];
  assert.equal(mttrMs(done), 90 * 60000);
  assert.equal(mttrMs([]), null);
  assert.equal(formatDuration(45 * 60000), "45m");
  assert.equal(formatDuration(130 * 60000), "2h 10m");
  assert.equal(formatDuration(27 * H), "1d 3h");
});

test("validateData accepts sample and rejects broken imports", () => {
  assert.equal(validateData(sampleData(NOW)).ok, true);
  assert.equal(validateData(null).ok, false);
  assert.equal(validateData({ services: [], incidents: [] }).ok, true);
  const bad = validateData({
    services: [{ id: "x", name: "X", checks: [{ t: "soon", ok: "yes" }] }],
    incidents: [{ id: "i", title: "T", status: "exploded", startedAt: 1, serviceId: "ghost", updates: [] }],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length >= 3);
  const dup = validateData({
    services: [
      { id: "x", name: "X", checks: [] },
      { id: "x", name: "Y", checks: [] },
    ],
    incidents: [],
  });
  assert.equal(dup.ok, false);
});

test("sampleData is labelled, deterministic in shape, and summarises", () => {
  const d = sampleData(NOW);
  assert.equal(d.sample, true);
  assert.ok(d.services.every((s) => s.name.startsWith("SAMPLE")));
  assert.ok(d.services.every((s) => s.checks.length > 200));
  const s = summarize(d, NOW);
  assert.equal(s.totalServices, 4);
  assert.equal(s.activeIncidents, 1);
  assert.ok(s.uptime30d > 90 && s.uptime30d <= 100);
  assert.equal(s.mttr, 95 * 60000);
});
