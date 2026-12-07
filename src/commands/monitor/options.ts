import { readFileSync } from "node:fs";
import type {
  MonitorCreateParams,
  MonitorListEventsParams,
  MonitorListParams,
  MonitorListRunsParams,
  MonitorUpdateParams,
} from "@octen.ai/sdk";
import { OctenValidationError } from "../../api/errors.js";

export type OutputField = { field_name: string; field_type: "string" | "number" | "boolean"; field_desc?: string };
export type MonitorType = "topic" | "page";

/** Parsed options of every `octen monitor` subcommand (commander's camelCase names). */
export interface MonitorCliOptions {
  topic?: string;
  page?: string[];
  field?: OutputField[];
  includeDomains?: string[];
  excludeDomains?: string[];
  name?: string;
  condition?: string;
  interval?: string;
  cron?: string;
  timezone?: string;
  webhook?: string;
  email?: string[];
  metadata?: Record<string, string>;
  params?: Record<string, unknown>;
  status?: string;
  clear?: string[];
  rotateSecret?: boolean;
  limit?: number;
  cursor?: string;
  pageNo?: number;
  onlyChanged?: boolean;
  onlyNotified?: boolean;
  orderBy?: string;
  run?: string;
}

type Obj = Record<string, unknown>;

const FIELD_TYPES = ["string", "number", "boolean"] as const;
const CLEARABLE = ["condition", "webhook", "email", "metadata"] as const;

export function parseField(v: string, prev: OutputField[] = []): OutputField[] {
  const first = v.indexOf(":");
  if (first <= 0) throw new OctenValidationError("--field must be name:type[:description]");
  const second = v.indexOf(":", first + 1);
  const name = v.slice(0, first);
  const type = second < 0 ? v.slice(first + 1) : v.slice(first + 1, second);
  if (!(FIELD_TYPES as readonly string[]).includes(type)) {
    throw new OctenValidationError(`--field type must be one of ${FIELD_TYPES.join(", ")}`);
  }
  const field: OutputField = { field_name: name, field_type: type as OutputField["field_type"] };
  if (second >= 0) field.field_desc = v.slice(second + 1);
  return [...prev, field];
}

export function parseMetadata(v: string, prev: Record<string, string> = {}): Record<string, string> {
  const eq = v.indexOf("=");
  if (eq <= 0) throw new OctenValidationError("--metadata must be key=value");
  return { ...prev, [v.slice(0, eq)]: v.slice(eq + 1) };
}

export const parseChoiceOpt = (name: string, choices: readonly string[]) => (v: string): string => {
  if (!choices.includes(v)) throw new OctenValidationError(`${name} must be one of ${choices.join(", ")}`);
  return v;
};

export function readParams(v: string): Obj {
  let text = v;
  if (v.startsWith("@")) {
    try {
      text = readFileSync(v.slice(1), "utf8");
    } catch (e) {
      throw new OctenValidationError(`--params: cannot read ${v.slice(1)}: ${(e as Error).message}`);
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new OctenValidationError("--params must be a JSON object or @file");
  }
  if (!isObj(parsed)) throw new OctenValidationError("--params must be a JSON object or @file");
  return parsed;
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// Same leaf from a named option and --params is a conflict, never a silent overwrite; arrays are leaves.
function mergeParams(base: Obj, extra: Obj, path = ""): Obj {
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(extra)) {
    const p = path ? `${path}.${k}` : k;
    if (!Object.hasOwn(out, k)) Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
    else if (isObj(out[k]) && isObj(v)) out[k] = mergeParams(out[k] as Obj, v, p);
    else throw new OctenValidationError(`--params sets ${p}, which another option already sets`);
  }
  return out;
}

function setIf(o: Obj, key: string, v: unknown): void {
  if (v !== undefined) o[key] = v;
}

function schedule(o: MonitorCliOptions): Obj | undefined {
  if (o.interval === undefined && o.cron === undefined && o.timezone === undefined) return undefined;
  const s: Obj = {};
  setIf(s, "interval", o.interval);
  setIf(s, "cron", o.cron);
  setIf(s, "timezone", o.timezone);
  return s;
}

// Checked on the merged request, so a cron given through --params counts.
function checkSchedule(body: Obj): Obj {
  const s = body.schedule as Obj | undefined;
  if (s && s.timezone !== undefined && s.cron === undefined) throw new OctenValidationError("--timezone needs --cron");
  return body;
}

function typeSettings(o: MonitorCliOptions, type: MonitorType): Obj | undefined {
  const t: Obj = {};
  if (type === "topic") {
    setIf(t, "query", o.topic);
    setIf(t, "include_domains", o.includeDomains);
    setIf(t, "exclude_domains", o.excludeDomains);
  } else {
    setIf(t, "urls", o.page);
  }
  setIf(t, "output_schema", o.field);
  return Object.keys(t).length ? t : undefined;
}

function checkTypeOptions(o: MonitorCliOptions, type: MonitorType): void {
  if (type === "page" && (o.topic !== undefined || o.includeDomains || o.excludeDomains)) {
    throw new OctenValidationError("--topic, --include-domains and --exclude-domains apply to topic monitors only");
  }
  if (type === "topic" && o.page !== undefined) throw new OctenValidationError("--page applies to page monitors only");
}

function common(o: MonitorCliOptions, body: Obj): void {
  setIf(body, "name", o.name);
  setIf(body, "condition", o.condition);
  setIf(body, "schedule", schedule(o));
  if (o.email !== undefined) body.email = { to: o.email };
  setIf(body, "metadata", o.metadata);
}

export function buildCreateParams(o: MonitorCliOptions): MonitorCreateParams {
  if ((o.topic === undefined) === (o.page === undefined)) {
    throw new OctenValidationError("give exactly one of --topic and --page");
  }
  const type: MonitorType = o.topic !== undefined ? "topic" : "page";
  checkTypeOptions(o, type);
  const body: Obj = { type, [type]: typeSettings(o, type) };
  common(o, body);
  if (o.webhook !== undefined) body.webhook = { url: o.webhook };
  return checkSchedule(o.params ? mergeParams(body, o.params) : body) as MonitorCreateParams;
}

export function needsTypeLookup(o: MonitorCliOptions): boolean {
  return Boolean(o.field || o.includeDomains || o.excludeDomains || o.topic !== undefined || o.page !== undefined);
}

export function buildUpdateParams(o: MonitorCliOptions, type: MonitorType | undefined): MonitorUpdateParams {
  const body: Obj = {};
  if (needsTypeLookup(o)) {
    if (!type) throw new OctenValidationError("the monitor type is needed for these options");
    checkTypeOptions(o, type);
    setIf(body, type, typeSettings(o, type));
  }
  setIf(body, "status", o.status);
  common(o, body);
  if (o.webhook !== undefined || o.rotateSecret) {
    const w: Obj = {};
    setIf(w, "url", o.webhook);
    if (o.rotateSecret) w.rotate_secret = true;
    body.webhook = w;
  }
  for (const f of o.clear ?? []) {
    if (!(CLEARABLE as readonly string[]).includes(f)) {
      throw new OctenValidationError(`--clear accepts ${CLEARABLE.join(", ")}`);
    }
    if (f in body) throw new OctenValidationError(`--clear ${f} conflicts with setting ${f}`);
    body[f] = null;
  }
  const merged = checkSchedule(o.params ? mergeParams(body, o.params) : body);
  if (Object.keys(merged).length === 0) throw new OctenValidationError("nothing to update: give at least one option");
  return merged as MonitorUpdateParams;
}

export function buildListParams(o: MonitorCliOptions): MonitorListParams {
  const q: Obj = {};
  setIf(q, "status", o.status);
  setIf(q, "name", o.name);
  setIf(q, "limit", o.limit);
  setIf(q, "cursor", o.cursor);
  setIf(q, "page_no", o.pageNo);
  return q as MonitorListParams;
}

export function buildRunsParams(o: MonitorCliOptions): MonitorListRunsParams {
  const q: Obj = {};
  setIf(q, "status", o.status);
  setIf(q, "only_changed", o.onlyChanged);
  setIf(q, "only_notified", o.onlyNotified);
  setIf(q, "order_by", o.orderBy);
  setIf(q, "limit", o.limit);
  setIf(q, "cursor", o.cursor);
  return q as MonitorListRunsParams;
}

export function buildEventsParams(o: MonitorCliOptions): MonitorListEventsParams {
  const q: Obj = {};
  setIf(q, "run_id", o.run);
  setIf(q, "order_by", o.orderBy);
  setIf(q, "limit", o.limit);
  setIf(q, "cursor", o.cursor);
  return q as MonitorListEventsParams;
}
