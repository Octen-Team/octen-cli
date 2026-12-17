import {
  LIMITS,
  RESULT_TYPE_OPTIONS,
  TIME_BASIS_OPTIONS,
  TIME_RANGE_OPTIONS,
  SAFESEARCH_OPTIONS,
  FORMAT_OPTIONS,
} from "./constants.js";
import { OctenValidationError } from "./errors.js";

export function validateEnum(flag: string, value: unknown, allowed: readonly string[]): void {
  if (value != null && !allowed.includes(value as string))
    throw new OctenValidationError(`${flag} must be one of: ${allowed.join(", ")}`);
}

/**
 * Normalize a time bound to an ISO 8601 datetime the API accepts.
 * A bare date (YYYY-MM-DD) is expanded to the start (00:00:00Z) or end
 * (23:59:59Z) of that day; a full datetime passes through. Anything else is
 * rejected client-side with a clear message instead of a server 400.
 */
/**
 * Reject a numeric option the API would reject anyway, so the failure names
 * the flag instead of arriving as a 400 several hundred milliseconds later.
 */
export function assertRange(
  flag: string,
  value: number | undefined,
  bounds: { min: number; max: number },
): void {
  if (value == null) return;
  if (value < bounds.min || value > bounds.max)
    throw new OctenValidationError(`${flag} must be ${bounds.min}-${bounds.max}`);
}

export function normalizeTimeBound(
  flag: string,
  value: string | undefined,
  endOfDay: boolean,
): string | undefined {
  if (value == null) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return endOfDay ? `${value}T23:59:59Z` : `${value}T00:00:00Z`;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value))) {
    return value;
  }
  throw new OctenValidationError(
    `${flag} must be a date (YYYY-MM-DD) or ISO datetime (e.g. 2024-01-01T00:00:00Z)`,
  );
}

/** A single search result. All fields optional — the server is untyped. */
export interface SearchResult {
  title?: string;
  url?: string;
  highlight?: string;
  full_content?: string;
  time_published?: string;
}

/** Response shape for the /search endpoint. */
export interface SearchResponse {
  results?: SearchResult[];
}

/** One sub-query's result group in a /broad-search response. */
export interface SearchResultGroup {
  query?: string;
  results?: SearchResult[];
  latency?: number;
}

/** Response shape for the /broad-search endpoint. */
export interface BroadSearchResponse {
  query?: string;
  queries?: string[];
  search_results?: SearchResultGroup[];
}

export interface SearchOpts {
  resultType?: (typeof RESULT_TYPE_OPTIONS)[number];
  count?: number;
  includeDomains?: string[];
  excludeDomains?: string[];
  includeText?: string[];
  excludeText?: string[];
  timeBasis?: "auto" | "published" | "crawled";
  timeRange?: string;
  startTime?: string;
  endTime?: string;
  format?: "text" | "markdown";
  safesearch?: "off" | "strict";
  language?: string[];
  highlight?: boolean;
  highlightMaxTokens?: number;
  fullContent?: boolean;
  fullContentMaxTokens?: number;
  images?: boolean;
  city?: string;
  region?: string;
  country?: string;
}

/**
 * `user_location` from --city / --region / --country, in the shape `octen place` sends;
 * undefined when none was given, so the body is unchanged.
 */
export function buildUserLocation(o: { city?: string; region?: string; country?: string }): Record<string, unknown> | undefined {
  const loc = [["city", o.city], ["region", o.region], ["country", o.country]].filter(([, v]) => v != null);
  return loc.length ? { type: "approximate", ...Object.fromEntries(loc) } : undefined;
}

/**
 * Build the per-query search options object (everything except `query`).
 * Shared by /search (spread alongside `query`) and /broad-search (nested under
 * `search_options`). Validates ranges/enums and drops unset fields so server
 * defaults apply.
 */
export function buildSearchOptions(o: SearchOpts): Record<string, unknown> {
  if (o.count != null && (o.count < LIMITS.searchCount.min || o.count > LIMITS.searchCount.max))
    throw new OctenValidationError(`count must be ${LIMITS.searchCount.min}-${LIMITS.searchCount.max}`);
  if (o.includeText && o.includeText.length > LIMITS.includeText)
    throw new OctenValidationError(`include-text max ${LIMITS.includeText}`);
  if (o.excludeText && o.excludeText.length > LIMITS.excludeText)
    throw new OctenValidationError(`exclude-text max ${LIMITS.excludeText}`);
  assertRange("highlight-max-tokens", o.highlightMaxTokens, LIMITS.highlightMaxTokens);
  assertRange("full-content-max-tokens", o.fullContentMaxTokens, LIMITS.fullContentMaxTokens);
  validateEnum("--result-type", o.resultType, RESULT_TYPE_OPTIONS);
  validateEnum("--time-basis", o.timeBasis, TIME_BASIS_OPTIONS);
  validateEnum("--time-range", o.timeRange, TIME_RANGE_OPTIONS);
  validateEnum("--safesearch", o.safesearch, SAFESEARCH_OPTIONS);
  validateEnum("--format", o.format, FORMAT_OPTIONS);

  const opts: Record<string, unknown> = {};
  const put = (k: string, v: unknown) => { if (v != null) opts[k] = v; };
  put("result_type", o.resultType); put("count", o.count);
  put("include_domains", o.includeDomains); put("exclude_domains", o.excludeDomains);
  put("include_text", o.includeText); put("exclude_text", o.excludeText);
  put("time_basis", o.timeBasis); put("time_range", o.timeRange);
  put("start_time", normalizeTimeBound("--start-time", o.startTime, false));
  put("end_time", normalizeTimeBound("--end-time", o.endTime, true));
  put("format", o.format); put("safesearch", o.safesearch);
  put("language", o.language);
  // No include_videos: the API reference documents it on /extract only.
  put("include_images", o.images);
  put("user_location", buildUserLocation(o));
  if (o.highlight) opts.highlight = { enable: true, ...(o.highlightMaxTokens ? { max_tokens: o.highlightMaxTokens } : {}) };
  if (o.fullContent) opts.full_content = { enable: true, ...(o.fullContentMaxTokens ? { max_tokens: o.fullContentMaxTokens } : {}) };
  return opts;
}

export function buildSearchRequest(query: string, o: SearchOpts): Record<string, unknown> {
  // Validate on the trimmed value but send the caller's text verbatim: a query
  // of only whitespace is a mistake, whitespace inside a real query is not ours
  // to rewrite.
  if (query.trim().length === 0) throw new OctenValidationError("query is required");
  return { query, ...buildSearchOptions(o) };
}

export interface BroadSearchOpts extends SearchOpts {
  maxQueries?: number;
}

/**
 * Build a /broad-search request: `{ query, max_queries?, search_options? }`.
 * The same per-query options as /search go under `search_options`; `query` and
 * `max_queries` stay at the top level.
 */
export function buildBroadSearchRequest(query: string, o: BroadSearchOpts): Record<string, unknown> {
  if (query.trim().length === 0) throw new OctenValidationError("query is required");
  if (o.maxQueries != null && (o.maxQueries < LIMITS.maxQueries.min || o.maxQueries > LIMITS.maxQueries.max))
    throw new OctenValidationError(`max-queries must be ${LIMITS.maxQueries.min}-${LIMITS.maxQueries.max}`);
  const searchOptions = buildSearchOptions(o);
  const req: Record<string, unknown> = { query };
  if (o.maxQueries != null) req.max_queries = o.maxQueries;
  if (Object.keys(searchOptions).length > 0) req.search_options = searchOptions;
  return req;
}
