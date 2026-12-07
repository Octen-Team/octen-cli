import type { Command } from "commander";
import type Octen from "@octen.ai/sdk";
import { chooseMode, emit } from "../../output/render.js";
import {
  renderDeleted,
  renderEvents,
  renderMonitor,
  renderMonitorList,
  renderRun,
  renderRuns,
  renderTriggered,
} from "../../output/pretty/monitor.js";
import { OctenCancelledError, OctenValidationError } from "../../api/errors.js";
import { confirm } from "./confirm.js";
import { printableLine } from "../../util/terminalText.js";
import { parseCsvOpt, parseIntOpt } from "../utils.js";
import { makeMonitorClient } from "./client.js";
import { annotateMonitorError, incompleteReply, mayHaveApplied } from "./errors.js";
import { OctenAPIError as CliAPIError } from "../../api/errors.js";
import {
  buildCreateParams,
  buildEventsParams,
  buildListParams,
  buildRunsParams,
  buildUpdateParams,
  needsTypeLookup,
  parseChoiceOpt,
  parseField,
  parseMetadata,
  readParams,
  type MonitorCliOptions,
  type MonitorType,
} from "./options.js";

type Globals = { apiKey?: string; baseUrl?: string; json?: boolean; pretty?: boolean };

const collect = (v: string, prev: string[] = []) => [...prev, v];

export function globalsOf(command: Command): Globals {
  return command.optsWithGlobals() as Globals;
}

export function output(g: Globals, res: unknown, render: (d: any) => string): void {
  emit(res, chooseMode(g, process.stdout.isTTY ?? false), render);
}

/** Run one SDK call; `write` marks calls the SDK does not retry once sent. */
export async function call<T>(write: boolean, fn: () => Promise<T>, advice?: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw annotateMonitorError(e, write, advice);
  }
}

/** Require the field a write must return (and, for an existing monitor, its own id) before reporting success. */
function written<T>(res: T, field: string, advice?: string, expectedId?: string): T {
  const value = (res as any)?.data?.[field];
  if (!value || (expectedId !== undefined && value !== expectedId)) throw incompleteReply(`${field}${expectedId ? ` ${expectedId}` : ""}`, advice);
  return res;
}

// Single-quoted for POSIX shells, so a copied hint keeps characters such as & and ? intact.
function shellQuote(v: string): string {
  return `'${v.replace(/'/g, "'\\''")}'`;
}

// An empty page is a list; a reply without the list is not, and must not print "No monitors".
function listed<T>(res: T, field: string): T {
  if (!Array.isArray((res as any)?.data?.[field])) {
    throw incompleteReply(`data.${field}`, "This was a read, so running the command again is safe.");
  }
  return res;
}

function addSettingOptions(cmd: Command, update: boolean): Command {
  return cmd
    .option("--topic <query>", update ? "new search query (topic monitors)" : "watch new results for this search query")
    .option("--page <url>", update ? "replace the watched URLs (page monitors), repeatable" : "watch this page for changes, repeatable (up to 10)", collect)
    .option("--field <name:type[:description]>", "field to extract, type string|number|boolean, repeatable", (v: string, p?: any) => parseField(v, p))
    .option("--include-domains <list>", "topic monitors: comma list of domains to search", parseCsvOpt("--include-domains"))
    .option("--exclude-domains <list>", "topic monitors: comma list of domains to leave out", parseCsvOpt("--exclude-domains"))
    .option("--name <name>", "monitor name")
    .option("--condition <text>", "when to notify, in plain language")
    .option("--interval <every>", "5m-59m, 1h-100h or 1d-30d" + (update ? "" : " (default 1h)"))
    .option("--cron <expr>", "cron schedule instead of --interval, runs at least 5 minutes apart")
    .option("--timezone <tz>", "IANA time zone for --cron (default UTC)")
    .option("--webhook <url>", "https URL to push events to")
    .option("--email <address>", update ? "email address, repeatable; replaces all existing recipients" : "email address for notifications, repeatable", collect)
    .option(
      "--metadata <key=value>",
      update ? "key=value pair, repeatable; replaces all existing metadata" : "key=value pair, repeatable",
      (v: string, p?: any) => parseMetadata(v, p),
    )
    .option("--params <json|@file>", "more request fields as JSON, merged with the options above", readParams);
}

export function registerMonitor(program: Command): void {
  const monitor = program
    .command("monitor")
    .description("Watch a topic or pages on a schedule and get notified when something changes");

  addSettingOptions(monitor.command("create").description("Create a monitor; its first run starts right away"), false)
    .action(async (opts: MonitorCliOptions, command: Command) => {
      const g = globalsOf(command);
      const params = buildCreateParams(opts);
      const client = makeMonitorClient(g);
      const createCheck = (params as any).webhook?.url
        ? "The monitor may already exist: check with `octen monitor list` and do not create it again. Its one-time webhook " +
          "secret cannot be read back, so once you find it, run `octen monitor update <id> --rotate-secret` and set the new secret on your receiver."
        : undefined;
      const created = written(await call(true, () => client.monitors.create(params), createCheck), "monitor_id", createCheck);
      // The secret is returned only once; without it the new monitor's webhook cannot be verified.
      const createdId = (created as any).data.monitor_id;
      if ((params as any).webhook?.url && !(created as any).data.webhook?.secret) {
        throw new CliAPIError(
          `Monitor ${createdId} was created, but the reply has no webhook secret. Do not create it again; ` +
            `rotate the secret with \`octen monitor update ${createdId} --rotate-secret\` and set it on your receiver.`,
          200,
        );
      }
      output(g, created, renderMonitor);
    });

  monitor
    .command("list")
    .description("List monitors")
    .option("--status <status>", "active|paused", parseChoiceOpt("--status", ["active", "paused"]))
    .option("--name <text>", "filter by name")
    .option("--limit <n>", "1-100", parseIntOpt("--limit"))
    .option("--cursor <cursor>", "next_cursor from the previous page")
    .option("--page-no <n>", "page number, instead of --cursor", parseIntOpt("--page-no"))
    .action(async (opts: MonitorCliOptions, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      output(g, listed(await call(false, () => client.monitors.list(buildListParams(opts))), "monitors"), renderMonitorList);
    });

  monitor
    .command("get")
    .argument("<id>", "monitor id")
    .description("Show a monitor")
    .action(async (id: string, _opts: unknown, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      output(g, await call(false, () => client.monitors.get(id)), renderMonitor);
    });

  addSettingOptions(monitor.command("update").argument("<id>", "monitor id").description("Change a monitor; sends only the options given"), true)
    .option("--status <status>", "active|paused", parseChoiceOpt("--status", ["active", "paused"]))
    .option("--clear <fields>", "remove fields: comma list of condition, webhook, email, metadata", parseCsvOpt("--clear"))
    .option("--rotate-secret", "issue a new webhook signing secret")
    .action(async (id: string, opts: MonitorCliOptions, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      let type: MonitorType | undefined;
      let current: any;
      // Only a newly added webhook returns its secret, so a URL update needs to know whether one exists.
      if (needsTypeLookup(opts) || opts.webhook !== undefined || (opts.params as any)?.webhook !== undefined) {
        current = await call(false, () => client.monitors.get(id));
        type = current?.data?.type;
      }
      const params = buildUpdateParams(opts, type);
      const rotating = Boolean((params as any).webhook?.rotate_secret);
      const adding = Boolean((params as any).webhook?.url) && current !== undefined && !current?.data?.webhook?.url;
      // A rotation cannot be read back (no endpoint returns the secret), so an unknown outcome needs its own advice.
      const newUrl: unknown = (params as any).webhook?.url;
      if (newUrl !== undefined && newUrl !== null && typeof newUrl !== "string") {
        throw new OctenValidationError("--params: webhook.url must be a string");
      }
      const rotationCheck =
        "The rotation may already have happened and the old secret may already be invalid; no endpoint returns the secret, " +
        "so do not retry blindly: " +
        (newUrl
          ? `check with \`octen monitor get ${id}\` whether webhook.url changed, then rotate once more on purpose ` +
            `(add --webhook ${shellQuote(newUrl)} if it did not) and update your receiver with the new secret.`
          : "rotate once more on purpose and update your receiver with the new secret.");
      const urlCheck =
        `Check with \`octen monitor get ${id}\` whether webhook.url changed. If the webhook was newly added, its one-time secret ` +
        "was lost with the reply and cannot be read back: rotate it on purpose with --rotate-secret and update your receiver.";
      const advice = rotating ? rotationCheck : (params as any).webhook?.url ? urlCheck : undefined;
      const updated = written(await call(true, () => client.monitors.update(id, params), advice), "monitor_id", advice, id);
      if (rotating && !(updated as any)?.data?.webhook?.secret) throw incompleteReply("new webhook secret", rotationCheck);
      if (adding && !(updated as any)?.data?.webhook?.secret) {
        throw incompleteReply(
          "new webhook secret",
          "The monitor had no webhook just before this update, so the webhook was probably added and its one-time secret is lost " +
            `(unless another client added a webhook meanwhile). Check with \`octen monitor get ${id}\`; if your receiver has no ` +
            "working secret, rotate it on purpose with --rotate-secret and update your receiver.",
        );
      }
      output(g, updated, renderMonitor);
    });

  for (const [name, status] of [["pause", "paused"], ["resume", "active"]] as const) {
    monitor
      .command(name)
      .argument("<id>", "monitor id")
      .description(name === "pause" ? "Stop scheduled runs" : "Start scheduled runs again")
      .action(async (id: string, _opts: unknown, command: Command) => {
        const g = globalsOf(command);
        const client: Octen = makeMonitorClient(g);
        const updated = written(await call(true, () => client.monitors.update(id, { status })), "monitor_id", undefined, id);
        if ((updated as any)?.data?.status !== status) throw incompleteReply(`status "${status}"`);
        output(g, updated, renderMonitor);
      });
  }

  monitor
    .command("delete")
    .argument("<id>", "monitor id")
    .description("Delete a monitor (cannot be undone); asks first unless --yes")
    .option("--yes", "delete without asking (required when not run in a terminal)")
    .action(async (id: string, opts: { yes?: boolean }, command: Command) => {
      const g = globalsOf(command);
      if (!opts.yes && !(process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY)) {
        throw new OctenValidationError("not deleting: not running in a terminal, so pass --yes to confirm");
      }
      const client = makeMonitorClient(g);
      if (!opts.yes) {
        const describe = async (): Promise<{ shown: string; raw: string }> => {
          const m: any = (await call(false, () => client.monitors.get(id)))?.data;
          // The prompt must describe the monitor that will be deleted.
          if (!m || m.monitor_id !== id) {
            throw new OctenValidationError(`not deleting: the lookup did not return monitor ${id}`);
          }
          const inc: string[] = m.topic?.include_domains ?? [];
          const exc: string[] = m.topic?.exclude_domains ?? [];
          const what = m.topic?.query
            ? `topic "${m.topic.query}"${inc.length ? `, only ${inc.join(", ")}` : ""}${exc.length ? `, not ${exc.join(", ")}` : ""}`
            : (m.page?.urls ?? []).join(", ");
          const raw = JSON.stringify([m.name, m.type, m.topic?.query ?? null, inc, exc, m.page?.urls ?? null]);
          return { shown: printableLine(`"${m.name}" (${m.monitor_id}, ${m.type}: ${what})`), raw };
        };
        const first = await describe();
        if (!(await confirm(`Delete monitor ${first.shown}? This cannot be undone. [y/N] `))) throw new OctenCancelledError();
        // Someone may have changed it while the prompt was open; compare the raw values, not the display text.
        if ((await describe()).raw !== first.raw) {
          throw new OctenValidationError(`not deleting: monitor ${id} changed while you were confirming; run delete again`);
        }
      }
      const gone = mayHaveApplied(`\`octen monitor get ${id}\` (404101 means it is deleted)`);
      const deleted = written(await call(true, () => client.monitors.delete(id), gone), "monitor_id", gone, id);
      if ((deleted as any)?.data?.status !== "deleted") throw incompleteReply('status "deleted"', gone);
      output(g, deleted, renderDeleted);
    });

  monitor
    .command("trigger")
    .argument("<id>", "monitor id")
    .description("Run a monitor now, outside its schedule")
    .action(async (id: string, _opts: unknown, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      // A queued manual run shows in the run list before the monitor's last_run changes.
      const runs = mayHaveApplied(`\`octen monitor runs ${id}\` (look for a new manual run)`);
      output(g, written(await call(true, () => client.monitors.trigger(id), runs), "run_id", runs), renderTriggered);
    });

  monitor
    .command("runs")
    .argument("<id>", "monitor id")
    .description("List a monitor's runs")
    .option("--status <status>", "queued|processing|completed|skipped|failed",
      parseChoiceOpt("--status", ["queued", "processing", "completed", "skipped", "failed"]))
    .option("--only-changed", "only runs that detected changes or new results")
    .option("--only-notified", "only runs that met the notify condition")
    .option("--order-by <order>", "time_desc|time_asc", parseChoiceOpt("--order-by", ["time_desc", "time_asc"]))
    .option("--limit <n>", "1-100", parseIntOpt("--limit"))
    .option("--cursor <cursor>", "next_cursor from the previous page")
    .action(async (id: string, opts: MonitorCliOptions, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      output(g, listed(await call(false, () => client.monitors.listRuns(id, buildRunsParams(opts))), "runs"), renderRuns);
    });

  monitor
    .command("run")
    .argument("<id>", "monitor id")
    .argument("<run_id>", "run id")
    .description("Show one run and its items")
    .action(async (id: string, runId: string, _opts: unknown, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      output(g, await call(false, () => client.monitors.getRun(id, runId)), renderRun);
    });

  monitor
    .command("events")
    .argument("<id>", "monitor id")
    .description("List a monitor's events: what it found")
    .option("--run <run_id>", "only events from this run")
    .option("--order-by <order>", "time_desc|time_asc", parseChoiceOpt("--order-by", ["time_desc", "time_asc"]))
    .option("--limit <n>", "1-20", parseIntOpt("--limit"))
    .option("--cursor <cursor>", "next_cursor from the previous page")
    .action(async (id: string, opts: MonitorCliOptions, command: Command) => {
      const g = globalsOf(command);
      const client = makeMonitorClient(g);
      output(g, listed(await call(false, () => client.monitors.listEvents(id, buildEventsParams(opts))), "events"), renderEvents);
    });

  // A stray extra argument (e.g. a second id) must fail rather than be ignored.
  for (const sub of monitor.commands) sub.allowExcessArguments(false);
}
