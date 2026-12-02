import pc from "picocolors";
import { unwrap } from "./envelope.js";

function schedule(s: any): string {
  if (!s) return "";
  if (s.cron) return `cron ${s.cron}${s.timezone ? ` (${s.timezone})` : ""}`;
  return s.interval ? `every ${s.interval}` : "";
}

function watching(m: any): string {
  if (m?.topic?.query) return `topic: ${m.topic.query}`;
  if (m?.query) return `topic: ${m.query}`;
  const urls: string[] = m?.page?.urls ?? m?.urls ?? [];
  return urls.length ? `pages: ${urls.join(", ")}` : "";
}

function status(m: any): string {
  const s = m?.status ?? "";
  return s === "paused" && m?.pause_reason ? `${s} (${m.pause_reason})` : s;
}

/** The secret comes back once, on create, on adding a webhook and on rotation. */
function secretNotice(m: any): string[] {
  const secret = m?.webhook?.secret;
  if (!secret) return [];
  return [
    "",
    pc.yellow(pc.bold("Webhook signing secret (only shown once, store it now):")),
    `  ${secret}`,
  ];
}

export function renderMonitor(data: any): string {
  const m = unwrap(data) ?? {};
  const lines: string[] = [`${pc.bold(m.name ?? "(unnamed)")}  ${pc.dim(m.monitor_id ?? "")}`];
  const row = (label: string, value: unknown) => {
    if (value !== undefined && value !== null && value !== "") lines.push(`  ${pc.dim(label.padEnd(12))}${value}`);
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
  if (!monitors.length) return pc.dim("No monitors.");
  const lines = monitors.map((m) => {
    const last = m.last_run ? `last run ${m.last_run.status} at ${m.last_run.at}` : "no run yet";
    return [
      `${pc.bold(m.name ?? "(unnamed)")}  ${pc.dim(m.monitor_id)}`,
      `  ${[m.type, status(m), schedule(m.schedule), watching(m)].filter(Boolean).join(" · ")}`,
      `  ${pc.dim(last)}`,
    ].join("\n");
  });
  if (body.next_cursor) lines.push(pc.dim(`next cursor: ${body.next_cursor}`));
  return lines.join("\n\n");
}

export function renderDeleted(data: any): string {
  const d = unwrap(data) ?? {};
  return `Deleted ${pc.bold(d.monitor_id ?? "")}.`;
}

export function renderTriggered(data: any): string {
  const d = unwrap(data) ?? {};
  return `Started run ${pc.bold(d.run_id ?? "")} (${d.status ?? "queued"}).`;
}

function runLine(r: any): string {
  const counts = `${r.items_total ?? 0} items, ${r.items_changed ?? 0} changed, ${r.items_notified ?? 0} notified`;
  const when = r.started_at ?? r.scheduled_at ?? "";
  return `${pc.bold(r.run_id)}  ${r.status}${r.kind ? ` · ${r.kind}` : ""}  ${pc.dim(when)}\n  ${counts}`;
}

export function renderRuns(data: any): string {
  const body = unwrap(data) ?? {};
  const runs: any[] = body.runs ?? [];
  if (!runs.length) return pc.dim("No runs.");
  const lines = runs.map(runLine);
  if (body.next_cursor) lines.push(pc.dim(`next cursor: ${body.next_cursor}`));
  return lines.join("\n\n");
}

function changedLines(changed: any): string[] {
  if (!changed || typeof changed !== "object") return [];
  return Object.entries(changed).map(([field, c]: [string, any]) => `    ${field}: ${JSON.stringify(c?.previous)} -> ${JSON.stringify(c?.current)}`);
}

function eventLine(e: any): string {
  const head = `${pc.bold(e.change_status ?? "")}  ${e.title ?? e.url ?? ""}`;
  const lines = [head];
  if (e.title && e.url) lines.push(`  ${pc.dim(e.url)}`);
  if (e.detected_at) lines.push(`  ${pc.dim(e.detected_at)}`);
  return [...lines, ...changedLines(e.changed)].join("\n");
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
  if (body.next_cursor) lines.push(pc.dim(`next cursor: ${body.next_cursor}`));
  return lines.join("\n\n");
}
