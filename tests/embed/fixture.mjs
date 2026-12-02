// Local-only fake provider and cross-site host. Never use this server in production.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const app = 'http://127.0.0.1:3205';
const grants = new Set();
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:3206');
  if (url.pathname === '/health') { res.end('ok'); return; }
  if (url.pathname === '/host') {
    const opaque = url.searchParams.has('opaque');
    const sandbox = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox';
    const frame = opaque
      ? `<iframe title="Campus" srcdoc="&lt;iframe title='Application' src='${app}/login?embed=1' style='width:100%;height:900px;border:0'&gt;&lt;/iframe&gt;" sandbox="${sandbox}" style="width:100%;height:950px;border:0"></iframe>`
      : `<iframe title="Application" src="${app}/login?embed=1" sandbox="${sandbox} allow-same-origin" style="width:100%;height:950px;border:0"></iframe>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>Cross-site host</title>${frame}`);
    return;
  }
  if (url.pathname === '/api/v1/connect/authorize') {
    const redirect = new URL(url.searchParams.get('redirect_uri'));
    if (redirect.href !== `${app}/auth/sealchat/callback` || url.searchParams.get('client_id') !== 'scc_browser_test') {
      res.writeHead(400); res.end('invalid request'); return;
    }
    const code = randomBytes(24).toString('hex');
    grants.add(code);
    redirect.searchParams.set('state', url.searchParams.get('state'));
    redirect.searchParams.set('code', code);
    // Require confirmation so the browser test can inspect the top-level popup.
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>Mock SealChat</title><a href="${redirect.href.replaceAll('&', '&amp;')}">确认登录</a>`);
    return;
  }
  if (url.pathname === '/api/v1/connect/token' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    const valid = input.client_id === 'scc_browser_test' && input.client_secret === 'scs_browser_test' &&
      input.redirect_uri === `${app}/auth/sealchat/callback` && grants.delete(input.code);
    res.writeHead(valid ? 200 : 400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(valid ? { sub: 'browser_user', username: 'browser_alice', nickname: 'Browser Alice',
      clientId: 'scc_browser_test', intent: 'login' } : { error: 'invalid_grant' }));
    return;
  }
  res.writeHead(404); res.end();
});
server.listen(3206, '127.0.0.1');
process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());
