import EleventyFetch from "@11ty/eleventy-fetch";

const DEFAULT_PER_PAGE = 100;
const MAX_PAGES = 25;
const FETCH_OPTIONS = {
  duration: "12h",
  type: "json",
  timeout: "15s"
};

export function webmentionDomain(siteUrl, configuredDomain) {
  if (configuredDomain) return configuredDomain;
  return new URL(siteUrl).hostname;
}

export function buildWebmentionsApiUrl({ apiBase, domain, token, perPage = DEFAULT_PER_PAGE, page = 0 }) {
  const url = new URL(apiBase);
  url.searchParams.set("domain", domain);
  url.searchParams.set("token", token);
  url.searchParams.set("per-page", String(perPage));
  url.searchParams.set("page", String(page));
  return url.toString();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableFetchError(error) {
  const status = error?.cause?.status;
  if (typeof status === "number") {
    return status === 408 || status === 429 || status >= 500;
  }
  return true;
}

async function fetchJsonWithRetries(fetcher, url, options, attempts = 3) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetcher(url, options);
    } catch (error) {
      lastError = error;
      if (!isRetryableFetchError(error) || attempt === attempts) break;
      await wait(attempt * 1000);
    }
  }

  throw lastError;
}

export async function fetchAllWebmentions({
  fetcher = EleventyFetch,
  apiBase,
  domain,
  token,
  perPage = DEFAULT_PER_PAGE,
  maxPages = MAX_PAGES
}) {
  const mentions = [];
  const seen = new Set();

  for (let page = 0; page < maxPages; page++) {
    const url = buildWebmentionsApiUrl({ apiBase, domain, token, perPage, page });
    const feed = await fetchJsonWithRetries(fetcher, url, FETCH_OPTIONS);
    const children = Array.isArray(feed.children) ? feed.children : [];

    for (const mention of children) {
      const id = mention["wm-id"] ?? mention.url;
      if (id === undefined || !seen.has(id)) {
        if (id !== undefined) seen.add(id);
        mentions.push(mention);
      }
    }

    if (children.length < perPage) break;
  }

  return mentions;
}
