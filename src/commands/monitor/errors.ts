import { OctenAPIError as CliAPIError } from "../../api/errors.js";
import {
  OctenAPIError,
  OctenConnectionError,
  OctenError,
  OctenServerError,
  OctenTimeoutError,
} from "@octen.ai/sdk";

const HINTS: Record<number, string> = {
  409103: "The monitor is paused; resume it first with `octen monitor resume <id>`.",
  409101: "A run is still in progress; wait for it to finish before triggering again.",
  429101: "Less than 3 seconds since the last manual trigger; wait a few seconds.",
  404101: "The monitor does not exist; check the id with `octen monitor list`.",
  409102: "A concurrent update conflicted; get the monitor again and redo your change on its current settings before retrying (--email and --metadata replace whole values).",
  400101: "The account already has 30 monitors (deleted ones don't count); delete the ones you no longer need.",
};

/** What to do when a write may or may not have been applied: check before retrying. */
export const mayHaveApplied = (check: string) => `The request may already have taken effect; check with ${check} before retrying.`;
const DEFAULT_ADVICE = mayHaveApplied("`octen monitor list` or `octen monitor get`");

// Adds the server code and a hint to an SDK error in place, so its class (and exit code) is kept.
// `write` marks calls the SDK does not retry once sent (create, update, pause, resume, delete, trigger).
export function annotateMonitorError(err: unknown, write: boolean, advice = DEFAULT_ADVICE): unknown {
  if (!(err instanceof OctenError)) return err;
  const lines = [err.message];
  if (err instanceof OctenAPIError && err.code !== null) {
    lines[0] = `${err.message} (code ${err.code})`;
    if (HINTS[err.code]) lines.push(HINTS[err.code]);
  }
  // A connection error does not say whether the request was sent, and an unreadable 2xx means it was applied.
  const unreadableSuccess = err instanceof OctenAPIError && err.status >= 200 && err.status < 300 && err.code === null;
  // The SDK reports a 408 as a plain API error, but the request may have been applied.
  const timedOut = err instanceof OctenAPIError && err.status === 408;
  if (write && (err instanceof OctenTimeoutError || err instanceof OctenConnectionError || err instanceof OctenServerError || unreadableSuccess || timedOut)) {
    lines.push(advice);
  }
  err.message = lines.join("\n");
  return err;
}

/** A write answered "success" without the field it must return: it may or may not have been applied. */
export function incompleteReply(field: string, advice = DEFAULT_ADVICE): Error {
  return new CliAPIError(`The API reported success but returned no ${field}.\n${advice}`, 200);
}
