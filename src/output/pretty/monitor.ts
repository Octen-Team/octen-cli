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
