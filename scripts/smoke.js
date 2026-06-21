// End-to-end smoke test of the SSO flow against the running app + mock IdP.
//
// Prereqs: MongoDB up, then in separate terminals:
//   npm run mock-idp      (mock IdP on :9000)
//   npm run seed          (tenant + connection pointing at the mock)
//   npm start             (app on :3000)
// Then: npm run smoke
//
// It logs in as the mock demo user, walks the full OIDC dance, and asserts the
// protected dashboard shows the user's email and tenant.
const jar = new Map();
function setFrom(res) {
  for (const [k, v] of res.headers) {
    if (k.toLowerCase() === 'set-cookie') {
      for (const part of v.split(/,(?=[^;]+=)/)) {
        const [pair] = part.split(';');
        const i = pair.indexOf('=');
        const name = pair.slice(0, i).trim();
        const val = pair.slice(i + 1).trim();
        if (val === '') jar.delete(name); else jar.set(name, val);
      }
    }
  }
}
const ch = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
async function go(url, opts = {}) {
  const res = await fetch(url, { ...opts, redirect: 'manual', headers: { ...(opts.headers || {}), cookie: ch() } });
  setFrom(res);
  return res;
}
const abs = (base, loc) => (loc.startsWith('http') ? loc : new URL(loc, base).toString());

(async () => {
  // 1) Start login at the app.
  let res = await go('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'email=alice@acme.com',
  });
  console.log('1. POST /auth/login ->', res.status);
  let loc = res.headers.get('location');
  if (res.status !== 302 || !loc?.startsWith('http://localhost:9000/auth')) throw new Error('expected IdP redirect, got ' + res.status + ' ' + loc);

  // 2) Follow the OIDC dance: GET redirects, and whenever we land on an HTML
  //    interaction page, parse + submit its form. Stop when we hit the app callback.
  let url = loc;
  for (let hops = 0; hops < 12; hops++) {
    res = await go(url);
    if (res.status >= 300 && res.status < 400) {
      loc = res.headers.get('location');
      if (loc.startsWith('http://localhost:3000/auth/callback')) { url = loc; break; }
      url = abs(url, loc);
      continue;
    }
    // 200 -> an interaction (login or consent) page; submit its form.
    const html = await res.text();
    const form = html.match(/<form[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/);
    if (!form) throw new Error('expected a form at ' + url);
    const action = form[1];
    const fields = [...form[2].matchAll(/name="([^"]+)"(?:[^>]*value="([^"]*)")?/g)];
    const body = new URLSearchParams();
    for (const [, name, value] of fields) {
      if (name === 'login') body.set(name, 'anyuser');
      else if (name === 'password') body.set(name, 'anypass');
      else body.set(name, value || '');
    }
    console.log('   submit form ->', action, '[' + [...body.keys()].join(',') + ']');
    res = await go(action, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString() });
    loc = res.headers.get('location');
    url = abs(action, loc);
  }
  console.log('2. completed IdP interaction -> callback:', url.slice(0, 70) + '...');

  // 3) App callback validates token, upserts user, redirects to /dashboard.
  res = await go(url);
  console.log('3. GET /auth/callback ->', res.status, '->', res.headers.get('location'));
  if (res.status !== 302 || res.headers.get('location') !== '/dashboard') {
    const body = await go('http://localhost:3000' + (res.headers.get('location') || '/'));
    throw new Error('callback did not reach /dashboard; landed: ' + (await body.text()).slice(0, 300));
  }

  // 4) Protected dashboard shows the identity + tenant.
  res = await go('http://localhost:3000/dashboard');
  const html = await res.text();
  const ok = res.status === 200 && html.includes('alice@acme.com') && html.includes('Acme Corp');
  console.log('4. GET /dashboard ->', res.status, '| has alice@acme.com & Acme Corp:', ok);
  if (!ok) { console.log(html.slice(0, 600)); throw new Error('dashboard content missing'); }

  console.log('\n✅ END-TO-END SSO FLOW PASSED');
})().catch((e) => { console.error('\n❌ FAILED:', e.message); process.exit(1); });
