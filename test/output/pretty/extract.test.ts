import { describe, it, expect } from "vitest";
import { renderExtract, renderExtractChunks } from "../../../src/output/pretty/extract.js";
import { printable } from "../../../src/util/terminalText.js";

// Primary fixture mirrors the REAL Octen API envelope: results live at data.results.
const fixture = {
  data: {
    results: [
      {
        url: "https://example.com/article",
        status: "success",
        title: "Example Article",
        category: { primary: "Technology", secondary: "AI" },
        page_structure: { primary: "article", secondary: "blog" },
        time_last_crawled: "2024-01-01",
        highlights: ["This is a key highlight from the article."],
      },
      {
        url: "https://broken.com/page",
        status: "failed",
        error_message: "Connection timed out",
      },
    ],
  },
  code: 0,
  msg: "success",
  request_id: "req-1",
};

describe("renderExtract", () => {
  it("renders the URL for a success item", () => {
    const out = renderExtract(fixture);
    expect(out).toContain("https://example.com/article");
  });

  it("renders the title for a success item", () => {
    const out = renderExtract(fixture);
    expect(out).toContain("Example Article");
  });

  it("renders category and page_structure info for a success item", () => {
    const out = renderExtract(fixture);
    expect(out).toContain("Technology");
    expect(out).toContain("article");
  });

  it("renders highlights when present", () => {
    const out = renderExtract(fixture);
    expect(out).toContain("This is a key highlight from the article.");
  });

  it("renders the URL for a failed item", () => {
    const out = renderExtract(fixture);
    expect(out).toContain("https://broken.com/page");
  });

  it("renders the error_message for a failed item", () => {
    const out = renderExtract(fixture);
    expect(out).toContain("Connection timed out");
  });

  it("handles empty results array", () => {
    const out = renderExtract({ data: { results: [] }, code: 0, msg: "success" });
    expect(typeof out).toBe("string");
    expect(out.length).toBeGreaterThan(0);
  });

  it("handles missing items/results field", () => {
    const out = renderExtract({});
    expect(typeof out).toBe("string");
    expect(out.length).toBeGreaterThan(0);
  });

  it("still renders an un-enveloped (top-level items) response via the ?? data fallback", () => {
    const data = {
      items: [
        {
          url: "https://results.com",
          status: "success",
          title: "Results Page",
          full_content: "Some content here from full_content field.",
        },
      ],
    };
    const out = renderExtract(data);
    expect(out).toContain("https://results.com");
    expect(out).toContain("Results Page");
    expect(out).toContain("Some content here from full_content field.");
  });

  it("surfaces an app-level API error (non-zero code) instead of 'No results.'", () => {
    const out = renderExtract({ data: {}, code: 40001, msg: "invalid url" });
    expect(out).toContain("error");
    expect(out).toContain("invalid url");
  });

  it("truncates long full_content to ~500 chars when no highlights", () => {
    const longContent = "A".repeat(1000);
    const data = {
      data: {
        results: [
          {
            url: "https://long.com",
            status: "success",
            title: "Long Article",
            full_content: longContent,
          },
        ],
      },
    };
    const out = renderExtract(data);
    // Should be truncated, not full 1000 chars
    expect(out.length).toBeLessThan(900);
  });

  it("prints full content untruncated when full=true", () => {
    const longContent = "A".repeat(1000);
    const data = {
      data: {
        results: [
          {
            url: "https://long.com",
            status: "success",
            title: "Long Article",
            full_content: longContent,
          },
        ],
      },
    };
    const out = renderExtract(data, true);
    // The complete 1000-char body is present and not ellipsized.
    expect(out).toContain(longContent);
    expect(out).not.toContain("…");
  });

  describe("mode, links, media and meta", () => {
    const links = Array.from({ length: 15 }, (_, i) => ({
      url: `https://example.com/p${i}`,
      anchor_text: `Page ${i}`,
      is_external: i === 0,
    }));
    const envelope = {
      data: {
        results: [
          {
            url: "https://example.com",
            status: "success",
            resolved_mode: "standard",
            title: "Example",
            page_structure: { primary: "Content Page" },
            images: [{ url: "https://example.com/a.png" }],
            videos: [{ url: "https://example.com/v.mp4" }],
            audio: [{ url: "https://example.com/s.mp3" }],
            links,
          },
          { url: "https://bad.example", status: "failed", error_message: "Failed to resolve domain" },
        ],
      },
      meta: {
        usage: { total_urls: 2, successful_urls: 1, successful_by_mode: { standard_urls: 1, advanced_urls: 0 } },
        warning: "1 URL(s) failed and were not billed",
      },
      code: 0,
      msg: "success",
    };

    it("shows resolved_mode for a successful item", () => {
      expect(renderExtract(envelope)).toContain("mode: standard");
    });

    it("does not show a mode line for a failed item", () => {
      const out = renderExtract({ data: { results: [envelope.data.results[1]] } });
      expect(out).not.toContain("mode:");
    });

    it("renders links capped at 10 with a remainder note", () => {
      const out = renderExtract(envelope);
      expect(out).toContain("links (15):");
      expect(out).toContain("https://example.com/p9");
      expect(out).not.toContain("https://example.com/p10");
      expect(out).toContain("5 more");
      expect(out).toContain("Page 0");
      expect(out).toContain("[external]");
    });

    it("renders all links with full=true", () => {
      const out = renderExtract(envelope, true);
      expect(out).toContain("https://example.com/p14");
      expect(out).not.toContain("more (--full");
    });

    it("renders images, videos and audio", () => {
      const out = renderExtract(envelope);
      expect(out).toContain("https://example.com/a.png");
      expect(out).toContain("https://example.com/v.mp4");
      expect(out).toContain("https://example.com/s.mp3");
    });

    it("adds a footer from top-level meta: counts, billing by mode and warning", () => {
      const out = renderExtract(envelope);
      expect(out).toContain("1/2 successful");
      expect(out).toContain("billed: 1 standard, 0 advanced");
      expect(out).toContain("warning: 1 URL(s) failed and were not billed");
    });

    it("omits the warning line when meta.warning is empty", () => {
      const out = renderExtract({ ...envelope, meta: { ...envelope.meta, warning: "" } });
      expect(out).not.toContain("warning:");
    });

    it("has no footer when meta is absent", () => {
      expect(renderExtract({ data: envelope.data })).not.toContain("billed:");
    });

    const skeletal = (resolved_mode: string) => ({
      data: {
        results: [
          { url: "https://spa.example", status: "success", resolved_mode, page_structure: { primary: "No Main Content" } },
        ],
      },
    });

    it("hints --mode advanced for a skeletal standard result", () => {
      expect(renderExtract(skeletal("standard"))).toContain("hint: retry with --mode advanced");
    });

    it("does not hint when the result already used advanced", () => {
      expect(renderExtract(skeletal("advanced"))).not.toContain("hint:");
    });

    it("does not hint when advanced was already requested", () => {
      expect(renderExtract(skeletal("standard"), false, "advanced")).not.toContain("hint:");
    });

    const failed = { data: { results: [{ url: "https://hard.example", status: "failed", error_message: "blocked" }] } };

    it("hints --mode advanced for a failed result when advanced was not requested", () => {
      expect(renderExtract(failed)).toContain("hint: retry with --mode advanced");
      expect(renderExtract(failed, false, "auto")).toContain("hint: retry with --mode advanced");
    });

    it("does not hint for a failed result when advanced was already requested", () => {
      expect(renderExtract(failed, false, "advanced")).not.toContain("hint:");
    });

    it("does not hint for ordinary page structures", () => {
      const ok = { data: { results: [envelope.data.results[0]] } };
      expect(renderExtract(ok)).not.toContain("hint:");
    });
  });
});

// Display rules from the include_html design; HTML samples follow the example.com
// response captured from the production API on 2026-12-14.
describe("renderExtract html", () => {
  // eslint-disable-next-line no-control-regex
  const plain = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
  const ok = (extra: Record<string, unknown>) => ({
    data: { results: [{ url: "https://a.test", status: "success", title: "A", ...extra }] },
    code: 0,
  });
  // One CRLF and one ESC: printable() shortens the first and lengthens the second.
  const raw = "<html>\r\n<title>Example Domain</title>\u001b[2J\nfailed: x\nhttps://evil.test\n</html>";

  it("uses a sample whose raw and cleaned lengths differ", () => {
    expect(printable(raw).length).not.toBe(raw.length);
  });

  for (const requested of [true, false]) {
    it(`shows the raw length but not the HTML by default (requested=${requested})`, () => {
      const out = plain(renderExtract(ok({ html: { content: raw } }), false, undefined, requested));
      expect(out).toContain(`html: ${raw.length} chars (--full to print)`);
      expect(out).not.toContain("<title>Example Domain</title>");
    });
  }

  it("prints the cleaned HTML last, after the hint, with --full", () => {
    const res = ok({ html: { content: raw }, page_structure: { primary: "No Main Content" } });
    const out = plain(renderExtract(res, true, undefined, true));
    expect(out).toContain(`html (${raw.length} chars)`);
    expect(out).toContain("<title>Example Domain</title>");
    expect(out.indexOf("html (")).toBeGreaterThan(out.indexOf("hint: retry with --mode advanced"));
    expect(out.trimEnd().split("\n").at(-1)).toBe("     </html>");
  });

  it("indents every HTML line so none reads as a field", () => {
    const out = plain(renderExtract(ok({ html: { content: raw } }), true, undefined, true));
    expect(out).toMatch(/^ {5}failed: x$/m);
    expect(out).toMatch(/^ {5}https:\/\/evil\.test$/m);
    expect(out).not.toMatch(/^ {0,2}failed: x/m);
  });

  it("prints a long single-line page in full with --full", () => {
    const line = `<html>${"a".repeat(20_000)}</html>`;
    const out = plain(renderExtract(ok({ html: { content: line } }), true, undefined, true));
    expect(out).toContain(`     ${line}`);
  });

  // Many short lines must not be passed as one argument each (engine argument limit).
  it("prints a page with many short lines with --full", () => {
    const many = Array.from({ length: 300_000 }, () => "<br>").join("\n");
    const out = renderExtract(ok({ html: { content: many } }), true, undefined, true);
    expect(out.split("\n").length).toBeGreaterThan(300_000);
  });

  it("puts HTML after the links and media lists", () => {
    const res = ok({
      html: { content: "<p>x</p>" },
      links: [{ url: "https://b.test" }],
      images: [{ url: "https://a.test/i.png" }],
    });
    const out = plain(renderExtract(res, false, undefined, true));
    const at = out.indexOf("html: 8 chars");
    expect(at).toBeGreaterThan(out.indexOf("links ("));
    expect(at).toBeGreaterThan(out.indexOf("images ("));
  });

  const missing: [string, unknown][] = [
    ["absent", undefined],
    ["null", null],
    ["empty object", {}],
    ["empty content", { content: "" }],
    ["numeric content", { content: 42 }],
    ["array", []],
    ["object content", { content: {} }],
  ];
  for (const [name, html] of missing) {
    it(`reports a missing HTML only when requested (${name})`, () => {
      const res = ok(html === undefined ? {} : { html });
      expect(plain(renderExtract(res, false, undefined, true))).toContain("html: not returned");
      expect(plain(renderExtract(res, true, undefined, false))).not.toMatch(/^\s*html/m);
    });
  }

  it("shows no HTML line on a failed result", () => {
    const res = {
      data: { results: [{ url: "https://c.test", status: "failed", error_message: "e", html: { content: raw } }] },
    };
    expect(plain(renderExtract(res, true, undefined, true))).not.toMatch(/^\s*html/m);
  });

  it("keeps each HTML line under its own URL in a mixed batch", () => {
    const res = {
      data: {
        results: [
          { url: "https://a.test", status: "success", html: { content: "<p>a</p>" } },
          { url: "https://b.test", status: "success" },
          { url: "https://c.test", status: "failed", error_message: "e", html: { content: "<p>c</p>" } },
        ],
      },
    };
    const [a, b, c] = plain(renderExtract(res, false, undefined, true)).split("\n\n");
    expect(a).toContain("https://a.test");
    expect(a).toContain("html: 8 chars");
    expect(b).toContain("https://b.test");
    expect(b).toContain("html: not returned");
    expect(c).toContain("https://c.test");
    expect(c).not.toMatch(/^\s*html/m);
  });

  it("leaves the reason for a missing HTML to the warning footer", () => {
    const res = { ...ok({}), meta: { warning: "neutral note" } };
    const out = plain(renderExtract(res, false, undefined, true));
    expect(out).toContain("html: not returned");
    expect(out).toContain("warning: neutral note");
  });
});

// Response text is somebody else's page; mirrors the hostile-response tests in search.test.ts.
describe("renderExtract with a hostile or malformed response", () => {
  const ESC = "\u001b";
  // Strip only picocolors' colour codes (CI turns colour on); the fixtures use a
  // clear-screen sequence, which this does not remove, and its escaped form is asserted.
  // eslint-disable-next-line no-control-regex
  const plain = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
  const bad = (s: string) => `${s}\u001b[2J\r${s}`;
  // Three results: highlights suppress full_content, and error_message is printed only on failure.
  const hostile = {
    data: {
      results: [
        {
          url: bad("https://a.test/"),
          status: "success",
          title: bad("Title"),
          category: { primary: bad("Cat") },
          page_structure: { primary: bad("Struct") },
          resolved_mode: bad("standard"),
          favicon: bad("https://a.test/f.ico"),
          cover_image: { url: bad("https://a.test/c.png") },
          images: [{ url: bad("https://a.test/i.png") }],
          videos: [{ url: bad("https://a.test/v.mp4") }],
          audio: [{ url: bad("https://a.test/a.mp3") }],
          links: [{ url: bad("https://b.test/"), anchor_text: bad("anchor") }],
          highlights: [bad("hl one"), bad("hl two")],
          html: { content: bad("<p>page</p>") },
        },
        { url: "https://c.test/", status: "success", full_content: bad("Body") },
        { url: "https://d.test/", status: "failed", error_message: bad("Err") },
      ],
    },
    code: 0,
    meta: { warning: bad("warn") },
  };

  const assertClean = (out: string) => {
    const p = plain(out);
    expect(p).not.toContain(ESC);
    expect(p).not.toContain("\r");
    expect(p).toContain("\\x1b[2J");
  };

  for (const full of [false, true]) {
    it(`writes no control character from any field (full=${full})`, () => {
      const out = renderExtract(hostile, full, undefined, true);
      assertClean(out);
      // Every field's text still reaches the screen.
      if (full) expect(plain(out)).toContain("<p>page</p>");
      for (const s of ["Title", "Cat", "Struct", "f.ico", "c.png", "i.png", "v.mp4", "a.mp3", "anchor", "hl two", "Body", "Err", "warn"]) {
        expect(plain(out)).toContain(s);
      }
    });
  }

  it("prints no response text through the billing footer", () => {
    const res = {
      data: { results: [{ url: "https://a.test/", status: "success" }] },
      meta: { usage: { total_urls: "1\u001b[2J", successful_urls: "1\u001b[2J", successful_by_mode: { standard_urls: "1\u001b[2J", advanced_urls: 0 } } },
    };
    expect(plain(renderExtract(res))).not.toContain(ESC);
  });

  it("cleans an error envelope's msg", () => {
    assertClean(renderExtract({ data: { results: [] }, code: 400, msg: "bad\u001b[2J\rreq" }));
  });

  it("prints a non-string envelope msg rather than dropping it", () => {
    expect(plain(renderExtract({ data: { results: [] }, code: 500, msg: 1234 }))).toContain("error: 1234");
  });

  it("does not throw when scalar fields are not strings", () => {
    const res = {
      data: {
        results: [
          {
            url: 1, status: "success", title: 2, resolved_mode: 3, favicon: 4,
            category: { primary: 5 }, page_structure: { primary: 6 }, cover_image: { url: 7 },
            images: [{ url: 8 }], links: [{ url: 9, anchor_text: 10 }], highlights: [11, "h"],
          },
          { url: "https://c.test/", status: "success", full_content: 12 },
          { url: "https://d.test/", status: "failed", error_message: 13 },
        ],
      },
      meta: { warning: 14 },
    };
    for (const full of [false, true]) expect(() => renderExtract(res, full, undefined, true)).not.toThrow();
  });

  it("keeps the fallback when a failed result has no error_message", () => {
    const res = { data: { results: [{ url: "https://d.test/", status: "failed" }] } };
    expect(plain(renderExtract(res))).toContain("failed: (unknown error)");
  });
});

describe("renderExtractChunks", () => {
  const data = {
    data: {
      results: [
        { url: "https://a.test", status: "success", title: "A", html: { content: "<p>a</p>\r\n<p>a2</p>\n" } },
        { url: "https://b.test", status: "failed", error_message: "boom" },
        { url: "https://c.test", status: "success", title: "C", html: { content: "<p>c</p>" } },
      ],
    },
    meta: { usage: { total_urls: 3, successful_urls: 2, successful_by_mode: { standard_urls: 2, advanced_urls: 0 } } },
  };

  const plain = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
  const joined = (d: unknown, full = false) => plain(Array.from(renderExtractChunks(d, full, undefined, true)).join(""));

  // Golden output checked line by line: CRLF becomes a line break, a trailing newline an empty line.
  it("renders a mixed batch exactly", () => {
    expect(joined(data, true)).toBe(
      "https://a.test\n  A\n  html (20 chars)\n     <p>a</p>\n     <p>a2</p>\n     \n\n" +
        "https://b.test\n  failed: boom\n  hint: retry with --mode advanced\n\n" +
        "https://c.test\n  C\n  html (8 chars)\n     <p>c</p>\n\n" +
        "2/3 successful · billed: 2 standard, 0 advanced",
    );
    expect(joined(data)).toBe(
      "https://a.test\n  A\n  html: 20 chars (--full to print)\n\n" +
        "https://b.test\n  failed: boom\n  hint: retry with --mode advanced\n\n" +
        "https://c.test\n  C\n  html: 8 chars (--full to print)\n\n" +
        "2/3 successful · billed: 2 standard, 0 advanced",
    );
    expect(joined({})).toBe("No results.");
  });

  it("keeps each page's full HTML in its own chunk", () => {
    const chunks = Array.from(renderExtractChunks(data, true, undefined, true));
    const withA = chunks.filter((c) => c.includes("<p>a</p>"));
    expect(withA).toHaveLength(1);
    expect(withA[0]).not.toContain("<p>c</p>");
    expect(withA[0]).not.toContain("https://a.test");
  });

  // A long page is split into bounded chunks, never formatted all at once.
  for (const [lines, batches] of [[2500, 3], [2000, 2]] as const) {
    it(`splits a ${lines}-line page into ${batches} chunks of at most 1000 lines, losing no line`, () => {
      const content = Array.from({ length: lines }, (_, i) => `<p>${i}</p>`).join("\n");
      const big = { data: { results: [{ url: "https://a.test", status: "success", html: { content } }] } };
      const chunks = Array.from(renderExtractChunks(big, true, undefined, true));
      const body = chunks.filter((c) => c.includes("<p>"));
      expect(body).toHaveLength(batches);
      for (const c of body) expect(c.split("\n").filter(Boolean).length).toBeLessThanOrEqual(1000);
      const out = plain(chunks.join("")).split("\n");
      expect(out.slice(out.indexOf(`  html (${content.length} chars)`) + 1)).toEqual(content.split("\n").map((l) => `     ${l}`));
    });
  }
});
