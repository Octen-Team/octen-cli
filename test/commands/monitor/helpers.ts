import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import { vi } from "vitest";
import { registerMonitor } from "../../../src/commands/monitor/index.js";

/** Trimmed production responses from 2026-11-30, see test/fixtures/monitors/README.md. */
export function fixture(name: string): any {
  return JSON.parse(readFileSync(join(__dirname, "../../fixtures/monitors", `${name}.json`), "utf8"));
}

/** A fixture whose monitor_id is the id the command asked for (write replies must echo it). */
export function withId(f: any, id: string): any {
  f.data.monitor_id = id;
  return f;
}

/** A fresh Response per call: the SDK reads each body once. */
export function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export function makeProgram(): Command {
  const prog = new Command();
  prog
    .name("octen")
    .option("--api-key <key>", "Octen API key")
    .option("--base-url <url>", "API base URL")
    .option("--json", "raw JSON output")
    .option("--pretty", "human-readable output")
    .exitOverride();
  registerMonitor(prog);
  return prog;
}

export interface Call {
  method: string;
  url: URL;
  body: any;
  apiKey: string | null;
}

export function calls(spy: ReturnType<typeof vi.spyOn>): Call[] {
  return spy.mock.calls.map(([u, init]: [unknown, RequestInit | undefined]) => ({
    method: (init?.method ?? "GET").toUpperCase(),
    url: new URL(String(u)),
    body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    apiKey: new Headers(init?.headers).get("x-api-key"),
  }));
}

export async function run(args: string[]): Promise<void> {
  await makeProgram().parseAsync(["node", "octen", "monitor", ...args, "--api-key", "k"]);
}
