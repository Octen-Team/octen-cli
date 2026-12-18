// LIVE test of --city / --region / --country through the built CLI (run `npm run build` first), so the
// flags go through commander as a user types them. It needs OCTEN_API_KEY and OCTEN_LIVE_USER_LOCATION=1.
// The API validates user_location on these four endpoints (checked against production on 2026-12-17),
// so a 400 naming the field proves the request carried it; a 400 is not billed.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const enabled = Boolean(process.env.OCTEN_API_KEY) && process.env.OCTEN_LIVE_USER_LOCATION === "1";
const CLI = join(__dirname, "../../dist/cli.js");

// spawnSync blocks the worker, so the deadline is on the child: the test timeout alone cannot stop it.
function cli(args: string[], timeoutMs: number) {
  const r = spawnSync(process.execPath, [CLI, ...args, "--json"], { encoding: "utf8", timeout: timeoutMs, env: { ...process.env, NO_COLOR: "1" } });
  if (r.error) throw r.error;
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const commands: [string, string[]][] = [
  ["search", ["search", "best coffee shops", "-n", "1"]],
  ["premier-search", ["premier-search", "best coffee shops", "-n", "1"]],
  ["broad-search", ["broad-search", "best coffee shops", "--max-queries", "1", "-n", "1"]],
  ["image-search", ["image-search", "coffee shop interior", "-n", "1"]],
];

const invalid: [string, string[], string][] = [
  ["--country asdf", ["--country", "asdf"], "user_location.country must be an ISO 3166-1 alpha-2 code"],
  ["--city of 101 chars", ["--city", "a".repeat(101)], "user_location.city must be at most 100 characters"],
  ["--region of 101 chars", ["--region", "a".repeat(101)], "user_location.region must be at most 100 characters"],
];

describe.skipIf(!enabled)("live: user location flags", () => {
  for (const [name, base] of commands) {
    for (const [label, flags, want] of invalid) {
      it(`${name} ${label} is refused by the API`, { timeout: 60_000 }, () => {
        const r = cli([...base, ...flags], 55_000);
        console.log(`${name} ${label}: exit=${r.code} ${r.err.trim().slice(0, 200)}`);
        expect(r.code).not.toBe(0);
        expect(r.err).toContain(want);
      });
    }

    it(`${name} with a valid location succeeds`, { timeout: 120_000 }, () => {
      const r = cli([...base, "--city", "San Francisco", "--region", "California", "--country", "US"], 115_000);
      expect(r.code, r.err).toBe(0);
      const body = JSON.parse(r.out);
      console.log(`${name} valid: request_id=${body.request_id}`);
      expect(body.request_id).toBeTruthy();
    });
  }
});
