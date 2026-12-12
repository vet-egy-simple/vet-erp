/**
 * نسخ احتياطي كل ليلة على جوجل درايف + PDF فواتير اليوم.
 * بيعمل فولدر «برنامج الحسابات» وجواه فولدر بتاريخ كل يوم (مثلًا 2026-12-12) فيه:
 *   - نسخة احتياطية كاملة (JSON)
 *   - فواتير اليوم PDF (خفيف)
 * وبيبعتلك إيميل لو مساحة درايف عدّت 70%. ونداء كل ليلة بيخلّي Supabase المجاني صاحي.
 *
 * الإعداد مرة واحدة: افتح «إعدادات المشروع» ← «خصائص النص البرمجي» وضيف BACKUP_KEY
 * (المفتاح اللي طلعته من البرنامج: النظام ← النسخ الاحتياطي). وبعدين شغّل install مرة واحدة.
 */
const FUNCTION_URL = 'https://xuehrsftrdeyinvxtcds.supabase.co/functions/v1/backup-export';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh1ZWhyc2Z0cmRleWludnh0Y2RzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5NDk0MDYsImV4cCI6MjExMjUyNTQwNn0._TWmIiGdG2WtfeRM_Wjl0zyHNMWSK7dGN_-06Kv6uIg'; // مفتاح عام (نفس اللي في البرنامج)، مش سر
const ROOT_FOLDER = 'برنامج الحسابات';
const COMPANY = 'الشركة البيطرية';
const COMPLAINTS = 'للشكاوى: المدير الإداري: ا/ عبدالفتاح مجدي 01044801940';

function install() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('nightly').timeBased().atHour(23).nearMinute(30).everyDays(1).inTimezone('Africa/Cairo').create();
  nightly(); // تجربة دلوقتي
}

function call_(what, extra) {
  const key = PropertiesService.getScriptProperties().getProperty('BACKUP_KEY');
  if (!key) throw new Error('ضيف BACKUP_KEY في خصائص النص البرمجي الأول');
  const res = UrlFetchApp.fetch(FUNCTION_URL + '?what=' + what + (extra || ''), {
    headers: { 'x-backup-key': key, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('السيرفر رد بـ ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  return res.getContentText();
}

function folder_(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }

function nightly() {
  const day = Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd');
  const dir = folder_(folder_(DriveApp.getRootFolder(), ROOT_FOLDER), day);
  // 1) النسخة الاحتياطية الكاملة
  const backup = call_('backup');
  dir.createFile(Utilities.newBlob(backup, 'application/json', 'نسخة احتياطية ' + day + '.json'));
  // 2) فواتير اليوم PDF
  const d = JSON.parse(call_('invoices', '&date=' + day));
  if (d.invoices.length) dir.createFile(Utilities.newBlob(invoicesHtml_(d), 'text/html', 'f.html').getAs('application/pdf').setName('فواتير ' + day + '.pdf'));
  // 3) تنبيه المساحة
  const used = DriveApp.getStorageUsed(), limit = DriveApp.getStorageLimit();
  if (limit > 0 && used / limit >= 0.7) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'تنبيه: مساحة جوجل درايف ' + Math.round(used / limit * 100) + '%',
    'مساحة درايف قربت تخلص. النسخ الاحتياطية والفواتير بتتحفظ في فولدر «' + ROOT_FOLDER + '». ممكن تمسح نسخ قديمة أو ترقّي المساحة.');
}

function invoicesHtml_(d) {
  const by = (a) => Object.fromEntries(a.map(x => [x.id, x]));
  const C = by(d.customers), P = by(d.products);
  const m = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const e = s => String(s == null ? '' : s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const phone = n => (d.people.find(p => p.kind === 'accountant' && p.name === n) || {}).phone || '';
  const pages = d.invoices.sort((a, b) => a.invoice_no - b.invoice_no).map(inv => {
    const ls = d.lines.filter(l => l.invoice_id === inv.id), sub = ls.reduce((s, l) => s + l.qty * l.price, 0), net = sub - Number(inv.discount || 0);
    const paid = d.payments.filter(p => p.invoice_id === inv.id).reduce((s, p) => s + Number(p.amount), 0), c = C[inv.customer_id] || {};
    const drv = (d.people.find(p => p.id === inv.driver_id) || {}).name || '—';
    return '<div class="p"><div class="h"><b>' + COMPANY + '</b><b>فاتورة بيع رقم ' + inv.invoice_no + '</b></div>' +
      '<div class="i">العميل: <b>' + e(c.name) + '</b> · ' + e(c.phone || '') + ' · التاريخ: ' + inv.biz_date + ' · السواق: ' + e(drv) + '</div>' +
      '<table><tr><th>م</th><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>' +
      ls.map((l, i) => '<tr><td>' + (i + 1) + '</td><td>' + e((P[l.product_id] || {}).name) + '</td><td>' + l.qty + '</td><td>' + m(l.price) + '</td><td>' + m(l.qty * l.price) + '</td></tr>').join('') + '</table>' +
      '<div class="t">' + (inv.discount ? 'الإجمالي ' + m(sub) + ' · الخصم ' + m(inv.discount) + ' · ' : '') + '<b>الصافي ' + m(net) + '</b>' + (paid ? ' · المدفوع ' + m(paid) + ' · المتبقي ' + m(net - paid) : '') + '</div>' +
      '<div class="f">المحاسب: ' + e(inv.approver_name) + ' ' + e(phone(inv.approver_name)) + '<br>' + COMPLAINTS + '</div></div>';
  });
  return '<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Arial;font-size:11px}.p{page-break-after:always;padding:8px}.h{display:flex;justify-content:space-between;border-bottom:2px solid #164A5B;padding-bottom:4px;font-size:14px}' +
    '.i{margin:6px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:3px 5px;text-align:right}th{background:#E7EDF2}.t{margin-top:6px}.f{margin-top:10px;font-size:10px;color:#333;border-top:1px dashed #999;padding-top:4px}</style></head><body>' +
    pages.join('') + '</body></html>';
}
