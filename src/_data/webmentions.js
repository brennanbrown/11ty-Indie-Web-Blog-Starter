// src/_data/webmentions.js
//
// Build-time fetch of *received* webmentions (likes, reposts, replies,
// mentions) from webmention.io (or a self-hosted mirror with the same
// API). Cached for 12 hours via @11ty/eleventy-fetch so repeated
// local builds don't spam the endpoint.
//
// Sending webmentions is passive. See the <link rel="webmention"> tag in
// partials/head.njk.

import site from "./site.js";
import { fetchAllWebmentions, webmentionDomain } from "../../config/webmentions.js";

export default async function () {
  if (!site.webmention.enabled || !site.webmention.token) return [];

  try {
    return await fetchAllWebmentions({
      apiBase: site.webmention.fetchApiBase,
      domain: webmentionDomain(site.url, site.webmention.domain),
      token: site.webmention.token
    });
  } catch (error) {
    const cause = error?.cause;
    const detail = cause?.code || cause?.message || error.message;
    console.warn(`Could not fetch webmentions: ${detail}`);
    return [];
  }
}
