// LIVE test of `octen monitor` through the built CLI (run `npm run build` first). It creates a billed
// monitor on a possibly shared account, so it needs OCTEN_API_KEY and OCTEN_LIVE_MONITOR=1,
// and deletes only the monitor it created.
import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const enabled = Boolean(process.env.OCTEN_API_KEY) && process.env.OCTEN_LIVE_MONITOR === "1";
const CLI = join(__dirname, "../../dist/cli.js");
const NAME = `[sdk-live] cli ${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
const WEBHOOK = "https://example.com/octen-cli-live";

function cli(...args: string[]) {
  const r = spawnSync(process.execPath, [CLI, "monitor", ...args], { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  return { code: r.status, out: r.stdout, err: r.stderr, json: () => JSON.parse(r.stdout) };
}

function ok(args: string[]) {
  const r = cli(...args);
  expect(r.code, `octen monitor ${args.join(" ")}\n${r.err}`).toBe(0);
  return r;
}

let id = "";
let deleted = false;

afterAll(() => {
  if (!id || deleted) return;
  const r = cli("delete", id, "--yes");
  // A billed monitor left on a shared account must be visible in the output.
  if (r.code !== 0 && !r.err.includes("404101")) console.error(`cleanup failed for ${id}: ${r.err}`);
});

describe.skipIf(!enabled)("live: octen monitor", () => {
  it("runs the whole lifecycle", { timeout: 600_000 }, async () => {
    // Create without a webhook and with a 30-day interval, so nothing is delivered and no scheduled run happens.
    const created = ok(["create", "--topic", "solid-state battery breakthroughs", "--name", NAME, "--interval", "30d", "--json"]).json();
    id = created.data.monitor_id;
    const firstRun = created.data.first_run_id;
    expect(id).toMatch(/^mon_/);

    expect(ok(["get", id, "--json"]).json().data.name).toBe(NAME);
    expect(ok(["list", "--name", NAME, "--json"]).json().data.monitors.map((m: any) => m.monitor_id)).toContain(id);

    let status = "";
    for (let i = 0; i < 60 && !["completed", "skipped", "failed"].includes(status); i++) {
      status = ok(["run", id, firstRun, "--json"]).json().data.status;
      if (!["completed", "skipped", "failed"].includes(status)) await new Promise((r) => setTimeout(r, 5000));
    }
    expect(["completed", "skipped", "failed"]).toContain(status);
    expect(Array.isArray(ok(["events", id, "--limit", "5", "--json"]).json().data.events)).toBe(true);

    // Webhook only after the first run finished, and removed again before any trigger.
    const added = ok(["update", id, "--webhook", WEBHOOK, "--pretty"]);
    expect(added.out).toMatch(/octen_whsec_/);
    expect(added.out).toMatch(/only shown once/i);
    expect(ok(["update", id, "--rotate-secret", "--json"]).json().data.webhook.secret).toMatch(/^octen_whsec_/);
    ok(["update", id, "--clear", "webhook", "--json"]);
    expect(ok(["get", id, "--json"]).json().data.webhook).toBeUndefined();

    expect(ok(["pause", id, "--json"]).json().data.status).toBe("paused");
    const paused = cli("trigger", id);
    expect(paused.code).toBe(1);
    expect(paused.err).toContain("code 409103");
    expect(paused.err).toMatch(/resume/);

    expect(ok(["resume", id, "--json"]).json().data.status).toBe("active");
    const run = ok(["trigger", id, "--json"]).json().data.run_id;
    expect(run).toMatch(/^run_/);
    expect(ok(["runs", id, "--json"]).json().data.runs.length).toBeGreaterThan(0);
    expect(ok(["run", id, run, "--json"]).json().data.run_id).toBe(run);

    // Not a terminal here: delete without --yes must refuse and leave the monitor alone.
    const refused = cli("delete", id);
    expect(refused.code).toBe(2);
    expect(ok(["get", id, "--json"]).json().data.monitor_id).toBe(id);

    expect(ok(["delete", id, "--yes", "--json"]).json().data.status).toBe("deleted");
    deleted = true;
    const gone = cli("get", id);
    expect(gone.code).toBe(1);
    expect(gone.err).toContain("code 404101");
  });
});
