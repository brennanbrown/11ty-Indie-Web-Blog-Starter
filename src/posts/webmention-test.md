---
title: "Webmention Test Post"
date: 2026-12-13
description: "A live fixture for testing the starter's webmention endpoint, receiving flow, and build-time rendering."
postType: article
tags: ["indieweb", "webmentions", "test"]
---

This post is a small live fixture for testing webmentions end to end. It links to [the webmention setup guide](/posts/webmentions-setup/), so after deploying the site you can use this post as the `source` and the setup guide as the `target`.

## How to test it

Make sure these values are configured for the deployed site:

```bash
SITE_URL=https://your-site.example
WEBMENTION_ENDPOINT=https://webmention.example/your-site.example/webmention
WEBMENTION_API_BASE=https://webmention.example/api/mentions.jf2
WEBMENTION_IO_TOKEN=your_token_here
```

Then send a test webmention to your configured endpoint:

```bash
curl -X POST "https://webmention.example/your-site.example/webmention" \
  -d "source=https://your-site.example/posts/webmention-test/" \
  -d "target=https://your-site.example/posts/webmentions-setup/"
```

The endpoint should accept the mention, fetch this post, verify that it links to the target, and store the mention. Because this is a static site, the mention appears only after the next site build. Rebuild or redeploy the site, then open the setup guide and look for the Webmentions section at the bottom of the post.

For a real production test, replace `webmention.example` and `your-site.example` with your actual webmention service and site hostname. The same flow works with webmention.io or a compatible self-hosted service such as webmention.folk.zone.
