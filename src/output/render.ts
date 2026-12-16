import { once } from "node:events";

export type OutputMode = "pretty" | "json";

export function chooseMode(opts: { json?: boolean; pretty?: boolean }, isTty: boolean): OutputMode {
  if (opts.json) return "json";
  if (opts.pretty) return "pretty";
  return isTty ? "pretty" : "json";
}

export function emit(data: unknown, mode: OutputMode, prettyFn: (d: any) => string): void {
  if (mode === "json") process.stdout.write(JSON.stringify(data, null, 2) + "\n");
  else process.stdout.write(prettyFn(data) + "\n");
}

/**
 * Like `emit`, for pretty output produced lazily in chunks. Each chunk is written as it is
 * made, waiting for stdout to drain, so a large output is never held in memory all at once.
 */
export async function emitChunks(
  data: unknown,
  mode: OutputMode,
  chunksFn: (d: any) => Iterable<string>,
): Promise<void> {
  if (mode === "json") {
    process.stdout.write(JSON.stringify(data, null, 2) + "\n");
    return;
  }
  for (const chunk of chunksFn(data)) {
    if (!process.stdout.write(chunk)) await once(process.stdout, "drain");
  }
  process.stdout.write("\n");
}
