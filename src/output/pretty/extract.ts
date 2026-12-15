import pc from "picocolors";
import type { ExtractItem, ExtractLink, ExtractMeta } from "../../api/extract.js";
import { printable, printableLine } from "../../util/terminalText.js";

const MAX_CONTENT = 500;

// Response text is cleaned before it reaches the terminal; a non-string reads as empty.
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const line = (v: unknown): string => printableLine(str(v));
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);
/** Links and media lists are capped like content: first N entries unless --full. */
const MAX_LIST = 10;

/** A labelled, indented URL list, capped at MAX_LIST unless `full`. */
function formatList(label: string, entries: string[], full: boolean): string[] {
  if (!entries.length) return [];
  const shown = full ? entries : entries.slice(0, MAX_LIST);
  const lines = [pc.dim(`  ${label} (${entries.length}):`), ...shown.map((e) => `    ${e}`)];
  if (shown.length < entries.length)
    lines.push(pc.dim(`    … ${entries.length - shown.length} more (--full to show all)`));
  return lines;
}

function formatLink(l: ExtractLink): string {
  const anchor = str(l.anchor_text) ? ` ${pc.dim(`— ${line(l.anchor_text)}`)}` : "";
  const ext = l.is_external ? ` ${pc.dim("[external]")}` : "";
  return `${line(l.url)}${anchor}${ext}`;
}

const mediaUrls = (list?: { url?: string }[]): string[] =>
  (list ?? []).map((m) => line(m.url)).filter((u) => !!u);

/** Lines of `--full` HTML per chunk, so a large page is never held formatted all at once. */
const HTML_BATCH = 1000;

/**
 * The HTML section, last in a successful result. The count is the raw length;
 * the body is cleaned and indented so page markup cannot drive the terminal or pass for a field.
 */
function* formatHtml(html: unknown, full: boolean, htmlRequested: boolean): Generator<string> {
  const content =
    html && typeof html === "object" ? (html as { content?: unknown }).content : undefined;
  if (typeof content !== "string" || content === "") {
    if (htmlRequested) yield pc.dim("  html: not returned");
    return;
  }
  if (!full) {
    yield pc.dim(`  html: ${content.length} chars (--full to print)`);
    return;
  }
  yield pc.dim(`  html (${content.length} chars)`);
  const text = printable(content);
  let batch: string[] = [];
  for (let start = 0; start <= text.length; ) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    batch.push(`     ${pc.dim(text.slice(start, end))}`);
    if (batch.length === HTML_BATCH) {
      yield batch.join("\n");
      batch = [];
    }
    start = end + 1;
  }
  if (batch.length) yield batch.join("\n");
}

/** Footer from the top-level `meta`: counts, billing by mode, and any warning. */
function formatFooter(meta: ExtractMeta | undefined): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const lines: string[] = [];
  const usage = meta.usage;
  const parts: string[] = [];
  const total = num(usage?.total_urls);
  if (total != null) parts.push(`${num(usage?.successful_urls) ?? 0}/${total} successful`);
  const byMode = usage?.successful_by_mode;
  if (byMode)
    parts.push(`billed: ${num(byMode.standard_urls) ?? 0} standard, ${num(byMode.advanced_urls) ?? 0} advanced`);
  if (parts.length) lines.push(pc.dim(parts.join(" · ")));
  if (str(meta.warning)) lines.push(pc.yellow(`warning: ${line(meta.warning)}`));
  return lines.length ? lines.join("\n") : undefined;
}

/**
 * @param requestedMode the `--mode` the caller asked for, if any. Used only to
 * decide whether suggesting `--mode advanced` would be news to them.
 * @param htmlRequested whether `--html` was passed; only then is a missing HTML reported.
 */
export function renderExtract(data: any, full = false, requestedMode?: string, htmlRequested = false): string {
  return Array.from(renderExtractChunks(data, full, requestedMode, htmlRequested)).join("");
}

/**
 * The same output as `renderExtract`, produced lazily in chunks: headers and HTML batches
 * are separate, so `--full` on a batch of large pages is never held in memory all at once.
 */
export function* renderExtractChunks(
  data: any,
  full = false,
  requestedMode?: string,
  htmlRequested = false,
): Generator<string> {
  // The Octen API wraps the payload in an envelope: { data: { results }, code, msg, ... }.
  // Unwrap to the inner body only when `data.data` is a non-array object (the real
  // API shape); fall back to the raw object otherwise so un-enveloped inputs still work.
  const inner = (data as any)?.data;
  const body: any =
    data && typeof data === "object" && inner && typeof inner === "object" && !Array.isArray(inner)
      ? inner
      : data;

  const items: ExtractItem[] =
    body?.items ??
    body?.results ??
    [];

  if (!items.length) {
    // Surface app-level API errors (non-zero code) instead of a bland "No results."
    const code = (data as any)?.code;
    const msg = (data as any)?.msg;
    if (code != null && code !== 0 && msg) {
      yield pc.red(`error: ${printableLine(String(msg))}`);
      return;
    }
    yield pc.dim("No results.");
    return;
  }

  for (const [i, item] of items.entries()) {
    const lines: string[] = [];
    let html: Iterable<string> = [];

    // Bold URL header
    lines.push(pc.bold(line(item.url)));

    if (item.status === "failed") {
      lines.push(pc.red(`  failed: ${line(item.error_message) || "(unknown error)"}`));
      // resolved_mode is absent on failure, so only the requested mode can rule it out.
      if (requestedMode !== "advanced") lines.push(pc.dim("  hint: retry with --mode advanced"));
    } else {
      // Dim metadata line: category / page_structure
      const catPrimary = line(item.category?.primary);
      const structPrimary = line(item.page_structure?.primary);
      if (catPrimary || structPrimary) {
        const parts = [catPrimary, structPrimary].filter(Boolean).join(" / ");
        lines.push(pc.dim(`  ${parts}`));
      }

      // Title
      if (line(item.title)) lines.push(`  ${line(item.title)}`);

      // The mode actually used — may differ from the requested one.
      if (line(item.resolved_mode)) lines.push(pc.dim(`  mode: ${line(item.resolved_mode)}`));

      // Media identity: favicon (default) + cover image (with --images)
      if (line(item.favicon)) lines.push(pc.dim(`  favicon: ${line(item.favicon)}`));
      if (line(item.cover_image?.url)) lines.push(pc.dim(`  cover: ${line(item.cover_image?.url)}`));

      // Snippet: prefer joined highlights, else truncated full_content
      if (item.highlights && item.highlights.length > 0) {
        lines.push(`  ${item.highlights.map((h) => printable(str(h))).join(" ")}`);
      } else if (str(item.full_content)) {
        const raw = str(item.full_content);
        const snippet =
          !full && raw.length > MAX_CONTENT ? raw.slice(0, MAX_CONTENT) + "…" : raw;
        lines.push(`  ${printable(snippet)}`);
      }

      lines.push(...formatList("images", mediaUrls(item.images), full));
      lines.push(...formatList("videos", mediaUrls(item.videos), full));
      lines.push(...formatList("audio", mediaUrls(item.audio), full));
      lines.push(...formatList("links", (item.links ?? []).map(formatLink), full));

      // Standard can report "success" with only a page skeleton; advanced often recovers it.
      if (
        structPrimary === "No Main Content" &&
        item.resolved_mode !== "advanced" &&
        requestedMode !== "advanced"
      ) {
        lines.push(pc.dim("  hint: retry with --mode advanced"));
      }

      html = formatHtml(item.html, full, htmlRequested);
    }

    yield (i ? "\n\n" : "") + lines.join("\n");
    for (const part of html) yield "\n" + part;
  }

  // `meta` is top-level in the envelope (a sibling of `data`), not inside it.
  const footer = formatFooter((data as any)?.meta);
  if (footer) yield "\n\n" + footer;
}
