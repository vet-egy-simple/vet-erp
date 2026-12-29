// حساب العميل (لايف، قراءة بس): f/c.html?t=<رمز>. مفيهاش أي رابط لبرنامج الحسابات.
const { createClient } = window.supabase, C = window.VET_CONFIG;
const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const L = 'ar-EG-u-nu-latn', tk = (new URLSearchParams(location.search).get('t') || '').trim();
const cairo = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
const dayNo = s => Math.round(Date.parse(s + 'T12:00:00Z') / 864e5), ago = s => dayNo(cairo(new Date())) - dayNo(s);
const day = s => { const n = ago(s), d = new Date(s + 'T12:00:00Z'), f = d.toLocaleDateString(L, { weekday: 'long', day: 'numeric', month: 'long', ...(s.slice(0, 4) === cairo(new Date()).slice(0, 4) ? {} : { year: 'numeric' }), timeZone: 'UTC' }); return n === 0 ? 'النهارده' : n === 1 ? 'امبارح' : f; };
const since = s => { const n = ago(s); return n <= 0 ? 'النهارده' : n === 1 ? 'امبارح' : n === 2 ? 'من يومين' : n <= 10 ? `من ${n} أيام` : `من ${n} يوم`; };
// كل حركة بالبلدي: [الأيقونة، الكلام]
const K = { inv: ['📦', 'خدت بضاعة'], pay: ['💵', 'دفعت'], disc: ['🎁', 'خصمنالك'], charge: ['📝', 'مبلغ اتحسب عليك'], refund: ['↩️', 'رجّعنالك فلوس'], buy: ['🚚', 'خدنا منك بضاعة'], buyret: ['↩️', 'رجّعنالك بضاعة'], spay: ['💸', 'دفعنالك'], serv: ['🧾', 'ليك عندنا حساب'], xfer: ['🔁', 'تحويل حساب'] };
const GOODS = ['inv', 'buy', 'buyret'];
let D = null, tab = 'all', days = 90, lastOk = 0, open = new Set(), busy = false;
const fail = () => { document.title = 'اللينك مش شغال'; $('#app').innerHTML = '<div class="msg">اللينك ده مش شغال.<br>كلّمنا نبعتلك لينك جديد.</div>'; };

function draw() {
  const b = Number(D.balance), z = Math.abs(b) < .005; let run = Number(D.opening);
  const M = D.moves.map((m, i) => { const amt = Number(m.amt); run += amt; return { ...m, amt, run, id: m.k + m.at + i }; });
  const tot = {}; M.forEach(m => { const k = m.k === 'xfer' ? (m.amt > 0 ? 'xfer+' : 'xfer-') : m.k; tot[k] = (tot[k] || 0) + m.amt; });
  const op = Number(D.opening), SUM = [['inv', 'خدت بضاعة بـ'], ['charge', 'مبالغ اتحسبت عليك'], ['refund', 'رجّعنالك فلوس'], ['buyret', 'رجّعنالك بضاعة بـ'], ['spay', 'دفعنالك'], ['xfer+', 'تحويل اتحسب عليك'], ['pay', 'دفعت'], ['disc', 'خصمنالك'], ['buy', 'خدنا منك بضاعة بـ'], ['serv', 'ليك عندنا حساب'], ['xfer-', 'تحويل اتشال من عليك']];
  const left = v => Math.abs(v) < .005 ? 'الحساب خلص' : v > 0 ? `بقى عليك ${num(v)}` : `بقى ليك ${num(-v)}`;
  const row = m => { const [ic, t] = K[m.k] || ['•', 'حركة'], g = m.lines?.length, on = open.has(m.id);
    const sub = [m.k === 'charge' && m.note ? esc(m.note) : '', m.k === 'inv' && m.no ? `فاتورة رقم ${esc(m.no)}` : m.k === 'pay' && m.no ? `مع فاتورة ${esc(m.no)}` : '', m.for ? `لـ ${esc(m.for)}` : ''].filter(Boolean).join(' · ');
    const body = `<span class="ic" aria-hidden="true">${ic}</span><span class="x"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}${g ? `<em>${on ? 'اقفل' : m.k === 'inv' ? 'دوس تشوف خدت إيه' : 'دوس تشوف التفاصيل'}</em>` : ''}</span><span class="a"><b>${num(Math.abs(m.amt))}</b><small>${left(m.run)}</small></span>`;
    return `<div class="r ${m.amt < 0 ? 'm' : ''}">${g ? `<button class="top" data-o="${esc(m.id)}" aria-expanded="${on}">${body}</button><div class="ls" ${on ? '' : 'hidden'}>${m.lines.map(l => `<div><span>${esc(l.n)}<small>${num(l.q)} × ${num(l.p)} جنيه</small></span><b>${num(l.q * l.p)}</b></div>`).join('')}${m.disc ? `<div><span>خصم</span><b>− ${num(m.disc)}</b></div>` : ''}<div class="tt"><span>الإجمالي</span><b>${num(Math.abs(m.amt))} جنيه</b></div></div>` : `<div class="top">${body}</div>`}</div>`; };
  const show = M.filter(m => tab === 'all' || (tab === 'g') === GOODS.includes(m.k)).reverse();
  let ld = ''; const list = show.map(m => { const h = m.d !== ld ? `<div class="day">${day(ld = m.d)}</div>` : ''; return h + row(m); }).join('');
  const tel = p => String(p || '').replace(/[^\d+]/g, ''), wa = p => { let d = tel(p).replace('+', ''); if (d.startsWith('0')) d = '2' + d; return d; };
  const acc = D.acc?.phone ? D.acc : null, mg = C.MANAGER_PHONE, w = acc?.phone || mg;
  document.title = 'حساب ' + D.name;
  $('#app').innerHTML = `<header class="h"><img src="../img/logo.jpg" alt=""><div><span>${esc(C.COMPANY)}</span><b>أهلًا ${esc(D.name)}</b></div></header>
    <section class="now ${z ? 'z' : b < 0 ? 'cr' : ''}"><div class="t">${z ? 'حسابك خالص' : b > 0 ? 'اللي عليك دلوقتي' : 'ليك عندنا دلوقتي'}</div><div class="v">${z ? '✓ مفيش عليك حاجة' : `${num(Math.abs(b))} <small>جنيه</small>`}</div>
      ${D.last_pay ? `<div class="s">آخر مرة دفعت: <b>${num(D.last_pay.amt)} جنيه</b>، ${since(D.last_pay.d)}</div>` : ''}</section>
    <div class="live" id="lv"></div>
    <h2>الحساب جه منين؟</h2>
    <section class="card sum"><div class="${op > 0 ? 'p' : 'm'}"><span>${op < -.004 ? 'كان ليك من قبل كده' : 'كان عليك من قبل كده'}</span><b>${num(Math.abs(op))}</b></div>
      ${SUM.filter(([k]) => Math.abs(tot[k] || 0) > .004).map(([k, t]) => `<div class="${tot[k] > 0 ? 'p' : 'm'}"><span>${t}</span><b>${tot[k] > 0 ? '+' : '−'} ${num(Math.abs(tot[k]))}</b></div>`).join('')}
      <div class="e"><span>${z ? 'يبقى الحساب' : b > 0 ? 'يبقى عليك' : 'يبقى ليك'}</span><b>${z ? 'خالص' : num(Math.abs(b)) + ' جنيه'}</b></div></section>
    <h2>كل اللي حصل</h2>
    <div class="tabs">${[['all', 'كله'], ['g', 'البضاعة'], ['m', 'الفلوس']].map(([k, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}">${t}</button>`).join('')}</div>
    ${list || '<div class="card none">مفيش حاجة هنا لسه</div>'}
    ${D.older ? '<button class="big" id="old">هات الأقدم</button>' : ''}
    ${M.length ? '<button class="big" id="pr">🖨 اطبع الحساب أو احفظه PDF</button>' : ''}
    <div class="none" style="padding:10px">لو في رقم مش مظبوط، كلّمنا نراجعه معاك.</div>
    <nav class="bar">${w ? `<a class="g" target="_blank" rel="noopener" href="https://wa.me/${wa(w)}?text=${encodeURIComponent(`السلام عليكم، أنا ${D.name}. عندي سؤال عن حسابي.`)}">💬 ابعت واتساب<small>للحسابات</small></a>` : ''}${acc ? `<a href="tel:${tel(acc.phone)}">📞 كلّم الحسابات<small>${esc(acc.name)}</small></a>` : mg ? `<a href="tel:${tel(mg)}">📞 كلّم المدير<small>${esc(C.MANAGER_NAME || '')}</small></a>` : ''}</nav>`;
  live(true);
}
const live = ok => { const l = $('#lv'); if (!l) return; l.className = 'live' + (ok ? '' : ' off'); l.innerHTML = `<i></i>${ok ? `الحساب محدّث لحد الساعة ${new Date(lastOk).toLocaleTimeString(L, { hour: 'numeric', minute: '2-digit' })}` : 'النت فاصل، الأرقام دي من آخر مرة فتحت'}`; };

async function load(force) {
  if (busy) return; busy = true;
  try {
    const { data, error } = await sb.rpc('public_customer_account', { p_token: tk, p_days: days, p_ver: force ? null : D?.v || null });
    if (error) throw error; if (!data) { D = null; return fail(); }
    lastOk = Date.now(); if (data.same) return live(true);
    D = data; draw();
  } catch (e) { console.warn(e); if (D) live(false); else $('#app').innerHTML = '<div class="msg">النت ضعيف، مقدرناش نفتح حسابك.<br><button class="big" id="re">جرّب تاني</button></div>'; }
  finally { busy = false; }
}
$('#app').onclick = async e => {
  const o = e.target.closest('[data-o]'), t = e.target.closest('[data-tab]');
  if (o) { const id = o.dataset.o; open.has(id) ? open.delete(id) : open.add(id); const on = open.has(id); o.setAttribute('aria-expanded', on); o.nextElementSibling.hidden = !on; const m = o.querySelector('em'); m.textContent = on ? 'اقفل' : 'دوس تشوف التفاصيل'; return; }
  if (t) { tab = t.dataset.tab; const y = scrollY; draw(); scrollTo(0, y); return; }
  if (e.target.id === 'old') { e.target.textContent = 'ثانية واحدة...'; days = days < 400 ? 400 : 1500; const y = scrollY; await load(true); scrollTo(0, y); return; }
  if (e.target.id === 're') { load(true); return; }
  if (e.target.id === 'pr') window.print();
};
if (!/^[a-f0-9]{48}$/.test(tk)) fail();
else { load(); setInterval(() => { if (!document.hidden) load(); }, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); }); }
