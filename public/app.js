const $ = i => document.getElementById(i), brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: c % 100 ? 2 : 0 });
const show = id => { ['home', 'form', 'order'].forEach(x => $(x).hidden = x !== id); scrollTo(0, 0); };
const store = { get() { try { return localStorage.pedido; } catch { return ''; } }, set(v) { try { localStorage.pedido = v; } catch {} } };
let pick, timer;
const token = (location.pathname.match(/^\/pedido\/([\w-]{32})$/) || [])[1];
async function init() {
  const c = await (await fetch('/api/config')).json();
  for (const t of c.tickets) {
    const b = document.createElement('button'); b.className = 't';
    b.innerHTML = '<span class="n" aria-hidden="true">FOREX</span><span class="i"><b>Taxa de inscrição</b><div class="v">' + brl(t.cents) + '</div>Garantir minha inscrição</span>';
    b.onclick = () => { pick = t; $('ft').textContent = 'Inscrição: ' + brl(t.cents); $('er').textContent = ''; show('form'); $('name').focus(); }; $('tk').append(b);
  }
  $('pay').hidden = !c.card;
  if (c.support) { $('sp').hidden = false; $('sl').href = 'https://wa.me/' + c.support; }
  if (token) { store.set(token); show('order'); check(); } else { show('home'); if (store.get()) { $('mine').hidden = false; $('mine').href = '/pedido/' + store.get(); } }
}
$('back').onclick = () => show('home');
$('f').onsubmit = async e => {
  e.preventDefault(); $('go').disabled = true; $('go').textContent = 'Gerando pagamento...'; $('er').textContent = '';
  try {
    const r = await fetch('/api/pedidos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket: pick.id, name: $('name').value, email: $('email').value,
      phone: $('phone').value, cpf: $('cpf').value, method: document.querySelector('[name=m]:checked').value, accept: $('ac').checked }) }), j = await r.json();
    if (!r.ok) throw new Error(j.error); location.href = '/pedido/' + j.token; return;
  } catch (x) { $('er').textContent = x instanceof TypeError ? 'Sem conexão. Tente de novo.' : x.message; }
  $('go').disabled = false; $('go').textContent = 'Ir para o pagamento';
};
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('cp').value); } catch { $('cp').select(); document.execCommand('copy'); } $('copy').textContent = 'Código copiado'; setTimeout(() => $('copy').textContent = 'Copiar código Pix', 2500); };
async function check() {
  clearTimeout(timer); let o;
  try { const r = await fetch('/api/pedidos/' + token); o = await r.json(); if (r.status === 404) o.status = 'missing'; else if (!r.ok) throw 0; } catch { timer = setTimeout(check, 5000); return; }
  const s = o.status, T = {
    pending: ['Falta só o pagamento', 'Inscrição no Copy Evolute, ' + brl(o.cents) + '. Assim que o pagamento cair, o botão de ativação aparece aqui. Deixe esta página aberta.'],
    confirmed: ['Pagamento confirmado', 'Seu acesso está liberado. Toque no botão para baixar o robô e ver o passo a passo de instalação. Guarde este link: ele é o seu acesso.'],
    expired: ['Este pagamento expirou', 'Gere um novo para garantir sua inscrição. Se você já pagou, aguarde nesta página.'], canceled: ['Pagamento cancelado', 'Você pode fazer a inscrição de novo.'],
    refunded: ['Valor devolvido', 'Esta inscrição não dá mais acesso.'], missing: ['Pedido não encontrado', 'Confira o endereço ou faça sua inscrição.'] }[s] || ['Pagamento em análise', 'Fale com o suporte para conferir este pedido.'];
  $('ot').textContent = T[0]; $('om').textContent = T[1];
  $('px').hidden = !(s === 'pending' && o.method === 'pix'); $('card').hidden = !(s === 'pending' && o.checkout_url && o.method !== 'pix');
  if (!$('px').hidden && $('cp').value !== o.pix) { $('cp').value = o.pix; $('qr').hidden = !o.qr; if (o.qr) $('qr').src = 'data:image/png;base64,' + o.qr; }
  if (!$('card').hidden) $('card').href = o.checkout_url;
  $('join').hidden = s !== 'confirmed'; if (s === 'confirmed') $('join').href = '/liberacao/' + token;
  $('wa').hidden = s !== 'confirmed'; if (s === 'confirmed') $('wa').href = '/entrar/' + token;
  $('again').hidden = !['expired', 'canceled', 'refunded', 'missing'].includes(s);
  if (s === 'pending' || s === 'expired') timer = setTimeout(check, s === 'pending' ? 4000 : 15000);
}
init().catch(() => { show('home'); $('tk').textContent = 'Não consegui carregar a inscrição. Atualize a página.'; });
