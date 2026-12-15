export type OutputMode = "pretty" | "json";

export function chooseMode(opts: { json?: boolean; pretty?: boolean }, isTty: boolean): OutputMode {
  if (opts.json) return "json";
  if (opts.pretty) return "pretty";
  return isTty ? "pretty" : "json";
}

export function emit(data: unknown, mode: OutputMode, prettyFn: (d: any) => string | string[]): void {
  if (mode === "json") {
    process.stdout.write(JSON.stringify(data, null, 2) + "\n");
    return;
  }
  const out = prettyFn(data);
  if (typeof out === "string") {
    process.stdout.write(out + "\n");
    return;
  }
  // Chunks are written as they are: joined, a large batch can exceed Node's longest string.
  for (const chunk of out) process.stdout.write(chunk);
  process.stdout.write("\n");
}
