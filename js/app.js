// برنامج الحسابات والمخزن - المرحلة الأولى
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const C = window.VET_CONFIG;
const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const dt = s => s ? new Date(s).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }) : '';
const STATUS = { pending: 'مستنية اعتماد', approved: 'معتمدة', merged: 'اتسحبت في فاتورة', cancelled: 'ملغية' };
const ROLE = { manager: 'المدير', accountant: 'محاسب', warehouse: 'أمين مخزن', bookings: 'مسؤول حجوزات', crm: 'متابعة وخدمة عملاء' };

function toast(msg, err) {
  const d = document.createElement('div'); d.textContent = msg; if (err) d.className = 'err';
  $('#toast').append(d); setTimeout(() => d.remove(), err ? 7000 : 3500);
}
async function q(p) {
  const { data, error } = await p;
  if (error) { toast(error.message || 'حصل خطأ', true); throw error; }
  return data;
}
function modal(html, onMount) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', e => { if (e.target === bg) bg.remove(); });
  document.body.append(bg); onMount?.(bg.firstChild, () => bg.remove());
  return bg;
}

// ---------- الحالة ----------
const S = { me: null, products: [], stock: new Map(), customers: [], people: [], suppliers: [], route: '' };
const byId = (arr, id) => arr.find(x => x.id === id);
const pname = id => byId(S.people, id)?.name || '';
const cname = id => byId(S.customers, id)?.name || '';
const prod = id => byId(S.products, id);

async function loadRefs() {
  const [products, customers, people, stock] = await Promise.all([
    q(sb.from('products').select('*').order('name')),
    q(sb.from('customers').select('*').order('name')),
    q(sb.from('people').select('*').order('name')),
    q(sb.from('v_stock').select('*').eq('warehouse_id', 1)),
  ]);
  Object.assign(S, { products, customers, people });
  S.stock = new Map(stock.map(s => [s.product_id, s]));
  if (['manager', 'accountant', 'warehouse'].includes(S.me.role))
    S.suppliers = await q(sb.from('suppliers').select('*').order('name'));
}

// ---------- الشاشات حسب الدور ----------
const ROUTES = {
  warehouse: [['invoice', 'فاتورة'], ['history', 'السجل'], ['stock', 'المخزون'], ['today', 'فواتير اليوم'], ['receive', 'استلام مشتريات'], ['back', 'راجعلك']],
  bookings: [['bookings', 'الحجوزات والسواقين']],
  accountant: [['approve', 'اعتماد الفواتير'], ['history', 'السجل'], ['purchase', 'فاتورة شراء'], ['prices', 'أسعار البيع'], ['payments', 'تحصيل وسداد'], ['balances', 'الأرصدة'], ['stock', 'المخزون'], ['master', 'البيانات']],
  manager: [['dash', 'لوحة اليوم'], ['pricereq', 'أسعار الجملة'], ['approve', 'اعتماد الفواتير'], ['history', 'السجل'], ['purchase', 'فاتورة شراء'], ['prices', 'أسعار البيع'], ['payments', 'تحصيل وسداد'], ['balances', 'الأرصدة'], ['stock', 'المخزون'], ['master', 'البيانات'], ['users', 'اليوزرات'], ['audit', 'سجل التعديلات']],
  crm: [['crm', 'العملاء']],
};

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderLogin();
  const me = await q(sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
  if (!me || !me.active) { await sb.auth.signOut(); return renderLogin('اليوزر ده متوقف. كلم المدير.'); }
  S.me = me;
  await loadRefs();
  window.addEventListener('hashchange', route);
  route();
}

async function renderLogin(msg) {
  const { data: setup } = await sb.rpc('needs_setup');
  if (setup) return renderSetup();
  $('#app').innerHTML = `<div class="login card">
    <div class="brand"><img class="logo" src="img/logo.jpg" alt=""><div><b>${esc(C.COMPANY)}</b><small>الحسابات والمخزن</small></div></div>
    <form id="lf"><label>اسم المستخدم</label><input name="u" autocomplete="username" required>
    <label>كلمة السر</label><input name="p" type="password" autocomplete="current-password" required>
    <button class="btn block">دخول</button></form>
    <p class="red">${esc(msg || '')}</p></div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, u = f.u.value.trim().toLowerCase();
    const { error } = await sb.auth.signInWithPassword({ email: `${u}@${C.USER_DOMAIN}`, password: f.p.value });
    if (error) return renderLogin('اسم المستخدم أو كلمة السر غلط');
    boot();
  };
}

// إعداد أول مرة: المدير بيعمل حسابه بنفسه (مرة واحدة بس)
function renderSetup(msg) {
  $('#app').innerHTML = `<div class="login card">
    <div class="brand"><img class="logo" src="img/logo.jpg" alt=""><div><b>${esc(C.COMPANY)}</b><small>تجهيز البرنامج لأول مرة: اعمل حساب المدير</small></div></div>
    <form id="sf"><label>اسمك</label><input name="n" required>
    <label>اسم الدخول (إنجليزي من غير مسافات)</label><input name="u" dir="ltr" required pattern="[a-zA-Z0-9._-]{3,}">
    <label>كلمة السر (8 حروف على الأقل)</label><input name="p" type="password" autocomplete="new-password" minlength="8" required>
    <label>كررها</label><input name="p2" type="password" autocomplete="new-password" required>
    <button class="btn block">عمل حساب المدير</button></form><p class="red">${esc(msg || '')}</p></div>`;
  $('#sf').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (f.p.value !== f.p2.value) return renderSetup('كلمتين السر مش زي بعض');
    const u = f.u.value.trim().toLowerCase();
    const { data, error } = await sb.functions.invoke('admin-users', { body: { action: 'bootstrap', username: u, full_name: f.n.value.trim(), password: f.p.value } });
    if (error || data?.error) return renderSetup(data?.error || 'حصل خطأ، جرب تاني');
    const r = await sb.auth.signInWithPassword({ email: `${u}@${C.USER_DOMAIN}`, password: f.p.value });
    if (r.error) return renderLogin('اتعمل الحساب. سجل دخول');
    boot();
  };
}

async function counters() {
  if (!['warehouse', 'manager', 'accountant'].includes(S.me.role)) return '';
  let low = 0, stale = 0; const cut = addDays(today(), -30);
  for (const s of S.stock.values()) {
    if (s.min_qty > 0 && s.available <= s.min_qty) low++;
    if (s.on_hand > 0 && (!s.last_out || s.last_out < cut)) stale++;
  }
  const { count } = await sb.from('invoices').select('id', { count: 'exact', head: true }).eq('status', 'cancelled').is('delivered_ack_at', null);
  return `<div class="badges">
    <button class="badge b-red" onclick="location.hash='stock/low'"><span>${low}</span>نواقص</button>
    <button class="badge b-amb" onclick="location.hash='stock/stale'"><span>${stale}</span>رواكد</button>
    <button class="badge b-blue" onclick="location.hash='${S.me.role === 'warehouse' ? 'back' : 'history'}'"><span>${count || 0}</span>راجعلك</button></div>`;
}

async function route() {
  const routes = ROUTES[S.me.role];
  let [r, arg] = (location.hash.slice(1) || routes[0][0]).split('/');
  if (!routes.some(x => x[0] === r) && !(r === 'stock' && routes.some(x => x[0] === 'stock'))) r = routes[0][0];
  S.route = r;
  $('#app').innerHTML = `<header class="top">
    <div class="brand"><img class="logo" src="img/logo.jpg" alt=""><div><b>${esc(C.COMPANY)}</b><small>${esc(S.me.full_name)} · ${ROLE[S.me.role]}</small></div></div>
    <nav class="nav">${routes.map(([k, t]) => `<a href="#${k}" class="${k === r ? 'on' : ''}">${t}</a>`).join('')}
      <a href="#" id="logout">تسجيل خروج</a></nav><span id="ctr"></span></header>
    <main id="main"></main><div class="foot">تصميم أ/ عبدالفتاح مجدي</div>`;
  $('#logout').onclick = async e => { e.preventDefault(); await sb.auth.signOut(); location.hash = ''; renderLogin(); };
  counters().then(h => { const c = $('#ctr'); if (c) c.innerHTML = h; });
  try { await (SCREENS[r] || SCREENS[routes[0][0]])($('#main'), arg); }
  catch (e) { console.error(e); }
}

// ---------- مكونات مشتركة ----------
const customerOptions = () => S.customers.filter(c => c.active).map(c => `<option value="${esc(c.name + (c.phone ? ' | ' + c.phone : ''))}">`).join('');
const findCustomer = v => S.customers.find(c => (c.name + (c.phone ? ' | ' + c.phone : '')) === v || c.name === v);
const peopleOptions = (kind, sel) => `<option value="">—</option>` + S.people.filter(p => p.kind === kind && p.active)
  .map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const productOptions = () => S.products.filter(p => p.active).map(p => `<option value="${esc(p.name)}">`).join('');
const linesTotal = lines => lines.reduce((s, l) => s + l.qty * l.price, 0);

function printInvoices(list) {
  // list: [{inv, lines, balance?}]
  $('#print-area').innerHTML = list.map(({ inv, lines, prevBalance }) => {
    const sub = linesTotal(lines), net = sub - (inv.discount || 0);
    return `<div class="inv"><div class="inv-h"><div style="display:flex;gap:10px;align-items:center"><img class="inv-logo" src="img/logo.jpg"><div><b style="font-size:18px">${esc(C.COMPANY)}</b><br>فاتورة بيع ${inv.invoice_no ? 'رقم ' + inv.invoice_no : '(مبدئية #' + inv.id + ')'}</div></div>
      <div>التاريخ: ${esc(inv.biz_date || today())}<br>العميل: <b>${esc(cname(inv.customer_id))}</b><br>${inv.driver_id ? 'السواق: ' + esc(pname(inv.driver_id)) : ''}</div></div>
      <table><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>القيمة</th></tr>
      ${lines.map(l => `<tr><td>${esc(prod(l.product_id)?.name)}</td><td class="num">${fmt(l.qty)}</td><td class="num">${fmt(l.price)}</td><td class="num">${fmt(l.qty * l.price)}</td></tr>`).join('')}</table>
      <p>الإجمالي: ${fmt(sub)} ${inv.discount ? ` · خصم: ${fmt(inv.discount)}` : ''} · <b>الصافي: ${fmt(net)} جنيه</b></p>
      ${prevBalance != null ? `<p>رصيد سابق: ${fmt(prevBalance)} · رصيد حالي: <b>${fmt(prevBalance + net)}</b></p>` : ''}
      ${inv.notes ? `<p>ملاحظات: ${esc(inv.notes)}</p>` : ''}
      <div class="inv-f">${esc(C.COMPANY)}</div></div>`;
  }).join('');
  setTimeout(() => window.print(), 50);
}

async function fetchInvoices(ids) {
  if (!ids.length) return [];
  const [invs, lines] = await Promise.all([
    q(sb.from('invoices').select('*').in('id', ids)),
    q(sb.from('invoice_lines').select('*').in('invoice_id', ids).eq('active', true)),
  ]);
  return invs.map(inv => ({ inv, lines: lines.filter(l => l.invoice_id === inv.id) }));
}

async function balanceOf(customerId) {
  const r = await sb.from('v_customer_balance').select('balance').eq('customer_id', customerId).maybeSingle();
  return r.data ? Number(r.data.balance) : null;
}

// =====================================================================
const SCREENS = {};

// ---------- أمين المخزن: فاتورة (نفس شكل البرنامج القديم) ----------
SCREENS.invoice = async (el) => {
  const cart = [];
  let filter = 'الكل', term = '';
  const kinds = ['الكل', ...new Set(S.products.map(p => p.kind))];
  el.innerHTML = `<div class="grid2"><div>
      <input class="search" id="ps" placeholder="ابحث باسم الصنف...">
      <div class="chips">${kinds.map(k => `<button class="chip ${k === filter ? 'on' : ''}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <div class="muted" id="pc"></div><div class="plist" id="pl"></div></div>
    <div class="card"><h3>بيانات العميل</h3>
      <input id="cu" list="cul" placeholder="اختار العميل (اكتب الاسم)"><datalist id="cul">${customerOptions()}</datalist>
      <div id="newc" style="display:none"><div class="row"><div><label>تليفون</label><input id="cph"></div><div><label>المندوب</label><select id="crep">${peopleOptions('rep')}</select></div></div>
      <label>العنوان</label><input id="cad"></div>
      <h3 style="margin-top:14px">الأصناف</h3><div id="cart"></div>
      <div class="row" style="margin-top:8px"><div><label>خصم (مبلغ)</label><input id="disc" type="number" min="0" value="0"></div></div>
      <div class="total"><span class="red" style="font-size:20px;font-weight:700">الصافي</span><b id="net">0 جنيه</b></div>
      <label>ملاحظات</label><textarea id="notes" rows="2"></textarea>
      <button class="btn block" id="save">حفظ وطباعة الفاتورة</button>
      <button class="btn ghost block" id="clr">مسح الفاتورة</button></div></div>`;
  const list = () => {
    const ps = S.products.filter(p => p.active && (filter === 'الكل' || p.kind === filter) && p.name.includes(term));
    $('#pc').textContent = `${ps.length} صنف`;
    $('#pl').innerHTML = ps.slice(0, 200).map(p => {
      const a = S.stock.get(p.id)?.available ?? 0;
      return `<div class="pitem" data-id="${p.id}"><div><div class="nm">${esc(p.name)}</div><div class="co">${esc(p.company || '')}</div></div>
        <div class="pr"><small>سعر البيع</small><b>${fmt(p.sale_price)}</b><br><span class="av ${a <= 0 ? 'low' : ''}">متاح: ${fmt(a)}</span></div></div>`;
    }).join('');
  };
  const draw = () => {
    $('#cart').innerHTML = cart.length ? `<table><tr><th>الصنف</th><th>الكمية</th><th>القيمة</th><th></th></tr>${cart.map((l, i) =>
      `<tr><td>${esc(prod(l.product_id).name)}<br><small class="muted">${fmt(l.price)}</small></td><td><input type="number" min="1" value="${l.qty}" data-i="${i}" style="width:80px"></td>
       <td class="num">${fmt(l.qty * l.price)}</td><td><button class="btn ghost sm" data-del="${i}">✕</button></td></tr>`).join('')}</table>`
      : '<p class="muted" style="text-align:center">اختار الأصناف من القائمة</p>';
    $('#net').textContent = fmt(linesTotal(cart) - Number($('#disc').value || 0)) + ' جنيه';
  };
  el.querySelector('.chips').onclick = e => { const k = e.target.dataset.k; if (!k) return; filter = k; $$('.chip', el).forEach(c => c.classList.toggle('on', c.dataset.k === k)); list(); };
  $('#ps').oninput = e => { term = e.target.value.trim(); list(); };
  $('#pl').onclick = e => {
    const it = e.target.closest('.pitem'); if (!it) return;
    const p = prod(+it.dataset.id); const ex = cart.find(l => l.product_id === p.id);
    if (ex) ex.qty++; else cart.push({ product_id: p.id, qty: 1, price: Number(p.sale_price) });
    draw();
  };
  $('#cart').oninput = e => { const i = e.target.dataset.i; if (i != null) { cart[i].qty = Number(e.target.value) || 0; draw(); e.target.focus(); } };
  $('#cart').onclick = e => { const i = e.target.dataset.del; if (i != null) { cart.splice(i, 1); draw(); } };
  $('#disc').oninput = draw;
  $('#cu').oninput = e => { $('#newc').style.display = e.target.value && !findCustomer(e.target.value) ? '' : 'none'; };
  $('#clr').onclick = () => { if (confirm('مسح الفاتورة؟')) SCREENS.invoice(el); };
  $('#save').onclick = async () => {
    const cv = $('#cu').value.trim(); if (!cv) return toast('اختار العميل', true);
    if (!cart.length || cart.some(l => !(l.qty > 0))) return toast('راجع الأصناف والكميات', true);
    const c = findCustomer(cv);
    const p = { lines: cart.map(l => ({ product_id: l.product_id, qty: l.qty })), discount: Number($('#disc').value || 0), notes: $('#notes').value };
    if (c) p.customer_id = c.id; else p.customer = { name: cv.split(' | ')[0], phone: $('#cph').value, address: $('#cad').value, rep_id: $('#crep').value || null };
    $('#save').disabled = true;
    try {
      const id = await q(sb.rpc('create_warehouse_invoice', { p }));
      toast(`اتحفظت الفاتورة #${id}`);
      await loadRefs();
      printInvoices(await fetchInvoices([id]));
      SCREENS.invoice(el);
    } finally { const b = $('#save'); if (b) b.disabled = false; }
  };
  list(); draw();
};

// ---------- السجل ----------
SCREENS.history = async (el) => {
  el.innerHTML = `<div class="card"><div class="row">
    <div><label>من</label><input type="date" id="d1" value="${addDays(today(), -1)}"></div>
    <div><label>إلى</label><input type="date" id="d2" value="${today()}"></div>
    <div><label>الحالة</label><select id="st"><option value="">الكل</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div><label>العميل</label><input id="cs" list="cul2"><datalist id="cul2">${customerOptions()}</datalist></div>
    <div style="flex:0"><button class="btn" id="go">بحث</button></div></div></div><div class="card" id="res"></div>`;
  const run = async () => {
    let qq = sb.from('invoices').select('*').gte('created_at', $('#d1').value + 'T00:00:00+02:00').lte('created_at', $('#d2').value + 'T23:59:59+02:00').order('id', { ascending: false }).limit(500);
    if ($('#st').value) qq = qq.eq('status', $('#st').value);
    const c = findCustomer($('#cs').value.trim()); if (c) qq = qq.eq('customer_id', c.id);
    const invs = await q(qq);
    const lines = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
    $('#res').innerHTML = `<table><tr><th>#</th><th>رقم</th><th>العميل</th><th>السواق</th><th>الصافي</th><th>الحالة</th><th>اتعملت</th><th>اعتمدها</th></tr>
      ${invs.map(i => `<tr data-id="${i.id}" style="cursor:pointer"><td>${i.id}</td><td>${i.invoice_no || ''}</td><td>${esc(cname(i.customer_id))}</td><td>${esc(pname(i.driver_id))}</td>
      <td class="num">${fmt(linesTotal(lines.filter(l => l.invoice_id === i.id)) - i.discount)}</td><td><span class="pill ${i.status}">${STATUS[i.status]}</span></td>
      <td>${dt(i.created_at)}</td><td>${esc(i.approver_name || '')}</td></tr>`).join('')}</table>${invs.length ? '' : '<p class="muted">مفيش فواتير</p>'}`;
  };
  $('#go').onclick = run;
  $('#res').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) showInvoice(+tr.dataset.id, run); };
  run();
};

async function showInvoice(id, after) {
  const [{ inv, lines }] = await fetchInvoices([id]);
  const canCancel = ['accountant', 'manager'].includes(S.me.role) && ['pending', 'approved'].includes(inv.status);
  modal(`<h2>فاتورة #${inv.id} ${inv.invoice_no ? '· رقم ' + inv.invoice_no : ''} <span class="pill ${inv.status}">${STATUS[inv.status]}</span></h2>
    <p>العميل: <b>${esc(cname(inv.customer_id))}</b> · السواق: ${esc(pname(inv.driver_id) || '—')}</p>
    <table><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>القيمة</th></tr>${lines.map(l => `<tr><td>${esc(prod(l.product_id)?.name)}</td><td>${fmt(l.qty)}</td><td>${fmt(l.price)}</td><td>${fmt(l.qty * l.price)}</td></tr>`).join('')}</table>
    <p>خصم: ${fmt(inv.discount)} · <b>الصافي: ${fmt(linesTotal(lines) - inv.discount)}</b></p>
    ${inv.cancel_reason ? `<p class="red">سبب الإلغاء: ${esc(inv.cancel_reason)}</p>` : ''}
    ${inv.merged_into ? `<p>اتسحبت في فاتورة #${inv.merged_into}</p>` : ''}
    <p class="muted">اتعملت ${dt(inv.created_at)} ${inv.approved_at ? '· اعتمدها ' + esc(inv.approver_name) + ' ' + dt(inv.approved_at) : ''}</p>
    <div class="row"><button class="btn dark" id="pr">طباعة</button>${canCancel ? '<button class="btn ghost" id="cx">إلغاء الفاتورة</button>' : ''}</div>`,
    (m, close) => {
      $('#pr', m).onclick = async () => printInvoices([{ inv, lines, prevBalance: inv.status === 'approved' ? null : undefined }]);
      if (canCancel) $('#cx', m).onclick = async () => {
        const r = prompt('سبب الإلغاء؟'); if (!r) return;
        await q(sb.rpc('cancel_invoice', { p_id: inv.id, p_reason: r }));
        toast('اتلغت الفاتورة'); close(); await loadRefs(); after?.();
      };
    });
}

// ---------- المخزون ----------
SCREENS.stock = async (el, arg) => {
  await loadRefs();
  let mode = arg || 'all', days = 30, term = '';
  el.innerHTML = `<div class="card"><div class="row"><div><input id="ss" placeholder="بحث بالصنف"></div>
    <div class="chips" style="flex:2">${[['all', 'الكل'], ['low', 'نواقص (تحت حد الطلب)'], ['stale', 'رواكد']].map(([k, t]) => `<button class="chip" data-m="${k}">${t}</button>`).join('')}
    <span class="muted">رواكد أكتر من <input id="dd" type="number" value="30" style="width:70px"> يوم</span></div></div></div><div class="card" id="sr"></div>`;
  const draw = () => {
    $$('.chip', el).forEach(c => c.classList.toggle('on', c.dataset.m === mode));
    const cut = addDays(today(), -days);
    let rows = [...S.stock.values()].filter(s => s.name.includes(term));
    if (mode === 'low') rows = rows.filter(s => s.min_qty > 0 && s.available <= s.min_qty);
    if (mode === 'stale') rows = rows.filter(s => s.on_hand > 0 && (!s.last_out || s.last_out < cut));
    rows.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    const showCost = S.me.role !== 'warehouse';
    const val = rows.reduce((t, s) => t + s.on_hand * (prod(s.product_id)?.wholesale_price || 0), 0);
    $('#sr').innerHTML = `<p class="muted">${rows.length} صنف ${showCost ? '· قيمة المخزون بسعر الجملة: <b>' + fmt(val) + '</b>' : ''}</p>
      <table><tr><th>الصنف</th><th>النوع</th><th>الرصيد</th><th>محجوز</th><th>المتاح</th><th>حد الطلب</th><th>آخر صرف</th>${showCost ? '<th>القيمة</th>' : ''}</tr>
      ${rows.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td class="num">${fmt(s.on_hand)}</td><td class="num">${fmt(s.reserved)}</td>
      <td class="num ${s.available <= s.min_qty ? 'red' : ''}">${fmt(s.available)}</td><td class="num">${fmt(s.min_qty)}</td><td>${s.last_out || '—'}</td>
      ${showCost ? `<td class="num">${fmt(s.on_hand * (prod(s.product_id)?.wholesale_price || 0))}</td>` : ''}</tr>`).join('')}</table>`;
  };
  el.querySelector('.chips').onclick = e => { if (e.target.dataset.m) { mode = e.target.dataset.m; draw(); } };
  $('#ss').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#dd').oninput = e => { days = Number(e.target.value) || 30; draw(); };
  draw();
};

// ---------- فواتير اليوم (أمين المخزن) ----------
SCREENS.today = async (el) => {
  const invs = await q(sb.from('invoices').select('*').gte('created_at', today() + 'T00:00:00+02:00').eq('source', 'warehouse').order('id'));
  el.innerHTML = `<div class="card"><div class="row"><h2 style="flex:3">فواتير النهارده (${invs.length})</h2><button class="btn dark" id="pa" style="flex:0">طباعة الكل</button></div>
    <table><tr><th>#</th><th>العميل</th><th>السواق</th><th>الحالة</th><th>الوقت</th></tr>
    ${invs.map(i => `<tr data-id="${i.id}" style="cursor:pointer"><td>${i.id}</td><td>${esc(cname(i.customer_id))}</td><td>${esc(pname(i.driver_id) || '—')}</td><td><span class="pill ${i.status}">${STATUS[i.status]}</span></td><td>${dt(i.created_at)}</td></tr>`).join('')}</table></div>`;
  $('#pa').onclick = async () => printInvoices(await fetchInvoices(invs.filter(i => i.status !== 'cancelled').map(i => i.id)));
  el.querySelector('table').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) showInvoice(+tr.dataset.id); };
};

// ---------- استلام المشتريات (أمين المخزن) ----------
SCREENS.receive = async (el) => {
  const ps = await q(sb.from('purchases').select('*').is('received_at', null).eq('status', 'posted').order('id'));
  const lines = ps.length ? await q(sb.from('purchase_lines').select('*').in('purchase_id', ps.map(p => p.id))) : [];
  el.innerHTML = ps.length ? ps.map(p => `<div class="card"><h3>فاتورة شراء #${p.id} · ${esc(byId(S.suppliers, p.supplier_id)?.name || '')} · ${p.purchase_date}</h3>
    <table><tr><th>الصنف</th><th>الكمية</th><th>الصلاحية</th></tr>${lines.filter(l => l.purchase_id === p.id).map(l => `<tr><td>${esc(prod(l.product_id)?.name)}</td><td>${fmt(l.qty)}</td><td>${l.expiry ? l.expiry.slice(0, 7) : '—'}</td></tr>`).join('')}</table>
    <button class="btn block" data-id="${p.id}">أقر أنا ${esc(S.me.full_name)} إني استلمت الأصناف دي</button></div>`).join('')
    : '<div class="card muted">مفيش مشتريات مستنية استلام</div>';
  el.onclick = async e => { const id = e.target.dataset.id; if (!id) return; await q(sb.rpc('receive_purchase', { p_id: +id })); toast('اتسجل الاستلام'); SCREENS.receive(el); };
};

// ---------- راجعلك (تعديلات وإلغاءات المحاسب) ----------
SCREENS.back = async (el) => {
  const invs = await q(sb.from('invoices').select('*').eq('status', 'cancelled').is('delivered_ack_at', null).order('id'));
  el.innerHTML = `<div class="card"><h2>راجعلك (${invs.length})</h2>${invs.length ? `<table><tr><th>#</th><th>العميل</th><th>السبب</th><th></th></tr>
    ${invs.map(i => `<tr><td>${i.id}</td><td>${esc(cname(i.customer_id))}</td><td>${esc(i.cancel_reason)}</td><td><button class="btn sm" data-id="${i.id}">استلمت</button></td></tr>`).join('')}</table>` : '<p class="muted">مفيش حاجة راجعة</p>'}</div>`;
  el.onclick = async e => { const id = e.target.dataset.id; if (!id) return; await q(sb.rpc('ack_invoice', { p_id: +id })); SCREENS.back(el); };
};

// ---------- الحجوزات والسواقين ----------
SCREENS.bookings = async (el) => {
  const d = sessionStorage.bkDate || addDays(today(), 1);
  const [bks, invs] = await Promise.all([
    q(sb.from('bookings').select('*').eq('booking_date', d).neq('status', 'cancelled').order('id')),
    q(sb.from('invoices').select('*').eq('status', 'pending').order('id')),
  ]);
  const bl = bks.length ? await q(sb.from('booking_lines').select('*').in('booking_id', bks.map(b => b.id))) : [];
  const drv = (kind, id, sel, dis) => `<select data-kind="${kind}" data-id="${id}" ${dis ? 'disabled' : ''}>${peopleOptions('driver', sel)}</select>`;
  el.innerHTML = `<div class="grid2"><div>
    <div class="card"><div class="row"><h2 style="flex:2">حجوزات يوم</h2><input type="date" id="bd" value="${d}"></div>
      <table><tr><th>العميل</th><th>الطلبية</th><th>السواق</th><th>الحالة</th></tr>
      ${bks.map(b => `<tr><td>${esc(cname(b.customer_id))}</td><td>${bl.filter(l => l.booking_id === b.id).map(l => `${esc(prod(l.product_id)?.name)}: ${fmt(l.qty)}`).join('، ')}${b.notes ? `<br><small class="muted">${esc(b.notes)}</small>` : ''}</td>
        <td>${drv('booking', b.id, b.driver_id, b.status !== 'open')}</td><td>${b.status === 'open' ? 'مفتوح' : 'اتعمله فاتورة'}</td></tr>`).join('')}</table></div>
    <div class="card"><h2>فواتير المخزن المستنية (${invs.length})</h2>
      <table><tr><th>#</th><th>العميل</th><th>السواق</th></tr>${invs.map(i => `<tr><td>${i.id}</td><td>${esc(cname(i.customer_id))}</td><td>${drv('invoice', i.id, i.driver_id)}</td></tr>`).join('')}</table></div></div>
    <div class="card"><h3>حجز جديد</h3>
      <label>العميل</label><input id="bc" list="bcl"><datalist id="bcl">${customerOptions()}</datalist>
      <label>السواق</label><select id="bdr">${peopleOptions('driver')}</select>
      <label>الطلبية</label><div id="bls"></div><button class="btn ghost sm" id="addl">+ صنف</button>
      <datalist id="bpl">${productOptions()}</datalist>
      <label>ملاحظات</label><input id="bn">
      <button class="btn block" id="bsave">حفظ الحجز</button></div></div>`;
  const addLine = () => $('#bls').insertAdjacentHTML('beforeend', `<div class="row"><input list="bpl" placeholder="الصنف" class="lp"><input type="number" min="1" placeholder="العدد" class="lq" style="max-width:100px"></div>`);
  addLine();
  $('#addl').onclick = addLine;
  $('#bd').onchange = e => { sessionStorage.bkDate = e.target.value; SCREENS.bookings(el); };
  el.addEventListener('change', async e => {
    const s = e.target; if (!s.dataset.kind) return;
    await q(sb.rpc('set_driver', { p_kind: s.dataset.kind, p_id: +s.dataset.id, p_driver: s.value ? +s.value : null }));
    toast('اتسجل السواق');
  });
  $('#bsave').onclick = async () => {
    const cv = $('#bc').value.trim(); if (!cv) return toast('اختار العميل', true);
    const lines = $$('#bls .row').map(r => ({ p: S.products.find(x => x.name === $('.lp', r).value.trim()), qty: Number($('.lq', r).value) })).filter(l => l.p && l.qty > 0)
      .map(l => ({ product_id: l.p.id, qty: l.qty }));
    if (!lines.length) return toast('اكتب الطلبية', true);
    const c = findCustomer(cv);
    const p = { booking_date: d, driver_id: $('#bdr').value || null, notes: $('#bn').value, lines };
    if (c) p.customer_id = c.id; else p.customer = { name: cv };
    await q(sb.rpc('create_booking', { p }));
    toast('اتسجل الحجز'); await loadRefs(); SCREENS.bookings(el);
  };
};

// ---------- المحاسب: اعتماد الفواتير (سحب وإفلات) ----------
SCREENS.approve = async (el) => {
  const [invs, bks] = await Promise.all([
    q(sb.from('invoices').select('*').eq('status', 'pending').order('id')),
    q(sb.from('bookings').select('*').eq('status', 'open').lte('booking_date', addDays(today(), 1)).order('id')),
  ]);
  const ids = invs.map(i => i.id);
  const [il, bl] = await Promise.all([
    ids.length ? q(sb.from('invoice_lines').select('*').in('invoice_id', ids).eq('active', true)) : [],
    bks.length ? q(sb.from('booking_lines').select('*').in('booking_id', bks.map(b => b.id))) : [],
  ]);
  const E = { id: null, customer_id: null, driver_id: null, lines: [], merge_ids: [], booking_ids: [], discount: 0, notes: '' };
  const used = () => new Set([E.id, ...E.merge_ids].filter(Boolean));
  const accts = S.people.filter(p => p.kind === 'accountant' && p.active);

  el.innerHTML = `<div class="grid3"><div class="card queue"><h3>مستني (${invs.length + bks.length})</h3><div id="qu"></div></div>
    <div class="card"><div class="drop" id="drop">اسحب فاتورة المخزن أو الحجز هنا عشان تتضاف للفاتورة المفتوحة · أو اضغط عليها تفتحها</div>
      <div class="row"><div style="flex:2"><label>العميل</label><input id="ec" list="ecl"><datalist id="ecl">${customerOptions()}</datalist></div>
        <div><label>السواق</label><select id="ed">${peopleOptions('driver')}</select></div>
        <div><label>المحاسب الشغال</label><select id="ea"><option value="">—</option>${accts.map(a => `<option ${localStorage.approver === a.name ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div>
      <div id="einfo" class="muted" style="margin:6px 0"></div>
      <div class="row"><div style="flex:3"><input id="ep" list="epl" placeholder="أضف صنف (اكتب الاسم واضغط Enter)"><datalist id="epl">${productOptions()}</datalist></div></div>
      <div id="el" style="margin-top:8px"></div>
      <div class="row"><div><label>خصم (مبلغ)</label><input id="edi" type="number" min="0" value="0"></div><div style="flex:3"><label>ملاحظات</label><input id="en"></div></div>
      <div class="total"><span>الصافي</span><b id="et">0</b></div>
      <div class="row"><button class="btn" id="eok">اعتماد وطباعة</button><button class="btn ghost" id="eclr" style="flex:0">فاتورة جديدة</button></div></div></div>`;

  const drawQ = () => {
    const u = used();
    $('#qu').innerHTML = invs.filter(i => !u.has(i.id)).map(i => { const ls = il.filter(l => l.invoice_id === i.id);
      return `<div class="qcard" draggable="true" data-t="inv" data-id="${i.id}"><b>${esc(cname(i.customer_id))}</b> <small class="muted">#${i.id}</small><br>
      <small>${ls.length} صنف · ${fmt(linesTotal(ls) - i.discount)} ج · ${esc(pname(i.driver_id) || 'من غير سواق')}</small></div>`; }).join('')
      + bks.filter(b => !E.booking_ids.includes(b.id)).map(b => `<div class="qcard bk" draggable="true" data-t="bk" data-id="${b.id}"><b>${esc(cname(b.customer_id))}</b> <small class="muted">حجز ${b.booking_date}</small><br>
      <small>${bl.filter(l => l.booking_id === b.id).map(l => `${esc(prod(l.product_id)?.name)} ${fmt(l.qty)}`).join('، ')} · ${esc(pname(b.driver_id) || '')}</small></div>`).join('')
      || '<p class="muted">مفيش حاجة مستنية</p>';
  };
  const drawE = () => {
    $('#ec').value = E.customer_id ? (byId(S.customers, E.customer_id)?.name || '') : '';
    $('#ed').value = E.driver_id || '';
    $('#edi').value = E.discount; $('#en').value = E.notes;
    $('#einfo').textContent = [E.id ? `فاتورة مخزن #${E.id}` : 'فاتورة جديدة', E.merge_ids.length ? `+ اتسحب فيها: ${E.merge_ids.map(x => '#' + x).join(' ')}` : '', E.booking_ids.length ? `+ حجوزات: ${E.booking_ids.length}` : ''].filter(Boolean).join(' ');
    $('#el').innerHTML = E.lines.length ? `<table><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>القيمة</th><th></th></tr>${E.lines.map((l, i) => {
      const low = l.price < Number(prod(l.product_id)?.sale_price || 0);
      return `<tr><td>${esc(prod(l.product_id)?.name)}</td><td><input type="number" data-f="qty" data-i="${i}" value="${l.qty}" style="width:90px"></td>
      <td><input type="number" data-f="price" data-i="${i}" value="${l.price}" style="width:100px;${low ? 'border-color:var(--red);color:var(--red)' : ''}" title="${low ? 'أقل من سعر البيع العادي' : ''}"></td>
      <td class="num">${fmt(l.qty * l.price)}</td><td><button class="btn ghost sm" data-del="${i}">✕</button></td></tr>`; }).join('')}</table>` : '<p class="muted">الفاتورة فاضية</p>';
    $('#et').textContent = fmt(linesTotal(E.lines) - E.discount) + ' جنيه';
    drawQ();
  };
  const take = (t, id, asBase) => {
    if (t === 'inv') {
      const inv = invs.find(i => i.id === id); const ls = il.filter(l => l.invoice_id === id);
      if (E.customer_id && E.customer_id !== inv.customer_id && !confirm(`الفاتورة دي باسم ${cname(inv.customer_id)} مش نفس العميل. تضيفها برضه؟`)) return;
      if (asBase || (!E.id && !E.lines.length)) { if (E.id) E.merge_ids.push(E.id); E.id = id; } else E.merge_ids.push(id);
      E.customer_id ||= inv.customer_id; E.driver_id ||= inv.driver_id; E.discount += Number(inv.discount || 0);
      if (inv.notes) E.notes = [E.notes, inv.notes].filter(Boolean).join(' - ');
      ls.forEach(l => E.lines.push({ product_id: l.product_id, qty: Number(l.qty), price: Number(l.price) }));
    } else {
      const b = bks.find(x => x.id === id);
      if (E.customer_id && E.customer_id !== b.customer_id && !confirm(`الحجز ده باسم ${cname(b.customer_id)}. تضيفه برضه؟`)) return;
      E.booking_ids.push(id); E.customer_id ||= b.customer_id; E.driver_id ||= b.driver_id;
      bl.filter(l => l.booking_id === id).forEach(l => E.lines.push({ product_id: l.product_id, qty: Number(l.qty), price: Number(prod(l.product_id)?.sale_price || 0) }));
    }
    drawE();
  };
  $('#qu').addEventListener('dragstart', e => { const c = e.target.closest('.qcard'); e.dataTransfer.setData('text', c.dataset.t + ':' + c.dataset.id); });
  $('#qu').onclick = e => { const c = e.target.closest('.qcard'); if (!c) return;
    if (E.lines.length && !confirm('في فاتورة مفتوحة. عاوز تضيف دي عليها؟ (إلغاء = افتحها لوحدها)')) { reset(); }
    take(c.dataset.t, +c.dataset.id, false); };
  const drop = $('#drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const [t, id] = e.dataTransfer.getData('text').split(':'); take(t, +id, false); };
  $('#ec').onchange = e => { const c = findCustomer(e.target.value.trim()); E.customer_id = c?.id || null; if (!c) toast('العميل مش موجود، ضيفه من البيانات الأول', true); };
  $('#ed').onchange = e => E.driver_id = e.target.value ? +e.target.value : null;
  $('#ea').onchange = e => localStorage.approver = e.target.value;
  $('#edi').oninput = e => { E.discount = Number(e.target.value) || 0; $('#et').textContent = fmt(linesTotal(E.lines) - E.discount) + ' جنيه'; };
  $('#en').oninput = e => E.notes = e.target.value;
  $('#ep').onkeydown = e => { if (e.key !== 'Enter') return; const p = S.products.find(x => x.name === e.target.value.trim()); if (!p) return toast('الصنف مش موجود', true);
    E.lines.push({ product_id: p.id, qty: 1, price: Number(p.sale_price) }); e.target.value = ''; drawE(); };
  $('#el').oninput = e => { const { f, i } = e.target.dataset; if (f) { E.lines[i][f] = Number(e.target.value) || 0; $('#et').textContent = fmt(linesTotal(E.lines) - E.discount) + ' جنيه'; } };
  $('#el').onchange = () => drawE();
  $('#el').onclick = e => { const i = e.target.dataset.del; if (i != null) { E.lines.splice(i, 1); drawE(); } };
  const reset = () => Object.assign(E, { id: null, customer_id: null, driver_id: null, lines: [], merge_ids: [], booking_ids: [], discount: 0, notes: '' });
  $('#eclr').onclick = () => { reset(); drawE(); };
  $('#eok').onclick = async () => {
    if (!E.customer_id) return toast('اختار العميل', true);
    if (!$('#ea').value) return toast('اختار اسم المحاسب الشغال', true);
    if (!E.lines.length || E.lines.some(l => !(l.qty > 0))) return toast('راجع الكميات', true);
    const low = E.lines.filter(l => l.price < Number(prod(l.product_id)?.sale_price || 0));
    if (low.length && !confirm(`في ${low.length} صنف سعره أقل من سعر البيع العادي. تكمل؟`)) return;
    const prev = await balanceOf(E.customer_id);
    $('#eok').disabled = true;
    try {
      const r = await q(sb.rpc('approve_invoice', { p: { ...E, approver_name: $('#ea').value } }));
      toast(`اتعتمدت فاتورة رقم ${r.invoice_no}`);
      await loadRefs();
      const [x] = await fetchInvoices([r.id]); x.prevBalance = prev; printInvoices([x]);
      SCREENS.approve(el);
    } finally { const b = $('#eok'); if (b) b.disabled = false; }
  };
  drawE();
};

// ---------- فاتورة شراء ----------
SCREENS.purchase = async (el) => {
  el.innerHTML = `<div class="card"><h2>فاتورة شراء</h2><div class="row">
    <div><label>المورد</label><select id="su"><option value="">—</option>${S.suppliers.filter(s => s.active).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
    <div><label>رقم فاتورة المورد</label><input id="sn"></div><div><label>التاريخ</label><input type="date" id="sd" value="${today()}"></div></div>
    <datalist id="ppl">${productOptions()}</datalist>
    <table style="margin-top:12px"><thead><tr><th>الصنف</th><th>الكمية</th><th>سعر الجملة</th><th>الصلاحية (شهر/سنة)</th><th>التشغيلة</th><th>القيمة</th></tr></thead><tbody id="pls"></tbody></table>
    <button class="btn ghost sm" id="padd">+ سطر</button>
    <div class="total"><span>الإجمالي</span><b id="pt">0</b></div>
    <p class="muted">لو سعر الجملة اختلف عن المسجل، هيروح طلب للمدير يعتمده. الصلاحية إجباري للأدوية.</p>
    <button class="btn block" id="psave">حفظ فاتورة الشراء</button></div>`;
  const add = () => $('#pls').insertAdjacentHTML('beforeend', `<tr><td><input list="ppl" class="pp"></td><td><input type="number" class="pq" style="width:90px"></td>
    <td><input type="number" class="pc" style="width:100px"></td><td><input type="month" class="pe"></td><td><input class="pb" style="width:100px"></td><td class="num pv"></td></tr>`);
  for (let i = 0; i < 5; i++) add();
  $('#padd').onclick = add;
  const rows = () => $$('#pls tr').map(r => ({ r, p: S.products.find(x => x.name === $('.pp', r).value.trim()), qty: Number($('.pq', r).value), cost: Number($('.pc', r).value), expiry: $('.pe', r).value, batch: $('.pb', r).value }));
  $('#pls').oninput = e => {
    if (e.target.classList.contains('pp')) { const p = S.products.find(x => x.name === e.target.value.trim()); const tr = e.target.closest('tr');
      if (p && !$('.pc', tr).value) $('.pc', tr).value = p.wholesale_price; }
    let t = 0; rows().forEach(x => { const v = (x.qty || 0) * (x.cost || 0); t += v; $('.pv', x.r).textContent = v ? fmt(v) : ''; });
    $('#pt').textContent = fmt(t);
  };
  $('#psave').onclick = async () => {
    if (!$('#su').value) return toast('اختار المورد', true);
    const rs = rows().filter(x => $('.pp', x.r).value.trim());
    const bad = rs.find(x => !x.p || !(x.qty > 0) || !(x.cost >= 0));
    if (bad) return toast('في سطر الصنف أو الكمية أو السعر فيه غلط', true);
    const noExp = rs.find(x => x.p.kind === 'دواء' && !x.expiry);
    if (noExp) return toast(`اكتب صلاحية ${noExp.p.name}`, true);
    if (!rs.length) return toast('الفاتورة فاضية', true);
    const id = await q(sb.rpc('post_purchase', { p: { supplier_id: +$('#su').value, supplier_invoice_no: $('#sn').value, purchase_date: $('#sd').value,
      lines: rs.map(x => ({ product_id: x.p.id, qty: x.qty, cost: x.cost, expiry: x.expiry, batch: x.batch })) } }));
    toast(`اتحفظت فاتورة الشراء #${id}`); await loadRefs(); SCREENS.purchase(el);
  };
};

// ---------- أسعار البيع (المحاسب) ----------
SCREENS.prices = async (el) => {
  let kind = sessionStorage.priceKind || 'طيور';
  const kinds = ['الكل', ...new Set(S.products.map(p => p.kind))];
  const draw = () => {
    const ps = S.products.filter(p => p.active && (kind === 'الكل' || p.kind === kind));
    el.innerHTML = `<div class="card"><h2>أسعار البيع</h2><div class="chips">${kinds.map(k => `<button class="chip ${k === kind ? 'on' : ''}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      <table><tr><th>الصنف</th><th>سعر الجملة</th><th>سعر البيع</th><th>المكسب</th></tr>${ps.map(p => `<tr><td>${esc(p.name)}</td><td class="num">${fmt(p.wholesale_price)}</td>
      <td><input type="number" data-id="${p.id}" value="${p.sale_price}" style="width:110px"></td><td class="num">${fmt(p.sale_price - p.wholesale_price)}</td></tr>`).join('')}</table>
      <button class="btn block" id="sv">حفظ الأسعار المتغيرة</button></div>`;
    el.querySelector('.chips').onclick = e => { if (e.target.dataset.k) { kind = sessionStorage.priceKind = e.target.dataset.k; draw(); } };
    $('#sv').onclick = async () => {
      const ch = $$('input[data-id]', el).filter(i => Number(i.value) !== Number(prod(+i.dataset.id).sale_price));
      for (const i of ch) await q(sb.from('products').update({ sale_price: Number(i.value) }).eq('id', +i.dataset.id));
      toast(`اتحفظ ${ch.length} سعر`); await loadRefs(); draw();
    };
  };
  draw();
};

// ---------- تحصيل وسداد ----------
SCREENS.payments = async (el) => {
  const [cp, spay] = await Promise.all([
    q(sb.from('customer_payments').select('*').order('id', { ascending: false }).limit(50)),
    q(sb.from('supplier_payments').select('*').order('id', { ascending: false }).limit(30)),
  ]);
  const collectors = S.people.filter(p => ['driver', 'rep'].includes(p.kind) && p.active);
  el.innerHTML = `<div class="grid2"><div class="card"><h2>تحصيل من عميل / خصم</h2>
      <div class="row"><div style="flex:2"><label>العميل</label><input id="pc" list="pcl"><datalist id="pcl">${customerOptions()}</datalist></div>
      <div><label>النوع</label><select id="pk"><option value="payment">تحصيل</option><option value="discount">خصم مسموح به (يتسجل مصروف)</option></select></div></div>
      <div class="row"><div><label>المبلغ</label><input id="pa" type="number" min="0"></div><div><label>اتحصل مع</label><select id="pco"><option value="">—</option>${collectors.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
      <div><label>التاريخ</label><input type="date" id="pd" value="${today()}"></div></div>
      <label>ملاحظات</label><input id="pn"><div id="pbal" class="muted"></div><button class="btn block" id="psv">حفظ</button>
      <h3 style="margin-top:16px">آخر الحركات</h3><table><tr><th>العميل</th><th>المبلغ</th><th>النوع</th><th>التاريخ</th><th></th></tr>
      ${cp.map(x => `<tr class="${x.status === 'cancelled' ? 'muted' : ''}"><td>${esc(cname(x.customer_id))}</td><td class="num">${fmt(x.amount)}</td><td>${x.kind === 'discount' ? 'خصم' : 'تحصيل'}${x.status === 'cancelled' ? ' (ملغي)' : ''}</td><td>${x.pay_date}</td>
        <td>${x.status === 'posted' ? `<button class="btn ghost sm" data-cx="customer:${x.id}">إلغاء</button>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h2>سداد لمورد</h2><label>المورد</label><select id="ss2"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
      <div class="row"><div><label>المبلغ</label><input id="sa" type="number" min="0"></div><div><label>التاريخ</label><input type="date" id="sdd" value="${today()}"></div></div>
      <label>ملاحظات</label><input id="sn2"><button class="btn block" id="ssv">حفظ</button>
      <table style="margin-top:12px"><tr><th>المورد</th><th>المبلغ</th><th>التاريخ</th><th></th></tr>${spay.map(x => `<tr class="${x.status === 'cancelled' ? 'muted' : ''}"><td>${esc(byId(S.suppliers, x.supplier_id)?.name)}</td><td class="num">${fmt(x.amount)}</td><td>${x.pay_date}</td>
        <td>${x.status === 'posted' ? `<button class="btn ghost sm" data-cx="supplier:${x.id}">إلغاء</button>` : ''}</td></tr>`).join('')}</table></div></div>`;
  $('#pc').onchange = async e => { const c = findCustomer(e.target.value.trim()); $('#pbal').textContent = c ? `الرصيد الحالي: ${fmt(await balanceOf(c.id))}` : ''; };
  $('#psv').onclick = async () => {
    const c = findCustomer($('#pc').value.trim()); const a = Number($('#pa').value);
    if (!c || !(a > 0)) return toast('اختار العميل واكتب المبلغ', true);
    await q(sb.from('customer_payments').insert({ customer_id: c.id, amount: a, kind: $('#pk').value, collector_id: $('#pco').value || null, pay_date: $('#pd').value, notes: $('#pn').value }));
    toast('اتسجل'); SCREENS.payments(el);
  };
  $('#ssv').onclick = async () => {
    const a = Number($('#sa').value); if (!$('#ss2').value || !(a > 0)) return toast('اختار المورد واكتب المبلغ', true);
    await q(sb.from('supplier_payments').insert({ supplier_id: +$('#ss2').value, amount: a, pay_date: $('#sdd').value, notes: $('#sn2').value }));
    toast('اتسجل'); SCREENS.payments(el);
  };
  el.addEventListener('click', async e => { const v = e.target.dataset.cx; if (!v) return; const [t, id] = v.split(':');
    const r = prompt('سبب الإلغاء؟'); if (!r) return; await q(sb.rpc('cancel_payment', { p_table: t, p_id: +id, p_reason: r })); SCREENS.payments(el); });
};

// ---------- الأرصدة وكشف الحساب ----------
SCREENS.balances = async (el) => {
  const [cb, sbal] = await Promise.all([q(sb.from('v_customer_balance').select('*')), q(sb.from('v_supplier_balance').select('*'))]);
  const cs = cb.filter(x => Math.abs(x.balance) > 0.001).sort((a, b) => b.balance - a.balance);
  const ss = sbal.filter(x => Math.abs(x.balance) > 0.001).sort((a, b) => b.balance - a.balance);
  const sum = a => a.reduce((t, x) => t + Number(x.balance), 0);
  el.innerHTML = `<div class="kpis"><div class="kpi"><small>مديونية العملاء</small><b>${fmt(sum(cs))}</b></div><div class="kpi"><small>علينا للموردين</small><b class="red">${fmt(sum(ss))}</b></div></div>
    <div class="grid2"><div class="card"><h2>العملاء</h2><table><tr><th>العميل</th><th>الرصيد</th></tr>${cs.map(x => `<tr data-c="${x.customer_id}" style="cursor:pointer"><td>${esc(x.name)}</td><td class="num">${fmt(x.balance)}</td></tr>`).join('')}</table></div>
    <div class="card"><h2>الموردين</h2><table><tr><th>المورد</th><th>علينا</th></tr>${ss.map(x => `<tr data-s="${x.supplier_id}" style="cursor:pointer"><td>${esc(x.name)}</td><td class="num">${fmt(x.balance)}</td></tr>`).join('')}</table></div></div>`;
  el.onclick = e => { const tr = e.target.closest('tr'); if (tr?.dataset.c) statement('c', +tr.dataset.c); if (tr?.dataset.s) statement('s', +tr.dataset.s); };
};

async function statement(t, id) {
  let rows = [], open = 0, name = '';
  if (t === 'c') {
    const c = byId(S.customers, id); name = c.name; open = Number(c.opening_balance);
    const invs = await q(sb.from('invoices').select('*').eq('customer_id', id).eq('status', 'approved'));
    const tot = invs.length ? await q(sb.from('v_invoice_totals').select('*').in('id', invs.map(i => i.id))) : [];
    const pays = await q(sb.from('customer_payments').select('*').eq('customer_id', id).eq('status', 'posted'));
    rows = [...invs.map(i => ({ d: i.biz_date, t: `فاتورة رقم ${i.invoice_no}`, dr: Number(byId(tot, i.id)?.total || 0), cr: 0 })),
      ...pays.map(p => ({ d: p.pay_date, t: p.kind === 'discount' ? 'خصم' : 'تحصيل', dr: 0, cr: Number(p.amount) }))];
  } else {
    const s = byId(S.suppliers, id); name = s.name; open = Number(s.opening_balance);
    const ps = await q(sb.from('purchases').select('*').eq('supplier_id', id).eq('status', 'posted'));
    const ls = ps.length ? await q(sb.from('purchase_lines').select('purchase_id,qty,cost').in('purchase_id', ps.map(p => p.id))) : [];
    const pays = await q(sb.from('supplier_payments').select('*').eq('supplier_id', id).eq('status', 'posted'));
    rows = [...ps.map(p => ({ d: p.purchase_date, t: `فاتورة شراء #${p.id} ${p.supplier_invoice_no || ''}`, dr: ls.filter(l => l.purchase_id === p.id).reduce((a, l) => a + l.qty * l.cost, 0), cr: 0 })),
      ...pays.map(p => ({ d: p.pay_date, t: 'سداد', dr: 0, cr: Number(p.amount) }))];
  }
  rows.sort((a, b) => (a.d || '').localeCompare(b.d || ''));
  let bal = open;
  modal(`<h2>كشف حساب: ${esc(name)}</h2><table><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr>
    <tr><td></td><td>رصيد افتتاحي</td><td></td><td></td><td class="num">${fmt(open)}</td></tr>
    ${rows.map(r => { bal += r.dr - r.cr; return `<tr><td>${r.d}</td><td>${esc(r.t)}</td><td class="num">${r.dr ? fmt(r.dr) : ''}</td><td class="num">${r.cr ? fmt(r.cr) : ''}</td><td class="num">${fmt(bal)}</td></tr>`; }).join('')}</table>`);
}

// ---------- البيانات الأساسية ----------
const MASTER = {
  products: { t: 'الأصناف', cols: [['name', 'الاسم'], ['company', 'الشركة'], ['kind', 'النوع', ['دواء', 'مستلزمات', 'طيور', 'أخرى']], ['unit', 'الوحدة'], ['sale_price', 'سعر البيع', 'n'], ['wholesale_price', 'سعر الجملة', 'n', 'mgr'], ['min_qty', 'حد الطلب', 'n']] },
  customers: { t: 'العملاء', cols: [['name', 'الاسم'], ['phone', 'التليفون'], ['address', 'العنوان'], ['line', 'الخط', ['', 'بحري', 'قبلي']], ['rep_id', 'المندوب', 'rep'], ['opening_balance', 'رصيد افتتاحي', 'n', 'mgr']] },
  suppliers: { t: 'الموردين', cols: [['name', 'الاسم'], ['phone', 'التليفون'], ['opening_balance', 'رصيد افتتاحي', 'n', 'mgr']] },
  people: { t: 'السواقين والمناديب والمحاسبين', mgr: true, cols: [['kind', 'النوع', ['driver', 'rep', 'accountant', 'employee']], ['name', 'الاسم'], ['phone', 'التليفون']] },
  vehicles: { t: 'العربيات', mgr: true, cols: [['name', 'الاسم'], ['plate', 'رقم اللوحة']] },
};
const KIND_AR = { driver: 'سواق', rep: 'مندوب', accountant: 'محاسب', employee: 'موظف' };
SCREENS.master = async (el, arg) => {
  const isMgr = S.me.role === 'manager';
  const tab = MASTER[arg] ? arg : 'products', M = MASTER[tab];
  const rows = await q(sb.from(tab).select('*').order('id'));
  const canEdit = !M.mgr || isMgr;
  const input = (c, v) => {
    const [k, , type, perm] = c; const dis = (perm === 'mgr' && !isMgr) || !canEdit ? 'disabled' : '';
    if (Array.isArray(type)) return `<select data-k="${k}" ${dis}>${type.map(o => `<option value="${o}" ${o === (v ?? '') ? 'selected' : ''}>${KIND_AR[o] || o || '—'}</option>`).join('')}</select>`;
    if (type === 'rep') return `<select data-k="${k}" ${dis}>${peopleOptions('rep', v)}</select>`;
    return `<input data-k="${k}" ${type === 'n' ? 'type="number"' : ''} value="${esc(v ?? '')}" ${dis}>`;
  };
  el.innerHTML = `<div class="chips">${Object.entries(MASTER).map(([k, m]) => `<a class="chip ${k === tab ? 'on' : ''}" href="#master/${k}" style="text-decoration:none;color:inherit">${m.t}</a>`).join('')}</div>
    <div class="card"><h2>${M.t} (${rows.length})</h2><input id="mf" placeholder="بحث" style="margin-bottom:10px">
    <table><tr>${M.cols.map(c => `<th>${c[1]}</th>`).join('')}<th>شغال</th><th></th></tr>
    ${canEdit ? `<tr class="new">${M.cols.map(c => `<td>${input(c, c[2] === 'n' ? 0 : null)}</td>`).join('')}<td></td><td><button class="btn sm" data-add>إضافة</button></td></tr>` : ''}
    ${rows.map(r => `<tr data-id="${r.id}" data-s="${esc(Object.values(r).join(' '))}">${M.cols.map(c => `<td>${input(c, r[c[0]])}</td>`).join('')}
      <td><input type="checkbox" data-k="active" ${r.active ? 'checked' : ''} ${canEdit ? '' : 'disabled'} style="width:auto"></td><td>${canEdit ? '<button class="btn ghost sm" data-save>حفظ</button>' : ''}</td></tr>`).join('')}</table>
    <p class="muted">مفيش مسح: لو حاجة مبقتش شغالة شيل علامة «شغال». تعديل سعر الجملة والأرصدة الافتتاحية للمدير بس.</p></div>`;
  const val = tr => { const o = {}; $$('[data-k]', tr).forEach(i => { if (i.disabled) return; let v = i.type === 'checkbox' ? i.checked : i.value; if (i.type === 'number') v = Number(v); if (v === '' && i.tagName === 'SELECT') v = null; if (i.dataset.k === 'rep_id') v = v ? +v : null; o[i.dataset.k] = v; }); return o; };
  $('#mf').oninput = e => $$('tr[data-id]', el).forEach(tr => tr.style.display = tr.dataset.s.includes(e.target.value) ? '' : 'none');
  el.onclick = async e => {
    const tr = e.target.closest('tr');
    if (e.target.dataset.add !== undefined) { const o = val(tr); if (!o.name) return toast('اكتب الاسم', true); await q(sb.from(tab).insert(o)); toast('اتضاف'); }
    else if (e.target.dataset.save !== undefined) { await q(sb.from(tab).update(val(tr)).eq('id', +tr.dataset.id)); toast('اتحفظ'); }
    else return;
    await loadRefs(); SCREENS.master(el, tab);
  };
};

// ---------- المدير: طلبات سعر الجملة ----------
SCREENS.pricereq = async (el) => {
  const rs = await q(sb.from('price_requests').select('*').order('id', { ascending: false }).limit(100));
  const pend = rs.filter(r => r.status === 'pending');
  el.innerHTML = `<div class="card"><h2>طلبات تعديل سعر الجملة (${pend.length} مستني)</h2>
    <table><tr><th>الصنف</th><th>كان</th><th>هيبقى</th><th>من فاتورة شراء</th><th>الحالة</th><th></th></tr>
    ${rs.map(r => `<tr><td>${esc(prod(r.product_id)?.name)}</td><td class="num">${fmt(r.old_price)}</td><td class="num">${r.status === 'pending' ? `<input type="number" value="${r.new_price}" data-p="${r.id}" style="width:100px">` : fmt(r.final_price ?? r.new_price)}</td>
      <td>#${r.purchase_id || ''}</td><td>${{ pending: 'مستني', approved: 'اتعتمد', rejected: 'اترفض' }[r.status]}</td>
      <td>${r.status === 'pending' ? `<button class="btn sm" data-ok="${r.id}">اعتماد</button> <button class="btn ghost sm" data-no="${r.id}">رفض</button>` : ''}</td></tr>`).join('')}</table></div>`;
  el.onclick = async e => {
    const ok = e.target.dataset.ok, no = e.target.dataset.no; if (!ok && !no) return;
    const id = +(ok || no);
    await q(sb.rpc('decide_price', { p_id: id, p_approve: !!ok, p_price: ok ? Number($(`[data-p="${id}"]`).value) : null }));
    toast(ok ? 'اتعتمد السعر' : 'اترفض'); await loadRefs(); SCREENS.pricereq(el);
  };
};

// ---------- المدير: لوحة اليوم ----------
SCREENS.dash = async (el) => {
  const t = today();
  const [appr, pend, preq, cb, sbal] = await Promise.all([
    q(sb.from('invoices').select('id').eq('status', 'approved').eq('biz_date', t)),
    sb.from('invoices').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    sb.from('price_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    q(sb.from('v_customer_balance').select('balance')), q(sb.from('v_supplier_balance').select('balance')),
  ]);
  const tot = appr.length ? await q(sb.from('v_invoice_totals').select('*').in('id', appr.map(i => i.id))) : [];
  const sales = tot.reduce((a, x) => a + Number(x.total), 0), cost = tot.reduce((a, x) => a + Number(x.cost_total), 0);
  const sum = a => a.reduce((s, x) => s + Number(x.balance), 0);
  el.innerHTML = `<div class="kpis">
    <div class="kpi"><small>مبيعات النهارده (${appr.length} فاتورة)</small><b>${fmt(sales)}</b></div>
    <div class="kpi"><small>مكسب النهارده (بيع − جملة)</small><b class="ok">${fmt(sales - cost)}</b></div>
    <div class="kpi"><small>فواتير مستنية اعتماد</small><b>${pend.count || 0}</b></div>
    <div class="kpi" style="cursor:pointer" onclick="location.hash='pricereq'"><small>أسعار جملة مستنية موافقتك</small><b class="red">${preq.count || 0}</b></div>
    <div class="kpi"><small>مديونية العملاء</small><b>${fmt(sum(cb))}</b></div>
    <div class="kpi"><small>علينا للموردين</small><b>${fmt(sum(sbal))}</b></div></div>
    <div class="card muted">التقارير التفصيلية (تصفية الأرباح، الرواكد، أداء الموظفين، المصروفات) جاية في المرحلة الجاية.</div>`;
};

// ---------- المدير: اليوزرات ----------
SCREENS.users = async (el) => {
  const us = await q(sb.from('profiles').select('*').order('created_at'));
  el.innerHTML = `<div class="grid2"><div class="card"><h2>اليوزرات</h2><table><tr><th>الاسم</th><th>اسم الدخول</th><th>الدور</th><th>شغال</th><th></th></tr>
    ${us.map(u => `<tr><td>${esc(u.full_name)}</td><td>${esc(u.username)}</td><td>${ROLE[u.role]}</td><td>${u.active ? '✔' : '✖'}</td>
    <td>${u.id !== S.me.id ? `<button class="btn ghost sm" data-tg="${u.id}">${u.active ? 'إيقاف' : 'تشغيل'}</button> <button class="btn ghost sm" data-pw="${u.id}">كلمة سر جديدة</button>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h3>يوزر جديد</h3><label>الاسم</label><input id="un"><label>اسم الدخول (إنجليزي من غير مسافات)</label><input id="uu" dir="ltr">
    <label>الدور</label><select id="ur">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label>كلمة السر (8 حروف على الأقل)</label><input id="up" type="password" autocomplete="new-password"><button class="btn block" id="uadd">إضافة</button></div></div>`;
  const call = async body => { const { data, error } = await sb.functions.invoke('admin-users', { body }); if (error || data?.error) { toast(data?.error || error.message, true); throw error || data; } return data; };
  $('#uadd').onclick = async () => {
    const u = $('#uu').value.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(u)) return toast('اسم الدخول لازم يكون إنجليزي (3 حروف على الأقل)', true);
    if ($('#up').value.length < 8) return toast('كلمة السر قصيرة', true);
    await call({ action: 'create', username: u, full_name: $('#un').value.trim(), role: $('#ur').value, password: $('#up').value });
    toast('اتعمل اليوزر'); SCREENS.users(el);
  };
  el.onclick = async e => {
    const tg = e.target.dataset.tg, pw = e.target.dataset.pw;
    if (tg) { const u = us.find(x => x.id === tg); await q(sb.from('profiles').update({ active: !u.active }).eq('id', tg)); SCREENS.users(el); }
    if (pw) { const p = prompt('كلمة السر الجديدة (8 حروف على الأقل)'); if (!p || p.length < 8) return; await call({ action: 'password', id: pw, password: p }); toast('اتغيرت كلمة السر'); }
  };
};

// ---------- المدير: سجل التعديلات ----------
const TBL_AR = { invoices: 'فواتير', invoice_lines: 'سطور فواتير', products: 'أصناف', customers: 'عملاء', suppliers: 'موردين', purchases: 'مشتريات', purchase_lines: 'سطور مشتريات', stock_moves: 'حركة مخزون', customer_payments: 'تحصيل', supplier_payments: 'سداد موردين', price_requests: 'أسعار جملة', bookings: 'حجوزات', booking_lines: 'سطور حجوزات', people: 'أشخاص', profiles: 'يوزرات', vehicles: 'عربيات', warehouses: 'مخازن' };
SCREENS.audit = async (el) => {
  const rows = await q(sb.from('audit_log').select('*').order('id', { ascending: false }).limit(300));
  const diff = r => { if (!r.old_data) return 'إضافة'; return Object.keys(r.new_data).filter(k => JSON.stringify(r.old_data[k]) !== JSON.stringify(r.new_data[k])).map(k => `${k}: ${esc(r.old_data[k])} ← ${esc(r.new_data[k])}`).join('<br>'); };
  el.innerHTML = `<div class="card"><h2>سجل التعديلات (آخر 300)</h2><table><tr><th>إمتى</th><th>مين</th><th>فين</th><th>رقم</th><th>إيه اتغير</th></tr>
    ${rows.map(r => `<tr><td>${dt(r.at)}</td><td>${esc(r.user_name || '')}</td><td>${TBL_AR[r.table_name] || r.table_name}</td><td>${esc(r.row_id)}</td><td style="font-size:13px">${diff(r)}</td></tr>`).join('')}</table></div>`;
};

// ---------- CRM (مبدئي: بدون مديونية) ----------
SCREENS.crm = async (el) => {
  const invs = await q(sb.from('invoices').select('id,customer_id,biz_date').eq('status', 'approved').order('biz_date', { ascending: false }).limit(5000));
  const last = new Map(), cnt = new Map();
  invs.forEach(i => { if (!last.has(i.customer_id)) last.set(i.customer_id, i.biz_date); cnt.set(i.customer_id, (cnt.get(i.customer_id) || 0) + 1); });
  const t = today();
  const rows = S.customers.filter(c => c.active).map(c => ({ c, last: last.get(c.id), n: cnt.get(c.id) || 0, gap: last.get(c.id) ? Math.round((new Date(t) - new Date(last.get(c.id))) / 864e5) : null }))
    .sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1));
  el.innerHTML = `<div class="card"><h2>العملاء</h2><p class="muted">مرتبين باللي بقاله أكتر مدة مطلبش. سجل المكالمات ولوحة المتابعة جايين في المرحلة الجاية.</p>
    <table><tr><th>العميل</th><th>التليفون</th><th>آخر طلب</th><th>بقاله (يوم)</th><th>عدد الطلبات</th></tr>
    ${rows.map(r => `<tr><td>${esc(r.c.name)}</td><td dir="ltr">${esc(r.c.phone || '')}</td><td>${r.last || '—'}</td><td class="${r.gap >= 6 ? 'red' : ''}">${r.gap ?? '—'}</td><td>${r.n}</td></tr>`).join('')}</table></div>`;
};

boot();
