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
  // شكل الطباعة نفسه على الشاشة
  const st = document.createElement('style');
  st.textContent = [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules]; } catch { return []; } })
    .filter(x => x.media && [...x.media].includes('print')).flatMap(x => [...x.cssRules]).filter(x => x.selectorText && !/body|#print-area$|^#print-area\s*$/.test(x.selectorText))
    .map(x => x.selectorText.split(',').map(z => '.pub-doc ' + z.trim().replace(/^#print-area(\.a4)?\s*/, '')).join(', ') + '{' + x.style.cssText + '}').join('\n');
  document.head.append(st);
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
        ${Number(x.paid) ? row('المدفوع', money(x.paid)) + row('المتبقي', money(net - x.paid)) : ''}</div></div>
      <div class="i2-sp"></div>
      <div class="i2-f"><div class="i2-acc">المحاسب: <b>${esc(x.approver_name || '')}</b>${x.approver_phone ? ` · <b dir="ltr">${esc(x.approver_phone)}</b>` : ''}</div><div class="i2-cm">${esc(C.COMPLAINTS || '')}</div></div></div>`; });
  const bal = ok[ok.length - 1].balance;
  $('#app').innerHTML = `<div class="pub-wrap"><div class="pub-bar"><b>${esc(C.COMPANY)}</b><button class="btn btn-secondary" id="pubp">حفظ PDF / طباعة</button></div>
    ${bal != null ? `<div class="alert alert-info">رصيد حضرتك الحالي: <b class="num">${money(bal)}</b> ج</div>` : ''}<div class="pub-doc">${html.join('')}</div>
    <div class="pub-foot">${esc(C.COMPLAINTS || '')}</div></div>`;
  $('#print-area').className = 'a4'; $('#print-area').innerHTML = html.join('');
  $('#pubp').onclick = () => { const ps = document.createElement('style'); ps.textContent = '@page{size:A4 portrait;margin:0}'; document.head.append(ps); window.print(); };
})();
