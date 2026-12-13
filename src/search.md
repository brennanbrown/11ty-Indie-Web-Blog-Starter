---
title: Search
---

<link href="/pagefind/pagefind-component-ui.css" rel="stylesheet">
<script src="/pagefind/pagefind-component-ui.js" type="module"></script>

<div class="search-container">
  <pagefind-config excerpt-length="30"></pagefind-config>
  <pagefind-input></pagefind-input>
  <pagefind-summary default-message="Search posts and pages"></pagefind-summary>
  <pagefind-results></pagefind-results>
</div>

<noscript>
  <p>Search requires JavaScript. In the meantime, browse the <a href="/posts/">full post archive</a>.</p>
</noscript>

<hr>

<p>This starter ships a build-time, no-server search using
<a href="https://pagefind.app/">Pagefind</a>. It indexes your built site
and needs no hosted infrastructure or API credentials.</p>

<p>Want hosted search instead (e.g. Elasticsearch)? That trades this
simplicity for real infrastructure: a running server, API credentials, and
usually a serverless function to keep the key off the client. See
`README.md` for the tradeoffs and how to wire it up.</p>
