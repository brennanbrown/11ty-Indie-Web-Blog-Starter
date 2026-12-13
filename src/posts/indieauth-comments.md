---
title: "Building an IndieAuth Comment System"
date: 2026-01-06
description: "How to build a comment system for a static site using IndieAuth and Netlify Functions, storing comments in your git repository."
postType: article
tags: ["indieweb", "indieauth", "netlify", "serverless", "tutorial"]
featured_image: /assets/images/posts/indieauth-comments.jpg
featured_image_alt: "Black coffee mug on a desk displaying white text that reads 'COMMENTS HAVE BEEN DISABLED' in a playful handwritten font. The mug sits in front of a laptop keyboard with a monitor visible in the background, creating a typical home office workspace setting."
featured_image_caption: "Comments are certainly not disabled on this post, or any other post for that matter! [Source](https://wordpress.org/photos/photo/2756223513/)"
---

This guide shows you how to build a comment system for a static site using IndieAuth and Netlify Functions. Comments are stored in your git repository, giving you full ownership without third-party services.

> **Update:** The architectural pattern in this post—PKCE, server-side token exchange, serverless functions, and git-backed storage—is still useful. The specific hosted `indieauth.com` endpoints originally shown here are obsolete, however, and the old Quill/indieauth.com publishing flow no longer works. Use a current provider such as [IndieKey](https://indiekey.id/) and copy the endpoint URLs that provider gives you instead.

## Why Build Your Own?

Third-party comment systems like Disqus are convenient, but they come with trade-offs:
- You give away conversations and community engagement
- User data lives on someone else's servers
- You're locked into their platform
- Added bloat and tracking

Building your own comment system means:
- Full ownership of your data
- No tracking or ads
- Minimal JavaScript
- Comments stored in your git repository
- Authentication via users' own websites (IndieAuth)

## The Architecture

This approach uses:
- **Eleventy** for the static site
- **Netlify Functions** for serverless backend
- **Git repository** for comment storage
- **IndieAuth** for authentication

## Getting Started with IndieAuth

First, what is IndieAuth? It's a way to sign in to websites using your own domain name. If you have a website, you can use it to log in anywhere that supports IndieAuth, no need for yet another username and password.

To set this up, your site needs to advertise an authorization endpoint and token endpoint in its `<head>`:

```html
<link rel="authorization_endpoint" href="https://auth.example.com/auth">
<link rel="token_endpoint" href="https://auth.example.com/auth/token">
```

These tell IndieAuth clients where to send authentication requests and where to exchange authorization codes for access tokens. Many current providers also expose an `indieauth-metadata` URL, which clients can use to discover the same information plus supported PKCE methods. Use the exact URLs supplied by your provider. I'm implementing OAuth 2.0 with PKCE (Proof Key for Code Exchange) for security.

### Step 1: The Sign-In Form

The comment form starts simple, just asking for the user's website:

{% raw %}```html
<form id="indieauth-form" action="https://auth.example.com/auth" method="get">
  <input id="me" type="url" name="me" placeholder="https://yourdomain.com" required />
  <!-- Hidden fields for OAuth -->
  <input type="hidden" name="client_id" value="{{ site.url }}" />
  <input type="hidden" name="redirect_uri" value="{{ site.url }}/auth/callback" />
  <input type="hidden" name="state" id="auth-state" />
  <input type="hidden" name="code_challenge" id="auth-code-challenge" />
  <input type="hidden" name="code_challenge_method" value="S256" />
</form>
```
{% endraw %}

### Step 2: PKCE: Keeping Things Secure

PKCE is what prevents someone from intercepting your authorization code. We generate a random "code verifier" and create a "code challenge" from it:

```javascript
async function generatePKCE() {
  const verifier = generateRandomString(128);
  const challenge = await sha256(verifier);
  
  sessionStorage.setItem('pkce_verifier', verifier);
  
  return {
    verifier: verifier,
    challenge: challenge
  };
}
```

### Step 3: The Callback

After the user authenticates, IndieAuth redirects them back to our site with an authorization code. We handle this in a Netlify function that:

- Verifies the state parameter matches what we sent
- Exchanges the code for an access token
- Passes the token back to our main page

## Pitfall: CORS

My first pitfall. When I first tried to exchange the authorization code from the frontend, I hit this error:

```
Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource at the token endpoint
```

Browsers won't let you make requests to other domains from your JavaScript unless that domain explicitly allows it. And IndieAuth's token endpoint doesn't include the necessary CORS (Cross-Origin Resource Sharing) headers.

**The solution?** A server-side proxy. I created a Netlify function that handles the token exchange for us:

```javascript
// netlify/functions/token-exchange.js
exports.handler = async (event, context) => {
  const response = await fetch('https://auth.example.com/auth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json'
    },
    body: querystring.stringify({
      grant_type: 'authorization_code',
      code: body.code,
      client_id: body.client_id,
      redirect_uri: body.redirect_uri,
      code_verifier: body.code_verifier
    })
  });
  
  // Return the response with proper CORS headers
  return {
    statusCode: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(await response.json())
  };
};
```

## Storing Comments in Git

The idea of storying the comments in the Git repository means:
- Comments are version controlled
- They survive site rebuilds
- We can edit them manually if needed
- They're backed up with our site code

### The Comment Function

The comment API function does a few things:
1. Verifies the access token with IndieAuth
2. Fetches existing comments from GitLab
3. Adds the new comment
4. Commits everything back to the repository

Here's the core logic:

```javascript
// Fetch existing comments
async function fetchComments() {
  const response = await fetch(
    `https://gitlab.com/api/v4/projects/${projectId}/repository/files/src%2F_data%2Fcomments.js/raw?ref=main`,
    { headers: { 'Private-Token': gitlabToken } }
  );
  
  const content = await response.text();
  const match = content.match(/module\.exports = ({[\s\S]*});/);
  return JSON.parse(match[1]);
}

// Save comments back to GitLab
async function saveComments(comments) {
  const fileContent = `module.exports = ${JSON.stringify(comments, null, 2)};`;
  
  await fetch(`https://gitlab.com/api/v4/projects/${projectId}/repository/commits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Private-Token': gitlabToken
    },
    body: JSON.stringify({
      branch: 'main',
      commit_message: `Update comments: ${new Date().toISOString()}`,
      actions: [{
        action: 'update',
        file_path: 'src/_data/comments.js',
        content: fileContent
      }]
    })
  });
}
```

## The Build Process

When someone posts a comment, it doesn't appear immediately because it's a static site generator. The site needs to rebuild.

To handle this gracefully:
1. Show a success message explaining what's happening
2. Wait a few seconds for the build to start
3. Refresh the page to show the new comment

```javascript
showStatus('Comment posted successfully! The site is rebuilding now. Your comment will appear in a moment. This page will refresh automatically...', 'success');

setTimeout(() => {
  showStatus('Refreshing page to show your comment...', 'info');
  setTimeout(() => {
    window.location.reload();
  }, 2000);
}, 3000);
```

## Pitfall: Template Functions

I tried to use `getenv()` in my Nunjucks template to check if we were in development:

{% raw %}```njk
{% if getenv("NETLIFY_DEV") == "true" %}
<!-- do something different for dev -->
{% endif %}
```
{% endraw %}

This results in a build error because Nunjucks doesn't have a `getenv()` function by default. The fix was to handle environment-specific logic in JavaScript instead of the template.

## Pitfall: Date Formatting

Comments are saved with `new Date().toISOString()` which gives us a string like "2026-01-07T16:57:00.000Z". But the `readableDate` filter expected a JavaScript Date object.

The fix? Update the filter to handle both:

```javascript
eleventyConfig.addFilter("readableDate", (dateObj) => {
  if (typeof dateObj === 'string') {
    return DateTime.fromISO(dateObj, { zone: "America/Edmonton" }).toFormat("MMMM d, yyyy 'at' h:mm a");
  }
  return DateTime.fromJSDate(dateObj, { zone: "America/Edmonton" }).toFormat("MMMM d, yyyy 'at' h:mm a");
});
```

---

After figuring out everything, I ended up with a comment form that respects users' privacy, using IndieAuth integration with PKCE security. Serverless functions handle both the auth and comments, which are stored and version-controlled in my repo, and the clear feedback after posting a comment helps with the UX.

All the code for this comment system is open source in my [GitLab repository](https://gitlab.com/brennankbrown/brennan.day). Feel free to adapt it for your own site

## Future Implementations

Right now, the comment system is rather barebones. There are plenty of features that could be added in the future, such as replies and comment threading, the ability to edit/delete comments, email/webmention notifications, avatar fetching from websites, and anti-spam measures.

## Update: Reply Threading

Reply threading has since been implemented! Here's how each layer was changed:

**Data:** Comments stay in a flat array. Replies just add a `replyTo` field pointing to the parent's `id`:

```json
{
  "id": "abc123",
  "author": { "url": "https://example.com", "name": "Someone" },
  "content": "Great post!",
  "published": "2026-05-01T12:00:00.000Z",
  "replyTo": "parentCommentId"
}
```

**Netlify function:** Validates the parent exists, then conditionally includes `replyTo` on the new comment:

```javascript
const { content, postUrl, replyTo } = requestBody;

if (replyTo) {
  const existingComments = comments[postUrl] || [];
  const parentExists = existingComments.some(c => c.id === replyTo);
  if (!parentExists) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Parent comment not found' }) };
  }
}

const newComment = {
  id: crypto.randomBytes(16).toString('hex'),
  author: { ... },
  content: content,
  published: new Date().toISOString(),
  ...(replyTo ? { replyTo } : {})
};
```

**Template:** Two passes over the same flat array — root comments first, then their replies nested inside:

{% raw %}```njk
{% for comment in postComments %}
{% if not comment.replyTo %}
<article class="comment" id="comment-{{ comment.id }}">
  ...
  <div class="comment-replies">
    {% for reply in postComments %}
    {% if reply.replyTo == comment.id %}
    <article class="comment comment-reply">...</article>
    {% endif %}
    {% endfor %}
  </div>
</article>
{% endif %}
{% endfor %}
```
{% endraw %}

**Frontend:** The reply form POSTs to the same endpoint with the `replyTo` id in the body:

```javascript
body: JSON.stringify({
  content: content,
  postUrl: postUrl,
  replyTo: replyToId
})
```

## Join the IndieWeb

If this resonates with you, I encourage you to explore the [IndieWeb](https://indieweb.org/) movement! It's about owning your content, connecting personal sites sites, and building a better web together. You can get started on [omg.lol](https://home.omg.lol/referred-by/brennan), [NeoCities](https://neocities.org/()), or from scratch with something like my [11ty IndieWeb starter](https://github.com/brennanbrown/11ty-Indie-Web-Blog-Starter/tree/main).

### How to Comment Here with Your Own Site

Want to leave a comment using your IndieAuth-enabled website? It's easy! Just:

1. **Set up IndieAuth on your site**: Add the authorization and token endpoint links supplied by a current IndieAuth provider to your website's `<head>` (as shown earlier in this post). Depending on the provider, you may authenticate with a passkey, a password, or another method. `rel="me"` links are still useful for identity verification across sites, but they are not sufficient by themselves for current IndieAuth.

2. **Use your website URL**: In the comment form below, simply enter your full website URL (e.g., `https://yoursite.com`) and click "Sign In"

3. **Authenticate on your own domain**: You'll be redirected to authenticate using your own website: no third-party accounts needed!

That's it! Once authenticated, you can post comments that are verified as coming from your domain. This is the beauty of IndieAuth: your website becomes your identity.

Start small:
- Add IndieAuth to your site
- Set up webmentions
- Build your own comment system
- Join a webring, add some 88x31 badges!

Every step toward owning your digital presence is a victory for the open web.

## Conclusion

Right now, I've simply added the ability for people to add comments, but this technology and solution open doors for a lot of different implementations that simply require imagination and curiosity.

This is a bit of a moonshot project, but in the future, I would love to start an IndieWeb JAMstack literary journal or publication. I'm much more of a writer than I am a web developer (I got my degree in English instead of computer science, after all). And my favourite projects are the ones that are a hybrid of the humanities and sciences.

I really love the idea of people being able to freely submit their work and to collaboratively workshop and share in a space that isn't Google Docs or another corporate-owned silo with heavy surveillance and data exploitation.

I feel as though there's a lot of meat on this to chew on, like figuring out interesting ways to use handcoded HTML and CSS to make really interesting and creative zines.

And I understand that there's a lot of friction with these solutions right now, simply because they are rather obscure and niche, and a lot of people prioritize convenience over their privacy and freedom. But we're luckily seeing a shift in culture in the trade-off of expediency for our personhood and identity.

Maybe it's over-optimistic of me, and maybe I'm going to jinx it, but I truly feel that 2026 is going to be the year of the independent web. I feel as though there's a cascade and critical mass occurring of people who are going to discover that there are alternative, more ethical, and most importantly, more fun ways to use and create the Internet for all of us.

The tools are here. The community is growing. The only thing missing is you. What will you build?

## Resources

- [IndieAuth specification](https://indieauth.net/)
- [IndieWeb community](https://indieweb.org/)
- [Eleventy documentation](https://www.11ty.dev/)
- [Netlify Functions](https://www.netlify.com/products/functions)

---

*What do you think? Have you built your own comment system? What challenges did you face? Let me know in the comments below... oh wait, you can! Just use your website to sign in. 😊*
