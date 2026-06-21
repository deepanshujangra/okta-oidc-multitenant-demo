// Tiny server-side HTML helpers. No template engine — the POC's UI is
// intentionally minimal. `esc` guards against HTML injection from user/IdP data.

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 32rem;
           margin: 4rem auto; padding: 0 1rem; line-height: 1.5; }
    input[type=email] { width: 100%; padding: .6rem; font-size: 1rem; box-sizing: border-box; }
    button { margin-top: .8rem; padding: .6rem 1.2rem; font-size: 1rem; cursor: pointer; }
    .card { border: 1px solid #ddd; border-radius: 8px; padding: 1.5rem; }
    .muted { color: #666; font-size: .9rem; }
    dt { font-weight: 600; }
    dd { margin: 0 0 .6rem 0; }
    .err { color: #b00020; }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

module.exports = { esc, page };
