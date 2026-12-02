import pc from "picocolors";
import { unwrap } from "./envelope.js";
import { printableLine } from "../../util/terminalText.js";

/** Response text shown on one line, with control characters made visible. */
const t = (v: unknown): string => (v === undefined || v === null ? "" : printableLine(String(v)));

function schedule(s: any): string {
  if (!s) return "";
  if (s.cron) return `cron ${t(s.cron)}${s.timezone ? ` (${t(s.timezone)})` : ""}`;
  return s.interval ? `every ${t(s.interval)}` : "";
}

function watching(m: any): string {
  if (m?.topic?.query) return `topic: ${t(m.topic.query)}`;
  if (m?.query) return `topic: ${t(m.query)}`;
  const urls: string[] = m?.page?.urls ?? m?.urls ?? [];
  return urls.length ? `pages: ${urls.map(t).join(", ")}` : "";
}

function status(m: any): string {
  const s = t(m?.status);
  return s === "paused" && m?.pause_reason ? `${s} (${t(m.pause_reason)})` : s;
}

/** The secret comes back once, on create, on adding a webhook and on rotation. */
function secretNotice(m: any): string[] {
  const secret = m?.webhook?.secret;
  if (!secret) return [];
  return [
    "",
    pc.yellow(pc.bold("Webhook signing secret (only shown once, store it now):")),
    `  ${t(secret)}`,
  ];
}

export function renderMonitor(data: any): string {
  const m = unwrap(data) ?? {};
  const lines: string[] = [`${pc.bold(t(m.name) || "(unnamed)")}  ${pc.dim(t(m.monitor_id))}`];
  const row = (label: string, value: unknown) => {
    if (value !== undefined && value !== null && value !== "") lines.push(`  ${pc.dim(label.padEnd(12))}${t(value)}`);
  };
  row("type", m.type);
  row("status", status(m));
  row("watching", watching(m));
  row("condition", m.condition);
  row("schedule", schedule(m.schedule));
  row("next run", m.next_run_at);
  if (m.last_run) row("last run", `${m.last_run.status} at ${m.last_run.at}`);
  if (m.first_run_id) row("first run", m.first_run_id);
  if (m.webhook?.url) row("webhook", m.webhook.url);
  if (m.email?.to?.length) row("email", m.email.to.join(", "));
  if (m.metadata && Object.keys(m.metadata).length) {
    row("metadata", Object.entries(m.metadata).map(([k, v]) => `${k}=${v}`).join(", "));
  }
  return [...lines, ...secretNotice(m)].join("\n");
}

export function renderMonitorList(data: any): string {
  const body = unwrap(data) ?? {};
  const monitors: any[] = body.monitors ?? [];
  const total = typeof body.total === "number" ? pc.dim(`total: ${body.total}`) : "";
  if (!monitors.length) return [pc.dim("No monitors."), total].filter(Boolean).join("\n");
  const lines = monitors.map((m) => {
    const last = m.last_run ? `last run ${t(m.last_run.status)} at ${t(m.last_run.at)}` : "no run yet";
    return [
      `${pc.bold(t(m.name) || "(unnamed)")}  ${pc.dim(t(m.monitor_id))}`,
      `  ${[t(m.type), status(m), schedule(m.schedule), watching(m)].filter(Boolean).join(" · ")}`,
      `  ${pc.dim(last)}`,
    ].join("\n");
  });
  if (body.next_cursor) lines.push(pc.dim(`next cursor: ${t(body.next_cursor)}`));
  if (total) lines.push(total);
  return lines.join("\n\n");
}

export function renderDeleted(data: any): string {
  const d = unwrap(data) ?? {};
  return `Deleted ${pc.bold(t(d.monitor_id))}.`;
}

export function renderTriggered(data: any): string {
  const d = unwrap(data) ?? {};
  return `Started run ${pc.bold(t(d.run_id))} (${t(d.status) || "queued"}).`;
}

function runLine(r: any): string {
  // items_notified counts events generated (changes that met the condition), not deliveries.
  const counts = `${t(r.items_total ?? 0)} checked, ${t(r.items_changed ?? 0)} new or changed, ${t(r.items_notified ?? 0)} events`;
  const when = r.started_at ?? r.scheduled_at ?? "";
  const why = [r.skip_reason && `skipped: ${t(r.skip_reason)}`, r.error_code && `error: ${t(r.error_code)}`].filter(Boolean).join(" · ");
  return `${pc.bold(t(r.run_id))}  ${t(r.status)}${r.kind ? ` · ${t(r.kind)}` : ""}  ${pc.dim(t(when))}\n  ${counts}${why ? `\n  ${why}` : ""}`;
}

export function renderRuns(data: any): string {
  const body = unwrap(data) ?? {};
  const runs: any[] = body.runs ?? [];
  if (!runs.length) return pc.dim("No runs.");
  const lines = runs.map(runLine);
  if (body.next_cursor) lines.push(pc.dim(`next cursor: ${t(body.next_cursor)}`));
  return lines.join("\n\n");
}

function changedLines(changed: any): string[] {
  if (!changed || typeof changed !== "object") return [];
  return Object.entries(changed)
    .filter(([, c]: [string, any]) => c?.changed !== false)
    .map(([field, c]: [string, any]) => `    ${t(field)}: ${t(JSON.stringify(c?.previous))} -> ${t(JSON.stringify(c?.current))}`);
}

function eventLine(e: any): string {
  const head = `${pc.bold(t(e.change_status))}  ${t(e.title ?? e.url)}`;
  const lines = [head];
  if (e.title && e.url) lines.push(`  ${pc.dim(t(e.url))}`);
  if (e.detected_at) lines.push(`  ${pc.dim(t(e.detected_at))}`);
  const changes = changedLines(e.changed);
  // A baseline or new item has no diff; show what was extracted instead.
  const extracted = !changes.length && e.fields && typeof e.fields === "object"
    ? Object.entries(e.fields).map(([field, v]) => `    ${t(field)}: ${t(JSON.stringify(v))}`)
    : [];
  return [...lines, ...changes, ...extracted].join("\n");
}

export function renderRun(data: any): string {
  const r = unwrap(data) ?? {};
  const items: any[] = r.items ?? [];
  return [runLine(r), ...items.map(eventLine)].join("\n\n");
}

export function renderEvents(data: any): string {
  const body = unwrap(data) ?? {};
  const events: any[] = body.events ?? [];
  if (!events.length) return pc.dim("No events.");
  const lines = events.map(eventLine);
  if (body.next_cursor) lines.push(pc.dim(`next cursor: ${t(body.next_cursor)}`));
  return lines.join("\n\n");
}
