// صفحة الفاتورة العامة للعميل: f/?t=<رمز>[,<رمز>]
// مستقلة تمامًا عن البرنامج: بتقرا الفاتورة بالرمز بس (من غير دخول)، ومفيهاش أي رابط للسيستم.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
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
        ${x.prev_balance != null ? row('الرصيد السابق', money(x.prev_balance)) + row('المدفوع', money(x.paid)) + row(balLbl(x.prev_balance + net - x.paid), money(Math.abs(x.prev_balance + net - x.paid)) + ' ج', 'bal') : Number(x.paid) ? row('المدفوع', money(x.paid)) + row('المتبقي', money(net - x.paid)) : ''}</div></div>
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
        ${tr('الرصيد السابق', money(x.prev_balance) + ' ج', 'prev')}${tr('+ إجمالي الفاتورة', money(net) + ' ج', 'tot')}${tr('− المدفوع', money(x.paid) + ' ج', 'paid')}
        ${tr(balLbl(after), money(Math.abs(after)) + ' ج', after < 0 ? 'rem cr' : 'rem')}</div>`; })()
        : `<div class="fx-tot">${tr('صافي الفاتورة', money(net) + ' ج', 'net')}${Number(x.paid) ? tr('المدفوع', money(x.paid)) + tr('المتبقي', money(net - x.paid) + ' ج') : ''}</div>`}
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
    ${btns ? `<div class="fx-help">لو في أي استفسار عن الفاتورة كلّمنا</div>` : ''}
    <div class="fx-foot">${esc(C.COMPLAINTS || '')}</div></div>
    ${btns ? `<div class="fx-bar">${btns}</div>` : ''}`;
  $('#print-area').className = 'a4'; $('#print-area').innerHTML = html.join('');
  $('#pubp').onclick = () => { const ps = document.createElement('style'); ps.textContent = '@page{size:A4 portrait;margin:0}'; document.head.append(ps); window.print(); };
})();
