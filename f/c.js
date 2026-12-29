// كشف حساب العميل (لايف، قراءة بس): f/c.html?t=<رمز>. مفيهاش أي رابط لبرنامج الحسابات.
import { tafqeet } from './tafqeet.js?v=202612292100';
const { createClient } = window.supabase, C = window.VET_CONFIG;
const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), qty = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 3 });
const L = 'ar-EG-u-nu-latn', tk = (new URLSearchParams(location.search).get('t') || '').trim();
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const dayNo = s => Math.round(Date.parse(s + 'T12:00:00Z') / 864e5), ago = s => dayNo(today()) - dayNo(s);
const dt = (s, o) => new Date(s + 'T12:00:00Z').toLocaleDateString(L, { timeZone: 'UTC', ...o }), long = s => dt(s, { day: 'numeric', month: 'long', year: 'numeric' }), short = s => dt(s, { day: 'numeric', month: 'long', ...(s.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
const since = s => { const n = ago(s); return n <= 0 ? 'النهارده' : n === 1 ? 'امبارح' : n === 2 ? 'من يومين' : n <= 10 ? `من ${n} أيام` : n < 100 ? `من ${n} يوم` : short(s); };
const K = { inv: 'فاتورة', pay: 'دفعة منك', disc: 'خصم ليك', charge: 'مبلغ عليك', refund: 'فلوس رجّعناهالك', buy: 'بضاعة خدناها منك', buyret: 'بضاعة رجّعناهالك', spay: 'فلوس دفعناهالك', serv: 'مبلغ ليك عندنا', xfer: 'تحويل حساب' };
const PER = [['m', 'الشهر ده'], ['q', 'آخر 3 شهور'], ['all', 'من الأول']];
let D = null, per = 'q', lastOk = 0, busy = false, all = false; const open = new Set();
const fail = () => { document.title = 'اللينك مش شغال'; $('#app').innerHTML = '<div class="msg">اللينك ده مش شغال.<br>كلّمنا نبعتلك لينك جديد.</div>'; };
const side = v => Math.abs(v) < .005 ? '' : v > 0 ? 'عليك' : 'ليك';

function draw() {
  const bal = Number(D.balance), z = Math.abs(bal) < .005; let op = Number(D.opening), from = D.from, M = D.moves.map((m, i) => ({ ...m, amt: Number(m.amt), id: m.k + m.at + i }));
  if (per === 'm') { from = today().slice(0, 8) + '01'; op += M.filter(m => m.d < from).reduce((a, m) => a + m.amt, 0); M = M.filter(m => m.d >= from); }
  else if (per === 'all' && M.length) from = M[0].d;
  let run = op, dr = 0, cr = 0; const has = M.some(m => m.lines?.length);
  const b = v => `${money(Math.abs(v))}${v < -.004 ? '<span class="sm c" dir="rtl">ليك</span>' : ''}`;
  const rows = M.map(m => { run += m.amt; m.amt > 0 ? dr += m.amt : cr -= m.amt; const g = m.lines?.length, on = g && (all || open.has(m.id));
    const t = K[m.k] || 'حركة', sub = [m.k === 'charge' ? m.note : '', m.k === 'pay' && m.no ? `مع فاتورة ${m.no}` : '', m.for ? `باسم ${m.for}` : ''].filter(Boolean).map(esc).join('، ');
    const name = t + (['inv', 'buy', 'buyret'].includes(m.k) && m.no ? ` رقم ${esc(m.no)}` : '');
    return `<tr class="${on ? 'has' : ''}"><td class="dt wide">${short(m.d)}</td><td><span class="k">${g ? `<button data-o="${esc(m.id)}" aria-expanded="${!!on}">${name}</button>` : name}</span><span class="sm nar">${short(m.d)}</span>${sub ? `<span class="sm">${sub}</span>` : ''}</td><td class="n">${m.amt > 0 ? money(m.amt) : ''}</td><td class="n c">${m.amt < 0 ? money(-m.amt) : ''}</td><td class="n bal">${b(run)}</td></tr>`
      + (on ? `<tr class="it"><td colspan="5"><table><thead><tr><th>الصنف</th><th class="n">العدد</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>${m.lines.map(l => `<tr><td>${esc(l.n)}</td><td class="n">${qty(l.q)}</td><td class="n">${money(l.p)}</td><td class="n">${money(l.q * l.p)}</td></tr>`).join('')}${m.disc ? `<tr><td colspan="3">خصم على الفاتورة</td><td class="n c">${money(m.disc)}</td></tr>` : ''}</tbody></table></td></tr>` : ''); }).join('');
  const tel = p => String(p || '').replace(/[^\d+]/g, ''), wa = p => { const d = tel(p).replace('+', ''); return d.startsWith('0') ? '2' + d : d; };
  const acc = D.acc?.phone ? D.acc : null, ph = acc?.phone || C.MANAGER_PHONE, who = acc?.name || C.MANAGER_NAME;
  document.title = `كشف حساب ${D.name}`;
  $('#app').innerHTML = `<div class="tools"><div class="per" role="group" aria-label="المدة">${PER.map(([k, t]) => `<button data-p="${k}" class="${per === k ? 'on' : ''}" aria-pressed="${per === k}">${t}</button>`).join('')}</div><div class="act">${has ? `<button class="pdf" id="al" aria-pressed="${all}">${all ? 'خبّي الأصناف' : 'ورّيني الأصناف'}</button>` : ''}<button class="pdf" id="pr">احفظ PDF أو اطبع</button></div></div>
    <main class="sheet">
      <header class="head"><img src="../img/logo.jpg" alt=""><div class="co"><b>${esc(C.COMPANY)}</b><span>أمانة وضمان وجودة</span></div><h1>كشف حساب</h1></header>
      <div class="bar2"></div>
      <div class="who"><b>${esc(D.name)}</b><span>من ${long(from)} لحد ${long(today())}</span></div>
      <section class="due"><div class="l"><span>${z ? 'الحساب خالص' : bal > 0 ? 'المطلوب منك' : 'ليك عندنا'}</span><b class="${bal < -.004 ? 'cr' : ''}">${money(Math.abs(bal))} <small>جنيه</small></b></div>
        ${z ? '<p>مفيش عليك حاجة، شكرًا ليك.</p>' : `<p>${tafqeet(bal)}</p>`}${D.last_pay ? `<p>آخر دفعة منك ${money(D.last_pay.amt)} جنيه، ${since(D.last_pay.d)}</p>` : ''}</section>
      <table><thead><tr><th class="wide">التاريخ</th><th>البيان</th><th class="n">عليك</th><th class="n">ليك</th><th class="n">الباقي</th></tr></thead><tbody>
        <tr class="op"><td class="wide">${short(from)}</td><td>رصيد سابق</td><td class="n"></td><td class="n"></td><td class="n bal">${b(op)}</td></tr>
        ${rows || '<tr><td colspan="5" class="none">مفيش حركة في المدة دي</td></tr>'}
        <tr class="tot"><td class="wide"></td><td>الإجمالي</td><td class="n">${money(dr)}</td><td class="n c">${money(cr)}</td><td class="n bal"><span>${money(Math.abs(run))}</span>${side(run) ? `<span class="sm" dir="rtl">${side(run)}</span>` : ''}</td></tr></tbody></table>
      <div class="foot"><span id="lv"></span><span>لو في رقم مش مظبوط، كلّم ${esc(who || 'الحسابات')} <bdi dir="ltr">${esc(ph || '')}</bdi></span></div>
    </main>
    ${ph ? `<nav class="call"><a class="m" target="_blank" rel="noopener" href="https://wa.me/${wa(ph)}?text=${encodeURIComponent(`السلام عليكم، أنا ${D.name}. عندي سؤال عن كشف حسابي.`)}">واتساب الحسابات</a><a href="tel:${tel(ph)}">اتصل بالحسابات</a></nav>` : ''}`;
  live(true);
}
const live = ok => { const l = $('#lv'); if (!l) return; l.className = ok ? '' : 'off'; l.textContent = ok ? `محدّث لحد ${new Date(lastOk).toLocaleString(L, { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}` : 'النت فاصل، الأرقام دي من آخر مرة فتحت'; };

async function load(force) {
  if (busy) return; busy = true;
  try {
    const { data, error } = await sb.rpc('public_customer_account', { p_token: tk, p_days: per === 'all' ? 1500 : 90, p_ver: force ? null : D?.v || null });
    if (error) throw error; if (!data) { D = null; return fail(); }
    lastOk = Date.now(); if (data.same) return live(true);
    D = data; const y = scrollY; draw(); scrollTo(0, y);
  } catch (e) { console.warn(e); if (D) live(false); else $('#app').innerHTML = '<div class="msg">النت ضعيف، مقدرناش نفتح حسابك.<br><button class="pdf" id="re">جرّب تاني</button></div>'; }
  finally { busy = false; }
}
const redraw = () => { const y = scrollY; draw(); scrollTo(0, y); };
$('#app').onclick = async e => {
  const o = e.target.closest('[data-o]'), p = e.target.closest('[data-p]');
  if (o) { const id = o.dataset.o; if (all) { D.moves.forEach((m, i) => open.add(m.k + m.at + i)); all = false; } open.has(id) ? open.delete(id) : open.add(id); redraw(); [...document.querySelectorAll('[data-o]')].find(x => x.dataset.o === id)?.focus({ preventScroll: true }); return; }
  if (p) { const was = per; per = p.dataset.p; if ((was === 'all') !== (per === 'all')) { open.clear(); await load(true); if (D) redraw(); } else redraw(); return; }
  if (e.target.id === 'al') { all = !all; open.clear(); redraw(); return; }
  if (e.target.id === 're') { load(true); return; }
  if (e.target.id === 'pr') window.print();
};
if (!/^[a-f0-9]{48}$/.test(tk)) fail();
else { load(); setInterval(() => { if (!document.hidden) load(); }, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); }); }
