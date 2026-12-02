import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Command } from "commander";
import { buildCompletionScript, registerCompletion } from "../../../src/commands/completion.js";
import { registerExtract } from "../../../src/commands/extract.js";
import { registerMonitor } from "../../../src/commands/monitor/index.js";

// CI installs zsh; a local machine without it skips the zsh run.
const hasZsh = spawnSync("zsh", ["-f", "-c", "true"]).status === 0;
const hasBash = spawnSync("bash", ["-c", "true"]).status === 0;
const SUBS = ["create", "list", "get", "update", "pause", "resume", "delete", "trigger", "runs", "run", "events"];

function program(home?: string): Command {
  const prog = new Command();
  prog
    .name("octen")
    .option("--api-key <key>", "Octen API key")
    .option("--base-url <url>", "API base URL")
    .option("--json", "raw JSON output")
    .exitOverride();
  registerExtract(prog);
  registerMonitor(prog);
  registerCompletion(prog, { home });
  return prog;
}

/**
 * Run the generated bash function the way bash completion would, and return the candidates.
 * `split` gives COMP_WORDS as bash splits them (it also breaks at = and :); by default one word each.
 */
function bashComplete(words: string[], split: string[] = words, line = words.join(" ")): string[] {
  const script = buildCompletionScript(program(), "bash");
  const arr = split.map((w) => `'${w}'`).join(" ");
  const cmd = `${script}\nCOMP_WORDS=(${arr}); COMP_CWORD=${split.length - 1}; COMP_LINE='${line}'; COMP_POINT=${line.length}; _octen; printf '%s\\n' "\${COMPREPLY[@]}"`;
  return execFileSync("bash", ["-c", cmd], { encoding: "utf8" }).split("\n").filter(Boolean);
}

describe("completion of monitor subcommands", () => {
  it.skipIf(!hasBash)("bash offers the monitor subcommands after `octen monitor`", () => {
    expect(bashComplete(["octen", "monitor", ""])).toEqual(expect.arrayContaining(SUBS));
    expect(bashComplete(["octen", "monitor", "tr"])).toEqual(["trigger"]);
  });

  it.skipIf(!hasBash)("bash offers a subcommand's own flags", () => {
    expect(bashComplete(["octen", "monitor", "delete", "--y"])).toEqual(["--yes"]);
    expect(bashComplete(["octen", "monitor", "create", "--include-d"])).toEqual(["--include-domains"]);
    expect(bashComplete(["octen", "monitor", "create", "--topic", "q", "--na"])).toEqual(["--name"]);
    expect(bashComplete(["octen", "monitor", "--api-key", "my-key", "delete", "--y"])).toEqual(["--yes"]);
    expect(bashComplete(["octen", "--api-key", "my-key", "monitor", ""])).toEqual(expect.arrayContaining(["create", "delete"]));
  });

  it.skipIf(!hasBash)("bash finds the subcommand when a global option value holds = or :", () => {
    expect(bashComplete(["octen", "--api-key=my-key", "monitor", ""], ["octen", "--api-key", "=", "my-key", "monitor", ""])).toEqual(
      expect.arrayContaining(["create", "delete"]),
    );
    expect(
      bashComplete(["octen", "--base-url", "https://example.com", "monitor", "delete", "--y"], [
        "octen", "--base-url", "https", ":", "//example.com", "monitor", "delete", "--y",
      ]),
    ).toEqual(["--yes"]);
  });

  it.skipIf(!hasBash)("bash treats a tab like a space between arguments", () => {
    expect(bashComplete(["octen", "extract", "--que"], ["octen", "extract", "--que"], "octen\textract --que")).toEqual(["--query"]);
    expect(bashComplete(["octen", "monitor", ""], ["octen", "monitor", ""], "octen monitor\t")).toEqual(expect.arrayContaining(["create"]));
  });

  it.skipIf(!hasBash)("bash reads a backslash-continued line", () => {
    expect(bashComplete(["octen", "extract", "--que"], ["octen", "extract", "--que"], "octen extract \\\n--que")).toEqual(["--query"]);
  });

  it.skipIf(!hasBash)("bash completes the current word right after a line continuation", () => {
    // Interactive bash keeps the backslash-newline in the current COMP_WORDS entry.
    expect(
      bashComplete(["octen", "monitor", "delete", "--y"], ["octen", "monitor", "delete", "\\\n--y"], "octen monitor delete \\\n--y"),
    ).toEqual(["--yes"]);
  });

  it.skipIf(!hasBash)("bash finds a subcommand that is on a continued line", () => {
    expect(
      bashComplete(["octen", "monitor", "delete", "--y"], ["octen", "monitor", "delete", "--y"], "octen monitor \\\ndelete --y"),
    ).toEqual(["--yes"]);
  });

  it.skipIf(!hasBash)("bash keeps completing flat commands as before", () => {
    expect(bashComplete(["octen", "extract", "--que"])).toEqual(["--query"]);
    expect(bashComplete(["octen", "mon"])).toEqual(["monitor"]);
  });

  it("the native zsh file lists the subcommands and their flags", async () => {
    const home = mkdtempSync(join(tmpdir(), "octen-zsh-"));
    try {
      await program(home).parseAsync(["node", "octen", "completion", "zsh", "--install"]);
      const fn = readFileSync(join(home, ".octen/completions/_octen"), "utf8");
      for (const s of SUBS) expect(fn).toContain(s);
      expect(fn).toMatch(/delete\)[^;]*--yes/);
      expect(fn).toMatch(/create\)[^;]*--include-domains/);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it.skipIf(!hasZsh)("the zsh eval script runs in zsh without errors", () => {
    const script = buildCompletionScript(program(), "zsh");
    const dir = mkdtempSync(join(tmpdir(), "octen-zsh-eval-"));
    try {
      const file = join(dir, "octen.zsh");
      writeFileSync(file, script);
      const r = spawnSync("zsh", ["-f", "-c", `source ${file}; COMP_WORDS=(octen monitor ""); COMP_CWORD=2; COMP_LINE="octen monitor "; COMP_POINT=14; _octen; print -r -- ok`], { encoding: "utf8", env: { ...process.env, HOME: dir, ZDOTDIR: dir } });
      expect(r.stderr).toBe("");
      expect(r.stdout).toContain("ok");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the zsh eval script carries the same monitor branches", () => {
    const zsh = buildCompletionScript(program(), "zsh");
    expect(zsh).toMatch(/delete\)[^;]*--yes/);
  });

  it("fish completes the subcommands and their flags", () => {
    const fish = buildCompletionScript(program(), "fish");
    expect(fish).toMatch(new RegExp(`__fish_seen_subcommand_from monitor.*-a '${SUBS.join(" ")}'`));
    expect(fish).toMatch(/__fish_seen_subcommand_from monitor; and __fish_seen_subcommand_from delete' .*-l yes/);
  });
});
