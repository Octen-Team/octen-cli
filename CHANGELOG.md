# Changelog

All notable changes to the Octen CLI will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.17.2] — 2026-12-23

### Changed

- **Broad Search** now decides how many sub-queries to run based on what the
  question needs, up to 10 by default (previously 5). `/broad-search` returns up
  to 10 results per sub-query by default (previously 5), and pages found by
  several sub-queries are no longer repeated. To keep the previous limits, set
  `max_queries` and `count` to 5. The command help and the README now state the
  new `--max-queries` default. The CLI sends neither value unless you pass it.
- The bundled skills are resynced from `octen-skills`: `octen-search` and
  `octen-web-search` follow Broad Search's current defaults.

## [0.17.1] — 2026-12-18

### Added

- **`--city`, `--region` and `--country`** on `search`, `premier-search`,
  `broad-search` and `image-search`: the approximate location of the user,
  sent as `user_location` (`type: "approximate"` plus the flags given), the
  same way `octen place` sends it. On `broad-search` it goes inside
  `search_options` and applies to every sub-query. `--country` takes an
  ISO 3166-1 alpha-2 code or a country name. Nothing is sent when none of the
  three is given. This is not the `--country` flag removed in 0.5.4, which
  sent a plain `country` field rather than `user_location`.

### Changed

- The bundled skills are resynced from `octen-skills`: `octen-search` and
  `octen-image-search` document `user_location`, and `octen-web-search` notes
  the octen-mcp version that adds it.

## [0.17.0] — 2026-12-15

### Added

- **`octen extract --html`** returns each page's raw HTML as fetched (sent as
  `include_html`). The terminal view shows its length, or `not returned` when a
  successful result has none; `--full` prints it, and `--json` keeps the
  complete, unmodified `html.content`.

### Changed

- `octen extract --full` also prints the HTML.
- The bundled skills are resynced from `octen-skills`: `octen-extract`
  documents `include_html`.

### Fixed

- `octen extract` no longer writes control characters from the response to the
  terminal: carriage returns become line breaks (a space in single-line fields
  such as titles and URLs) and other control characters are shown as escapes,
  as the search commands already do.
- A request that times out while the response body is still downloading now
  reports a timeout instead of an invalid JSON body; as before, it is not
  retried.
- The `octen chat` examples in the README and `--help` use a model that is
  currently served.

## [0.16.0] — 2026-12-07

Options are aligned with the [API reference](https://docs.octen.ai/api-reference):
an option that sends a request field the reference does not document is removed.
Passing a removed option now fails with `unknown option` and exit status 1,
before any request is sent.

### Breaking

- **`octen monitor runs --only-changes`** is replaced by two filters:
  `--only-changed` (only runs that detected changes or new results, sent as
  `only_changed`) and `--only-notified` (only runs that met the notify
  condition, sent as `only_notified`). Pass both for runs that match both.
  `--only-changes` used to send `only_changes`, which the API reference no
  longer lists; for the runs that triggered a notification, use
  `--only-notified`.
- **`octen place --max-reviews`** is removed, with no replacement: the API
  reference does not document `places.max_reviews`. The terminal view no longer
  prints review excerpts; a place still shows its rating and review count when
  the API returns them.
- **`octen search --topic`** and **`octen broad-search --topic`** are removed,
  with no replacement: the API reference does not document `topic` for these
  endpoints. For news, use `octen news`. `octen monitor create --topic` is
  unchanged.
- **`octen chat --search-topic`** is removed, with no replacement: the API
  reference does not document `topic` for the search tools.
- **`octen embed --truncation` / `--no-truncation`** are removed, with no
  replacement: the API reference does not document `truncation`.

### Changed

- Requires `@octen.ai/sdk` 0.6.0 or later.
- The bundled skills are resynced from `octen-skills`: `octen-place-search` no
  longer documents `places.max_reviews`, and `octen-monitor` lists the
  `only_changed` and `only_notified` run filters.

## [0.15.0] — 2026-12-02

### Added

- **`octen monitor`**, the Monitor API: `create`, `list`, `get`, `update`,
  `pause`, `resume`, `delete`, `trigger`, `runs`, `run` and `events`. A monitor
  watches a topic or up to 10 pages on a schedule and records an event when a
  change meets its condition. `delete` asks for confirmation in a terminal and
  refuses without `--yes` elsewhere. Writes are not retried once they may have
  been sent, and errors carry the API code with a hint for the common ones.
- Shell completion covers the `monitor` subcommands and their options.
- The bundled skills include `octen-monitor`.

### Changed

- **Requires Node.js 20 or later** (was 18) when installed from npm, because the
  monitor commands use `@octen.ai/sdk`. The Homebrew and standalone binaries
  are unaffected.

## [0.14.0] — 2026-11-25

### Added

- **`octen configure-mcp --devin`** adds Octen's hosted MCP server
  (`https://mcp.octen.ai/mcp`, key in the `x-api-key` header) to
  `~/.config/devin/mcp_config.json` (under `$XDG_CONFIG_HOME` when set, and
  `%APPDATA%\devin\mcp_config.json` on Windows), which Devin CLI and Devin Local in Devin Desktop both read; no
  local Node.js is needed and `--pin` does not apply. Without a key it writes
  `${env:OCTEN_API_KEY}`, which Devin reads from its environment. With
  `--scope project` it writes `.devin/mcp_config.local.json`, always with
  `${env:OCTEN_API_KEY}` rather than the key, since that file can be committed
  until Devin excludes it from git. Devin is detected from a `devin` binary on
  `PATH`, its `config.json` or its `~/.local/share/devin` data directory;
  `--all` includes it when detected.
- **`octen reset --mcp --devin`** removes that entry.

## [0.13.1] — 2026-11-23

### Added

- **`--result-type <standard|dynamic>`** on `octen search` and `octen broad-search`.
  `standard` returns results as the flags specify; `dynamic` returns only the
  relevant results, up to `-n`, and adjusts the highlight length per result.
  On `broad-search` the value applies to every sub-query. Any other value,
  including a different case or an empty string, is refused before any
  request, with exit status 2. When the flag is not passed the request body is
  unchanged, and `octen premier-search` sends the same requests as before.

## [0.13.0] — 2026-11-23

### Added

- **`octen premier-search`** — wraps `POST /search-premier`, Web Search Premier: the
  same search with deeper retrieval and more careful reranking. The endpoint
  takes the request `/search` takes and returns the same response, so the
  command has `octen search`'s flags (less `--topic`), output and JSON, plus
  `--result-type` (`standard`|`dynamic`). It takes longer than `search` and is
  billed at its own per-call rate, which a Search Plan does not cover.
  `--highlight-max-tokens` works without `--highlight`, and
  `--full-content-max-tokens` without `--full-content` is refused rather than
  dropped.
- **`octen design-search`** — wraps `POST /design-search`. Screenshots of real web
  pages, page sections, app screens and slides, each with its design values
  and, for page sections, the HTML; web results on the same query come back
  alongside. `-n`, `--no-design-facts`, `--no-snippet` and
  `--snippet-max-tokens` shape the design references; `--web-count` and the
  domain, language, time, highlight and full-content flags shape the web
  results, and only those. `--no-images` and `--no-web` switch a part off.
  `--group <id>` returns every image of one page or deck, in order, and needs
  no query.

  Refused before any request, with exit status 2: neither a query nor a
  group; a group with `--no-images`; both parts switched off, which the API
  answers with an empty success that still counts as a search; a flag for a
  part that is switched off; a web flag on a group lookup that has no query,
  which returns no web results for it to apply to; and
  `--full-content-max-tokens` without `--full-content`, which returns no
  content.

  The terminal view prints each design's values on a line per kind, the head
  of its code, and — for a section or a slide — the command that fetches the
  whole page or deck. A group lookup that shows part of a group says so, and
  an unknown group id reads as "No images in group …" rather than "No
  results". Text from the response is shown with its control characters
  escaped, so a page's HTML cannot drive the terminal.

  0.11.0 removed `image-search --topic design`. Design search has an endpoint
  of its own now, and this is the command for it; `image-search` is unchanged
  and still takes no `--topic` and no `--html-snippet`.
- **`octen-design-search` is bundled.** `configure-skills --offline` installs
  it with the rest, and the bundled `octen-search` and `octen-web-search`
  carry the Search Premier section and the routing for both new MCP tools.

### Fixed

- **Web results print safely and survive a malformed entry.** The list that
  `search`, `broad-search`, `place`, `premier-search` and `design-search` print their web
  results through now shows a control character instead of sending it to the
  terminal — an escape sequence in a page title could clear the screen or
  rewrite a line already printed — and skips an entry that is not an object
  instead of failing the whole command. It also prints the full content when a
  result's highlight is empty, which it used to print nothing for. `--json`
  output is unchanged.
- **Error messages are escaped the same way.** The message of a failed
  request is the server's own text; every command now prints it to stderr
  with control characters shown rather than sent.

## [0.12.0] — 2026-11-03

### Added

- **`octen business`** — wraps `POST /business-search`. Returns the companies
  and people behind a query as structured cards (profile, financial and stock
  metrics, key people and career history, recent announcements) alongside the
  ranked sources. `--entities-count`, `--max-activities` and
  `--max-entity-news` tune the cards; `--no-entities` turns them off.
- **`octen place`** — wraps `POST /place-search`. Real-world places with
  address, coordinates, phone, hours, status, rating and distance. Takes a
  coordinate pair with an optional `--radius`, or `--city`/`--region`/
  `--country` when only the area is known. `--max-reviews` (0-5) returns
  review excerpts, off by default. `--web` adds pages about the places.
  Half a coordinate pair, or a radius with no point, is refused before the
  call rather than spent on a round trip the API answers with a 400.
- **`octen pulse`** — wraps `POST /pulse-search`. The URL a query most likely
  means, in about 10ms. `--mode lite` (the default) returns titles and URLs;
  `standard` adds highlights and content. The API returns lite URLs **without
  a scheme**, so the CLI puts `https://` back — handing on `docs.astral.sh/uv`
  gives a URL nothing can open.

### Changed

- **`octen news` posts to `/news-search` instead of `/search` with
  `topic: "news"`.** It now returns `subjects` — the coverage grouped into
  storylines with summaries — alongside the ranked articles, which the old
  path could not return at all. `--subjects-count`, `--max-sub-news` and
  `--no-subjects` control them.

  Its flag set narrows to match the endpoint: no `--include-text`/
  `--exclude-text`, `--format`, `--safesearch` or `--images`. The API accepts
  those and ignores them, so offering them would return results that silently
  do not reflect the flags given.

  The help text also states that `--include-domains`/`--exclude-domains`
  narrow the ranked articles only and never the storylines.

### Fixed

- **The new renderers no longer drop content the caller paid for.** Found in
  review, confirmed against the live API: storyline articles carried a
  `summary` and a 1,665-character `highlight` that printed as a bare title and
  URL; business entities dropped `activities` entirely, which made
  `--max-activities` do nothing visible, along with a person's
  `current_position` and `career` and the `highlight` on entity news; place
  cards dropped the coordinates and the amenity attributes, where a `false`
  would otherwise read the same as an unknown.

## [0.11.0] — 2026-10-29

### Changed

- **Vendored skills resynced from `octen-skills`.** Adds `octen-place-search`,
  and brings `octen-search` up to date with its news, business and pulse
  sections — including the note that `include_domains`/`exclude_domains` filter
  `data.results` only and never reach `data.subjects`, so a source-restricted
  question answered from the storylines cites outlets the caller excluded.
- `image-search` is no longer described as Beta. The API opened it to every
  account; `video-search` is still invite-only and says so.

### Removed

- **`octen image-search --topic`.** The API still accepts the parameter, but the
  design corpus behind `design` was withdrawn, so `--topic design` returned an
  empty result set with nothing to explain it — a silent failure is worse than a
  loud one. `general` was the only value left and is the default, which left the
  flag with nothing to select.
- **`octen image-search --html-snippet` and `--html-snippet-max-tokens`.** The
  API answers 400 for `html_snippet`.
- **The `octen-design` skill**, withdrawn upstream along with the corpus it
  documented. `octen configure-skills` no longer installs it; a copy already on
  disk is left alone.

## [0.10.0] — 2026-09-29

### Added

- **`octen extract --mode <standard|advanced|auto>`.** Chooses the extraction mode.
  `standard` (the server default when omitted — the CLI never injects one) is fast and
  cheap; `advanced` renders in a real browser for hard sites at 2.5x the price; `auto`
  picks per URL for mixed batches. Validated client-side.
- **`octen extract --links [scope]` and `--max-links <n>`.** Request each page's links
  (`include_links`). A bare `--links` sends `{}` so the server applies its defaults;
  `--links prefer_external` sets the scope; `--max-links` (1–1000, validated client-side
  because the server rejects rather than clamps) caps the count and implies `--links`.
  Because the scope is optional, `--links https://a.com` would take the URL as its
  scope; the CLI now rejects that with an error telling you to put `--links` after the
  URLs or write `--links=<scope>`.
- Pretty `extract` output now shows each successful result's `resolved_mode`, its links
  and its images/videos/audio (capped at 10 each unless `--full`), and a footer from the
  top-level `meta`: successful/total counts, billed standard/advanced counts from
  `meta.usage.successful_by_mode`, and `meta.warning`. A successful result whose
  `page_structure.primary` is "No Main Content" and that did not use advanced, or a
  failed result, gets a dim `hint: retry with --mode advanced` — unless advanced was
  already requested.

### Changed

- **`octen extract` no longer gives up at the 30s client default.** The per-attempt
  request timeout is now derived from the per-URL budget, `min(180s, (--fetch-timeout ??
  30) + 90s)` — at most 150s, since `--fetch-timeout` ≤ 60 — mirroring octen-mcp. A high
  `--fetch-timeout`, a 20-URL batch, or advanced/auto mode can legitimately outlast 30s.
  Other commands are unchanged.

## [0.9.0] — 2026-09-11

> **Release precondition met (2026-09-10).** This release carried a hard ordering
> constraint: `octen login` authorizes as the pre-registered public client `octen-cli`, and
> the server creates that client row itself the first time a login reaches for it — so the
> server code had to be running in production first. Until it was, every `octen login` died
> at the authorize step with `invalid_client`, with no client-side fallback.
>
> The order was followed: server released to production → a real `octen login` verified
> against production, including the on-demand creation of that client row → only then this
> release.

### Added

- **`octen login`.** Logs in via a one-time browser-based OAuth flow (loopback callback,
  PKCE) and stores the resulting long-lived API key at `~/.octen/credentials.json`
  (`0600`). `--api-key <key>` stores a pasted key directly with zero network requests;
  `--port <n>` pins the loopback port for `ssh -L` forwarding; `--no-browser` prints the
  authorize URL instead of opening one. The confirmation line names the account the way
  the consent screen did — `Logged in as Octen family.` — falling back to the raw account
  id when the server does not supply a name, which is also what happens against any server
  older than that field.
- **`octen logout`.** Revokes this device's authorization and removes the local
  credential. `--local` skips the network call and only removes the file. Revoking the
  authorization does not deactivate the underlying API key — see the README's Auth
  section for the exact semantics.
- **`octen whoami`.** Shows the locally stored credential — account, credential source,
  and the `grantId` used to find and revoke this device in the dashboard's authorization
  list. Reads only the local credentials file; makes no network requests. Supports
  `--json`. Exits non-zero when not logged in.
- **`octen reset --credentials`.** Clears the locally stored login credential.
  Deliberately not folded into `--all`, whose existing meaning is "both surfaces (MCP +
  skills) across all clients." Like `octen logout --local`, it prints the `grantId` of a
  `source: login` credential before destroying it — otherwise the authorization stays
  listed in the dashboard with nothing left on the machine able to name it. `octen login
  --api-key` prints the same warning when it overwrites a browser login.
- **`OCTEN_AUTH_ISSUER` and `OCTEN_AUTH_RESOURCE`** are now documented (README Auth
  section and `octen login --help`). They override the OAuth authorization server and
  the token audience for local development against a self-hosted AS; both default to
  production, must have no trailing slash, and changing either makes an existing stored
  credential inapplicable — the CLI now says exactly that and names the variable, instead
  of reusing the generic "No API key. Run `octen login`" message for a case where
  logging in again would not have helped.
- `octen configure-skills --set-key` now resolves the key through the same
  `--api-key` > `OCTEN_API_KEY` > `octen login` credential priority as every other
  command, instead of reading `OCTEN_API_KEY` directly — a login credential now feeds
  straight into AI-client configs.

## [0.8.0] — 2026-09-08

### Fixed

- **The stored issuer is no longer trusted with the API key.** `octen login`'s
  cleanup step and `octen logout` sent the credential's account-wide API key to
  whatever host the credentials file named, without checking it against the
  issuer this run is for — while credential *resolution* refused to use that
  same credential for exactly the reason that it belongs to another
  environment. Neither `OCTEN_AUTH_ISSUER` nor the stored issuer was checked for
  a scheme either, so `http://` put the access token and the API key on the wire
  in cleartext with no warning. Both now require https, with a `127.0.0.1`
  loopback literal as the only exception (local development); `localhost` is not
  exempt, since the hosts file can redirect it. `octen login` now leaves a
  credential from another issuer or audience alone and prints its grant id
  rather than silently mailing its key away.

- **`octen logout` no longer claims an authorization is gone when it may not
  be.** The server answers 400 to three different situations and the response
  carries nothing to tell them apart — including one where the grant is still
  active and only this key can no longer act on it, which is what happens after
  you are removed from the organization that owns the key. Those users were told
  "nothing left to revoke". The message now states both possibilities and points
  at the grant id in the dashboard.

- **A key from `~/.octen/credentials.json` no longer reaches another process's
  argv or a world-readable file.** `octen configure-mcp` passed it to
  `claude mcp add` as a command-line argument, visible in `ps` for the child's
  lifetime, and both `configure-mcp` and `configure-skills --set-key` wrote it
  into client configs with the default 0644. Config files carrying a key are now
  written 0600 (existing files are chmod'ed, since a merge does not recreate
  them), and a literal key is written directly to the config instead of being
  handed to a subprocess.

- **`octen whoami` no longer contradicts what other commands do.** With a
  corrupt credentials file and `OCTEN_API_KEY` set, every other command worked
  while `whoami` exited 2 — and in `--json` mode printed no JSON at all. Its
  exit code also tracked "does a credentials file exist" rather than "is a key
  in effect", so it exited 0 while reporting that nothing was in effect, and 2
  while an environment key was working fine. It now tolerates an unreadable file
  whenever a flag or environment key already decides the answer, and exits
  non-zero exactly when no key is in effect.

- **`configure-mcp` and `configure-skills` name the real problem.** A usable
  stored credential plus an `OCTEN_AUTH_ISSUER` override produced "no API key
  found", a `${OCTEN_API_KEY}` placeholder config and exit 0 — and, from
  `configure-skills`, advice to run `octen login`, which cannot fix an
  `OCTEN_AUTH_*` override. Only a total absence of credentials is treated as a
  missing key now; expiry and issuer/resource mismatch report themselves.

- **Numeric flags are parsed strictly.** `parseInt`/`parseFloat` accepted a
  numeric prefix and threw the rest away, so `--count 1.5` was sent as `1`,
  `--count 2junk` as `2` and `--count 1e2` as `1`. A value that is not exactly
  an integer (or, for float flags, a complete decimal) now names its flag and
  exits 2 before any request. Hex, trailing garbage, empty strings and
  non-finite values are all rejected; range checks still live in the request
  builders.

- **Empty comma lists are rejected.** `--include-domains ""` produced `[""]`,
  a filter matching nothing that the caller never asked for, and
  `configure-skills --only " , "` installed zero skills while reporting
  success. Items are trimmed, empties dropped, and a list with nothing left
  fails. Applies to every comma list on `search`, `news`, `broad-search`,
  `image-search`, `chat` and `configure-skills` (`--stop` is unchanged: an
  empty stop token is a separate question).

- **Blank queries are rejected.** `search "   "` and `broad-search "   "` were
  sent as-is. They now fail locally; a valid query is still sent verbatim,
  untrimmed.

- **`configure-mcp --codex --scope project` writes the project file.** The
  Codex registry entry ignored the scope and always wrote
  `$HOME/.codex/config.toml`, so a project-scoped request silently edited the
  global config. It now writes `<project>/.codex/config.toml`, which Codex
  reads for a trusted repository, and `configure-mcp` status and
  `reset --scope project` read the same file.

- **An unknown `--scope` is an error.** `--scope global` was coerced to `user`
  by `configure-mcp`, `configure-skills` and `reset` — writing to, or deleting
  from, a file the caller did not name.

- **Nested error objects are readable.** A non-2xx body of
  `{"error":{"message":"..."}}` reached the terminal as `[object Object]`, and
  `message`/`detail` were never consulted. Extraction is now `msg` →
  `message` → `detail` → a recursive `error` → the HTTP status, shared by the
  request and stream paths.

- **A 2xx response must actually carry a payload.** `null`, `[]`, `{}` and a
  non-object body were all returned as success. They now raise, as does an
  Octen envelope whose numeric `code` is non-zero — those exited 0 before, so
  an automated caller could not tell a failure from a result. A string or
  absent `code` is left to the endpoint's own shape, so OpenAI-compatible chat
  responses are unaffected.

- **`Retry-After` is honoured.** A 429 or 5xx asking for a specific delay
  (delta-seconds or HTTP-date) was ignored in favour of the exponential
  backoff. Invalid or negative values still fall back to the backoff, and any
  wait is capped at 30s so a server asking for an hour cannot hang a command
  for an hour.

- **SSE events are framed correctly.** The parser split on `\n\n`, which never
  matches a CRLF-framed stream, so those events surfaced only at EOF. It also
  parsed each `data:` line separately — dropping a JSON object split across
  data lines — and required a space after `data:`.

- **A truncated or malformed stream fails.** A stream that ended without
  `[DONE]`, a typed `finish` event or an OpenAI-style `finish_reason` was
  treated as a complete answer, and a malformed event was skipped silently.
  Both now exit 1. Partial output already written to stdout is kept, so
  callers must check the exit status.

- **A typed in-stream `error` event fails.** `octen chat` printed the partial
  answer and exited 0. It now reports the server's message and exits 1.

- **The stream timeout covers the body.** The deadline was cleared as soon as
  the response headers arrived, so a server that sent headers and then stopped
  left the CLI waiting forever. The timeout now applies to each chunk: a
  stalled stream raises `OctenTimeoutError`, while a long answer that keeps
  streaming is not cut off. This matches the per-read deadline the Python SDK
  gets from httpx.

- **Streams release their connection.** The SSE reader was never released or
  cancelled, so stopping early leaked it.

## [0.7.0] — 2026-08-31

Aligns parameter validation with the API reference. Every bound below was read
off a live `400`, not the docs — in several cases the two disagreed.

### Removed

- **`--videos` from `search` and `broad-search`.** `include_videos` is not in
  the search API reference. It stays on `octen extract --videos`, which
  documents it.

- **`--time-range` / `--start-time` / `--end-time` from `image-search`.** The
  endpoint has no time filters, and it does not reject the fields:
  `time_range="zzz_garbage"` comes back `200` with unfiltered results, where
  `search` and `video-search` both return `400`. Narrowing an image search to
  the past week returned everything and reported success — and the local
  enum/date validation made it look real. These flags are unchanged on
  `search`, `news`, `broad-search` and `video-search`.

### Changed

- **`image-search` takes exactly one input.** A query plus `--image` built a
  two-entry `inputs` array that the API always answered with
  `400 Inputs exceeds 1 entries`, so the combination could never succeed — it
  was in the README as an example. It now fails locally with a message that
  says why.

- **Token bounds enforced.** `--highlight-max-tokens` checked only its lower
  bound; `--full-content-max-tokens` and `--html-snippet-max-tokens` were not
  checked at all, though the API rejects out-of-range values on all three.
  Now 100–20000, 100–100000 and 100–100000 respectively.

- **`octen-search` skill: domain filter limits corrected** to 1200 entries of
  up to 60 characters for `include_domains` / `exclude_domains` (documented as
  1000 / 150 entries of 30 characters). Agents reading the skill were told to
  split lists the API would have served as-is. `include_text` /
  `exclude_text` (5 × 30) were already right.

## [0.6.0] — 2026-07-30

### Fixed
- `completion <shell> --install` now survives a later `compinit`. The previous
  zsh/bash install appended `eval "$(octen completion <shell>)"` to the rc file,
  registering a bash-style completion that a subsequent `compinit` — e.g. one
  added below it by another tool's installer — would silently drop. Tab
  completion then broke depending on install order.

### Changed
- `completion zsh --install` now writes a native `#compdef` `_octen` function to
  `~/.octen/completions/` and adds that directory to `fpath` (plus a `compinit`
  call) via an idempotent, marked block in `~/.zshrc`. fpath completions are
  re-discovered on every `compinit`, so ordering no longer matters. A legacy
  `eval` line from an earlier install is migrated automatically.
- `completion bash --install` now writes a native completion file to the
  bash-completion user dir (`~/.local/share/bash-completion/completions/octen`),
  lazy-loaded on demand regardless of rc ordering.
- Printed scripts (`octen completion zsh|bash` without `--install`) are unchanged
  and remain available as an `eval` fallback.

## [0.5.5] — 2026-07-27

### Added
- `--language` (search/news/broad-search) and `--search-language` (chat) flags for ISO 639-1 language filtering.

## [0.5.4] — 2026-07-24

### Removed
- `--country` and `--search-country` flags removed from search, news, broad-search, and chat.

## [0.5.3] — 2026-07-20

### Changed
- `country` parameter description aligned with the official wording: "Follow ISO 3166, the International Standard for country codes and codes for their subdivisions".

## [0.5.2] — 2026-07-16

### Added
- **`--country <code>`** flag on `search`, `news`, and `broad-search` for
  region-specific results. Takes an ISO 3166-1 alpha-2 country code (e.g. `US`,
  `JP`) or `auto` (the server default when the flag is omitted). Sent as a
  top-level field on `/search` and inside `search_options` on `/broad-search`.
  See https://en.wikipedia.org/wiki/ISO_3166-1_alpha-2
- **`--broad-search`** flag on `chat`, enabling the new built-in
  `octen_broad_search` server tool (a peer of `octen_search` that fans the
  model's search out into several sub-queries), plus
  **`--search-max-queries <n>`** for its `max_queries` (1–30, default 5).
  `--search` and `--broad-search` may be combined; the shared `--search-*`
  options apply to whichever tool(s) are enabled.
- New `chat` web-search options aligning the search tools with the full
  WebSearchOptions contract: **`--search-topic`** (general|news),
  **`--search-time-range`** (day|week|month|year or d|w|m|y),
  **`--search-country`** (ISO 3166-1 alpha-2 or `auto`),
  **`--search-include-images`**, and the previously-unexposed
  **`--search-include-text`**/**`--search-exclude-text`** (max 5 each).

## [0.5.1] — 2026-07-06

Aligns the `extract` command with the current Extract API reference
(https://docs.octen.ai/api-reference/extract).

### Removed
- **`--favicon`** flag. The page favicon is now returned by default when
  available, so the flag is no longer needed (or accepted by the API).

### Added
- `cover_image` is surfaced in extract results (pretty + JSON) when `--images`
  is set and the page has a cover image.
