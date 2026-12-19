/**
 * أسماء الأصناف وأسعار البيع في البرنامج من شيت «قائمة الأسعار» — اتجاه واحد: الشيت ← البرنامج.
 * أي صنف جديد في الشيت بيتضاف للبرنامج بنفس الاسم، وأي سعر بيع يتغير بيتحدث.
 * السكربت ده بيقرا بس، ومش بيكتب أي حاجة في الشيت.
 *
 * التركيب (مرة واحدة):
 *  1) من الشيت: Extensions (الإضافات) ← Apps Script، والصق الملف ده كله، واحفظ.
 *  2) ⚙️ Project Settings ← Script Properties ← Add:  BACKUP_KEY = نفس مفتاح النسخ الاحتياطي اللي عملته من البرنامج.
 *  3) اختار الدالة install من فوق ودوس Run، ووافق على الصلاحيات.
 * بعدها: كل 5 دقايق السكربت بيبعت الأسعار، والبرنامج بيحدّث أي صنف سعره اتغير بس.
 */
const FUNCTION_URL = 'https://xuehrsftrdeyinvxtcds.supabase.co/functions/v1/backup-export';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh1ZWhyc2Z0cmRleWludnh0Y2RzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5NDk0MDYsImV4cCI6MjExMjUyNTQwNn0._TWmIiGdG2WtfeRM_Wjl0zyHNMWSK7dGN_-06Kv6uIg'; // مفتاح عام، مش سر
const SHEET_NAME = 'Master';
const NAME_HEADER = 'الصنف';
const PRICE_HEADER = 'سعر البيع';

function install() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncPrices').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncPrices').timeBased().everyMinutes(5).create();
  const r = syncPrices();
  Logger.log('اتركّب. أول تحديث: ' + JSON.stringify(r));
}

function syncPrices() {
  const key = PropertiesService.getScriptProperties().getProperty('BACKUP_KEY');
  if (!key) throw new Error('حط BACKUP_KEY في Script Properties الأول');
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('مش لاقي تاب ' + SHEET_NAME);
  const v = sh.getDataRange().getDisplayValues();
  const hdr = v[0].map(h => String(h).trim());
  const ni = hdr.indexOf(NAME_HEADER), pi = hdr.indexOf(PRICE_HEADER);
  const wi = hdr.findIndex(h => h.indexOf('سعر الجملة') === 0), ci = hdr.indexOf('القسم الفرعي'); // اختياري
  if (ni < 0 || pi < 0) throw new Error('مش لاقي عمود «' + NAME_HEADER + '» أو «' + PRICE_HEADER + '» في أول صف');
  // العمود الأول (من غير عنوان) = التصنيف: أدوية بيطرية / مستلزمات ...
  const items = v.slice(1).map(r => ({ name: String(r[ni]).trim(), price: String(r[pi]).trim(),
    wholesale: wi >= 0 ? String(r[wi]).trim() : '', company: ci >= 0 ? String(r[ci]).trim() : '', cat: String(r[0]).trim() })).filter(x => x.name);
  // ميبعتش غير لو حاجة اتغيرت من آخر مرة
  const sig = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(items)));
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('LAST_SIG') === sig) return { skipped: true };
  const res = UrlFetchApp.fetch(FUNCTION_URL + '?what=prices', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ items: items }), muteHttpExceptions: true,
    headers: { 'x-backup-key': key, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY },
  });
  if (res.getResponseCode() !== 200) throw new Error('البرنامج رفض: ' + res.getContentText());
  props.setProperty('LAST_SIG', sig);
  return JSON.parse(res.getContentText());
}
