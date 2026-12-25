import {
  uptimePercent, avgResponseMs, p95ResponseMs, currentStatus, summarize,
  validateData, sampleData, incidentDurationMs, formatDuration, WINDOWS,
} from "./src/pulseboard.js";

const KEY = "pulseboard-data-v1";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LABEL = { operational: "Operational", degraded: "Degraded", down: "Down", maintenance: "Maintenance" };
const INC_LABEL = { investigating: "Investigating", identified: "Identified", monitoring: "Monitoring", resolved: "Resolved" };

let data = load();
let selectedId = null;
let editingId = null;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (validateData(parsed).ok) return parsed;
    }
  } catch { /* fall through to sample */ }
  return sampleData();
}
function save() { localStorage.setItem(KEY, JSON.stringify(data)); }
function notice(msg) {
  const n = $("#notice");
  n.textContent = msg;
  n.hidden = false;
  clearTimeout(notice._t);
  notice._t = setTimeout(() => (n.hidden = true), 5000);
}
const fmtPct = (v) => (v == null ? "—" : `${v.toFixed(2)}%`);
const fmtTime = (t) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function pill(status) {
  return `<span class="pill st-${status}"><span class="dot" aria-hidden="true"></span>${LABEL[status]}</span>`;
}

/* Last-30-days daily bars: green = all ok, amber = some slow, red = failures, grey = no data. */
function dayBars(service) {
  const now = Date.now();
  const bars = [];
  for (let d = 29; d >= 0; d--) {
    const from = now - (d + 1) * 86400_000;
    const to = now - d * 86400_000;
    const day = (service.checks || []).filter((c) => c.t >= from && c.t < to);
    let cls = "none", title = "No checks";
    if (day.length) {
      const fails = day.filter((c) => !c.ok).length;
      const slow = day.some((c) => c.ok && c.ms >= 1500);
      cls = fails ? "bad" : slow ? "slow" : "";
      title = `${day.length - fails}/${day.length} checks up`;
    }
    bars.push(`<span class="${cls}" title="${new Date(to).toLocaleDateString()}: ${title}"></span>`);
  }
  return `<div class="bars" role="img" aria-label="Daily status for the last 30 days">${bars.join("")}</div>`;
}

function responseChart(service) {
  const now = Date.now();
  const pts = (service.checks || []).filter((c) => c.ok && c.ms != null && c.t >= now - WINDOWS["7d"]);
  if (pts.length < 2) return "<p class='empty'>Not enough response-time data in the last 7 days to chart.</p>";
  const W = 720, H = 180, P = 28;
  const maxMs = Math.max(...pts.map((p) => p.ms)) * 1.15;
  const minT = pts[0].t, maxT = pts[pts.length - 1].t || minT + 1;
  const x = (t) => P + ((t - minT) / Math.max(1, maxT - minT)) * (W - 2 * P);
  const y = (ms) => H - P - (ms / maxMs) * (H - 2 * P);
  const line = pts.map((p) => `${x(p.t).toFixed(1)},${y(p.ms).toFixed(1)}`).join(" ");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Response time chart, last 7 days, average ${avgResponseMs(service.checks, WINDOWS["7d"])} milliseconds">
    <line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" stroke="#243142"/>
    <polyline points="${line}" fill="none" stroke="#38bdf8" stroke-width="2"/>
    <text x="${P}" y="16" fill="#93a4b8" font-size="12">max ${Math.round(maxMs / 1.15)} ms</text>
    <text x="${P}" y="${H - 6}" fill="#93a4b8" font-size="12">${new Date(minT).toLocaleDateString()}</text>
    <text x="${W - P}" y="${H - 6}" fill="#93a4b8" font-size="12" text-anchor="end">${new Date(maxT).toLocaleDateString()}</text>
  </svg>`;
}

function render() {
  const now = Date.now();
  const sum = summarize(data, now);
  $("#sample-banner").hidden = !data.sample;
  $("#overall-card").innerHTML = `
    <span class="lbl" style="color:var(--muted)">Overall status</span>
    <span class="big st-${sum.overall}">${sum.overall === "operational" ? "All systems operational" : LABEL[sum.overall]}</span>
    <span>${sum.counts.operational}/${sum.totalServices} services operational · ${sum.activeIncidents} active incident${sum.activeIncidents === 1 ? "" : "s"}</span>`;
  $("#stats").innerHTML = [
    ["Uptime 24h", fmtPct(sum.uptime24h)],
    ["Uptime 7d", fmtPct(sum.uptime7d)],
    ["Uptime 30d", fmtPct(sum.uptime30d)],
    ["Mean time to resolve", sum.mttr == null ? "—" : formatDuration(sum.mttr)],
  ].map(([l, v]) => `<div class="stat"><div class="num">${v}</div><div class="lbl">${l}</div></div>`).join("");

  $("#services-empty").hidden = data.services.length > 0;
  $("#services").innerHTML = data.services.map((s) => {
    const st = currentStatus(s, data.incidents);
    return `<button type="button" class="service" data-service="${esc(s.id)}" aria-label="${esc(s.name)}, ${LABEL[st]}">
      <div style="display:flex;justify-content:space-between;gap:.5rem;align-items:start">
        <span class="name">${esc(s.name)}</span>${pill(st)}
      </div>
      <div class="desc">${esc(s.description || "")}</div>
      <div class="uptime-row">
        <span><b>${fmtPct(uptimePercent(s.checks, WINDOWS["24h"], now))}</b>24h</span>
        <span><b>${fmtPct(uptimePercent(s.checks, WINDOWS["7d"], now))}</b>7d</span>
        <span><b>${fmtPct(uptimePercent(s.checks, WINDOWS["30d"], now))}</b>30d</span>
        <span><b>${avgResponseMs(s.checks, WINDOWS["24h"], now) ?? "—"} ms</b>avg resp.</span>
      </div>
      ${dayBars(s)}
    </button>`;
  }).join("");
  document.querySelectorAll("[data-service]").forEach((el) =>
    el.addEventListener("click", () => { selectedId = el.dataset.service; renderDetail(); })
  );

  const incidents = [...data.incidents].sort((a, b) => b.startedAt - a.startedAt);
  $("#incidents-empty").hidden = incidents.length > 0;
  $("#incidents").innerHTML = incidents.map((inc) => {
    const svc = data.services.find((s) => s.id === inc.serviceId);
    return `<article class="incident">
      <div style="display:flex;justify-content:space-between;gap:.5rem;flex-wrap:wrap">
        <strong>${esc(inc.title)}</strong>
        <span class="pill ${inc.status === "resolved" ? "st-operational" : "st-down"}">${INC_LABEL[inc.status]}</span>
      </div>
      <div class="meta">${svc ? esc(svc.name) + " · " : ""}Started ${fmtTime(inc.startedAt)} · Duration ${formatDuration(incidentDurationMs(inc, now))}${inc.resolvedAt ? ` · Resolved ${fmtTime(inc.resolvedAt)}` : ""}</div>
      <ul class="timeline">${[...inc.updates].sort((a, b) => b.t - a.t).map((u) => `<li><time>${fmtTime(u.t)}</time>${esc(u.message)}</li>`).join("")}</ul>
      <div class="incident-actions">
        ${inc.status !== "resolved" ? `<button type="button" data-inc-update="${esc(inc.id)}">Add update</button>
        <button type="button" data-inc-resolve="${esc(inc.id)}">Mark resolved</button>` : ""}
        <button type="button" class="danger" data-inc-delete="${esc(inc.id)}">Delete</button>
      </div>
    </article>`;
  }).join("");
  document.querySelectorAll("[data-inc-resolve]").forEach((b) => b.addEventListener("click", () => {
    const inc = data.incidents.find((i) => i.id === b.dataset.incResolve);
    inc.status = "resolved";
    inc.resolvedAt = Date.now();
    inc.updates.push({ t: Date.now(), message: "Incident resolved." });
    save(); render(); notice("Incident marked resolved.");
  }));
  document.querySelectorAll("[data-inc-update]").forEach((b) => b.addEventListener("click", () => {
    const msg = prompt("Incident update:");
    if (!msg) return;
    const inc = data.incidents.find((i) => i.id === b.dataset.incUpdate);
    inc.updates.push({ t: Date.now(), message: msg });
    if (inc.status === "investigating") inc.status = "identified";
    save(); render();
  }));
  document.querySelectorAll("[data-inc-delete]").forEach((b) => b.addEventListener("click", () => {
    if (!confirm("Delete this incident?")) return;
    data.incidents = data.incidents.filter((i) => i.id !== b.dataset.incDelete);
    save(); render();
  }));

  renderDetail();
  renderPreview(sum, now);
}

function renderDetail() {
  const s = data.services.find((x) => x.id === selectedId);
  $("#detail").hidden = !s;
  if (!s) return;
  const now = Date.now();
  $("#detail-h").textContent = s.name;
  $("#detail-body").innerHTML = `
    <p>${pill(currentStatus(s, data.incidents))} ${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener" style="color:var(--accent)">${esc(s.url)}</a>` : ""}</p>
    <p>${esc(s.description || "")}</p>
    ${responseChart(s)}
    <table aria-label="Uptime and response time">
      <tr><th>Window</th><th>Uptime</th><th>Avg response</th><th>p95 response</th></tr>
      ${["24h", "7d", "30d"].map((w) => `<tr><td>${w}</td><td>${fmtPct(uptimePercent(s.checks, WINDOWS[w], now))}</td><td>${avgResponseMs(s.checks, WINDOWS[w], now) ?? "—"} ms</td><td>${p95ResponseMs(s.checks, WINDOWS[w], now) ?? "—"} ms</td></tr>`).join("")}
    </table>
    <div class="incident-actions">
      <button type="button" id="detail-edit">Edit service</button>
      <button type="button" id="detail-check-up">Record up check</button>
      <button type="button" id="detail-check-down">Record down check</button>
      <button type="button" class="danger" id="detail-delete">Delete service</button>
    </div>`;
  $("#detail-edit").addEventListener("click", () => openServiceDialog(s));
  $("#detail-check-up").addEventListener("click", () => {
    const ms = Number(prompt("Response time in ms:", "200"));
    s.checks.push({ t: Date.now(), ok: true, ms: Number.isFinite(ms) && ms >= 0 ? ms : 200 });
    data.sample = false; save(); render();
  });
  $("#detail-check-down").addEventListener("click", () => {
    s.checks.push({ t: Date.now(), ok: false, ms: null });
    data.sample = false; save(); render();
  });
  $("#detail-delete").addEventListener("click", () => {
    if (!confirm(`Delete service "${s.name}" and its incidents?`)) return;
    data.services = data.services.filter((x) => x.id !== s.id);
    data.incidents = data.incidents.filter((i) => i.serviceId !== s.id);
    selectedId = null; save(); render();
  });
}

function renderPreview(sum, now) {
  $("#public-preview").innerHTML = `
    <div class="public-hero">
      <p style="color:var(--muted);margin:0">System status${data.sample ? " · SAMPLE DATA" : ""}</p>
      <p class="big st-${sum.overall}">${sum.overall === "operational" ? "All systems operational" : LABEL[sum.overall]}</p>
      <p style="color:var(--muted)">Last updated ${fmtTime(now)} · 30-day uptime ${fmtPct(sum.uptime30d)}</p>
    </div>
    <section class="services">
      ${data.services.map((s) => `<div class="service" style="cursor:default">
        <div style="display:flex;justify-content:space-between;gap:.5rem"><span class="name">${esc(s.name)}</span>${pill(currentStatus(s, data.incidents))}</div>
        <div class="uptime-row"><span><b>${fmtPct(uptimePercent(s.checks, WINDOWS["30d"], now))}</b>30d uptime</span></div>
        ${dayBars(s)}
      </div>`).join("")}
    </section>
    <section>
      <h2 style="margin-bottom:.9rem">Recent incidents</h2>
      ${data.incidents.length ? [...data.incidents].sort((a, b) => b.startedAt - a.startedAt).slice(0, 5).map((inc) => `
        <article class="incident" style="margin-bottom:1rem"><strong>${esc(inc.title)}</strong>
        <div class="meta">${INC_LABEL[inc.status]} · ${fmtTime(inc.startedAt)}</div>
        <ul class="timeline">${[...inc.updates].sort((a, b) => b.t - a.t).map((u) => `<li><time>${fmtTime(u.t)}</time>${esc(u.message)}</li>`).join("")}</ul></article>`).join("")
      : "<p class='empty'>No incidents reported.</p>"}
    </section>`;
}

/* --- dialogs & actions --- */
function openServiceDialog(service = null) {
  editingId = service?.id ?? null;
  $("#service-form-title").textContent = service ? "Edit service" : "Add service";
  const f = $("#service-form");
  f.name.value = service?.name ?? "";
  f.description.value = service?.description ?? "";
  f.url.value = service?.url ?? "";
  f.manualStatus.value = service?.manualStatus ?? "";
  f.check.value = "";
  $("#service-dialog").showModal();
}
$("#btn-add-service").addEventListener("click", () => openServiceDialog());
$("#service-cancel").addEventListener("click", () => $("#service-dialog").close());
$("#service-form").addEventListener("submit", (e) => {
  const f = e.target;
  const values = {
    name: f.name.value.trim(),
    description: f.description.value.trim(),
    url: f.url.value.trim(),
    manualStatus: f.manualStatus.value || null,
  };
  let svc = data.services.find((s) => s.id === editingId);
  if (svc) Object.assign(svc, values);
  else {
    svc = { id: `svc-${Date.now().toString(36)}`, ...values, checks: [] };
    data.services.push(svc);
  }
  if (f.check.value === "ok") svc.checks.push({ t: Date.now(), ok: true, ms: Math.max(0, Number(f.ms.value) || 0) });
  if (f.check.value === "fail") svc.checks.push({ t: Date.now(), ok: false, ms: null });
  data.sample = false;
  selectedId = svc.id;
  save(); render(); notice(`Service "${svc.name}" saved.`);
});

$("#btn-add-incident").addEventListener("click", () => {
  $("#incident-service").innerHTML = data.services.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
  $("#incident-dialog").showModal();
});
$("#incident-cancel").addEventListener("click", () => $("#incident-dialog").close());
$("#incident-form").addEventListener("submit", (e) => {
  const f = e.target;
  const now = Date.now();
  data.incidents.push({
    id: `inc-${now.toString(36)}`,
    serviceId: f.serviceId.value || null,
    title: f.title.value.trim(),
    status: f.status.value,
    startedAt: now,
    resolvedAt: f.status.value === "resolved" ? now : null,
    updates: f.message.value.trim() ? [{ t: now, message: f.message.value.trim() }] : [],
  });
  data.sample = false;
  save(); render(); notice("Incident created.");
  f.reset();
});

$("#btn-preview").addEventListener("click", () => {
  const preview = $("#public-preview");
  const show = preview.hidden;
  preview.hidden = !show;
  $("#app").hidden = show;
  $("#btn-preview").textContent = show ? "Back to board" : "Public preview";
});

$("#btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "pulseboard-export.json";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("#file-import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const { ok, errors } = validateData(parsed);
    if (!ok) { notice(`Import rejected: ${errors.slice(0, 3).join(" ")}`); return; }
    data = parsed;
    selectedId = null;
    save(); render(); notice("Import complete.");
  } catch {
    notice("Import failed: file is not valid JSON.");
  }
  e.target.value = "";
});
$("#btn-sample").addEventListener("click", () => {
  if (!confirm("Replace current data with the fictional sample dataset?")) return;
  data = sampleData(); selectedId = null; save(); render();
});
$("#btn-clear").addEventListener("click", () => {
  if (!confirm("Delete all services and incidents from this browser?")) return;
  data = { sample: false, services: [], incidents: [] };
  selectedId = null; save(); render();
});

save();
render();
