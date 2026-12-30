'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const E = process.env;
for (const k of ['BASE_URL', 'COMMUNITY_LINK'])
  if (!E[k]) { console.error('Falta configurar a variável ' + k); process.exit(1); }
// Sem as chaves, a página abre mas não vende. Sem senha de 12+ caracteres, o painel fica fechado.
const READY = !!(E.VENO_CLIENT_ID && E.VENO_CLIENT_SECRET && E.VENO_WEBHOOK_SECRET), ADMIN_OK = (E.ADMIN_PASSWORD || '').length >= 12;
const VENO = E.VENO_BASE || 'https://venopagments.com', BASE = E.BASE_URL.replace(/\/$/, '');
const CARD = E.CARD_ENABLED === '1';

// Para mudar preços, edite aqui (valores em centavos).
const TICKETS = [{ id: 1, cents: 99700 }]; // acesso ao robô Overlord FX (pagamento único)

const dir = E.DATA_DIR || './data'; fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, 'inscricoes.db'));
db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS orders(
 token TEXT PRIMARY KEY, ticket INTEGER, cents INTEGER, name TEXT, email TEXT, phone TEXT, method TEXT, request_number TEXT UNIQUE,
 pix TEXT, qr TEXT, checkout_url TEXT, status TEXT, created INTEGER, expires INTEGER, paid INTEGER, opened INTEGER)`);
// Coluna do download do robô (adicionada depois; ignora se já existe).
try { db.exec('ALTER TABLE orders ADD COLUMN downloaded INTEGER'); } catch {}
const byToken = db.prepare('SELECT * FROM orders WHERE token=?'), byReq = db.prepare('SELECT * FROM orders WHERE request_number=?');

async function veno(p, body) {
  const r = await fetch(VENO + p, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'X-Client-Id': E.VENO_CLIENT_ID, 'X-Client-Secret': E.VENO_CLIENT_SECRET },
    body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(`VenoPag HTTP ${r.status} ${r.headers.get('x-app-error-code') || ''} ${j.message || j.error || ''}`);
  return j;
}
// A consulta à VenoPag é a única fonte que libera (ou retira) o acesso.
async function sync(o) {
  const j = await veno('/api/consult-transaction?request_number=' + encodeURIComponent(o.request_number));
  let s = String(j.status || '');
  if (!s) throw new Error('Consulta sem status');
  if (s === 'confirmed' && Math.round(Number(j.amount) * 100) !== o.cents) { console.error('Valor divergente no pedido', o.request_number); s = 'review'; }
  db.prepare('UPDATE orders SET status=?, paid=CASE WHEN ?=\'confirmed\' THEN COALESCE(paid,?) ELSE paid END WHERE token=?').run(s, s, Date.now(), o.token);
  return byToken.get(o.token);
}
const eq = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
function validSig(raw, header) {
  if (!READY) return false;
  const m = /^t=(\d+),v1=([a-f0-9]{64})$/i.exec(header || '');
  if (!m || Math.abs(Date.now() / 1000 - m[1]) > 300) return false;
  return eq(m[2].toLowerCase(), crypto.createHmac('sha256', E.VENO_WEBHOOK_SECRET).update(m[1] + '.').update(raw).digest('hex'));
}
function validCpf(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += c[i] * (n + 1 - i); if ((s * 10 % 11) % 10 !== +c[n]) return false; }
  return true;
}
const hits = new Map();
function limited(key, max, ms) {
  const now = Date.now(); if (hits.size > 20000) hits.clear();
  const a = (hits.get(key) || []).filter(t => now - t < ms); hits.set(key, a);
  if (a.length >= max) return true;
  a.push(now); return false;
}
const ip = q => String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',').pop().trim();
function read(q) { return new Promise((ok, no) => { const c = []; let n = 0; q.on('data', d => { n += d.length; if (n > 65536) { no(new Error('grande')); q.destroy(); } else c.push(d); }); q.on('end', () => ok(Buffer.concat(c))); q.on('error', no); }); }
const H = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'" };
function send(r, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  r.writeHead(code, { ...H, 'Content-Type': type, 'Cache-Control': 'no-store', ...extra }); r.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
const view = o => ({ status: o.status, ticket: o.ticket, cents: o.cents, method: o.method, expires: o.expires,
  ...(o.status === 'pending' ? { pix: o.pix, qr: o.qr, checkout_url: o.checkout_url } : {}) });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function create(q, r) {
  if (!READY) return send(r, 503, { error: 'As vendas ainda não abriram. Volte em breve.' });
  if (limited('c' + ip(q), 10, 600000)) return send(r, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
  let b; try { b = JSON.parse(await read(q)); } catch { return send(r, 400, { error: 'Dados inválidos.' }); }
  const t = TICKETS.find(x => x.id === Number(b?.ticket)), name = String(b?.name || '').trim().slice(0, 100), email = String(b?.email || '').trim().slice(0, 150);
  const phone = String(b?.phone || '').replace(/\D/g, ''), cpf = String(b?.cpf || '').replace(/\D/g, ''), method = b?.method === 'credit_card' ? 'credit_card' : 'pix';
  const bad = !t ? 'Atualize a página e tente de novo.' : name.split(/\s+/).length < 2 ? 'Digite seu nome completo.' : !/^\S+@\S+\.\S+$/.test(email) ? 'Confira o e-mail.' :
    !/^\d{10,13}$/.test(phone) ? 'Confira o WhatsApp com DDD.' : !validCpf(cpf) ? 'Confira o CPF.' : b.accept !== true ? 'Marque que você leu o aviso de risco.' :
    method === 'credit_card' && !CARD ? 'Cartão indisponível no momento.' : '';
  if (bad) return send(r, 400, { error: bad });
  try {
    const j = await veno('/api/cashin', { amount: t.cents / 100, name, document: cpf, email, phone, payment_method: method,
      description: 'Robo Overlord FX', webhook_url: BASE + '/webhook/venopag' });
    const checkout = /^https:\/\//.test(j.checkout_url || '') ? j.checkout_url : '';
    if (!j.request_number || (method === 'pix' ? !j.copyPaste : !checkout)) throw new Error('Resposta incompleta da VenoPag');
    const token = crypto.randomBytes(24).toString('base64url'), now = Date.now();
    // O CPF vai só para a VenoPag; não fica guardado aqui.
    db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)').run(token, t.id, t.cents, name, email, phone, method, String(j.request_number),
      j.copyPaste || '', String(j.qr_img || '').replace(/^data:image\/png;base64,/, ''), checkout, 'pending', now, now + (Number(j.expire_minutes) || 30) * 60000);
    send(r, 201, { token });
  } catch (e) { console.error('Criar cobrança:', e.message); send(r, 502, { error: 'Não consegui gerar o pagamento agora. Tente de novo em instantes.' }); }
}
function admin(r) {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created DESC LIMIT 500').all();
  const s = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(cents),0) t FROM orders WHERE status='confirmed'").get();
  const L = { pending: 'Aguardando', confirmed: 'Pago', expired: 'Expirado', canceled: 'Cancelado', refunded: 'Devolvido', contested: 'Contestado', chargedback: 'Estornado', review: 'Conferir valor' };
  const d = x => x ? new Date(x).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '-';
  send(r, 200, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Vendas</title>
<style>body{font:15px system-ui;margin:20px;background:#101513;color:#eee}div{overflow:auto}table{border-collapse:collapse;white-space:nowrap}td,th{padding:9px 14px 9px 0;text-align:left;border-bottom:1px solid #333}</style>
<h1>Vendas Overlord FX</h1><p>${s.n} vendas pagas, total de ${brl(s.t)} (sem descontar taxas)</p><div><table><tr><th>Data<th>Situação<th>Valor<th>Forma<th>Nome<th>WhatsApp<th>E-mail<th>Pago em<th>Abriu a liberação<th>Baixou o robô<th>Código VenoPag</tr>
${rows.map(o => `<tr><td>${d(o.created)}<td>${esc(L[o.status] || o.status)}<td>${brl(o.cents)}<td>${o.method === 'pix' ? 'Pix' : 'Cartão'}<td>${esc(o.name)}<td>${esc(o.phone)}<td>${esc(o.email)}<td>${d(o.paid)}<td>${d(o.opened)}<td>${d(o.downloaded)}<td>${esc(o.request_number)}</tr>`).join('')}</table></div></html>`, 'text/html; charset=utf-8');
}
const FILES = { '/app.js': 'text/javascript', '/liberacao.js': 'text/javascript', '/poster.jpg': 'image/jpeg', '/painel.jpg': 'image/jpeg', '/display.woff2': 'font/woff2', '/t400.woff2': 'font/woff2', '/t600.woff2': 'font/woff2', '/logo.webp': 'image/webp', '/icone.png': 'image/png', '/capa.jpg': 'image/jpeg', '/grafico.jpg': 'image/jpeg', '/grafico.webp': 'image/webp', '/g-saidas.webp': 'image/webp', '/g-plano.webp': 'image/webp', '/g-painel.webp': 'image/webp' };
// Vídeo de apresentação, com suporte a Range (iPhone e Safari exigem).
function video(q, r) {
  const f = __dirname + '/public/tutorial.mp4', size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || '');
  const base = { ...H, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' };
  if (!m) { r.writeHead(200, { ...base, 'Content-Length': size }); return fs.createReadStream(f).pipe(r); }
  let a = m[1] === '' ? size - Number(m[2]) : Number(m[1]), b = m[1] !== '' && m[2] !== '' ? Number(m[2]) : size - 1;
  if (!(a >= 0 && a <= b && b < size)) { r.writeHead(416, { ...base, 'Content-Range': 'bytes */' + size }); return r.end(); }
  r.writeHead(206, { ...base, 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
  fs.createReadStream(f, { start: a, end: b }).pipe(r);
}
const ROBO = __dirname + '/privado/OverlordFX.ex5';
http.createServer(async (q, r) => {
  try {
    const p = q.url.split('?')[0], get = q.method === 'GET'; let m;
    if (get && (p === '/' || /^\/pedido\/[\w-]{32}$/.test(p))) return send(r, 200, fs.readFileSync(__dirname + '/public/index.html'), 'text/html; charset=utf-8');
    if (get && FILES[p]) return send(r, 200, fs.readFileSync(__dirname + '/public' + p), FILES[p], { 'Cache-Control': 'public, max-age=3600' });
    if (get && p === '/saude') return send(r, 200, { ok: true });
    if (get && p === '/tutorial.mp4') return video(q, r);
    // Página de liberação e download do robô: só com pagamento confirmado.
    if (get && (m = /^\/liberacao\/([\w-]{32})$/.exec(p))) {
      const o = byToken.get(m[1]); if (o?.status !== 'confirmed') return send(r, 302, '', 'text/plain', { Location: o ? '/pedido/' + o.token : '/' });
      db.prepare('UPDATE orders SET opened=COALESCE(opened,?) WHERE token=?').run(Date.now(), o.token);
      return send(r, 200, fs.readFileSync(__dirname + '/public/liberacao.html', 'utf8').replaceAll('__TOKEN__', o.token), 'text/html; charset=utf-8', { 'X-Robots-Tag': 'noindex' });
    }
    if (get && (m = /^\/baixar\/([\w-]{32})$/.exec(p))) {
      const o = byToken.get(m[1]); if (o?.status !== 'confirmed') return send(r, 302, '', 'text/plain', { Location: o ? '/pedido/' + o.token : '/' });
      if (limited('d' + o.token, 30, 3600000)) return send(r, 429, 'Muitos downloads. Tente de novo mais tarde.', 'text/plain; charset=utf-8');
      db.prepare('UPDATE orders SET downloaded=COALESCE(downloaded,?) WHERE token=?').run(Date.now(), o.token);
      return send(r, 200, fs.readFileSync(ROBO), 'application/octet-stream', { 'Content-Disposition': 'attachment; filename="OverlordFX.ex5"' });
    }
    if (get && (m = /^\/preset\/([\w-]{32})$/.exec(p))) {
      const o = byToken.get(m[1]); if (o?.status !== 'confirmed') return send(r, 302, '', 'text/plain', { Location: o ? '/pedido/' + o.token : '/' });
      if (limited('p' + o.token, 30, 3600000)) return send(r, 429, 'Muitos downloads. Tente de novo mais tarde.', 'text/plain; charset=utf-8');
      return send(r, 200, fs.readFileSync(__dirname + '/privado/OverlordFX.set'), 'application/octet-stream', { 'Content-Disposition': 'attachment; filename="OverlordFX.set"' });
    }
    if (get && p === '/api/config') return send(r, 200, { tickets: TICKETS, card: CARD, support: (E.SUPPORT_WHATSAPP || '').replace(/\D/g, '') });
    if (q.method === 'POST' && p === '/api/pedidos') return await create(q, r);
    if (get && (m = /^\/api\/pedidos\/([\w-]{32})$/.exec(p))) {
      let o = byToken.get(m[1]); if (!o) return send(r, 404, { error: 'Pedido não encontrado.' });
      // Reserva caso o webhook atrase: consulta no máximo a cada 8 segundos.
      if (['pending', 'expired'].includes(o.status) && !limited('s' + o.token, 1, 8000)) o = await sync(o).catch(e => (console.error('Consulta:', e.message), o));
      return send(r, 200, view(o));
    }
    if (get && (m = /^\/entrar\/([\w-]{32})$/.exec(p))) {
      const o = byToken.get(m[1]); if (o?.status !== 'confirmed') return send(r, 302, '', 'text/plain', { Location: o ? '/pedido/' + o.token : '/' });
      return send(r, 302, '', 'text/plain', { Location: E.COMMUNITY_LINK + (E.COMMUNITY_LINK.includes('wa.me/') ? '?text=' + encodeURIComponent('Comprei o robô Overlord FX e preciso de ajuda. Nome: ' + o.name + '. Pedido: ' + o.request_number) : '') });
    }
    if (q.method === 'POST' && p === '/webhook/venopag') {
      const raw = await read(q); if (!validSig(raw, q.headers['x-veno-signature'])) return send(r, 401, { ok: false });
      const o = byReq.get(String(JSON.parse(raw).request_number || '')); if (!o) return send(r, 404, { ok: false });
      await sync(o); return send(r, 200, { ok: true });
    }
    if (get && p === '/admin') {
      if (!ADMIN_OK) return send(r, 503, 'Configure ADMIN_PASSWORD no servidor, com 12 caracteres ou mais.', 'text/plain; charset=utf-8');
      const [u, ...w] = Buffer.from((q.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString().split(':');
      if (q.headers.authorization && limited('a' + ip(q), 60, 600000)) return send(r, 429, 'Aguarde alguns minutos.', 'text/plain; charset=utf-8');
      if (u !== 'admin' || !eq(w.join(':'), E.ADMIN_PASSWORD)) return send(r, 401, 'Acesso restrito', 'text/plain; charset=utf-8', { 'WWW-Authenticate': 'Basic realm="Vendas"' });
      return admin(r);
    }
    send(r, 404, { error: 'Não encontrado' });
  } catch (e) { console.error(e.message); if (!r.headersSent) send(r, 500, { error: 'Erro interno' }); }
}).listen(E.PORT || 3000, () => console.log('Site no ar na porta ' + (E.PORT || 3000)));
