import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import nunjucks from "nunjucks";

import {
  buildWebmentionsApiUrl,
  fetchAllWebmentions,
  webmentionDomain
} from "../config/webmentions.js";
import {
  excerpt,
  hostname,
  readableDate,
  webmentionsByType,
  webmentionsForUrl
} from "../config/filters.js";

const sampleMention = {
  type: "entry",
  author: {
    type: "card",
    name: "Test Author",
    url: "https://author.example/",
    photo: ""
  },
  url: "https://author.example/response-to-example",
  published: "2026-01-15T10:00:00-07:00",
  "wm-id": 123,
  "wm-property": "mention-of",
  "wm-target": "https://example.com/posts/example/",
  content: {
    text: "This is a test mention."
  }
};

test("webmentions data file exposes only its default data function", async () => {
  const module = await import("../src/_data/webmentions.js");

  assert.deepEqual(Object.keys(module), ["default"]);
  assert.equal(typeof module.default, "function");
});

test("buildWebmentionsApiUrl uses the whole-domain API parameters", () => {
  const url = new URL(buildWebmentionsApiUrl({
    apiBase: "https://webmention.example/api/mentions.jf2",
    domain: "example.com",
    token: "secret token",
    perPage: 100,
    page: 2
  }));

  assert.equal(url.searchParams.get("domain"), "example.com");
  assert.equal(url.searchParams.get("token"), "secret token");
  assert.equal(url.searchParams.get("per-page"), "100");
  assert.equal(url.searchParams.get("page"), "2");
  assert.equal(url.searchParams.get("target"), null);
});

test("webmentionDomain prefers the explicit domain and otherwise derives one from the site URL", () => {
  assert.equal(webmentionDomain("https://blog.example.com", "custom.example"), "custom.example");
  assert.equal(webmentionDomain("https://blog.example.com", ""), "blog.example.com");
});

test("fetchAllWebmentions pages through the feed and de-duplicates mentions", async () => {
  const requestedPages = [];
  const fixture = [
    { "wm-id": 1, url: "https://author.example/one" },
    { "wm-id": 1, url: "https://author.example/one" },
    { "wm-id": 2, url: "https://author.example/two" }
  ];

  const mentions = await fetchAllWebmentions({
    fetcher: async (url) => {
      const page = Number(new URL(url).searchParams.get("page"));
      requestedPages.push(page);
      const start = page * 2;
      return { children: fixture.slice(start, start + 2) };
    },
    apiBase: "https://webmention.example/api/mentions.jf2",
    domain: "example.com",
    token: "secret",
    perPage: 2,
    maxPages: 5
  });

  assert.deepEqual(requestedPages, [0, 1]);
  assert.deepEqual(mentions.map((mention) => mention["wm-id"]), [1, 2]);
});

test("fetchAllWebmentions does not retry permanent HTTP errors", async () => {
  let calls = 0;

  await assert.rejects(fetchAllWebmentions({
    fetcher: async () => {
      calls++;
      throw new Error("unauthorized", { cause: { status: 401 } });
    },
    apiBase: "https://webmention.example/api/mentions.jf2",
    domain: "example.com",
    token: "bad-token"
  }), /unauthorized/);

  assert.equal(calls, 1);
});

test("webmentionsForUrl selects only mentions targeting the current page", () => {
  const otherMention = {
    ...sampleMention,
    "wm-id": 124,
    "wm-target": "https://example.com/posts/other/"
  };
  const mentions = webmentionsForUrl([sampleMention, otherMention], "https://example.com/posts/example/");

  assert.equal(mentions.length, 1);
  assert.equal(mentions[0]["wm-id"], 123);
  assert.equal(webmentionsByType(mentions, "mention-of").length, 1);
});

test("readableDate accepts JavaScript dates and webmention ISO strings", () => {
  assert.equal(readableDate(new Date("2026-01-15T00:00:00Z")), "January 15, 2026");
  assert.equal(readableDate("2026-01-15T10:00:00-07:00"), "January 15, 2026");
});

function renderPartial(webmentions) {
  const includesDir = fileURLToPath(new URL("../src/_includes/", import.meta.url));
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(includesDir));
  env.addFilter("webmentionsForUrl", webmentionsForUrl);
  env.addFilter("readableDate", readableDate);
  env.addFilter("hostname", hostname);
  env.addFilter("excerpt", excerpt);

  return env.render("partials/webmentions.njk", {
    webmentions,
    mentions: undefined,
    site: { url: "https://example.com" },
    page: { url: "/posts/example/" }
  });
}

test("webmentions partial renders a mention for the current page", () => {
  const html = renderPartial([sampleMention]);

  assert.match(html, /Test Author/);
  assert.match(html, /This is a test mention\./);
  assert.match(html, /January 15, 2026/);
  assert.doesNotMatch(html, /No webmentions yet/);
});

test("webmentions partial renders the empty state for other pages", () => {
  const html = renderPartial([]);

  assert.match(html, /No webmentions yet/);
});

test("hostname extracts the host from a URL and tolerates bad input", () => {
  assert.equal(hostname("https://author.example/some/post"), "author.example");
  assert.equal(hostname(""), "");
  assert.equal(hostname("not a url"), "");
  assert.equal(hostname(undefined), "");
});

test("webmentions partial falls back to the source host for empty authors", () => {
  const anonymousMention = {
    ...sampleMention,
    author: { type: "card", name: "", url: "", photo: "" }
  };
  const html = renderPartial([anonymousMention]);

  assert.match(html, /href="https:\/\/author\.example\/response-to-example"/);
  assert.match(html, />author\.example</);
  assert.doesNotMatch(html, /href=""/);
});

test("webmentions partial truncates long mention content", () => {
  const longMention = {
    ...sampleMention,
    content: { text: "word ".repeat(200).trim() }
  };
  const html = renderPartial([longMention]);

  assert.match(html, /…/);
  assert.ok(!html.includes("word ".repeat(200).trim()));
});

test("webmentions partial leaves short mention content untruncated", () => {
  const html = renderPartial([sampleMention]);

  assert.match(html, /This is a test mention\./);
  assert.doesNotMatch(html, /…/);
});
