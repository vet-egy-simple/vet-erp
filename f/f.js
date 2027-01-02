// صفحة الفاتورة العامة للعميل: f/?t=<رمز>[,<رمز>]
// مستقلة تمامًا عن البرنامج: بتقرا الفاتورة بالرمز بس (من غير دخول)، ومفيهاش أي رابط للسيستم.
const { createClient } = window.supabase;
const C = window.VET_CONFIG;
const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fail = () => { $('#app').innerHTML = '<div class="pub-wrap"><div class="alert alert-warn" style="margin-top:30px">اللينك ده مش شغال أو الفاتورة اتلغت. كلّم الحسابات عشان يبعتولك لينك جديد.</div></div>'; };

const tokens = (new URLSearchParams(location.search).get('t') || '').split(',').map(x => x.trim()).filter(x => /^[a-f0-9]{40,80}$/i.test(x)).slice(0, 10);
(async () => {
  document.title = 'فاتورة · ' + C.COMPANY;
  if (!tokens.length) return fail();
  const res = await Promise.all(tokens.map(t => sb.rpc('get_invoice_by_token', { p_token: t }).then(x => x.data).catch(() => null)));
  const ok = res.filter(Boolean); if (!ok.length) return fail();
  // لو المدفوع أكتر من الفاتورة: نوضح إن الزيادة سددت من الرصيد السابق (بدل باقي بالسالب)
  const extraRow = (net, x, f) => { const e = Number(x.paid || 0) - net, pv = Number(x.prev_balance || 0); return e > 0.009 ? f(pv > 0.009 ? 'منه سداد من الرصيد السابق' : 'زيادة عن الفاتورة', money(pv > 0.009 ? Math.min(e, pv) : e)) : ''; };
  const balLbl = v => v < 0 ? 'رصيد ليك عندنا' : 'الباقي عليك';
  const row = (k, v, cls = '') => `<div class="${cls}"><span>${k}</span><b>${v}</b></div>`;
  const html = ok.map(x => { const sub = x.lines.reduce((a, l) => a + l.qty * l.price, 0), net = sub - Number(x.discount || 0), c = x.customer || {};
    return `<div class="inv2"><div class="i2-h"><div class="i2-co"><img src="../img/logo.jpg"><b>${esc(C.COMPANY)}</b></div><div class="i2-title">فاتورة بيع${x.sale_type === 'قطاعي' ? ' (قطاعي)' : ''}</div></div>
      <div class="i2-info"><div><span>دكتور /</span><b>${esc(c.name || '')}</b></div><div><span>رقم الفاتورة:</span><b>${esc(x.invoice_no)}</b></div>
        <div><span>التليفون:</span><b dir="ltr">${esc(c.phone || '—')}</b></div><div><span>التاريخ:</span><b>${esc(x.biz_date)}</b></div>
        <div><span>العنوان:</span><b>${esc(c.address || '—')}</b></div><div><span>المندوب:</span><b>${esc(x.driver || '—')}</b></div></div>
      <table><thead><tr><th class="c" style="text-align:center">م</th><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>
      ${x.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.name)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.qty * l.price)}</td></tr>`).join('')}</tbody></table>
      <div class="i2-bottom">${x.notes ? `<div class="i2-n"><b>ملاحظات:</b> ${esc(x.notes)}</div>` : '<div class="i2-sp"></div>'}
      <div class="i2-t">${row('عدد الأصناف', x.lines.length)}${Number(x.discount) ? row('الإجمالي', money(sub)) + row('الخصم', money(x.discount)) : ''}${row('صافي الفاتورة', money(net) + ' ج', 'net')}
        ${x.prev_balance != null ? row('الرصيد السابق', money(x.prev_balance)) + row('المدفوع', money(x.paid)) + extraRow(net, x, row) + row(balLbl(x.prev_balance + net - x.paid), money(Math.abs(x.prev_balance + net - x.paid)) + ' ج', 'bal') : Number(x.paid) ? row('المدفوع', money(x.paid)) + (x.paid > net ? row('زيادة عن الفاتورة', money(x.paid - net)) : row('المتبقي', money(net - x.paid))) : ''}</div></div>
      <div class="i2-sp"></div>
      <div class="i2-f"><div class="i2-acc">المحاسب: <b>${esc(x.approver_name || '')}</b>${x.approver_phone ? ` · <b dir="ltr">${esc(x.approver_phone)}</b>` : ''}</div><div class="i2-cm">${esc(C.COMPLAINTS || '')}</div></div></div>`; });
  const bal = ok[ok.length - 1].balance;
  // شاشة الموبايل: كروت مرتبة (والطباعة/PDF بشكل الفاتورة العادي من #print-area)
  const tel = p => String(p || '').replace(/[^\d+]/g, '');
  const card = x => { const sub = x.lines.reduce((a, l) => a + l.qty * l.price, 0), net = sub - Number(x.discount || 0), c = x.customer || {};
    const kv = (k, v, ltr) => v ? `<div class="kv"><span>${k}</span><b${ltr ? ' dir="ltr"' : ''}>${esc(v)}</b></div>` : '';
    const tr = (k, v, cls = '') => `<div class="tr ${cls}"><span>${k}</span><b>${v}</b></div>`;
    return `<section class="fx-card">
      <div class="fx-no"><span>فاتورة رقم <b>${esc(x.invoice_no)}</b></span><span>${esc(x.biz_date)}</span></div>
      <div class="fx-info">${kv('دكتور /', c.name)}${kv('التليفون', c.phone, 1)}${kv('العنوان', c.address)}${kv('المندوب', x.driver)}</div>
      <div class="fx-items"><div class="fx-ih"><span>الصنف</span><span>الإجمالي</span></div>
        ${x.lines.map(l => `<div class="fx-it"><div class="nm">${esc(l.name)}</div><div class="ln"><span><b>${fmt(l.qty)}</b> × ${money(l.price)}</span><b>${money(l.qty * l.price)}</b></div></div>`).join('')}</div>
      <div class="fx-tot">${tr('عدد الأصناف', x.lines.length)}${Number(x.discount) ? tr('الإجمالي قبل الخصم', money(sub)) + tr('الخصم', money(x.discount), 'dis') : ''}</div>
      ${x.prev_balance != null ? (() => { const after = x.prev_balance + net - Number(x.paid || 0); return `<div class="fx-acct"><div class="fx-at">حساب حضرتك</div>
        ${tr('الرصيد السابق', money(x.prev_balance) + ' ج', 'prev')}${tr('+ إجمالي الفاتورة', money(net) + ' ج', 'tot')}${tr('− المدفوع', money(x.paid) + ' ج', 'paid')}${extraRow(net, x, tr)}
        ${tr(balLbl(after), money(Math.abs(after)) + ' ج', after < 0 ? 'rem cr' : 'rem')}</div>`; })()
        : `<div class="fx-tot">${tr('صافي الفاتورة', money(net) + ' ج', 'net')}${Number(x.paid) ? tr('المدفوع', money(x.paid)) + (x.paid > net ? tr('زيادة عن الفاتورة', money(x.paid - net) + ' ج') : tr('المتبقي', money(net - x.paid) + ' ج')) : ''}</div>`}
      ${x.notes ? `<div class="fx-notes"><b>ملاحظات:</b> ${esc(x.notes)}</div>` : ''}
      ${x.approver_name ? `<div class="fx-acc">المحاسب: <b>${esc(x.approver_name)}</b></div>` : ''}</section>`; };
  const acc = [...ok].reverse().find(x => tel(x.approver_phone)), mgr = tel(C.MANAGER_PHONE);
  const btns = (acc ? `<a class="fx-call acc" href="tel:${tel(acc.approver_phone)}">📞 اتصل بالحسابات<small>${esc(acc.approver_name || '')}</small></a>` : '')
    + (mgr ? `<a class="fx-call mgr" href="tel:${mgr}">📞 ${esc(C.MANAGER_TITLE || 'المدير')}<small>${esc(C.MANAGER_NAME || '')}</small></a>` : '');
  $('#app').innerHTML = `<div class="fx">
    <header class="fx-h"><img src="../img/logo.jpg" alt=""><div><b>${esc(C.COMPANY)}</b><span>فاتورة بيع</span></div><button class="fx-pdf" id="pubp">حفظ PDF / طباعة</button></header>
    ${(() => { const L = ok[ok.length - 1], after = L.prev_balance != null ? L.prev_balance + L.lines.reduce((a, l) => a + l.qty * l.price, 0) - Number(L.discount || 0) - Number(L.paid || 0) : null;
      return bal != null && (after == null || Math.abs(after - bal) > 0.009) ? `<div class="fx-bal">${after == null ? 'رصيد حضرتك الحالي' : 'رصيد حضرتك لحد النهارده'}: <b dir="ltr">${money(bal)}</b> ج</div>` : ''; })()}
    ${ok.map(card).join('')}
    ${bal != null ? '<button class="fx-stmt" id="stmt">📄 كشف حسابي<small>كل فواتيرك ودفعاتك ورصيدك</small></button>' : ''}
    ${btns ? `<div class="fx-help">لو في أي استفسار عن الفاتورة كلّمنا</div>` : ''}
    <div class="fx-foot">${esc(C.COMPLAINTS || '')}</div></div>
    ${btns ? `<div class="fx-bar">${btns}</div>` : ''}`;
  $('#print-area').className = 'a4'; $('#print-area').innerHTML = html.join('');
  $('#pubp').onclick = () => { const ps = document.createElement('style'); ps.textContent = '@page{size:A4 portrait;margin:0}'; document.head.append(ps); window.print(); };
  const invView = $('#app').innerHTML, invPrint = $('#print-area').innerHTML;
  const backInv = () => { $('#app').innerHTML = invView; $('#print-area').className = 'a4'; $('#print-area').innerHTML = invPrint; bind(); scrollTo(0, 0); };
  const bind = () => { $('#pubp').onclick = () => { const ps = document.createElement('style'); ps.textContent = '@page{size:A4 portrait;margin:0}'; document.head.append(ps); window.print(); };
    if ($('#stmt')) $('#stmt').onclick = () => statement(); };
  bind();

  // ---------- كشف الحساب (نفس رمز الفاتورة، قراءة بس) ----------
  const ymd = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const statement = async (from, to) => {
    const now = new Date(), t = to || ymd(now), f = from || ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    $('#app').innerHTML = '<div class="fx"><div class="fx-load">جاري فتح كشف الحساب...</div></div>';
    let S = null; try { S = (await sb.rpc('get_statement_by_token', { p_token: tokens[0], p_from: f, p_to: t })).data; } catch (e) { console.warn(e); }
    if (!S) { $('#app').innerHTML = '<div class="fx"><div class="alert">مقدرناش نفتح كشف الحساب دلوقتي. جرّب تاني بعد شوية أو كلّمنا.</div><button class="fx-back" id="bk">→ رجوع للفاتورة</button></div>'; $('#bk').onclick = backInv; return; }
    const rows = [...S.invoices.map(x => ({ d: x.date, at: x.at, t: 'inv', x })), ...S.payments.map(x => ({ d: x.date, at: x.at, t: 'pay', x }))]
      .sort((a, b) => a.d.localeCompare(b.d) || String(a.at).localeCompare(String(b.at)));
    let bal = Number(S.opening), tin = 0, tout = 0;
    const balTxt = v => `${money(Math.abs(v))} ج <small>${Math.abs(v) < 0.005 ? '' : v > 0 ? 'عليك' : 'ليك'}</small>`;
    const items = rows.map(r => {
      if (r.t === 'inv') { const v = Number(r.x.total); bal += v; tin += v;
        return `<details class="st-row inv"><summary><div class="st-l"><b>فاتورة رقم ${esc(r.x.no)}</b><small>${esc(r.d)} · ${(r.x.lines || []).length} صنف</small></div><div class="st-r"><b class="up">+ ${money(v)}</b><small>الرصيد ${balTxt(bal)}</small></div></summary>
          <div class="st-lines">${(r.x.lines || []).map(l => `<div><span>${esc(l.name)}</span><span>${fmt(l.qty)} × ${money(l.price)} = <b>${money(l.qty * l.price)}</b></span></div>`).join('')}${Number(r.x.discount) ? `<div><span>خصم</span><b>− ${money(r.x.discount)}</b></div>` : ''}</div></details>`; }
      const v = Number(r.x.amount); bal -= v; if (r.x.kind === 'charge') tin -= v; else tout += v;
      if (r.x.kind === 'charge') return `<div class="st-row pay"><div class="st-l"><b>${esc(r.x.note || 'مبلغ')}</b><small>${esc(r.d)}</small></div><div class="st-r"><b class="up">+ ${money(-v)}</b><small>الرصيد ${balTxt(bal)}</small></div></div>`;
      return `<div class="st-row pay"><div class="st-l"><b>${r.x.kind === 'discount' ? 'خصم مسموح' : 'دفعة'}${r.x.inv ? ` (فاتورة ${esc(r.x.inv)})` : ''}</b><small>${esc(r.d)}</small></div><div class="st-r"><b class="dn">− ${money(v)}</b><small>الرصيد ${balTxt(bal)}</small></div></div>`; }).join('');
    const chip = (k, a, b) => `<button class="fx-chip" data-f="${a}" data-t="${b}">${k}</button>`;
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1), pm0 = new Date(now.getFullYear(), now.getMonth() - 1, 1), pm1 = new Date(now.getFullYear(), now.getMonth(), 0);
    $('#app').innerHTML = `<div class="fx">
      <header class="fx-h"><img src="../img/logo.jpg" alt=""><div><b>${esc(C.COMPANY)}</b><span>كشف حساب: ${esc(S.customer.name)}</span></div><button class="fx-pdf" id="spdf">حفظ PDF / طباعة</button></header>
      <button class="fx-back" id="bk">→ رجوع للفاتورة</button>
      <div class="st-now"><span>رصيد حضرتك النهارده</span><b>${balTxt(Number(S.balance))}</b></div>
      <div class="fx-card st-filter"><div class="st-chips">${chip('الشهر ده', ymd(m0), ymd(now))}${chip('الشهر اللي فات', ymd(pm0), ymd(pm1))}${chip('آخر 3 شهور', ymd(new Date(now.getFullYear(), now.getMonth() - 2, 1)), ymd(now))}${chip('السنة دي', ymd(new Date(now.getFullYear(), 0, 1)), ymd(now))}</div>
        <div class="st-dates"><label>من <input type="date" id="sf" value="${S.from}"></label><label>إلى <input type="date" id="stt" value="${S.to}"></label><button id="sgo">عرض</button></div></div>
      <section class="fx-card"><div class="fx-no"><span>من ${esc(S.from)} لـ ${esc(S.to)}</span></div>
        <div class="st-row open"><div class="st-l"><b>رصيد أول المدة</b></div><div class="st-r"><b>${balTxt(Number(S.opening))}</b></div></div>
        ${items || '<div class="st-empty">مفيش فواتير ولا دفعات في المدة دي</div>'}
        <div class="fx-acct"><div class="fx-at">ملخص المدة</div><div class="tr prev"><span>رصيد أول المدة</span><b>${money(S.opening)} ج</b></div><div class="tr tot"><span>+ الفواتير والمبالغ</span><b>${money(tin)} ج</b></div><div class="tr paid"><span>− الدفعات والخصومات</span><b>${money(tout)} ج</b></div>
          <div class="tr rem ${bal < 0 ? 'cr' : ''}"><span>${bal < 0 ? 'رصيد ليك آخر المدة' : 'الباقي عليك آخر المدة'}</span><b>${money(Math.abs(bal))} ج</b></div></div></section>
      ${btns ? `<div class="fx-help">لو في أي استفسار عن حسابك كلّمنا</div>` : ''}<div class="fx-foot">${esc(C.COMPLAINTS || '')}</div></div>
      ${btns ? `<div class="fx-bar">${btns}</div>` : ''}`;
    scrollTo(0, 0);
    $('#bk').onclick = backInv;
    $('#sgo').onclick = () => statement($('#sf').value, $('#stt').value);
    document.querySelectorAll('.fx-chip').forEach(b => b.onclick = () => statement(b.dataset.f, b.dataset.t));
    // الطباعة: جدول بسيط
    let rb = Number(S.opening);
    $('#print-area').className = 'a4';
    $('#print-area').innerHTML = `<div class="st-print"><div class="sp-h"><img src="../img/logo.jpg"><div><b>${esc(C.COMPANY)}</b><div>كشف حساب: <b>${esc(S.customer.name)}</b></div><div>من ${esc(S.from)} إلى ${esc(S.to)}</div></div></div>
      <table><thead><tr><th>التاريخ</th><th>البيان</th><th>عليه</th><th>له</th><th>الرصيد</th></tr></thead><tbody>
      <tr><td></td><td><b>رصيد أول المدة</b></td><td></td><td></td><td>${money(rb)}</td></tr>
      ${rows.map(r => { const inv = r.t === 'inv', ch = r.x.kind === 'charge', v = Number(inv ? r.x.total : r.x.amount); rb += inv ? v : -v;
        return `<tr><td>${esc(r.d)}</td><td>${inv ? 'فاتورة رقم ' + esc(r.x.no) + '<div class="sp-l">' + (r.x.lines || []).map(l => esc(l.name) + ' ' + fmt(l.qty) + '×' + money(l.price)).join('، ') + '</div>' : ch ? esc(r.x.note || 'مبلغ') : (r.x.kind === 'discount' ? 'خصم مسموح' : 'دفعة')}</td><td>${inv ? money(v) : ch ? money(-v) : ''}</td><td>${inv || ch ? '' : money(v)}</td><td>${money(rb)}</td></tr>`; }).join('')}
      <tr class="sp-t"><td></td><td>الإجمالي</td><td>${money(tin)}</td><td>${money(tout)}</td><td>${money(rb)}</td></tr></tbody></table>
      <div class="sp-f">رصيد ${rb < 0 ? 'ليك' : 'عليك'} آخر المدة: <b>${money(Math.abs(rb))} ج</b> · رصيدك النهارده: <b>${money(S.balance)} ج</b><br>${esc(C.COMPLAINTS || '')}</div></div>`;
    $('#spdf').onclick = () => { const ps = document.createElement('style'); ps.textContent = '@page{size:A4 portrait;margin:10mm}'; document.head.append(ps); window.print(); };
  };
})();
