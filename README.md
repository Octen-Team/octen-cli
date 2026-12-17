# @octen.ai/cli

Command-line tool for Octen — web search, extract, chat, embeddings, and one-command MCP/Skills setup for Claude Code, Cursor, and more.

## Install

**With Node.js (npm):**

```sh
npm i -g @octen.ai/cli
```

Or run without installing: `npx @octen.ai/cli <command>`. Requires Node.js 20+.
Uninstall: `npm uninstall -g @octen.ai/cli`.

### Without Node.js — Homebrew (macOS/Linux)

Install (one command — it taps automatically):

```sh
brew install Octen-Team/tap/octen
```

Uninstall:

```sh
brew uninstall octen
brew untap Octen-Team/tap   # optional — also removes the tap
```

### Without Node.js — raw binary

Download the binary for your platform from the
[latest release](https://github.com/Octen-Team/octen-cli/releases/latest)
(`octen-darwin-arm64`, `octen-darwin-x64`, `octen-linux-x64`, `octen-linux-arm64`),
`chmod +x` it, and put it on your `PATH`.

Then enable tab-completion (one-time; `bash` / `zsh` / `fish`):

```sh
octen completion zsh --install     # writes to ~/.zshrc — then: source ~/.zshrc
```

## Auth

Octen CLI resolves the API key to use in this order — each step stopping resolution before
the next, so an explicit value always wins over a stored one:

1. `--api-key <key>` on the command itself
2. `OCTEN_API_KEY` in the environment
3. `~/.octen/credentials.json`, written by `octen login`

Get a key at https://octen.ai. Either export it directly:

```sh
export OCTEN_API_KEY=your_key_here
```

or log in once and let the CLI manage it:

```sh
octen login
```

`octen login` opens your browser, completes an OAuth consent flow, and stores the resulting
API key at `~/.octen/credentials.json` (written with `0600` permissions). That key does not
expire, so `octen configure-mcp` and `octen configure-skills --set-key` can write it into
AI-client configs once and forget about it.

You can also pass `--api-key <key>` or `--base-url <url>` on any command; to point at a
self-hosted or staging endpoint, set `OCTEN_API_URL` or pass `--base-url <url>`.

Run `octen whoami` to see which of the three sources is actually in effect — it names the
winner explicitly, so a stored credential that is being shadowed or ignored says so rather
than looking live.

### Auth environment variables

| Variable | Default | What it does |
| --- | --- | --- |
| `OCTEN_API_KEY` | — | The API key to use. Takes precedence over `~/.octen/credentials.json`, so a stored login is ignored while it is set. |
| `OCTEN_API_URL` | `https://api.octen.ai` | The Octen API base URL. |
| `OCTEN_AUTH_ISSUER` | `https://auth.octen.ai` | The OAuth authorization server `octen login` talks to. Only for local development against a self-hosted AS. |
| `OCTEN_AUTH_RESOURCE` | `https://cli.octen.ai` | The audience `octen login` requests the access token for. Despite the shape it is an identifier, not a site — nothing ever connects to it. Only for local development. |

`OCTEN_AUTH_ISSUER` and `OCTEN_AUTH_RESOURCE` **must not have a trailing slash** — a
trailing one is rejected with a named error rather than silently trimmed, because trimming
is what once turned a JWKS URL into `//api/oauth/jwks` and made a byte-for-byte issuer
comparison fail.

Changing either of them makes an existing stored credential **inapplicable**: the credential
records the issuer and resource it was minted for, and one minted for a different pair
belongs to another environment. The CLI never uses it and never deletes it — it says so and
names the variable. Unset the variable to go back to the stored credential, or run `octen
login` again to get one for the new environment. `octen whoami` shows both the stored
`Issuer`/`Resource` and which credential is in effect.

### What the resource is, and why there are two

One authorization server issues access tokens for two different audiences, and they are
deliberately not interchangeable:

| Audience | Scope | What a token for it can do |
| --- | --- | --- |
| `https://mcp.octen.ai/mcp` | `mcp:tools` | Call MCP tools |
| `https://cli.octen.ai` | `octen:api_key` | Exchange for your account's API key |

Only the second can be traded for the API key. If both shared one audience, a token minted
for the MCP server — the one an AI client holds — could be replayed against the CLI's
exchange endpoint and walk away with that key. The `resource` is what keeps them apart: the
server checks that a token's granted audience is exactly this value before handing anything
over, and answers `403` otherwise.

That check is a byte-for-byte comparison, with no normalization anywhere along the chain,
which is why the trailing-slash rule above is a rejection rather than a quiet trim.
Normalizing in one place and not another produces a 401 on every request while each side
looks correct in isolation.

You do not need to set `OCTEN_AUTH_RESOURCE` to use Octen. It exists so a locally running
authorization server can use a different audience string.

**Add `.octen/` to your global gitignore.** A credentials file living in a dotfile directory
is more likely to be committed by accident than an environment variable ever was:

```sh
git config --global core.excludesfile ~/.gitignore_global
echo ".octen/" >> ~/.gitignore_global
```

**No browser on this machine (CI, containers)?** Paste a key directly — this branch makes
zero network requests:

```sh
octen login --api-key "$OCTEN_API_KEY"
```

**Over SSH**, forward the loopback callback port and pin it on both ends:

```sh
# on the remote machine
octen login --port 8765
# from your local machine, before approving the consent screen in your browser
ssh -L 8765:localhost:8765 remote-host
```

### `octen logout`'s exact semantics

`octen logout` deletes `~/.octen/credentials.json` and revokes *this device's authorization*
(the OAuth grant behind it). Revoking the authorization only prevents it from being used to
silently mint a new credential later — it does **not** deactivate the underlying API key.
That key is your own account-wide, long-lived key, and the same key is very likely also
sitting on other machines, in your production code, and in the AI-client configs `octen
configure-mcp` wrote. All of those keep working after `octen logout` — that's by design,
since they're your own legitimate uses of your own key. If you believe the key itself was
exposed, deactivate or rotate it from the key management page at https://octen.ai — that
action, unlike `logout`, affects every place holding the key.

`octen logout --local` skips the network call entirely and only removes the local file,
without attempting to revoke the authorization.

### One key, used by both the CLI and MCP

The audience split above applies to OAuth *access tokens*. The API key you end up with is
not audience-bound at all — it is your own account-wide key, and using it in more than one
place is the normal case, not a workaround. `octen configure-mcp` does exactly that: it
resolves your key through the same `--api-key` > `OCTEN_API_KEY` > stored-login order as
every other command and writes it into the MCP client config.

Three consequences of sharing one key:

- **`octen logout` does not stop MCP.** It revokes this device's authorization, not the key.
  The key is still sitting in the MCP config and keeps working. To stop it everywhere,
  deactivate or rotate the key from the key management page at https://octen.ai.
- **Usage and billing are pooled.** One key, one account — CLI calls and MCP calls land in
  the same bucket.
- **The blast radius is shared.** Rotating or losing the key affects both at once.

To keep the two independent, pick a separate key for the CLI in the consent screen's **API
Key** dropdown instead of accepting the default, and leave MCP on another one.

This applies to the local stdio MCP server (`npx octen-mcp`, what `octen configure-mcp`
configures). A **remote OAuth connector** holds no API key at all — it carries an
MCP-audience token that the server resolves internally — so it is already independent of
whatever the CLI stores.

### Dashboard "revoke" and an already-logged-in CLI

The dashboard's per-authorization "revoke" button has **no effect on a device that already
holds a credential**: it only stops that device from obtaining a *new* one without going
through the consent screen again — the API key it already has keeps working exactly as
before. The authorization still shows up in the dashboard's list either way; run `octen
whoami` on the device in question to get its `grantId` so you can identify which entry in
that list corresponds to it. To actually stop a key from working anywhere, deactivate or
rotate it from the key management page, not the authorization list.

### Switching from a browser login to a pasted key

`octen login --api-key <KEY>` overwrites any existing `source: login` credential on disk
without revoking its grant — that branch makes no network request at all, deliberately, so
that it still works on a machine with no browser and no reachable auth server (see above).
So if you switch a machine from a browser login to a pasted key, the old
authorization is left behind: it stays listed as active in the dashboard's authorization
list, and once its `grantId` is gone from this machine's disk, nothing here can revoke it —
only the dashboard can. The command prints that `grantId` on stderr before overwriting the
file, so you can still find the entry; revoke it there directly if you want to clean it up,
or run `octen logout` first to revoke it properly.

## Commands

### `octen login`

Log in via your browser and store the resulting long-lived API key at
`~/.octen/credentials.json`.

```sh
octen login

# print the authorize URL instead of opening a browser
octen login --no-browser

# pin the loopback callback port, e.g. for the ssh -L forwarding above
octen login --port 8765

# no browser available: store a key directly, with zero network requests
octen login --api-key "$OCTEN_API_KEY"
```

The consent screen asks for two things, and shows one you should check:

- **Account** — whose key this is: your personal account, or an organization you belong to.
  This decides whose usage and billing the key draws on.
- **API Key** — which of that account's keys to hand over. Pick a separate one here if you
  want the CLI's key independent of the one MCP uses (see
  [One key, used by both the CLI and MCP](#one-key-used-by-both-the-cli-and-mcp)).
- **"Authorization result will be sent to 127.0.0.1:PORT"** — the loopback listener this
  `octen login` just opened. If you did not just run it, press **Deny**.

On success the terminal names the account you approved as — `Logged in as Octen family.` —
falling back to the raw account id when the server does not supply a name.

If a `source: login` credential already exists, `octen login` best-effort revokes its grant
before starting the new login, so repeated logins don't accumulate orphaned authorizations
in the dashboard. A failure to revoke never blocks the new login.

Options: `--port <n>`, `--no-browser`.

---

### `octen logout`

Revoke this device's authorization and remove the locally stored credential. See
[Auth](#auth) above for the exact semantics — this does **not** deactivate the API key
itself.

```sh
octen logout

# skip the network call; only remove the local file
octen logout --local
```

A credential created with `octen login --api-key` has no authorization to revoke, so this
just removes the file, with zero network requests, and the output never mentions revocation
for that case.

Options: `--local`.

---

### `octen whoami`

Show the locally stored credential: account, credential source, and the `grantId` you can
use to find and revoke this device in the dashboard's authorization list. This reads only
`~/.octen/credentials.json` — it makes **zero network requests** and does not verify that
the key still works (run `octen search` for that; there's deliberately no `--verify` flag).

```sh
octen whoami
octen whoami --json
```

Exits non-zero when not logged in.

---

### `octen search`

Search the live web.

```sh
octen search "latest LLM benchmarks" -n 10 --highlight --time-range week
octen search "EU AI Act obligations for general-purpose models" -n 5 --result-type dynamic --highlight
```

Options: `-n` (result count 1–100), `--result-type` (standard|dynamic), `--highlight` (+`--highlight-max-tokens`, 100–20000), `--time-range` (day|week|month|year or d|w|m|y), `--start-time`/`--end-time` (YYYY-MM-DD or ISO datetime), `--include-domains`, `--exclude-domains`, `--language` (comma-separated ISO 639-1 codes, e.g. `en,ja` — one of `ar de en es fr hi id it ja ko nl pl pt ru th tr vi zh`), `--full-content` (+`--full-content-max-tokens`, 100–100000), `--images`, `--format` (text|markdown), `--safesearch`, `--city`, `--region`, `--country`.

`--result-type standard` (the default) returns results as the flags specify, and with `--highlight` the `--highlight-max-tokens` cap applies as given. With `dynamic`, only the relevant results come back, so `-n` is a maximum (fewer, possibly none, can come back), and Octen may adjust the highlight length per result. In the JSON output of `octen search`, `meta.result_type` echoes the value used.

`--city`, `--region` (state, province or region) and `--country` (an ISO 3166-1 alpha-2 code or a country name) send the approximate location of the user as `user_location`, the same way `octen place` does. It is sent only when one of them is given.

---

### `octen news`

Recent news from the dedicated `/news-search` endpoint. Returns ranked articles **and** `subjects` — the coverage grouped into storylines, each with a summary and the span it covers, so "what happened with X" is answerable without reading every article.

```sh
octen news "OpenAI announcement" --highlight --time-range day
octen news "EU AI Act" --subjects-count 3
octen news "chip export rules" --no-subjects
```

Options: `-n` (1–100), `--include-domains`, `--exclude-domains`, `--language`, `--time-basis`, `--time-range`, `--start-time`, `--end-time`, `--highlight` (+`--highlight-max-tokens`), `--full-content` (+`--full-content-max-tokens`), `--subjects-count` (1–5), `--max-sub-news` (1–20), `--no-subjects`.

**`--include-domains` / `--exclude-domains` narrow the ranked articles only — never the storylines.** The storylines are built from the open web either way, so a question that restricts its sources has to be answered from the articles.

Not the same flag set as `search`: this endpoint has no `--include-text`/`--exclude-text`, `--format`, `--safesearch` or `--images`. It accepts them and ignores them, so they are not offered here.

---

### `octen business`

A company, or a person in a business context, as **structured cards** — profile, financial and stock metrics, key people and their career history, recent announcements — alongside the ranked sources.

```sh
octen business "NVIDIA" --highlight
octen business "AMD and Intel" --entities-count 2
octen business "Anthropic funding" --no-entities
```

Options: the same retrieval flags as `news`, plus `--entities-count` (1–20), `--max-activities` (1–20), `--max-entity-news` (1–20), `--no-entities`.

Domain, time and language filters narrow the ranked sources only, never the cards.

---

### `octen place`

Real-world places as structured cards: name, category, address, coordinates, phone, website, opening hours, status, rating and review count.

```sh
octen place "coffee shop" --latitude 35.6812 --longitude 139.7671
octen place "ramen in Shinjuku"
octen place "museums" --city Lisbon
octen place "coffee shop" --latitude 35.6812 --longitude 139.7671 --radius 500
```

Pass `--latitude` and `--longitude` to search around a point — each card then carries its `distance` — and `--radius` (metres, 1–50000) to cap how far. When only the city is known, use `--city` / `--region` / `--country`. A query that names its own area needs neither.

Options: `-n` (places, 1–20), `--web` (+`--web-count`) to also return pages about these places.

The places arrive in `data.places`; `data.results` is where the optional web pages go.

---

### `octen pulse`

The URL a query most likely means, in about 10ms. One inference predicts destinations instead of searching and ranking them — for official docs, help centres and sites you could almost name.

```sh
octen pulse "uv documentation"
octen pulse "github docs" --mode standard --highlight
```

Options: `--mode` (`lite`/`standard`), `-n` (1–10), `--safesearch`, `--images`, `--highlight` (+`--highlight-max-tokens`), `--full-content` (+`--full-content-max-tokens`).

`lite` (the default) returns titles and URLs only and ignores the content options; `standard` turns them on at roughly twice the latency. The API returns lite URLs **without a scheme**; the CLI puts `https://` back, so what you get is a URL you can actually open.

No domain, text, time or language filters — pulse runs no retrieval to filter. For those, use `search` or `news`.

---

### `octen broad-search`

Broad multi-angle web search (alias: `octen broad`). Decomposes the query into sub-queries searched concurrently, returning results grouped by sub-query for comprehensive coverage.

Use it for comparisons across many sources (pricing, products, vendors), surveys/research, and multi-angle questions — cases where a single `octen search` only reaches a few subtopics. Pass the query as-is (sub-queries are generated for you); raise `--max-queries` for broader coverage, or use `octen search` for a single focused query.

```sh
octen broad-search "compare cloud GPU pricing across providers" --max-queries 5 -n 10
octen broad-search "compare cloud GPU pricing across providers" --max-queries 5 -n 5 --result-type dynamic --highlight
```

Options: `--max-queries` (decompose into up to N sub-queries, 1–30, default 5), plus all `octen search` flags (`-n/--count` per sub-query, `--result-type` (standard|dynamic, applied to every sub-query; the response does not echo it), `--highlight`, `--full-content`, `--time-range`, `--start-time`/`--end-time`, `--include-domains`/`--exclude-domains`, `--include-text`/`--exclude-text`, `--language`, `--images`, `--format`, `--safesearch`, and `--city`/`--region`/`--country`, sent inside `search_options` and applied to every sub-query).

---

### `octen premier-search`

Web Search Premier: the same search with deeper retrieval and more careful reranking behind it — for the exact page that holds an answer, a niche document, or a query `octen search` answered thinly.

```sh
octen premier-search "kafka default topic retention period" -n 5
octen premier-search "EU AI Act obligations for general-purpose models" --result-type dynamic --time-range year
```

It posts to its own endpoint, `/search-premier`, which takes the request `/search` takes and returns the same response. So the flags, the output and the JSON are `octen search`'s.

**Use `octen search` by default.** Premier takes longer, and it is billed at its own per-call rate, which a Search Plan's unlimited searches do not cover.

Options: every `octen search` flag. That includes `--result-type` (`standard`|`dynamic`), which works as it does on `octen search`; the two commands differ in endpoint, retrieval depth and billing, not in flags.

A token cap given without its switch is not dropped here: `--highlight-max-tokens` alone caps the highlights, and `--full-content-max-tokens` without `--full-content` exits 2, since it would return no content.

---

### `octen extract`

Extract content from one or more URLs (1–20).

```sh
octen extract https://example.com --query "pricing" --max-age 3600 --images
octen extract https://www.reddit.com/r/programming --mode advanced --fetch-timeout 60
octen extract https://docs.octen.ai --links prefer_internal --max-links 50
octen extract https://example.com --html --json | jq -j '.data.results[0].html.content // empty' > page.html
```

Options: `--query` (relevance hint), `--max-age <sec>` (cache age, 300–31536000), `--images` (also returns `cover_image` when present), `--videos`, `--audio`, `--format` (markdown|text), `--fetch-timeout <sec>` (per-URL, 1–60), `--mode <m>` (standard|advanced|auto), `--links [scope]` (prefer_internal|prefer_external), `--max-links <n>` (1–1000), `--html` (also returns each page's raw HTML), `--full` (print full page content, links, media and HTML). The page favicon is returned by default when available.

**Choosing `--mode`.** When omitted the server uses `standard`; the CLI never sends a mode you did not ask for.

- `standard` (default): fastest and cheapest ($1 / 1K successful URLs). Right for well-structured pages without anti-bot protection: news, blogs, docs, product pages, static sites. On login-walled, JS-heavy or anti-bot sites it may return empty content or only a page skeleton and still report `success`.
- `advanced`: highest success rate. Renders in a real browser with stronger anti-bot handling; slower and 2.5x the price ($2.5 / 1K). Use it for known hard sites: anti-bot/WAF-protected sites, JS-heavy SPAs, social sites (Reddit, X, LinkedIn), academic sites (ResearchGate), dynamically loaded content.
- `auto`: picks per URL — standard where it suffices, advanced only for hard URLs, each billed at the mode it actually used. Use it for a mixed batch when you can't tell which URLs are hard; if most are hard, its cost approaches all-advanced.

| Scenario | mode |
|---|---|
| News / blogs / docs / product pages (ordinary sites) | standard (or omit) |
| Known hard sites (Reddit / X / LinkedIn / ResearchGate / anti-bot / SPA) | advanced |
| Mixed batch, unsure which are hard | auto |
| Cost-sensitive, mostly ordinary sites | standard |
| Quality first, mostly hard sites | advanced |

If a standard result failed or came back empty/skeletal (`page_structure.primary` "No Main Content", or very short content on a page that should have a body), retry just those URLs with `--mode advanced`; pretty output prints that hint under failed and "No Main Content" results unless advanced was already requested or used. With advanced/auto, raise `--fetch-timeout` (e.g. 60). The client's own request timeout follows it: `fetch-timeout + 90s` (capped at 180s), so 120s when `--fetch-timeout` is omitted and at most 150s. That timeout is per attempt, and 429/5xx responses are retried (up to 3 times), so the worst-case wall time is longer. Failed URLs are not billed; each successful result carries `resolved_mode` (the mode actually used, which can differ from the one requested), and the authoritative billing count is `meta.usage.successful_by_mode`, shown in the pretty-output footer.

**Links.** `--links` returns each page's links (`url`, `anchor_text`, `is_external`) — use it to discover a site's pages or follow outbound references. A bare `--links` uses the server defaults; `--links prefer_internal` (the default) lists same-site links first, `--links prefer_external` lists links to other registered domains first, keeping page order within each group. `--max-links <n>` caps the count (1–1000, default 200) and implies `--links`. Because the scope is optional, put `--links` after the URLs or write `--links=<scope>`; if it would swallow a URL as its scope, the CLI stops with an error saying so.

**HTML.** `--html` adds each page's HTML as fetched (`html.content`) to successful results for HTML pages, at most 10MB per page; longer HTML is truncated from the end. In the terminal, each result shows only the HTML's length (`html: 2241 chars`), or `html: not returned` when a successful result has none; `--full` prints it, cleaned for display. Piped output is JSON by default and always carries the complete HTML; for the unmodified `html.content`, use `--json` as in the example above.

Pretty output truncates page content to ~500 chars, lists at most 10 links and 10 of each media type, and shows only the length of any HTML for readability; pass `--full` to print everything (or `--json` for the raw response).

---

### `octen chat`

Chat completion with optional streaming.

```sh
octen chat "Summarize the Octen docs" -m anthropic/claude-haiku-5.5
```

Streaming is on by default when output is a TTY; use `--no-stream` to get a single JSON response. Pass `-i` for interactive REPL mode. Set `OCTEN_CHAT_MODEL` to avoid specifying `-m` every time.

**Web search** is powered by built-in server tools. Pass `--search` to let the model search the web via the `octen_search` tool (the old `--web-search on` flag has been removed), and/or `--broad-search` to enable the `octen_broad_search` tool, which fans a question out into several sub-queries for comprehensive coverage — both may be enabled together:

```sh
octen chat "What launched at the latest Octen event?" -m anthropic/claude-haiku-5.5 --search --search-count 10
octen chat "Compare cloud GPU pricing across providers" -m anthropic/claude-haiku-5.5 --broad-search --search-max-queries 5
```

When search runs, cited sources are listed after the answer (pretty mode) and the raw response includes `search_results` and per-message `annotations`.

Core options: `-m/--model`, `--system`, `--cache-system` (mark the system message as a cache_control ephemeral block), `--no-stream`, `-i/--interactive`.

Sampling: `--temperature`, `--top-p`, `--top-k`, `--min-p`, `--top-a`, `--repetition-penalty`, `--frequency-penalty`, `--presence-penalty`, `--max-tokens`, `--stop`, `--seed`, `--verbosity` (low|medium|high).

Reasoning: `--reasoning-effort` (xhigh|high|medium|low|minimal|none), `--reasoning-max-tokens`. When a model emits reasoning it is shown under a dim `reasoning:` prefix in pretty mode.

Web search (only meaningful with `--search` and/or `--broad-search`): `--search-max-searches <n>` (octen_search only; default 5), `--search-max-queries <n>` (octen_broad_search only; 1-30, default 5), `--search-count <n>` (1-100), `--search-include-domains <list>`, `--search-exclude-domains <list>`, `--search-include-text <list>`/`--search-exclude-text <list>` (max 5 each), `--search-time-basis` (auto|published|crawled), `--search-time-range` (day|week|month|year or d|w|m|y), `--search-start-time <when>`, `--search-end-time <when>`, `--search-format` (markdown|text), `--search-safesearch` (off|strict), `--search-language <list>` (comma-separated ISO 639-1 codes, e.g. `en,ja` — one of `ar de en es fr hi id it ja ko nl pl pt ru th tr vi zh`), `--search-include-images`, `--search-full-content` (+`--search-full-content-max-tokens <n>`), `--search-highlight-max-tokens <n>`. The shared options apply to whichever tool(s) are enabled.

---

### `octen embed`

Create text embeddings.

```sh
octen embed "semantic search query" -m 4b
```

Accepts multiple positional args, `--file <path>` (one text per line), or stdin. Use `--json` (global flag) to print the raw vector array.

Options: `-m/--model` (0.6b|4b|8b or full ID), `--dimension`, `--input-type` (query|document).

---

### `octen vl-embed`

Create multimodal embeddings from text, images, and/or video.

```sh
octen vl-embed "text:a red car" "image:https://example.com/car.jpg" -m base --fusion
```

Content tokens are prefixed with `text:`, `image:`, or `video:`. Image/video values can be URLs or local file paths.

Options: `-m/--model` (base|large or full ID), `--fusion`/`--no-fusion`, `--dimension`, `--fps`, `--instruct`.

---

### `octen image-search`

Search the web for images, either by text query or by example image.

```sh
octen image-search "red sports car" -n 10
octen image-search --image https://example.com/car.jpg
octen image-search --image ./car.png
```

The endpoint takes exactly one input, so pass a query **or** `--image`, not both. `--image` accepts a public URL or a local file path (read inline as base64, max 5MB).

Options: `--image <url|path>`, `-n` (result count 1–10), `--include-domains`, `--exclude-domains`, `--safesearch` (off|strict), `--city`, `--region`, `--country` (the approximate location of the user, as on `octen search`).

Unlike `octen search` and `octen video-search`, this endpoint has no time filters.

---

### `octen design-search`

Real designs to build from: screenshots of web pages, page sections, app screens and slides, each with the design values behind it — colours, fonts, sizes — and, for page sections, the HTML. Web results on the same query come back alongside.

```sh
octen design-search "saas pricing page"
octen design-search "landing page hero section" -n 10 --no-web
octen design-search "startup pitch deck slide" --no-snippet
octen design-search --group <group_id> -n 28
```

A page section or a slide carries the `group` it belongs to. `--group <group_id>` returns every image of that page or deck, in order, instead of searching — it needs no query, and a query given beside it drives the web results only; it does not search within the group. **It still returns five unless told otherwise**, so set `-n` to the group's `total` (the most one call returns is 100). In the terminal, each section or slide prints the command that does this.

The response has two parts, each with its own flags:

- **Design references** (`data.images`): `-n` (1–100, default 5), `--no-design-facts` (leave out the design values), `--no-snippet` (leave out the code), `--snippet-max-tokens` (100–100000), `--group <id>`. `--no-images` returns web results only.
- **Web results** (`data.results`): `--web-count` (1–100, default 5), `--include-domains`, `--exclude-domains`, `--language`, `--time-basis`, `--time-range`, `--start-time`, `--end-time`, `--highlight` (+`--highlight-max-tokens`), `--full-content` (+`--full-content-max-tokens`). `--no-web` returns design references only.

**The web flags narrow the web results only — never the design references.** A flag for a part that is switched off is refused rather than ignored: `--no-web --include-domains stripe.com` exits 2, because the likeliest reason to type it is expecting the screenshots to be filtered. So is a web flag on a `--group` lookup that has no query — a lookup alone returns no web results — and `--full-content-max-tokens` without `--full-content`, which would return no content.

The design values are whatever the API returned for that image, and they differ by kind: design tokens for a web page, colour and font lists for a slide, component counts for an app screen. The terminal view shortens them and the code; `--json` (or a pipe) prints both in full.

Image links are signed and expire, so download a screenshot when you get it rather than keeping its link.

`octen image-search --topic design` was removed in 0.11.0. Design search has an endpoint of its own now, and this is the command for it; `image-search` is unchanged and still takes no `--topic`.

---

### `octen video-search`

**In Beta** — contact us to request beta access.

Search the web for videos by text query.

```sh
octen video-search "how to make espresso" -n 10 --time-range month
```

Options: `-n` (result count 1–10), `--time-range` (day|week|month|year or d|w|m|y), `--start-time`/`--end-time` (YYYY-MM-DD or ISO datetime), `--safesearch` (off|strict).

---

### `octen monitor`

Watch a topic (new results for a search query) or up to 10 pages (changes to their content) on a schedule, and get told only when a change meets a plain-language condition — by webhook, by email, or by reading the events.

```sh
octen monitor create --topic "solid-state battery breakthroughs" --condition "a carmaker announces a mass production date" --interval 1d
octen monitor create --page https://example.com/pricing --field "price:number:Monthly price in USD" --condition "price drops more than 10%"
octen monitor list --status active
octen monitor events mon_123 --limit 20
octen monitor pause mon_123
octen monitor delete mon_123
```

| Subcommand | What it does |
|---|---|
| `create` | Create a monitor; its first run starts right away |
| `list` | List monitors (`--status`, `--name`, `--limit`, `--cursor` or `--page-no`) |
| `get <id>` | Show a monitor, including why it is paused |
| `update <id>` | Change a monitor; sends only the options given |
| `pause <id>` / `resume <id>` | Stop or restart scheduled runs |
| `delete <id>` | Delete a monitor; asks first unless `--yes` |
| `trigger <id>` | Run it now, outside the schedule |
| `runs <id>` / `run <id> <run_id>` | List runs (`--status`, `--only-changed`, `--only-notified`, `--order-by`, `--limit`, `--cursor`), or show one with its items |
| `events <id>` | What it found (`--run`, `--order-by`, `--limit` 1–20, `--cursor`) |

Options of `create` and `update`: `--topic` or `--page` (repeatable), `--field name:type[:description]` (type `string`, `number` or `boolean`, repeatable), `--include-domains` / `--exclude-domains` (topic monitors), `--name`, `--condition`, `--interval` (`5m`–`59m`, `1h`–`100h` or `1d`–`30d`; the API runs it hourly when unset) or `--cron` with `--timezone`, `--webhook`, `--email` (repeatable), `--metadata key=value` (repeatable), and `--params '<json>'` or `--params @file.json` for any other request field. `update` also takes `--status`, `--clear condition,webhook,email,metadata` and `--rotate-secret`; its `--email` replaces all existing recipients and its `--metadata` all existing pairs, so pass every value you want to keep.

**Deleting asks first.** In a terminal, `delete` shows the monitor and waits for `y`. In a script or pipe it refuses (exit 2) unless you pass `--yes`.

**Webhook secret.** Adding a webhook or `--rotate-secret` returns the signing secret once; the terminal view highlights it, and `--json` includes it. Verify deliveries with the webhook verification function of the Octen SDKs.

**Writes are not retried after they may have been sent**, because the API has no idempotency key. The only case where a write is retried is HTTP 429 (up to three retries, the SDK's default), which the API returns without applying the request. If `create`, `update`, `pause`, `resume`, `delete` or `trigger` times out or gets a server error, the request may already have taken effect: check with `octen monitor list` or `get` before trying again (for `trigger`, look for a new manual run with `octen monitor runs <id>`: the monitor's last run only changes once the run finishes). Error messages carry the API code, with a hint for the common ones (for example `409103`: the monitor is paused).

Pricing: a topic monitor costs $2 per 1,000 runs and a page monitor $3 per 1,000 runs per URL; skipped and failed runs are free. An account can have up to 30 monitors. See [Monitor](https://docs.octen.ai/capabilities/monitor).

---

### `octen configure-mcp`

Configure the Octen MCP server in AI clients (merges into existing config, does not clobber).

```sh
# Configure all supported clients at once
octen configure-mcp --all

# Or pick specific clients
octen configure-mcp --claude-code --cursor

# Pin to a specific octen-mcp version
octen configure-mcp --all --pin 0.2.1
```

Supported clients: Claude Code, Claude Desktop, Cursor, Windsurf, VS Code, Codex, Devin (Devin CLI and Devin Desktop).

Only clients detected as installed are configured; `--all` skips the rest, and an explicitly-named client that isn't detected is skipped unless you pass `--force`.

Options: `--all`, `--claude-code`, `--cursor`, `--claude-desktop`, `--windsurf`, `--vscode`, `--codex`, `--devin`, `--scope` (user|project), `--pin <version>`, `--force` (configure even if the client is not detected).

Run without flags to print current status for each client.

#### Config scopes

`--scope` selects which file is written, and an unknown scope is an error rather
than a silent fall back to `user`:

| Client | `--scope user` | `--scope project` |
|---|---|---|
| Codex | `$HOME/.codex/config.toml` | `<project>/.codex/config.toml` |
| Cursor | `$HOME/.cursor/mcp.json` | `<project>/.cursor/mcp.json` |
| VS Code | `<project>/.vscode/mcp.json` | `<project>/.vscode/mcp.json` |
| Devin | `$HOME/.config/devin/mcp_config.json` (`$XDG_CONFIG_HOME/devin/` when set; Windows: `%APPDATA%\devin\`) | `<project>/.devin/mcp_config.local.json` |
| Claude Code, Claude Desktop, Windsurf | user config only | same as user |

Codex reads a project-level `.codex/config.toml` only in a repository it has
been told to trust, so a project-scoped entry stays inert until you trust the
directory in Codex. `--scope status` and `reset --scope project` read and remove
from the same project file.

Devin CLI and Devin Local in Devin Desktop read the same files; Devin CLI v3000.3
(Devin Local 3.6) or later is required, since earlier versions read MCP servers
from `config.json` instead. For Devin the
entry points at the hosted server (`https://mcp.octen.ai/mcp` with an `x-api-key`
header), so it needs no local Node.js, and `--pin` does not apply. Without a key
it writes `${env:OCTEN_API_KEY}`, which Devin reads from its environment. The
project scope writes Devin's personal `.devin/mcp_config.local.json` rather than
the shared `.devin/mcp_config.json`, and always with `${env:OCTEN_API_KEY}` instead
of the key, because the file can be committed until Devin has excluded it from
git; export `OCTEN_API_KEY` in the shell you start Devin from. For Devin Cloud,
add the server in the web app instead (Customize → MCPs).

#### Codex cold start

On a machine that has never run `octen-mcp`, `npx -y octen-mcp` has to fetch
the package and its dependency tree before the server can answer `initialize`.
Measured on macOS 15 / Node 24.18 / octen-mcp 0.5.1, from an empty npm cache
(`npm_config_cache` pointed at a fresh directory) over three trials: **9.45s,
9.59s and 9.75s** to `initialize`, 53 MB and ~4,200 files downloaded, all six
tools listed. The same run against a warm cache: **0.24s**.

Codex's default MCP startup window is in the same ballpark as that cold
figure, so a fresh-cache first run is a race — which is how the Octen tools
can be missing from a session that reports no error. Two optional keys make
Codex wait for the server instead:

```toml
[mcp_servers.octen]
command = "npx"
args = ["-y", "octen-mcp"]
required = true
startup_timeout_sec = 60

[mcp_servers.octen.env]
OCTEN_API_KEY = "${OCTEN_API_KEY}"
```

`required` and `startup_timeout_sec` are fields of Codex's MCP server config
(verified against codex-cli 0.153.4); Codex silently ignores config keys it does
not know, so check your own version before relying on them. Warming the cache
once with `npm i -g octen-mcp` (or a single `npx -y octen-mcp` run) is the
other way to close the same gap. `required = true`
means a server that fails to start blocks the Codex session, which is why
`octen configure-mcp --codex` does not write these two keys by default — add
them yourself where Octen has to be available. The `env` table is the same shape
`configure-mcp` writes. `${OCTEN_API_KEY}` above is a documentation placeholder,
not a value Codex expands: inject the real key through `configure-mcp` or your
own secret handling, and never commit one.

---

### `octen configure-skills`

Install Octen Agent Skills into AI clients.

```sh
# Install into all supported clients (fetches latest from upstream)
octen configure-skills --all

# Use bundled skills — no network required
octen configure-skills --all --offline

# Fetch from a specific git ref
octen configure-skills --claude-code --ref v0.3.0

# Also write OCTEN_API_KEY into the client's env config
octen configure-skills --claude-code --set-key --api-key <key>
```

Supported clients: Claude Code, Cursor, Codex, OpenClaw, Hermes.

Claude Desktop reads the same `~/.claude/skills` as Claude Code, so `--claude-code` already installs skills the desktop app will use. `--claude-desktop` is accepted as an explicit alias for that shared target.

`--set-key` also writes OCTEN_API_KEY into the client's env config (Claude Code `~/.claude/settings.json`, Codex `config.toml`, OpenClaw `.env`); Cursor/Hermes print a shell-profile hint. The key comes from `--api-key` or the `OCTEN_API_KEY` environment variable.

Only clients detected as installed are configured; `--all` skips the rest, and an explicitly-named client that isn't detected is skipped unless you pass `--force`.

Options: `--all`, `--claude-code`, `--cursor`, `--codex`, `--openclaw`, `--hermes`, `--scope` (user|project), `--ref <ref>` (default: main), `--bundled`/`--offline` (use vendored skills), `--only <names>` (comma-separated skill names), `--skills-dir <path>` (custom source directory), `--set-key` (write OCTEN_API_KEY into the client's env config), `--force` (configure even if the client is not detected).

Run without flags to show installed skills per client.

---

### `octen reset`

Remove the Octen MCP server and/or skills from AI clients, or clear the stored login
credential.

```sh
# Remove everything from all clients
octen reset --all

# Remove only MCP entries
octen reset --mcp

# Remove only skills from a specific client
octen reset --skills --claude-code

# Clear ~/.octen/credentials.json (like octen logout --local, but see the note below)
octen reset --credentials
```

Options: `--all` (both surfaces, all clients), `--mcp`, `--skills`, `--credentials`, plus per-client flags: `--claude-code`, `--cursor`, `--claude-desktop`, `--windsurf`, `--vscode`, `--codex`, `--devin`, `--openclaw`, `--hermes`, `--scope` (user|project).

`--credentials` is **not** included in `--all` — `--all`'s existing meaning is "both
surfaces (MCP + skills) across all clients", and folding in the login credential would mean
`--all` silently logs you out, which would be an unwelcome surprise. Reach for `octen
logout` instead of `reset --credentials` when there's a remote authorization to revoke too;
`reset --credentials` only ever touches the local file, with no network request.

It behaves like `octen logout --local` — same file, same zero network requests — but it is
not the same command: `reset --credentials` reports removal in `reset`'s own style, and
`logout` is the command whose whole job is the authorization. Both print the `grantId` of a
`source: login` credential before destroying it, so the authorization left listed in the
dashboard can still be identified and revoked there.

---

## Shell completion

`octen completion <shell>` (bash | zsh | fish) sets up tab-completion for subcommands and flags.

**Easiest — `--install`** writes it into your shell config for you (idempotent):

```sh
octen completion zsh --install     # appends to ~/.zshrc
octen completion bash --install    # appends to ~/.bashrc
octen completion fish --install    # writes ~/.config/fish/completions/octen.fish
```

Then `source ~/.zshrc` (or open a new terminal) to activate it in the current session.

**Manual** — print the script and source it yourself (a subprocess can't change your running shell, so this is how to activate it immediately in the current shell):

```sh
eval "$(octen completion zsh)"     # add this line to ~/.zshrc to persist
```

---

## Output

All commands print human-readable output when stdout is a TTY. When stdout is piped or `--json` is passed, commands emit raw JSON. Use `--pretty` to force human-readable output even when piped. `--no-color` disables ANSI colors.

## Errors and exit codes

Scripts must check the exit status, not just the output.

| Status | When |
|---|---|
| `0` | The command completed and the response was complete. |
| `2` | Bad input, caught before any request: a malformed number (`--count 1.5`, `--count 2junk`), an empty comma list (`--include-domains ""`), a blank query, an unknown `--scope`, flags that cannot be combined (`octen design-search --no-images --no-web`), or a missing API key. |
| `1` | Everything else: HTTP errors, an API envelope with a non-zero `code`, a timeout, and stream failures. |

Two consequences worth knowing:

- **Malformed numbers and empty lists fail instead of being guessed.** `--count 1.5`
  used to be sent as `1` and `--include-domains ""` as `[""]`. Both now name the
  flag and exit 2, so no request is made.
- **A streaming answer can fail after printing part of itself.** If the stream
  carries an error event, ends without its terminator, or stalls past the
  timeout, `octen chat` exits non-zero with the partial answer already on stdout.
  It is not rolled back — a caller that ignores the exit status will treat a
  truncated answer as a complete one.

## Keeping things up to date

- **MCP server**: `octen-mcp` is invoked via `npx` so it auto-pulls the latest version on each run. Pin a version with `--pin` if you need stability.
- **Skills**: re-run `octen configure-skills --all` to fetch the latest skills from upstream.
- **CLI itself**: `npm i -g @octen.ai/cli@latest`

## About

`@octen.ai/cli` wraps the Octen API (web search, content extraction, chat completions, text and multimodal embeddings) and handles one-command setup of the [Octen MCP server](https://www.npmjs.com/package/octen-mcp) and Agent Skills across Claude Code (CLI and Desktop app), Cursor, Claude Desktop, Windsurf, VS Code, Codex, OpenClaw, and Hermes.
