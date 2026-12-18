import type { Command } from "commander";
import { ENDPOINTS } from "../api/constants.js";
import { buildSearchRequest, type SearchOpts, type SearchResponse } from "../api/search.js";
import { chooseMode, emit } from "../output/render.js";
import { renderSearch } from "../output/pretty/search.js";
import { makeClient, parseCsvOpt, parseIntOpt } from "./utils.js";

export function registerSearch(program: Command) {
  const cmd = program.command("search")
    .argument("<query...>", "search query")
    .description("Search the live web")
    .option("-n, --count <n>", "results 1-100", parseIntOpt("--count"))
    .option("--include-domains <list>", "comma list", parseCsvOpt("--include-domains"))
    .option("--exclude-domains <list>", "comma list", parseCsvOpt("--exclude-domains"))
    .option("--include-text <list>", "comma list", parseCsvOpt("--include-text"))
    .option("--exclude-text <list>", "comma list", parseCsvOpt("--exclude-text"))
    .option("--time-basis <b>", "auto|published|crawled").option("--time-range <r>", "day|week|month|year (or d|w|m|y)")
    .option("--start-time <when>", "YYYY-MM-DD or ISO datetime (e.g. 2024-01-01T00:00:00Z)")
    .option("--end-time <when>", "YYYY-MM-DD or ISO datetime (e.g. 2024-12-31T23:59:59Z)")
    .option("--format <f>", "text|markdown").option("--safesearch <s>", "off|strict")
    .option("--language <list>", "ISO 639-1 codes, comma-separated, e.g. en,ja", parseCsvOpt("--language"))
    .option("--highlight").option("--highlight-max-tokens <n>", "max tokens per highlight", parseIntOpt("--highlight-max-tokens"))
    .option("--full-content").option("--full-content-max-tokens <n>", "max tokens per result", parseIntOpt("--full-content-max-tokens"))
    .option("--images")
    .option("--city <name>", "approximate user location: city")
    .option("--region <name>", "approximate user location: state, province or region")
    .option("--country <code>", "approximate user location: ISO 3166-1 alpha-2 code or country name");
  cmd.option("--result-type <t>", "standard|dynamic");

  cmd.action(async (queryArg: string[] | string, opts: SearchOpts, command: Command) => {
    const g = command.optsWithGlobals();
    const client = makeClient(g);
    const query = Array.isArray(queryArg) ? queryArg.join(" ") : queryArg;
    const req = buildSearchRequest(query, opts);
    const res = await client.request<SearchResponse>(ENDPOINTS.search, req);
    emit(res, chooseMode(g, process.stdout.isTTY ?? false), renderSearch);
  });
}
