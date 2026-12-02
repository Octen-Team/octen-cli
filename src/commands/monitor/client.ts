import Octen from "@octen.ai/sdk";
import { resolveApiKey, resolveBaseUrl } from "../../config/resolve.js";

/** SDK client for the monitor commands; the SDK owns retries and request checks. */
export function makeMonitorClient(g: { apiKey?: string; baseUrl?: string }): Octen {
  return new Octen({
    apiKey: resolveApiKey(g.apiKey, process.env),
    baseURL: resolveBaseUrl(g.baseUrl, process.env),
  });
}
