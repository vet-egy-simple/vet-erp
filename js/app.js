// برنامج الحسابات والمخزن - الشركة البيطرية
// مكتبة Supabase محفوظة جوه البرنامج نفسه (ملف واحد) بدل 9 ملفات من CDN ورا بعض: أسرع بكتير في أول فتح
import { makeBigFetch } from './bigfetch.js?v=202612260110';
import { words, latin, makeMatcher, pickMatch, readLine, isoDate, isoMonth } from './scan.js?v=202612290420';
const { createClient } = window.supabase;

const C = window.VET_CONFIG;
const sb = createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { global: { fetch: makeBigFetch() } });
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
// يوم الشغل: المخزن بيجهز طلبيات بكرة بالليل، فاللي بعد نص الليل لحد 5 الفجر لسه تبع اليوم اللي قبله
const workDay = (s = Date.now()) => new Date(new Date(s).getTime() - 5 * 3600e3).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
// شفت المخزن (078): أمين المخزن بيفتح ويقفل، وفواتير الشفت بتروح للمحاسب لما يتقفل. اللي نسي يقفله بيتحسب مقفول من 5 الفجر
const shiftDay = x => workDay(x.opened_at);
const shiftOpen = x => !x.closed_at && shiftDay(x) >= workDay();
const loadShifts = async () => { const { data, error } = await sb.from('wh_shifts').select('*').order('id', { ascending: false }).limit(40); if (!error) S.shifts = data; return S.shifts || []; };
const shiftOf = i => i.shift_id && (S.shifts || []).find(x => x.id === i.shift_id);
// يوم الفاتورة = يوم الشفت بتاعها، والقديمة اللي من غير شفت = يوم ما اتعملت
const invShiftDay = i => { const x = shiftOf(i); return x ? shiftDay(x) : workDay(i.created_at); };
// آخر يوم وصل للمحاسب: يوم آخر شفت اتقفل، ولو مفيش شفتات لسه يبقى امبارح
const lastReadyDay = () => (S.shifts || []).filter(x => !shiftOpen(x)).map(shiftDay).sort().pop() || addDays(workDay(), -1);
// فاتورة مستنية: 'new' = الشفت لسه مفتوح، 'y' = آخر شفت اتقفل، 'old' = متأخرة من شفتات قبله
const pendBucket = i => { const x = shiftOf(i), d = invShiftDay(i); if (x ? shiftOpen(x) : i.source !== 'accountant' && d >= workDay()) return 'new'; return d >= lastReadyDay() ? 'y' : 'old'; };
const dayName = d => new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
const dt = s => s ? new Date(s).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const tm = s => s ? new Date(s).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' }) : '';
const longDate = () => new Date().toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const STATUS = { pending: 'مستنية اعتماد', approved: 'معتمدة', merged: 'اتسحبت في فاتورة', cancelled: 'ملغية' };
const METHOD = { cash: 'كاش', transfer: 'تحويل بنكي', wallet: 'محفظة / إنستاباي', cheque: 'شيك', other: 'أخرى' };
// العهد اتلغت (072): حسابات kind='custody' القديمة للسجل بس، ومتظهرش في أي اختيار
const ACC_KIND = { cash: 'خزنة', wallet: 'محفظة', bank: 'بنك' };
// كل خانات الحساب بتبدأ بالخزنة الرئيسية على كل الأجهزة. «الحساب الافتراضي للجهاز» اتلغى (29/12): كان بيوّدي الكاش على محفظة من غير ما حد ياخد باله
const defAccount = () => { const a = (S.accounts || []).filter(x => x.active && x.kind !== 'custody'); return (a.find(x => x.name === 'الخزنة الرئيسية') || a.find(x => x.kind === 'cash') || a[0])?.id; };
// تنضيف مرة واحدة: الافتراضي القديم بيتشال، ومن المسودات المحفوظة كمان
try {
  const old = localStorage.defAcct;
  if (old) {
    for (const k of Object.keys(localStorage)) {
      if (!/^(accDraft_|xgrid:)/.test(k)) continue;
      try { const d = JSON.parse(localStorage[k]); if (String(d.pay_account) === old) delete d.pay_account; (d.rows || []).forEach(x => { if (String(x.m) === old) delete x.m; }); localStorage[k] = JSON.stringify(d); } catch { /* مسودة تالفة */ }
    }
    localStorage.removeItem('defAcct');
  }
} catch { /* المتصفح مانع التخزين */ }
const accountOptions = (sel = defAccount()) => Object.entries(ACC_KIND).map(([k, v]) => { const xs = (S.accounts || []).filter(a => a.active && a.kind === k);
  return xs.length ? `<optgroup label="${v}">${xs.map(a => `<option data-acc value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : ''; }).join('')
  + (S.accounts || []).filter(a => a.kind === 'custody' && a.id === sel).map(a => `<option value="${a.id}" selected>${esc(a.name)} (قديم)</option>`).join('');   // تعديل حركة قديمة: حسابها يفضل باين
// أي حساب في السيستم (041): الخزن والمحافظ + العملاء والموردين والأشخاص. قيمة الطرف بالشكل c:5 / s:3 / p:7
const partyAccOptions = (sel = defAccount()) => accountOptions(sel)
  + `<optgroup label="عملاء">${(S.customers || []).filter(c => c.active !== false).map(c => `<option data-acc value="c:${c.id}">${esc(c.name)}</option>`).join('')}</optgroup>`
  + `<optgroup label="موردين">${(S.suppliers || []).map(x => `<option data-acc value="s:${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>`
  + `<optgroup label="أشخاص (سواقين/موظفين/شركاء)">${(S.people || []).filter(x => x.active && (x.kind !== 'partner' || isMgr())).map(x => `<option data-acc value="p:${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>`;
const partyOf = v => { const m = /^([csp]):(\d+)$/.exec(v || ''); return m ? { t: { c: 'customer', s: 'supplier', p: 'person' }[m[1]], id: +m[2] } : null; };
// دفتر النقدية: الفلوس كاش، فالحساب بيبدأ دايمًا بالخزنة الرئيسية، وباين جنب المبلغ. غير الخزنة بيتلوّن
const bookAcc = defAccount;
const bookAccSelect = (id, sel = bookAcc()) => `<select ${id} class="book-acc ${sel === bookAcc() ? '' : 'other'}" title="الفلوس نزلت فين">${Object.keys(ACC_KIND).flatMap(k => (S.accounts || []).filter(a => a.active && a.kind === k)).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`;
document.addEventListener('change', e => { if (e.target.matches?.('.book-acc')) e.target.classList.toggle('other', +e.target.value !== bookAcc()); });
const accName = id => (S.accounts || []).find(a => a.id === id)?.name || '';

// ---------- اختيار بالبحث لأي حساب (15/12): اكتب حرف أو اتنين من الاسم ← النتايج ← أسهم و Enter ----------
// بيشتغل لوحده على أي قايمة حسابات (option[data-acc]) أو أي select عليه data-search. الـ select الأصلي بيفضل موجود ومخفي
// وشايل القيمة، فكل الكود القديم ($('#x').value / onchange) شغال زي ما هو.
const normAcc = s => String(s || '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ؤ]/g, 'و').replace(/[ئ]/g, 'ي')
  .replace(/[ً-ْـ]/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/^(ح\s*\/|حساب)\s*/, '').trim();
const _selVal = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
function enhanceSelect(sel) {
  if (sel._ss || sel.multiple) return; sel._ss = true;
  const w = document.createElement('div'); w.className = 'ss-wrap';
  const inp = document.createElement('input'); inp.className = 'ss-in'; inp.autocomplete = 'off'; inp.placeholder = 'اكتب أول حروف الاسم…';
  const box = document.createElement('div'); box.className = 'ss-list'; box.hidden = true;
  w.style.cssText = sel.style.cssText; sel.parentNode.insertBefore(w, sel); w.append(inp, box, sel); sel.classList.add('ss-hidden'); sel.tabIndex = -1;
  if (sel.id) { const lb = document.querySelector(`label[for="${sel.id}"]`); if (lb) lb.htmlFor = ''; }
  let hits = [], cur = 0;
  const opts = () => [...sel.options].map(o => ({ v: o.value, t: o.textContent.trim(), g: o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : '', o }));
  const sync = () => { const o = sel.selectedOptions[0]; inp.value = o && o.value !== '' ? o.textContent.trim() : ''; inp.title = inp.value; inp.disabled = sel.disabled; };
  Object.defineProperty(sel, 'value', { configurable: true, get() { return _selVal.get.call(this); }, set(v) { _selVal.set.call(this, v); sync(); } });
  new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  const draw = () => { box.innerHTML = hits.length ? hits.map((h, i) => `<div class="ss-it${i === cur ? ' on' : ''}${h.v === sel.value ? ' sel' : ''}" data-i="${i}">${esc(h.t || '—')}${h.g ? `<small>${esc(h.g)}</small>` : ''}</div>`).join('') : '<div class="ss-none">مفيش حساب بالاسم ده</div>';
    box.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); };
  const open = all => { const qv = all ? '' : normAcc(inp.value); const os = opts();
    // اللي بيبدأ بالحروف الأول، وبعده اللي فيه الحروف في أي مكان
    hits = qv ? [...os.filter(h => normAcc(h.t).startsWith(qv)), ...os.filter(h => !normAcc(h.t).startsWith(qv) && (normAcc(h.t).includes(qv) || normAcc(h.g).startsWith(qv)))] : os;
    cur = Math.max(0, hits.findIndex(h => h.v === sel.value)); if (qv) cur = 0; box.hidden = false; draw(); };
  const pick = h => { if (!h) return; box.hidden = true; if (h.v !== sel.value) { sel.value = h.v; sel.dispatchEvent(new Event('change', { bubbles: true })); } else sync(); };
  inp.onfocus = () => { inp.select(); open(true); };
  inp.onclick = () => { if (box.hidden) { inp.select(); open(true); } };
  inp.oninput = () => open(false);
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (box.hidden) return open(true); cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length); draw(); }
    else if (e.key === 'Enter') { if (!box.hidden && hits.length) { e.preventDefault(); e.stopPropagation(); pick(hits[cur]); } }
    else if (e.key === 'Escape') { if (!box.hidden) { e.stopPropagation(); box.hidden = true; sync(); } }
    else if (e.key === 'Tab') { if (!box.hidden && hits.length && inp.value !== sel.selectedOptions[0]?.textContent.trim()) pick(hits[cur]); else box.hidden = true; }
  };
  inp.onblur = () => setTimeout(() => { if (document.activeElement !== inp) { box.hidden = true; sync(); } }, 150);
  box.onmousedown = e => { e.preventDefault(); const i = e.target.closest('[data-i]')?.dataset.i; if (i != null) pick(hits[+i]); };
  sync();
}
const enhanceAll = root => root.querySelectorAll?.('select').forEach(s => { if (!s._ss && (s.hasAttribute('data-search') || s.querySelector('option[data-acc]'))) enhanceSelect(s); });
new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType !== 1) return; const sl = n.tagName === 'SELECT' ? n : n.closest?.('select'); if (sl) { if (!sl._ss && (sl.hasAttribute('data-search') || sl.querySelector('option[data-acc]'))) enhanceSelect(sl); } else enhanceAll(n); })))
  .observe(document.documentElement, { childList: true, subtree: true });

// ---------- صور الإيصالات مع حركات الفلوس (039) ----------
// الصورة بتتصغر على الجهاز (أقصى 1600 بكسل، JPEG) قبل الرفع، فبتبقى حوالي 100–250 ك.ب.
function shrinkImage(file, max = 1600, qual = 0.72) {
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('الصورة مش مقروءة')), 'image/jpeg', qual); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('الملف ده مش صورة')); }; img.src = u; });
}
const attachZone = (id = 'att') => `<div class="form-group att-zone" id="${id}"><label>📎 صورة الإيصال / الفاتورة (اختياري)</label>
  <div class="att-drop" tabindex="0">اسحب الصورة هنا من الواتساب، أو اضغط هنا والصقها (Ctrl+V)، أو <label class="att-pick">اختار صورة / كاميرا<input type="file" accept="image/*" multiple hidden></label></div><div class="att-prev"></div></div>`;
// بتربط الخانة وبترجع دالة بتجيب الصور المختارة
function bindAttach(root, id = 'att') {
  const z = $('#' + id, root); if (!z) return () => [];
  const files = [], prev = $('.att-prev', z), drop = $('.att-drop', z);
  const add = list => { [...list].filter(f => /^image\//.test(f.type)).slice(0, 6 - files.length).forEach(f => files.push(f)); draw(); };
  const draw = () => { prev.innerHTML = files.map((f, i) => `<span class="att-th"><img src="${URL.createObjectURL(f)}"><button type="button" data-rm="${i}" title="شيل">✕</button></span>`).join(''); };
  prev.onclick = e => { const i = e.target.closest('[data-rm]')?.dataset.rm; if (i != null) { files.splice(+i, 1); draw(); } };
  $('input[type=file]', z).onchange = e => { add(e.target.files); e.target.value = ''; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); }; drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); add(e.dataTransfer.files); };
  const host = z.closest('.page-section') || root;
  host.addEventListener('paste', e => { if (!z.isConnected || ($$('.att-zone', host).length > 1 && !z.contains(document.activeElement))) return; const fs = [...(e.clipboardData?.items || [])].filter(x => x.kind === 'file').map(x => x.getAsFile()).filter(Boolean); if (fs.length) { e.preventDefault(); add(fs); } });
  return () => files.splice(0);
}
// لصق لقطة شاشة (PrtScr ثم Ctrl+V) جوه خانة الملحوظات نفسها، والمصغرات بتظهر في prev تحتها
function bindNotesPaste(ta, prev, onChange) {
  const files = [], urls = new Map(), url = f => urls.get(f) || urls.set(f, URL.createObjectURL(f)).get(f);
  const draw = () => { prev.innerHTML = files.map((f, i) => `<span class="att-th"><a href="${url(f)}" target="_blank" title="دوس تكبّرها"><img src="${url(f)}" alt="صورة ${i + 1}"></a><button type="button" data-rm="${i}" title="شيل الصورة">✕</button></span>`).join(''); onChange?.(files); };
  const add = list => { const im = [...list].filter(f => /^image\//.test(f.type)), room = 6 - files.length; if (im.length > room) toast('أقصى حاجة 6 صور للفاتورة', 'warn'); files.push(...im.slice(0, room)); draw(); };
  prev.onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(+b.dataset.rm, 1); draw(); } };
  ta.addEventListener('paste', e => { const d = e.clipboardData; if (!d || d.getData('text/plain')) return;   // النسخ من إكسل فيه نص وصورة مع بعض: النص هو المقصود
    const fs = [...d.items].filter(x => x.kind === 'file' && /^image\//.test(x.type)).map(x => x.getAsFile()).filter(Boolean); if (fs.length) { e.preventDefault(); add(fs); } });
  return { files, add };
}
async function uploadAttachments(ref, refId, files) {
  if (!files?.length || !refId) return 0; let ok = 0;
  for (const f of files) {
    try { const b = await shrinkImage(f), path = `${ref}/${refId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      const { error } = await sb.storage.from('receipts').upload(path, b, { contentType: 'image/jpeg', upsert: false }); if (error) throw error;
      await q(sb.from('attachments').insert({ ref_table: ref, ref_id: refId, path, bytes: b.size })); ok++;
    } catch (e) { toast((ref === 'purchase' ? 'الفاتورة اتحفظت' : 'الحركة اتسجلت') + '، بس صورة مترفعتش (' + (e.message || '') + '). ضيفها بعدين من 📎 في ' + (ref === 'purchase' ? 'الفاتورة نفسها.' : 'الكشف.'), 'warn'); }
  }
  if (ok) toast(ok === 1 ? 'اتحفظت الصورة' : `اتحفظت ${ok} صور`);
  return ok;
}
// عرض صور حركة + إضافة صور جديدة
async function showAttachments(ref, refId, title = '', v = null) {
  const rows = await q(sb.from('attachments').select('*').eq('ref_table', ref).eq('ref_id', refId).eq('hidden', false).order('id'));
  const urls = rows.length ? (await sb.storage.from('receipts').createSignedUrls(rows.map(r => r.path), 3600)).data || [] : [];
  const can = canMoney();
  const vHead = v ? `<div class="att-v"><div class="att-vh"><b>${v.kind === 'charge' ? 'مبلغ على العميل (من غير مخزون)' : v.kind === 'in' ? 'إشعار استلام نقدية' : 'إشعار صرف نقدية'}</b><span class="num">${esc(v.no)} · ${esc(v.date)}</span></div>
      <div>${v.kind === 'charge' ? 'على' : v.kind === 'in' ? 'استلمنا من' : 'صرفنا إلى'}: <b>${esc(v.party)}</b></div><div>مبلغ: <b class="num">${money(v.amount)}</b> ج</div>${v.statement ? `<div>وذلك عن: ${esc(v.statement)}</div>` : ''}${v.notes ? `<div class="muted">${esc(v.notes)}</div>` : ''}</div>
      <div class="section-title" style="margin-top:10px">📎 الورق المرفق</div>` : '';
  modal({ wide: true, title: (v ? (v.kind === 'charge' ? 'مبلغ ' : 'إشعار ') + esc(v.no) : '📎 صور الحركة') + (title ? ': ' + esc(title) : ''), body: `${vHead}<div class="att-grid">${rows.map((r, i) => `<div class="att-card"><a href="${esc(urls[i]?.signedUrl || '#')}" target="_blank" rel="noopener"><img src="${esc(urls[i]?.signedUrl || '')}"></a>
      <small class="muted">${esc(uname(r.created_by) || '')} · ${dt(r.created_at)}</small>${can ? ` <button class="btn btn-ghost btn-sm" data-hide="${r.id}">إخفاء</button>` : ''}</div>`).join('') || '<div class="muted">مفيش صور لسه.</div>'}</div>
    ${can ? attachZone('attx') : ''}`, foot: (v && can && ['customer', 'supplier', 'expense'].includes(ref) ? `<button class="btn btn-danger" id="attcx">إلغاء الحركة</button>` : '') + (v && can && v.edit && ['customer', 'supplier'].includes(ref) ? `<button class="btn btn-warning" id="atted">✎ تعديل</button>` : '') + (v && v.kind !== 'charge' ? `<button class="btn btn-info" id="attpv">${ico('print')} طباعة الإشعار</button>` : '') + (can ? `<button class="btn btn-primary" id="attsv">رفع الصور</button>` : '') },
  (m, close) => { if ($('#attpv', m)) $('#attpv', m).onclick = () => printVoucher(v); if (!can) return; const get = bindAttach(m, 'attx');
    const edb = $('#atted', m); if (edb) edb.onclick = () => editPayment(ref, refId, v);
    const cxb = $('#attcx', m); if (cxb) cxb.onclick = async () => {   // إلغاء بسجل (مش حذف): الرصيد والخزنة بيرجعوا، والتحويل بين طرفين بيتلغي بطرفيه
      const why = await ask('إلغاء الحركة', `${v.kind === 'charge' ? 'مبلغ' : 'إشعار'} ${esc(v.no)} بمبلغ ${money(v.amount)} ج هيتلغي، ${v.kind === 'charge' ? `ورصيد ${esc(v.party)} هيرجع زي ما كان` : `ورصيد ${esc(v.party)} والخزنة هيرجعوا زي ما كانوا`}. الحركة مش هتتمسح، هتفضل ظاهرة ملغية بالسبب. اكتب السبب:`, { ok: 'إلغاء الحركة', danger: true, input: 'السبب' }); if (!why) return;
      await q(sb.rpc('cancel_payment', { p_table: ref, p_id: +refId, p_reason: why })); toast('اتلغت الحركة');
      document.querySelectorAll('.modal-bg').forEach(x => x.remove()); route(); };
    $('#attsv', m).onclick = e => { const fs = get(); if (!fs.length) return toast('اختار صورة الأول', 'err'); busy(e.currentTarget, async () => { await uploadAttachments(ref, refId, fs); document.dispatchEvent(new Event('att-changed')); close(); showAttachments(ref, refId, title, v); }); };
    $('.att-grid', m).onclick = async e => { const h = e.target.closest('[data-hide]')?.dataset.hide; if (!h) return;
      const r = await ask('إخفاء الصورة', 'الصورة مش هتتمسح، هتتخفى بس. اكتب السبب:', { ok: 'إخفاء', danger: true, input: 'السبب' }); if (!r) return;
      await q(sb.from('attachments').update({ hidden: true, hide_reason: r }).eq('id', +h)); document.dispatchEvent(new Event('att-changed')); close(); showAttachments(ref, refId, title, v); }; });
}
// تعديل تحصيل/سداد (054): المبلغ والتاريخ والخزنة والطرف والملاحظة، بسبب بيتسجل. الأرصدة والخزن بتتظبط لوحدها
function editPayment(ref, id, v) {
  const parties = ref === 'customer' ? (S.customers || []).filter(c => c.active !== false || c.id === v.pid) : (S.suppliers || []);
  modal({ title: `تعديل ${v.kind === 'charge' ? 'مبلغ على العميل' : v.kind === 'in' ? 'تحصيل' : 'سداد'} ${esc(v.no)}`, body: `<div class="row">
      <div class="form-group"><label>${ref === 'customer' ? 'العميل' : 'المورد'}</label><select id="epp" data-search>${parties.map(x => `<option value="${x.id}" ${x.id === v.pid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label>المبلغ</label><input id="epa" type="number" step="0.01" min="0" class="num" value="${v.amount}"></div>
      <div class="form-group"><label>التاريخ</label><input id="epd" type="date" value="${esc(v.date)}"></div>
      ${v.kind === 'charge' ? '' : `<div class="form-group acc-sel"><label>${v.kind === 'in' ? 'دخلت في' : 'اتدفعت من'}</label><select id="epc">${accountOptions(v.acc)}</select></div>`}</div>
    <div class="form-group"><label>${v.kind === 'charge' ? 'البيان' : 'ملحوظة'}</label><input id="epn" value="${esc(v.notes || '')}"></div>
    <div class="form-group"><label>سبب التعديل (إجباري، هيتسجل باسمك)</label><input id="epr" placeholder="مثلا: المبلغ اتكتب غلط"></div>`,
    foot: `<button class="btn btn-ghost" data-x>رجوع</button><button class="btn btn-primary" id="eps">حفظ التعديل</button>` },
  (m, close) => { $('#eps', m).onclick = e => {
    const amount = Number($('#epa', m).value), reason = $('#epr', m).value.trim();
    if (!(amount > 0)) return toast('اكتب المبلغ', 'err'); if (!$('#epd', m).value) return toast('اكتب التاريخ', 'err');
    if (v.kind === 'charge' && !$('#epn', m).value.trim()) { $('#epn', m).focus(); return toast('اكتب البيان', 'err'); }
    if (!reason) { $('#epr', m).focus(); return toast('اكتب سبب التعديل', 'err'); }
    busy(e.currentTarget, async () => {
      await q(sb.rpc('edit_payment', { p_table: ref, p_id: +id, p_reason: reason, p: { amount, date: $('#epd', m).value, account_id: Number($('#epc', m)?.value) || null, party_id: Number($('#epp', m).value) || null, notes: $('#epn', m).value.trim() } }));
      toast('اتعدلت الحركة'); document.querySelectorAll('.modal-bg').forEach(x => x.remove()); route(); }); }; });
}
// عدد الصور لكل حركة (للزرار 📎 في الكشوف)
async function attCounts(ref, ids) { const m = new Map(); if (!ids.length) return m;
  for (let k = 0; k < ids.length; k += 300) (await qSoft(sb.from('attachments').select('ref_table,ref_id').eq('hidden', false).in('ref_table', Array.isArray(ref) ? ref : [ref]).in('ref_id', ids.slice(k, k + 300)))).forEach(r => { const key = r.ref_table + ':' + r.ref_id; m.set(key, (m.get(key) || 0) + 1); });
  return m; }
const PAYV = new Map();   // حركات الدفع في كشوف الحساب ← إشعار + الورق المرفق
document.addEventListener('click', e => { const t = e.target.closest('[data-payv]'); if (!t || e.target.closest('[data-att]')) return; const v = PAYV.get(t.dataset.payv); if (v) { e.stopPropagation(); showAttachments(v.ref, v.id, v.party, v); } }, true);
const attBtn = (ref, id, cnt) => `<button class="icon-btn att-btn${cnt ? ' has' : ''}" data-att="${ref}:${id}" title="${cnt ? cnt + ' صورة' : 'ضيف صورة'}">📎${cnt ? `<small>${cnt}</small>` : ''}</button>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-att]'); if (!b) return; e.stopPropagation(); e.preventDefault(); const [r, id] = b.dataset.att.split(':'); showAttachments(r, +id); }, true);
const methodOptions = () => Object.entries(METHOD).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
const ROLE = { manager: 'المدير', accountant: 'محاسب', warehouse: 'أمين مخزن', bookings: 'مسؤول حجوزات', crm: 'خدمة عملاء', reviewer: 'مراجع', gm: 'المدير العام' };
const badge = (cls, t) => `<span class="status-badge st-${cls}">${esc(t)}</span>`;
const stBadge = s => badge(s, STATUS[s]);

// ---------- أيقونات SVG خفيفة ----------
const P = {
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  file: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/>', truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>', check: '<path d="M20 6L9 17l-5-5"/>',
  cart: '<path d="M3 4h2l2 12h11l2-8H6"/><circle cx="9" cy="20" r="1"/><circle cx="17" cy="20" r="1"/>', tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>', users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 000-6M22 21c0-3-2-5-4-5"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', phone: '<path d="M5 3h4l2 5-3 2a11 11 0 006 6l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 5a2 2 0 012-2z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', logout: '<path d="M15 4h4v16h-4M10 17l-5-5 5-5M5 12h12"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', chev: '<path d="M15 18l-6-6 6-6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>', print: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>', inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>', save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>', collapse: '<path d="M4 4h16v16H4zM9 4v16"/>',
};
const ico = (n, extra = '') => `<svg class="i" viewBox="0 0 24 24" ${extra}>${P[n] || ''}</svg>`;

// ---------- تنبيهات ونوافذ ----------
// رسائل قاعدة البيانات بالإنجليزي تتحول لعربي مفهوم (الأصل يفضل في الـ console للمراجعة)
const AR_ERR = [
  [/duplicate key|already exists|unique constraint/i, 'الاسم أو الرقم ده متسجل قبل كده. دور عليه في القايمة بدل ما تضيفه تاني.'],
  [/violates foreign key|still referenced/i, 'مينفعش: البيان ده مربوط بفواتير أو حركات. اوقفه بدل ما تمسحه.'],
  [/violates not-null|null value in column/i, 'في خانة مطلوبة فاضية. كمّل البيانات وجرب تاني.'],
  [/violates check constraint/i, 'في رقم أو اختيار مش مقبول (مثلًا كمية بالسالب أو صفر). راجع الخانات.'],
  [/JWT expired|invalid jwt|refresh token|not authenticated|session/i, 'الدخول خلص. اقفل البرنامج وافتحه تاني وادخل باليوزر.'],
  [/permission denied|row-level security|not allowed|insufficient_privilege/i, 'اليوزر بتاعك مش مسموح له بالعملية دي. كلم المدير.'],
  [/invalid input syntax/i, 'في خانة مكتوب فيها حاجة غلط (حروف مكان أرقام مثلًا).'],
  [/statement timeout|canceling statement/i, 'السيرفر اتأخر في الرد. استنى ثواني وجرب تاني.'],
  [/Invalid login credentials/i, 'اسم الدخول أو كلمة السر غلط.'],
];
const arMsg = m => { m = String(m ?? ''); if (/[\u0600-\u06FF]/.test(m)) return m; const hit = AR_ERR.find(([re]) => re.test(m)); if (hit) { console.warn(m); return hit[1]; } return m; };
function toast(msg, kind = 'ok') {
  const d = document.createElement('div'); d.className = 'toast ' + (kind === true ? 'err' : kind); d.textContent = arMsg(msg);
  $('#toast').append(d); setTimeout(() => d.remove(), kind === 'err' || kind === true ? 7000 : 3500);
}
async function q(p) {
  const { data, error } = await p;
  if (error) { if (!isNetErr(error)) toast(error.message || 'حصل خطأ', 'err'); else if (Date.now() - (q.lastNet || 0) > 20000) { q.lastNet = Date.now(); toast('مفيش نت دلوقتي: الحاجة دي محتاجة نت. جرّب تاني لما النت يرجع.', 'warn'); } throw error; }
  await ensureProducts(data);
  return data;
}
// ---------- الشغل من غير نت (034) ----------
// فواتير أمين المخزن والتحصيلات والمصروفات بتتحفظ على الجهاز لو النت قاطع، وبتترفع لوحدها بالترتيب لما يرجع.
// كل عملية ليها client_uid، فلو الرفع اتقطع واتعاد مبتتسجلش مرتين. الاعتماد والأرصدة والتقارير محتاجين نت.
const isNetErr = e => !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed|Network request failed|ERR_INTERNET|ERR_NETWORK/i.test(String(e?.message || e || ''));
// قراءة مش ضرورية: لو مفيش نت ترجع قيمة بديلة من غير رسالة
async function qSoft(p, fb = []) { try { const { data, error } = await p; if (error) { if (isNetErr(error)) return fb; throw error; } return data; } catch (e) { if (isNetErr(e)) return fb; toast(e.message || 'حصل خطأ', 'err'); throw e; } }
// قراءة بتتحفظ على الجهاز وتتقري منه لو مفيش نت
async function qCached(key, p) { const k = 'offc:' + key; try { const { data, error } = await p; if (error) throw error; try { localStorage[k] = JSON.stringify(data); } catch {} await ensureProducts(data); return data; }
  catch (e) { if (isNetErr(e) && localStorage[k]) return JSON.parse(localStorage[k]); toast(isNetErr(e) ? 'مفيش نت ومفيش نسخة محفوظة للبيانات دي' : e.message, 'err'); throw e; } }
const newUid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
let _idb;
const idb = () => _idb ||= new Promise((ok, no) => { const r = indexedDB.open('vet-erp-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'uid' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const qTx = async (mode, fn) => { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction('q', mode), r = fn(t.objectStore('q')); t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error); }); };
const queueAll = async () => ((await qTx('readonly', st => st.getAll())) || []).filter(x => x.user === S.me?.id).sort((a, b) => a.at.localeCompare(b.at));
const queuePut = it => qTx('readwrite', st => st.put(it));
const queueDel = uid => qTx('readwrite', st => st.delete(uid));
async function runOp(op) {
  if (op.type === 'rpc') { const { data, error } = await sb.rpc(op.name, op.args); if (error) throw error; return data; }
  const { data, error } = await sb.from(op.table).insert(op.row).select();
  if (error) { if (error.code === '23505' && /client_uid/.test(error.message || '')) return null; throw error; }   // اترفعت قبل كده
  return data;
}
// بتنفّذ دلوقتي لو فيه نت، ولو مفيش بتحفظ على الجهاز. بترجع { queued } أو { data }
async function submitOrQueue(op, desc) {
  const uid = newUid();
  if (op.type === 'rpc') op.args.p.client_uid = uid; else op.row.client_uid = uid;
  if (navigator.onLine) { try { return { data: await runOp(op) }; } catch (e) { if (!isNetErr(e)) { toast(e.message || 'حصل خطأ', 'err'); throw e; } } }
  await queuePut({ uid, op, desc, user: S.me.id, at: new Date().toISOString(), err: null });
  offBadge(); toast('مفيش نت: اتحفظت على الجهاز، وهتترفع لوحدها أول ما النت يرجع', 'warn');
  return { queued: true };
}
let _syncing = false, _synced = 0;
async function syncQueue() {
  if (_syncing || !navigator.onLine || !S.me) return offBadge();
  const items = (await queueAll()).filter(x => !x.err); if (!items.length) return offBadge();
  _syncing = true; offBadge(); let ok = 0;
  try {
    for (const it of items) {
      try { await runOp(it.op); await queueDel(it.uid); ok++; }
      catch (e) { if (isNetErr(e)) break; it.err = e.message || String(e); it.err_at = new Date().toISOString(); await queuePut(it); toast(`عملية اترفضت: ${it.desc} · ${it.err}`, 'err'); }
    }
  } finally { _syncing = false; }
  if (ok) { _synced = Date.now(); toast(`✓ اترفع ${ok} عملية كانت مستنية على الجهاز`); try { await loadRefs(); } catch {} if (S.route) route(); }
  offBadge();
}
async function offBadge() {
  const b = $('#offb'); if (!b) return;
  const all = S.me ? await queueAll().catch(() => []) : [], wait = all.filter(x => !x.err).length, bad = all.filter(x => x.err).length;
  let t = '', cls = '';
  if (!navigator.onLine) { t = `📴 أوفلاين${wait ? ` · ${wait} مستنية الرفع` : ''}`; cls = 'off'; }
  else if (_syncing) { t = `⏳ بيرفع ${wait}...`; cls = 'sync'; }
  else if (wait) { t = `⏳ ${wait} مستنية الرفع`; cls = 'sync'; }
  else if (Date.now() - _synced < 15000) { t = '✓ اتحمّل كل حاجة'; cls = 'ok'; }
  if (bad) { t += `${t ? ' · ' : ''}⚠ ${bad} اترفضت`; cls = 'bad'; }
  b.textContent = t; b.className = 'offb ' + cls; b.hidden = !t;
}
function queueModal() {
  queueAll().then(all => modal({ title: 'العمليات اللي على الجهاز', wide: true,
    body: `<p class="muted">${navigator.onLine ? 'النت شغال.' : 'مفيش نت دلوقتي.'} العمليات دي اتعملت من غير نت، وبتترفع لوحدها بالترتيب أول ما النت يرجع.</p>` + (all.length ? table('<th>إمتى</th><th>العملية</th><th>الحالة</th><th></th>', all.map(x => `<tr><td class="num">${dt(x.at)}</td><td>${esc(x.desc)}</td>
      <td>${x.err ? `<span class="text-danger">اترفضت: ${esc(x.err)}</span>` : 'مستنية الرفع'}</td><td>${x.err ? `<button class="btn btn-secondary btn-sm" data-qr="${x.uid}">إعادة المحاولة</button><button class="btn btn-ghost btn-sm text-danger" data-qd="${x.uid}">شيلها</button>` : ''}</td></tr>`).join('')) : empty('مفيش عمليات مستنية', 'كل حاجة اترفعت', 'check')),
    foot: `<button class="btn btn-secondary" data-x>قفل</button>${all.some(x => !x.err) ? '<button class="btn btn-primary" id="qsync">ارفع دلوقتي</button>' : ''}` }, (m, close) => {
    m.onclick = async e => {
      const r = e.target.closest('[data-qr]')?.dataset.qr, d = e.target.closest('[data-qd]')?.dataset.qd;
      if (r) { const it = all.find(x => x.uid === r); it.err = null; await queuePut(it); close(); await syncQueue(); queueModal(); }
      if (d) { const it = all.find(x => x.uid === d); if (!(await ask('شيل العملية', `«${esc(it.desc)}» مش هتترفع خالص. متأكد؟`, { ok: 'شيلها', danger: true }))) return; await queueDel(d); close(); offBadge(); queueModal(); }
    };
    $('#qsync', m) && ($('#qsync', m).onclick = async () => { close(); await syncQueue(); queueModal(); });
  }));
}
addEventListener('online', () => { offBadge(); setTimeout(syncQueue, 1500); });
addEventListener('offline', () => offBadge());
setInterval(() => { if (navigator.onLine) syncQueue(); }, 60000);
// نسخة محلية من البيانات الأساسية لكل يوزر (من غير سعر الجملة للأدوار اللي مبتشوفهوش)
const REFS_KEY = () => 'offRefs:' + S.me.id;
function saveRefsCache() {
  try {
    const strip = canMoney() ? (x => x) : (({ wholesale_price, cost, ...r }) => r);
    localStorage[REFS_KEY()] = JSON.stringify({ at: Date.now(), products: S.products.map(strip), customers: S.customers, people: S.people, profiles: S.profiles,
      stock: [...S.stock.values()], suppliers: S.suppliers || null, accounts: S.accounts || null, balances: canMoney() ? S.balances || null : null });
    localStorage.offMe = JSON.stringify(S.me);
  } catch (e) { console.warn('cache', e); }
}
// أثر العملية اللي اتحفظت على الجهاز على النسخة المحلية (المخزون والرصيد)، لحد ما النت يرجع ويتحدث كل حاجة من الحسابات
function localEffect({ stock = [], customer = null, delta = 0 } = {}) {
  stock.forEach(([pid, qty, reserveOnly]) => { const x = S.stock.get(pid); if (!x) return; x.available = Number(x.available || 0) - qty; if (!reserveOnly) x.on_hand = Number(x.on_hand || 0) - qty; else x.reserved = Number(x.reserved || 0) + qty; });
  if (customer && S.balances) S.balances[customer] = Number(S.balances[customer] || 0) + delta;
  saveRefsCache();
}
function loadRefsCache() {
  const c = JSON.parse(localStorage[REFS_KEY()] || 'null'); if (!c) return false;
  Object.assign(S, { products: c.products, customers: c.customers, people: c.people, profiles: c.profiles, suppliers: c.suppliers, accounts: c.accounts, balances: c.balances || {}, refsAt: c.at });
  S.stock = new Map(c.stock.map(x => [x.product_id, x])); return true;
}
function modal({ title, body, foot = '', wide = false }, onMount) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog"><div class="modal-h"><h3>${title}</h3><button class="icon-btn" data-x>${ico('x')}</button></div>
    <div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onEsc, true); };
  const onEsc = e => { if (e.key === 'Escape' && $$('.modal-bg').at(-1) === bg) { e.stopPropagation(); close(); } };   // اللي فوق بس هو اللي بيتقفل
  document.addEventListener('keydown', onEsc, true);
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-x]')) close(); });
  document.body.append(bg); onMount?.(bg.firstChild, close);
  return close;
}
// تأكيد (بيرجع true/false أو النص لو فيه input)
function ask(title, msg, { ok = 'تأكيد', danger = false, input = null } = {}) {
  return new Promise(res => {
    let done = false;
    const close = modal({
      title, body: `<p style="margin-top:0">${msg}</p>${input ? `<input id="ask-in" placeholder="${esc(input)}">` : ''}`,
      foot: `<button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="ask-ok">${ok}</button><button class="btn btn-secondary" data-x>رجوع</button>`,
    }, (m, cl) => {
      const inp = $('#ask-in', m); (inp || $('#ask-ok', m)).focus();
      const go = () => { if (input && !inp.value.trim()) return inp.focus(); done = true; cl(); res(input ? inp.value.trim() : true); };
      $('#ask-ok', m).onclick = go; inp?.addEventListener('keydown', e => e.key === 'Enter' && go());
    });
    const obs = new MutationObserver(() => { if (!document.body.contains($('#ask-ok')) && !done) { obs.disconnect(); res(input ? null : false); } else if (done) obs.disconnect(); });
    obs.observe(document.body, { childList: true });
    void close;
  });
}
async function busy(btn, fn) {
  if (btn.classList.contains('loading')) return;
  btn.classList.add('loading');
  try { return await fn(); } finally { btn.classList.remove('loading'); }
}
const empty = (t, sub = '', icon = 'inbox') => `<div class="empty">${ico(icon)}<b>${esc(t)}</b>${sub ? `<div>${esc(sub)}</div>` : ''}</div>`;

// ---------- الحالة ----------
const S = { me: null, products: [], stock: new Map(), customers: [], people: [], suppliers: [], profiles: [], route: '' };
const byId = (arr, id) => arr.find(x => x.id === id);
const pname = id => byId(S.people, id)?.name || '';
const cname = id => byId(S.customers, id)?.name || '';
const icname = o => o?.customer_id ? cname(o.customer_id) : (o?.customer_text ? o.customer_text + ' ✍' : '');
const uname = id => byId(S.profiles, id)?.full_name || '';
// عميل اتضاف بعد ما الصفحة حمّلت (من جهاز أو تبويب تاني) مش بيبقى في S.customers فاسمه بيطلع فاضي؛ نجيب الناقصين بس
async function ensureCustomers(ids) {
  const miss = [...new Set(ids.filter(id => id && !byId(S.customers, id)))];
  if (!miss.length) return;
  try { const r = await q(sb.from('customers').select('*').in('id', miss)); S.customers.push(...r); } catch (e) { console.warn(e); }
}
const prod = id => byId(S.products, id);
// صنف اتضاف بعد ما الصفحة حمّلت على الجهاز ده: اسمه كان بيطلع فاضي في الفواتير وسعره وعدده بس ظاهرين. أي بيانات فيها صنف ناقص بنجيبه الأول
const _noProd = new Set();
async function ensureProducts(rows) {
  if (!Array.isArray(rows) || !S.products?.length) return;
  const miss = [...new Set(rows.map(r => r?.product_id).filter(id => id && !_noProd.has(id) && !prod(id)))];
  if (!miss.length) return;
  miss.forEach(id => _noProd.add(id));   // مرة واحدة بس لكل صنف
  try { const { data, error } = await sb.from('products').select('*').in('id', miss); if (error) throw error; data.forEach(p => { if (!prod(p.id)) S.products.push(p); }); }
  catch (e) { miss.forEach(id => _noProd.delete(id)); console.warn(e); }
}
const isMgr = () => S.me.role === 'manager';
const canMoney = () => ['manager', 'accountant'].includes(S.me.role);

async function loadRefs() {
  try { await loadRefsLive(); S.refsAt = Date.now(); saveRefsCache(); for (const k in SPC) delete SPC[k]; }
  catch (e) { if (isNetErr(e) && loadRefsCache()) return; throw e; }
}
async function loadRefsLive() {
  // كل الطلبات مع بعض في نفس اللحظة (كانت 3 مراحل ورا بعض)
  const money = canMoney(), sup = ['manager', 'accountant', 'warehouse', 'gm'].includes(S.me.role);
  const [products, customers, people, stock, profiles, suppliers, accs, bals] = await Promise.all([
    q(sb.from('products').select('*').order('name')),
    q(sb.from('customers').select('*').order('name')),
    q(sb.from('people').select('*').order('name')),
    q(sb.from('v_stock').select('*').eq('warehouse_id', 1)),
    // أسماء كل الموظفين (012)، ولو الدالة لسه مش موجودة نرجع للجدول
    sb.rpc('staff_names').then(r => r.error ? q(sb.from('profiles').select('id,full_name,role,active')) : r.data),
    sup ? q(sb.from('suppliers').select('*').order('name')) : null,
    money ? sb.from('accounts').select('*').order('id') : null,
    money ? sb.from('v_customer_balance').select('customer_id,balance') : null,
  ]);
  if (bals?.error) throw bals.error;
  Object.assign(S, { products, customers, people, profiles });
  S.stock = new Map(stock.map(s => [s.product_id, s]));
  if (sup) S.suppliers = suppliers;
  if (money) { S.accounts = accs.error ? [] : accs.data; S.balances = Object.fromEntries(bals.data.map(x => [x.customer_id, Number(x.balance)])); }
}
function stockState(s, staleDays = 30) {
  if (!s) return ['out', 'مش متاح'];
  if (s.available <= 0) return ['out', 'نفد'];
  if (s.min_qty > 0 && s.available <= s.min_qty) return ['low', 'تحت حد الطلب'];
  if (s.on_hand > 0 && (!s.last_out || s.last_out < addDays(today(), -staleDays))) return ['stale', 'راكد'];
  return ['ok', 'متاح'];
}

// ---------- التنقل حسب الدور ----------
const G = {
  wh: ['المخزن', [['stock', 'المخزون', 'box'], ['stock/low', 'النواقص', 'alert'], ['receive', 'استلام المشتريات', 'truck'], ['back', 'راجعلك', 'undo']]],
  inv: ['الفواتير', [['drivers', 'تحميل المناديب', 'box'], ['wa', 'واتساب آخر اليوم', 'phone'], ['dlpdf', 'تنزيل فواتير اليوم PDF', 'file'], ['approve', 'اعتماد الفواتير', 'check'], ['history', 'سجل الفواتير', 'list'], ['purchase', 'فاتورة شراء', 'cart']]],
  money: ['الأسعار والتحصيل', [['prices', 'أسعار البيع اليومية', 'tag'], ['payments', 'التحصيلات والخصومات', 'cash'], ['balances', 'الأرصدة وكشف الحساب', 'chart'], ['persons', 'حسابات الأشخاص والسلف', 'users']]],
  cash: ['الحسابات والمصروفات', [['dcash', 'النقديات (نقدية السواقين)', 'cash'], ['treasury', 'الخزن والمحافظ', 'db'], ['expenses', 'المصروفات', 'truck'], ['vehicles', 'مصاريف العربيات', 'truck'], ['dayrev', 'مراجعة يوم', 'list']]],
  rep: ['التقارير', [['reports', 'تقارير الفترة', 'chart']]],
  master: ['البيانات الأساسية', [['master/products', 'الأصناف', 'box'], ['master/customers', 'العملاء', 'users'], ['master/suppliers', 'الموردين', 'truck'], ['master/people', 'السواقين والمناديب', 'users'], ['master/vehicles', 'العربيات', 'truck'], ['master/expense_items', 'بنود المصروفات', 'tag']]],
};
// النقديات والخزنة متخبيين لحد ما المستخدم يقرر يشغلهم (localStorage.cashOn = '1' يرجّعهم)
const CASH_ON = localStorage.cashOn === '1';
document.documentElement.classList.toggle('no-cash', !CASH_ON);
if (!CASH_ON) G.cash[1] = G.cash[1].filter(([k]) => k !== 'dcash'); // الخزن والمحافظ واختيار الحساب ظاهرين دايمًا (15/12)
// ---------- تنزيل البرنامج كتطبيق (PWA) ----------
let _bip = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
addEventListener('beforeinstallprompt', e => { e.preventDefault(); _bip = e; installBtn(); });
addEventListener('appinstalled', () => { _bip = null; installBtn(); toast('البرنامج اتنزل على الجهاز'); });
function installBtn() {
  const b = document.getElementById('inst'); if (!b) return;
  b.hidden = standalone() || !(_bip || isIOS);
  b.onclick = async () => {
    if (_bip) { _bip.prompt(); await _bip.userChoice; _bip = null; return installBtn(); }
    modal({ title: 'تنزيل البرنامج على الآيفون', body: `<ol style="line-height:2"><li>افتح البرنامج من <b>Safari</b>.</li><li>دوس زرار المشاركة (المربع اللي طالع منه سهم) تحت.</li><li>اختار <b>«إضافة إلى الشاشة الرئيسية»</b> ثم «إضافة».</li></ol>` });
  };
}
const NAV = {
  warehouse: [['العمل اليومي', [['invoice', 'فاتورة جديدة', 'plus'], ['today', 'فواتير اليوم', 'file'], ['history', 'سجل الفواتير', 'list']]],
    ['المخزن', [['stock', 'المخزون', 'box'], ['receive', 'استلام المشتريات', 'truck'], ['back', 'راجعلك', 'undo']]]],
  bookings: [['العمل اليومي', [['bookings', 'فواتير اليوم والسواقين', 'file'], ['history', 'سجل الفواتير', 'list']]]],
  accountant: [G.inv, G.money, G.cash, G.rep, ['المخزن', [['stock', 'المخزون', 'box'], ['opening', 'الجرد الافتتاحي', 'list']]], G.master],
  manager: [['الإدارة', [['dash', 'لوحة التحكم', 'home'], ['gm', 'لوحة المتابعة', 'chart'], ['pricereq', 'اعتماد أسعار الجملة', 'tag']]], G.inv, G.money, G.cash, G.rep, ['المخزن', [['stock', 'المخزون', 'box'], ['opening', 'الجرد الافتتاحي', 'list']]], G.master,
    ['التصفية', [['close', 'التصفية الشهرية', 'chart'], ['library', 'مكتبة الشهور', 'list']]],
    ['النظام', [['io', 'استيراد وتصدير Excel', 'file'], ['users', 'المستخدمين', 'key'], ['backup', 'النسخ الاحتياطي', 'db'], ['audit', 'سجل التعديلات', 'clock']]]],
  crm: [['خدمة العملاء', [['crm', 'متابعة العملاء', 'phone']]]],
  reviewer: [['المراجعة', [['review', 'مراجعة فواتير المخزن', 'check'], ['history', 'سجل الفواتير', 'list']]]],
  gm: [['المتابعة', [['gm', 'لوحة المتابعة', 'chart'], ['history', 'سجل الفواتير', 'list'], ['stock', 'المخزون', 'box'], ['reports', 'تقارير الفترة', 'chart'], ['vehicles', 'مصاريف العربيات', 'truck']]]],
};
const allRoutes = () => NAV[S.me.role].flatMap(g => g[1]);

// صفحة الفاتورة العامة للعميل: #inv/<رمز>[,<رمز>] من غير تسجيل دخول
async function publicInvoice(tokens) {
  document.title = 'فاتورة · ' + C.COMPANY;
  $('#app').innerHTML = '<div class="loading" style="padding:40px;text-align:center">جاري فتح الفاتورة...</div>';
  const res = await Promise.all(tokens.map(t => sb.rpc('get_invoice_by_token', { p_token: t }).then(x => x.data)));
  const ok = res.filter(Boolean);
  if (!ok.length) { $('#app').innerHTML = '<div class="pub-wrap"><div class="alert alert-warn">اللينك ده مش شغال أو الفاتورة اتلغت. كلّم الحسابات.</div></div>'; return; }
  // نفس شكل الطباعة على الشاشة كمان
  const st = document.createElement('style');
  st.textContent = [...document.styleSheets].flatMap(sh => { try { return [...sh.cssRules]; } catch { return []; } })
    .filter(x => x.media && [...x.media].includes('print')).flatMap(x => [...x.cssRules]).filter(x => x.selectorText && !/body|#print-area$|^#print-area\s*$/.test(x.selectorText))
    .map(x => x.selectorText.split(',').map(z => '.pub-doc ' + z.trim().replace(/^#print-area(\.a4)?\s*/, '')).join(', ') + '{' + x.style.cssText + '}').join('\n');
  document.head.append(st);
  const row = (k, v, cls = '') => `<div class="${cls}"><span>${k}</span><b>${v}</b></div>`;
  const html = ok.map(x => { const sub = x.lines.reduce((a, l) => a + l.qty * l.price, 0), net = sub - Number(x.discount || 0), c = x.customer || {};
    return `<div class="inv2"><div class="i2-h"><div class="i2-co"><img src="img/logo.jpg"><b>${esc(C.COMPANY)}</b></div><div class="i2-title">فاتورة بيع${x.sale_type === 'قطاعي' ? ' (قطاعي)' : ''}</div></div>
      <div class="i2-info"><div><span>دكتور /</span><b>${esc(c.name || '')}</b></div><div><span>رقم الفاتورة:</span><b>${x.invoice_no}</b></div>
        <div><span>التليفون:</span><b dir="ltr">${esc(c.phone || '—')}</b></div><div><span>التاريخ:</span><b>${esc(x.biz_date)}</b></div>
        <div><span>العنوان:</span><b>${esc(c.address || '—')}</b></div><div><span>المندوب:</span><b>${esc(x.driver || '—')}</b></div></div>
      <table><thead><tr><th class="c" style="text-align:center">م</th><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>
      ${x.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(l.name)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.qty * l.price)}</td></tr>`).join('')}</tbody></table>
      <div class="i2-bottom">${x.notes ? `<div class="i2-n"><b>ملاحظات:</b> ${esc(x.notes)}</div>` : '<div class="i2-sp"></div>'}
      <div class="i2-t">${row('عدد الأصناف', x.lines.length)}${Number(x.discount) ? row('الإجمالي', money(sub)) + row('الخصم', money(x.discount)) : ''}${row('صافي الفاتورة', money(net) + ' ج', 'net')}
        ${invAcct(net, x.paid, x.prev_balance).map(([k, v, c]) => row(k, money(v) + (c === 'bal' ? ' ج' : ''), c === 'bal' ? 'bal' : '')).join('')}</div></div>
      <div class="i2-sp"></div>
      <div class="i2-f"><div class="i2-acc">المحاسب: <b>${esc(x.approver_name || '')}</b>${x.approver_phone ? ` · <b dir="ltr">${esc(x.approver_phone)}</b>` : ''}</div><div class="i2-cm">${esc(C.COMPLAINTS || '')}</div></div></div>`; });
  const bal = ok[ok.length - 1].balance;
  $('#app').innerHTML = `<div class="pub-wrap"><div class="pub-bar"><b>${esc(C.COMPANY)}</b><span class="sp"></span><button class="btn btn-primary" id="pubp">${ico('download')} حفظ PDF / طباعة</button></div>
    ${bal != null ? `<div class="alert alert-info">رصيد حضرتك الحالي: <b class="num">${money(bal)}</b> ج</div>` : ''}<div class="pub-doc">${html.join('')}</div></div>`;
  $('#print-area').className = 'a4'; $('#print-area').innerHTML = html.join('');
  $('#pubp').onclick = () => { let ps = $('#page-size'); if (!ps) { ps = document.createElement('style'); ps.id = 'page-size'; document.head.append(ps); } ps.textContent = '@page{size:A4 portrait;margin:0}'; window.print(); };
}
async function boot() {
  // اللينكات القديمة (#inv/...) بتتحول لصفحة الفاتورة المستقلة، فالعميل عمره ما يشوف البرنامج
  if (location.hash.startsWith('#inv/')) return location.replace('f/?t=' + location.hash.slice(5));
  let { data: { session } } = await sb.auth.getSession().catch(() => ({ data: {} }));
  const offMe = JSON.parse(localStorage.offMe || 'null');
  // من غير نت: لو اليوزر ده كان داخل على الجهاز ده قبل كده، يكمل بالنسخة المحفوظة لحد ما النت يرجع
  if (!session && !navigator.onLine && offMe) session = { user: { id: offMe.id }, offline: true };
  if (!session) return renderLogin();
  // فتح سريع: لو اليوزر ده فتح على الجهاز ده قبل كده، البرنامج يفتح فورًا بالنسخة المحفوظة،
  // واليوزر والبيانات يتحدثوا من السيرفر في الخلفية في نفس اللحظة
  const fast = offMe?.id === session.user.id && localStorage['offRefs:' + offMe.id];
  const meP = sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle().then(r => { if (r.error) throw r.error; return r.data; });
  let me;
  if (fast) { me = offMe; meP.catch(() => {}); }
  else {
    try { me = await meP; }
    catch (e) { if (!isNetErr(e) || offMe?.id !== session.user.id) { toast(e.message || 'حصل خطأ', 'err'); throw e; } me = offMe; }
  }
  if (!me || !me.active) { await sb.auth.signOut(); return renderLogin('اليوزر ده متوقف. كلم المدير.'); }
  S.me = me;
  if (fast && loadRefsCache()) {
    startApp();
    meP.then(async fresh => {
      if (!fresh || !fresh.active) { await sb.auth.signOut(); return location.reload(); }
      if (fresh.role !== me.role) return location.reload();
      S.me = fresh;
    }).catch(() => {});
    const r0 = S.route;
    loadRefs().then(() => {
      // الشاشة اللي مفتوحة تتحدث بالأرقام الجديدة، إلا لو اليوزر بدأ يكتب أو غيّر الشاشة
      if (S.route === r0 && !S.dirty && !$('.modal-bg') && !document.activeElement?.matches('input,textarea,select')) route();
    }).catch(e => { if (!isNetErr(e)) console.warn(e); });
    return;
  }
  await loadRefs();
  startApp();
}
function startApp() {
  renderShell();
  $('#offb').onclick = queueModal;
  if (S.refsAt && !navigator.onLine) toast(`مفيش نت: شغال بالنسخة المحفوظة على الجهاز (${dt(new Date(S.refsAt).toISOString())})`, 'warn');
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', globalKeys);
  route();
  try { live(); } catch (e) { console.warn(e); }
  offBadge(); setTimeout(syncQueue, 3000);
}

const loginBox = inner => `<div class="login-wrap"><div class="login"><div class="lg"><img src="img/logo.jpg" alt=""><b>${esc(C.COMPANY)}</b><small>نظام الحسابات والمخزن</small></div>${inner}</div></div>`;
async function renderLogin(msg) {
  // الشاشة تظهر فورًا، والتأكد من «أول تشغيل» يحصل في الخلفية
  sb.rpc('needs_setup').then(({ data }) => { if (data && $('#lf')) renderSetup(); }, () => {});
  $('#app').innerHTML = loginBox(`<form id="lf"><div class="form-group"><label>اسم المستخدم</label><input name="u" autocomplete="username" dir="ltr" required autofocus></div>
    <div class="form-group"><label>كلمة السر</label><input name="p" type="password" autocomplete="current-password" required></div>
    <button class="btn btn-primary btn-lg btn-block">دخول</button><div class="err">${esc(msg || '')}</div></form>`);
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, u = f.u.value.trim().toLowerCase();
    await busy(f.querySelector('button'), async () => {
      const { error } = await sb.auth.signInWithPassword({ email: `${u}@${C.USER_DOMAIN}`, password: f.p.value });
      if (error) return renderLogin('اسم المستخدم أو كلمة السر غلط');
      boot();
    });
  };
}
function renderSetup(msg) {
  $('#app').innerHTML = loginBox(`<div class="alert alert-info">تجهيز البرنامج لأول مرة: اعمل حساب المدير. الصفحة دي بتظهر مرة واحدة بس.</div>
    <form id="sf"><div class="form-group"><label class="req">اسمك</label><input name="n" required></div>
    <div class="form-group"><label class="req">اسم الدخول (إنجليزي من غير مسافات)</label><input name="u" dir="ltr" required pattern="[a-zA-Z0-9._-]{3,}"></div>
    <div class="form-group"><label class="req">كلمة السر (8 حروف على الأقل)</label><input name="p" type="password" autocomplete="new-password" minlength="8" required></div>
    <div class="form-group"><label class="req">كررها</label><input name="p2" type="password" autocomplete="new-password" required></div>
    <button class="btn btn-primary btn-lg btn-block">عمل حساب المدير</button><div class="err">${esc(msg || '')}</div></form>`);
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

function renderShell() {
  const mini = localStorage.sbMini === '1';
  const closed = JSON.parse(localStorage.sbClosed || '[]');
  $('#app').innerHTML = `<div class="app-layout ${mini ? 'mini' : ''}" id="lay">
    <aside class="sidebar"><div class="sb-brand"><img src="img/logo.jpg" alt=""><div><b>${esc(C.COMPANY)}</b><small>الحسابات والمخزن</small></div></div>
      <nav class="sb-nav">${NAV[S.me.role].map(([g, items]) => `<div class="sb-group ${closed.includes(g) ? 'closed' : ''}" data-g="${esc(g)}">
        ${NAV[S.me.role].length > 1 ? `<button class="sb-gt">${esc(g)}${ico('chev')}</button>` : ''}
        <div class="sb-items">${items.map(([k, t, i]) => `<a class="sb-item" href="#${k}" data-r="${k}" title="${esc(t)}">${ico(i)}<span>${esc(t)}</span><b class="cnt" data-cnt="${k}" hidden></b></a>`).join('')}</div></div>`).join('')}</nav>
      <div class="sb-foot">
        <label class="sb-paper">ورق الطباعة <select id="paper"><option>A4</option><option ${localStorage.paper === 'A5' ? 'selected' : ''}>A5</option></select></label>
        <div class="sb-user"><div class="avatar">${esc((S.me.full_name || '?').trim()[0])}</div><div><b>${esc(S.me.full_name)}</b><small>${ROLE[S.me.role]}</small></div></div>
        ${S.me.role === 'manager' || sessionStorage.mgrSess ? `<a class="sb-item" href="#" id="swu">${ico('users')}<span>ادخل كمستخدم تاني</span></a>` : ''}
        <a class="sb-item" href="#" id="logout">${ico('logout')}<span>${sessionStorage.mgrSess ? 'رجوع للمدير' : 'تسجيل خروج'}</span></a></div></aside>
    <div class="scrim" id="scrim"></div>
    <div class="main-col">${sessionStorage.mgrSess ? `<div class="sw-bar">أنت داخل دلوقتي كـ <b>${esc(S.me.full_name)}</b> (${ROLE[S.me.role] || ''}) · أي حاجة تعملها هتتسجل باسمه <button class="btn btn-sm" id="swback">رجوع للمدير</button></div>` : ''}<header class="topbar">
      <button class="icon-btn only-m" id="mnu" aria-label="القائمة">${ico('menu')}</button><button class="offb" id="offb" hidden title="العمليات اللي اتعملت من غير نت"></button>
      <button class="icon-btn no-m" id="col" title="تصغير القائمة">${ico('collapse')}</button>
      <button class="icon-btn flip no-m" id="nvb" title="رجوع للشاشة اللي قبلها">${ico('chev')}</button><button class="icon-btn no-m" id="nvf" title="الشاشة اللي بعدها">${ico('chev')}</button><button class="btn btn-ghost btn-sm" id="undo" title="ترجع عن عملية عملتها بالغلط">${ico('undo')}<span class="no-m"> تراجع</span></button>
      <span class="crumb" id="crumb"></span><h1 id="ptitle"></h1><span class="sp"></span>
      ${canMoney() ? `<button class="btn btn-secondary btn-sm" id="accs" title="افتح حساب أي حد (F10)">${ico('search')}<span class="bt"> الحسابات</span></button>` : ''}<button class="btn btn-primary btn-sm" id="inst" hidden title="نزّل البرنامج كتطبيق على الجهاز">${ico('download')} تنزيل البرنامج</button><span id="inds"></span><span class="tb-date">${longDate()}</span><span class="tb-user"><span class="avatar">${esc((S.me.full_name || '?').trim()[0])}</span><div><b>${esc(S.me.full_name)}</b><small>${ROLE[S.me.role]}</small></div></span></header>
      <main class="main-content" id="main"></main><div class="foot">تصميم أ/ عبدالفتاح مجدي</div></div></div>`;
  installBtn();
  $('#col').onclick = () => { const l = $('#lay'); l.classList.toggle('mini'); localStorage.sbMini = l.classList.contains('mini') ? '1' : '0'; };
  $('#undo').onclick = undoDialog;
  $('#nvb').onclick = () => history.back(); $('#nvf').onclick = () => history.forward();
  $('#mnu').onclick = () => $('#lay').classList.add('open');
  $('#scrim').onclick = () => $('#lay').classList.remove('open');
  $('#paper').onchange = e => localStorage.paper = e.target.value;
  $$('.sb-gt').forEach(b => b.onclick = () => {
    const g = b.parentElement; g.classList.toggle('closed');
    localStorage.sbClosed = JSON.stringify($$('.sb-group.closed').map(x => x.dataset.g));
  });
  if ($('#accs')) $('#accs').onclick = () => accountSearch();
  $('#logout').onclick = async e => { e.preventDefault(); if (sessionStorage.mgrSess) return backToManager(); await sb.auth.signOut({ scope: 'local' }); location.hash = ''; location.reload(); };
  if ($('#swu')) $('#swu').onclick = e => { e.preventDefault(); switchUserDialog(); };
  if ($('#swback')) $('#swback').onclick = () => backToManager();
}
// المدير يدخل بيوزر أي حد من غير كلمة سر (السيرفر بيتأكد إنه مدير وبيسجل التبديل)، ويرجع لحسابه بدوسة
async function backToManager() {
  const m = JSON.parse(sessionStorage.mgrSess || 'null'); if (!m) return;
  const { error } = await sb.auth.setSession({ access_token: m.access_token, refresh_token: m.refresh_token });
  sessionStorage.removeItem('mgrSess');
  if (error) { toast('جلسة المدير خلصت، ادخل تاني بكلمة السر', 'err'); await sb.auth.signOut({ scope: 'local' }); }
  location.hash = ''; location.reload();
}
async function switchUserDialog() {
  if (sessionStorage.mgrSess) { const m = JSON.parse(sessionStorage.mgrSess); const { error } = await sb.auth.setSession({ access_token: m.access_token, refresh_token: m.refresh_token }); if (error) return backToManager(); sessionStorage.removeItem('mgrSess'); }
  const { data: { session } } = await sb.auth.getSession();
  const us = (await sb.from('profiles').select('id,full_name,username,role,active').order('role')).data || S.profiles || [];
  modal({ title: 'ادخل كمستخدم تاني', body: `<p class="muted" style="margin-top:0">دوس على أي يوزر وهتدخل البرنامج بيه على طول، من غير كلمة سر. هتلاقي فوق زرار «رجوع للمدير».</p>
    ${us.filter(u => u.active && u.id !== session.user.id).map(u => `<div class="list-row click" data-sw="${u.id}"><div class="grow"><b>${esc(u.full_name)}</b> <small class="faint" dir="ltr">${esc(u.username || '')}</small></div>${badge('info', ROLE[u.role] || u.role)}</div>`).join('') || empty('مفيش يوزرات تانية')}` },
  (m, close) => { m.onclick = async e => { const row = e.target.closest('[data-sw]'); if (!row) return;
    row.style.opacity = .5;
    const { data, error } = await sb.functions.invoke('admin-users', { body: { action: 'impersonate', id: row.dataset.sw } });
    if (error || data?.error || !data?.token_hash) { row.style.opacity = 1; return toast(data?.error || 'مقدرتش أدخل بالمستخدم ده', 'err'); }
    const keep = { access_token: session.access_token, refresh_token: session.refresh_token };
    let v = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'email' });
    if (v.error) v = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' });
    if (v.error) { await sb.auth.setSession(keep); row.style.opacity = 1; return toast('مقدرتش أدخل: ' + v.error.message, 'err'); }
    sessionStorage.mgrSess = JSON.stringify(keep); close(); location.hash = ''; location.reload(); }; });
}

async function indicators() {
  if (!['warehouse', 'manager', 'accountant', 'bookings'].includes(S.me.role)) return;
  const R = S.me.role, t0 = today() + 'T00:00:00+02:00';
  const wantPrint = ['warehouse', 'bookings', 'manager'].includes(R), wantWa = ['accountant', 'manager'].includes(R);
  const [unp, uns] = await Promise.all([
    wantPrint ? sb.from('invoices').select('id', { count: 'exact', head: true }).eq('source', 'warehouse').neq('status', 'cancelled').gte('created_at', t0).is('printed_at', null) : { count: 0 },
    wantWa ? sb.from('invoices').select('customer_id').eq('status', 'approved').eq('biz_date', today()).is('wa_sent_at', null) : { data: [] }]).catch(() => [{ count: 0 }, { data: [] }]);
  const nUnp = unp.count || 0, nUns = new Set((uns.data || []).map(x => x.customer_id)).size;
  remindDaily(nUnp, nUns);
  let low = 0, stale = 0;
  for (const s of S.stock.values()) { const [st] = stockState(s); if (st === 'low' || st === 'out' && s.min_qty > 0) low++; if (st === 'stale') stale++; }
  const [{ count: back }, pend, preq] = await Promise.all([
    backQ(sb.from('invoices').select('id', { count: 'exact', head: true }).eq('status', 'cancelled').is('delivered_ack_at', null)),
    canMoney() ? loadShifts().then(() => sb.from('invoices').select('created_at,source,shift_id').eq('status', 'pending')) : { data: [] },
    isMgr() ? sb.from('price_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending') : { count: 0 },
  ]);
  const el = $('#inds'); if (!el) return;
  const prRoute = ['today', 'bookings'].find(r => allRoutes().some(x => x[0] === r)) || 'history';
  const remind = (nUnp ? `<a class="ind d" href="#${prRoute}" title="فواتير النهارده اللي لسه متطبعتش"><b>${nUnp}</b><span>متطبعتش</span></a>` : '')
    + (nUns ? `<a class="ind d" href="#wa" title="عملاء النهارده اللي لسه متبعتلهمش الفواتير واتساب"><b>${nUns}</b><span>متبعتش</span></a>` : '');
  el.innerHTML = `<span class="inds">${remind}
    ${R === 'bookings' ? '' : `<a class="ind d" href="#stock/low"><b>${low}</b><span>نواقص</span></a>
    <a class="ind w" href="#stock/stale"><b>${stale}</b><span>رواكد</span></a>`}
    ${S.me.role === 'warehouse' ? `<a class="ind i" href="#back"><b>${back || 0}</b><span>راجعلك</span></a>` : ''}</span>`;
  const setCnt = (k, n) => { const b = $(`[data-cnt="${k}"]`); if (b) { b.hidden = !n; b.textContent = n; } };
  setCnt('back', back); setCnt('approve', (pend.data || []).filter(i => pendBucket(i) === 'y').length); setCnt('pricereq', preq.count);
}

// تذكير يومي: من الساعة 5 العصر، كل ساعة، لو لسه فيه فواتير متطبعتش أو متبعتتش واتساب
function remindDaily(nUnp, nUns) {
  const h = +new Date().toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false });
  if (h < 17 || (!nUnp && !nUns)) return;
  const k = 'remind_' + S.me.id, last = +localStorage[k] || 0; if (Date.now() - last < 3600e3) return;
  localStorage[k] = Date.now();
  const m = [nUnp ? `${nUnp} فاتورة لسه متطبعتش` : '', nUns ? `${nUns} عميل لسه متبعتلوش فواتير النهارده واتساب` : ''].filter(Boolean).join(' و');
  setTimeout(() => toast('⏰ تذكير: ' + m, 'warn'), 600);
}
// للمدير: مين لسه مبعتش فواتير النهارده واتساب
async function waWho() {
  const box = $('#dash-wa'); if (!box) return;
  try { const xs = await q(sb.from('invoices').select('customer_id,approver_name').eq('status', 'approved').eq('biz_date', today()).is('wa_sent_at', null));
    if (!xs.length) { box.innerHTML = ''; return; }
    const by = new Map(); xs.forEach(x => { const k = x.approver_name || 'من غير اسم'; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(x.customer_id); });
    box.innerHTML = `<div class="alert alert-danger" style="cursor:pointer" onclick="location.hash='wa'">لسه متبعتش فواتير النهارده واتساب: ${[...by].map(([k, v]) => `<b>${esc(k)}</b> ${v.size} عميل`).join(' · ')}</div>`;
  } catch { }
}
// ---------- اختيار التاريخ بسهولة (كل خانات التاريخ في البرنامج) ----------
const fireDate = (inp, v) => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
function parseDay(t, base) {
  const a = String(t).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).split(/[\/\-.\s]+/).filter(Boolean).map(Number);
  if (!a.length || a.length > 3 || a.some(x => !Number.isFinite(x))) return null;
  const [by, bm] = (base || today()).split('-').map(Number);
  let [d, mo = bm, y = by] = a; if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, mo - 1, d)); if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mo - 1) return null;
  return dt.toISOString().slice(0, 10);
}
const dmy = v => v ? v.split('-').reverse().join('/') : '—';
function datePop(inp) {
  $('.dpop')?.remove();
  const box = document.createElement('div'); box.className = 'dpop';
  const t = today(), [y, m] = t.split('-').map(Number), pad = n => String(n).padStart(2, '0');
  const mStart = (yy, mm) => `${yy}-${pad(mm)}-01`, mEnd = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  const pm = m === 1 ? [y - 1, 12] : [y, m - 1];
  const Q = [['النهارده', t], ['امبارح', addDays(t, -1)], ['أول الشهر', mStart(y, m)], ['آخر الشهر', mEnd(y, m)], ['أول الشهر اللي فات', mStart(...pm)], ['آخر الشهر اللي فات', mEnd(...pm)]];
  box.innerHTML = `<div class="dp-cur"><button type="button" data-step="-1" title="اليوم اللي قبله">→ قبل</button><b>${dmy(inp.value)}</b><button type="button" data-step="1" title="اليوم اللي بعده">بعد ←</button></div>
    <div class="dp-q">${Q.map(([l, v]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div>
    <input class="dp-in" inputmode="numeric" placeholder="اكتب اليوم: 14 أو 14/12 وEnter">`;
  document.body.append(box);
  const r = inp.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
  box.style.width = w + 'px'; box.style.top = (r.bottom + scrollY + 4) + 'px';
  box.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + scrollX + 'px';
  const set = v => { if (!v) return; fireDate(inp, v); $('.dp-cur b', box).textContent = dmy(v); };
  box.addEventListener('mousedown', e => { if (!e.target.matches('.dp-in')) e.preventDefault(); });
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) set(addDays(inp.value || t, +b.dataset.step)); else { set(b.dataset.v); close(); } });
  const di = $('.dp-in', box);
  di.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const v = parseDay(di.value, inp.value || t); if (!v) return toast('اكتب اليوم صح، زي 14 أو 14/12', 'err'); set(v); close(); inp.focus(); } else if (e.key === 'Escape') close(); });
  const close = () => { box.remove(); document.removeEventListener('mousedown', out, true); };
  const out = e => { if (!box.contains(e.target) && e.target !== inp) close(); };
  document.addEventListener('mousedown', out, true);
  inp.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'Tab') close(); }, { once: true });
  addEventListener('hashchange', close, { once: true });
}
document.addEventListener('focusin', e => { const t = e.target; if (t.matches?.('input[type=date]:not([disabled]):not([readonly])') && !t.closest('.dpop')) datePop(t); });
// ---------- التراجع عن عملية (لكل اليوزرات) ----------
// بيعرض كل عمليات النهارده لكل المستخدمين، والتراجع = إلغاء العملية بسبب مسجل باسمك (مفيش مسح نهائي أبدًا)
const UNDO_WHY = 'تراجع عن عملية';
// تعديل فاتورة/حركة: الرجوع فيه = تعديل جديد بالبيانات القديمة من السجل
function undoEditCall(k, id, o, n) {
  const reason = 'تراجع عن تعديل', diff = f => JSON.stringify(o[f] ?? null) !== JSON.stringify(n[f] ?? null);
  if (k === 'sale' || k === 'purchase') {
    const p = { reason, lines: o.lines, discount: o.discount || 0 };
    ['customer_id', 'driver_id', 'biz_date', 'notes', 'supplier_id'].forEach(f => { if (f in o && diff(f)) p[f] = o[f]; });
    if (diff('paid') || diff('pay_account')) { p.paid = o.paid || 0; p.pay_account = o.pay_account; }
    // صنف اتضاف في التعديل بيتشال، وصنف اتحذف بيرجع
    if (k === 'purchase') { const has = (a, id) => (a || []).some(l => l.id === id);
      p.lines = o.lines.map(l => has(n.lines, l.id) ? l : { ...l, restore: true }); p.remove = (n.lines || []).filter(l => !has(o.lines, l.id)).map(l => l.id); }
    return () => sb.rpc(k === 'sale' ? 'edit_sale_invoice3' : 'edit_purchase', { p_id: id, p });
  }
  return () => sb.rpc('edit_payment', { p_table: k, p_id: id, p_reason: reason, p: { amount: Math.abs(o.amount), date: o.pay_date || o.exp_date, account_id: o.account_id, party_id: o.customer_id || (k === 'supplier' ? o.supplier_id : null), notes: o.notes } });
}
async function undoOps() {
  // كل يوزر بيشوف حركات كل المستخدمين (طلب المدير 22/12) في حدود صلاحيته؛ اللي السيرفر مش هيسمح بإلغائه بيظهر من غير زرار
  const r = S.me.role, me = S.me.id, t0 = today() + 'T00:00:00+02:00', ops = []; let failed = false;
  const run = async p => { try { const x = await p; if (x.error) throw x.error; return x.data || []; } catch (e) { console.warn('undo', e); failed = true; return []; } };
  const todays = (t, st = 'posted') => run(sb.from(t).select('*').eq('status', st).gte('created_at', t0).order('id', { ascending: false }).limit(1000));
  const add = (g, x, t, go) => ops.push({ g, at: x.created_at, by: x.created_by, t, go });
  if (r === 'warehouse' || canMoney()) (await todays('invoices', 'pending')).forEach(i => add('فواتير', i, `فاتورة #${i.id} — ${icname(i)}`, r === 'warehouse' && i.created_by !== me ? null : () => sb.rpc('cancel_warehouse_invoice', { p_id: i.id, p_reason: UNDO_WHY })));
  if (r === 'reviewer' || r === 'manager')
    (await run(sb.from('invoices').select('*').not('return_requested_by', 'is', null).eq('status', 'pending'))).forEach(i => add('فواتير', { created_at: i.return_requested_at, created_by: i.return_requested_by }, `طلب رجوع فاتورة #${i.id} — ${icname(i)}`, () => sb.rpc('withdraw_return', { p_ids: [i.id] })));
  if (!canMoney()) return { ops, failed };
  const [ap, cp, sp, ex, vo, tr, pt, pm, pu, fl, dm, ed] = await Promise.all([
    run(sb.from('invoices').select('*').eq('status', 'approved').gte('approved_at', t0).order('id', { ascending: false }).limit(1000)),
    ...['customer_payments', 'supplier_payments', 'expenses', 'cash_vouchers', 'account_transfers', 'party_transfers', 'person_moves', 'purchases'].map(t => todays(t)), todays('fuel_logs', 'open'), todays('driver_moves'),
    run(sb.from('invoice_edits').select('*').gte('created_at', t0).order('id', { ascending: false }).limit(1000))]);
  // آخر تعديل بس لكل مستند هو اللي ينفع نرجع فيه؛ والحفظة الواحدة ممكن تبقى سطرين (الأصناف + بيانات الفاتورة) بنفس الوقت
  const last = new Map();
  ed.forEach(e => { const k = e.kind + ':' + e.doc_id, g = last.get(k); if (!g) last.set(k, { ...e, o: { ...e.old_data }, n: { ...e.new_data } }); else if (g.created_at === e.created_at) { Object.assign(g.o, e.old_data); Object.assign(g.n, e.new_data); g.old_total = e.old_total; } });
  const eds = [...last.values()].filter(e => !(e.reason || '').startsWith('تراجع عن') && (!['sale', 'purchase'].includes(e.kind) || e.o.lines?.length));
  const ids = k => eds.filter(e => e.kind === k).map(e => e.doc_id), docs = (t, k) => ids(k).length ? run(sb.from(t).select('*').in('id', ids(k))) : [];
  const [dS, dP, dC, dU, dX, pl] = await Promise.all([docs('invoices', 'sale'), docs('purchases', 'purchase'), docs('customer_payments', 'customer'), docs('supplier_payments', 'supplier'), docs('expenses', 'expense'),
    pu.length ? run(sb.from('purchase_lines').select('purchase_id,qty,cost').in('purchase_id', pu.map(p => p.id))) : []]);
  await ensureCustomers([...ap, ...cp, ...dS, ...dC].map(x => x.customer_id));
  const sup = id => byId(S.suppliers || [], id)?.name || '', pay = (k, id) => () => sb.rpc('cancel_payment', { p_table: k, p_id: id, p_reason: UNDO_WHY });
  const nt = x => x.notes ? ` (${x.notes})` : '';
  ap.forEach(i => add('فواتير', { created_at: i.approved_at, created_by: i.approved_by }, `اعتماد فاتورة ${i.invoice_no || '#' + i.id} — ${icname(i)} (المخزون والمديونية هيرجعوا)`, () => sb.rpc('cancel_invoice', { p_id: i.id, p_reason: UNDO_WHY })));
  // طرفين التحويل (ت.ط) بيتعرضوا سطر واحد من party_transfers، لأن التراجع بيلغيهم مع بعض
  const solo = x => !x.party_xfer_id;
  cp.filter(solo).forEach(x => add(x.kind === 'charge' ? 'مبالغ على العملاء' : x.kind === 'discount' ? 'خصومات' : 'تحصيل', x, x.kind === 'charge' ? `مبلغ ${money(-x.amount)} على ${icname(x)}: ${x.notes}` : `${x.kind === 'discount' ? 'خصم' : 'تحصيل'} ${money(x.amount)} ${x.kind === 'discount' ? 'لـ' : 'من '}${icname(x)}`, pay('customer', x.id)));
  sp.filter(solo).forEach(x => add('سداد', x, `سداد ${money(x.amount)} لمورد ${sup(x.supplier_id)}`, pay('supplier', x.id)));
  ex.filter(solo).forEach(x => add('مصروفات', x, `مصروف ${money(x.amount)}${nt(x)}`, pay('expense', x.id)));
  vo.forEach(x => add('تحويلات', x, `إشعار نقدية ${money(x.amount)}${nt(x)}`, pay('voucher', x.id)));
  tr.forEach(x => add('تحويلات', x, `تحويل ${money(x.amount)} بين الحسابات${nt(x)}`, pay('transfer', x.id)));
  pt.forEach(x => add('تحويلات', x, `تحويل ${money(x.amount)} من ${x.cr_name || ''} إلى ${x.dr_name || ''} (الطرفين هيتلغوا)`, () => sb.rpc('cancel_party_transfer', { p_id: x.id, p_reason: UNDO_WHY })));
  pm.filter(solo).forEach(x => add('سلف وأشخاص', x, `${PM[x.kind]?.[0] || 'حركة'} ${money(x.amount)} — ${pname(x.person_id)}`, () => sb.rpc('cancel_person_move', { p_id: x.id, p_reason: UNDO_WHY })));
  pu.forEach(p => { const v = pl.filter(l => l.purchase_id === p.id).reduce((a, l) => a + l.qty * l.cost, 0) - Number(p.discount || 0);
    add(p.is_return ? 'مرتجعات' : 'فواتير شراء', p, p.is_return ? `مرتجع للمورد ${sup(p.supplier_id)} بقيمة ${money(v)} (البضاعة هترجع المخزن)` : `فاتورة شراء ${p.supplier_invoice_no || '#' + p.id} من ${sup(p.supplier_id)} بقيمة ${money(v)} (المخزون والمدفوع معاها هيرجعوا)`,
      () => sb.rpc('cancel_purchase', { p_id: p.id, p_reason: UNDO_WHY })); });
  fl.forEach(x => add('مصروفات', x, `جاز/زيت على الحساب ${money(x.amount)} — ${sup(x.supplier_id)}`, () => sb.rpc('cancel_fuel_log', { p_id: x.id, p_reason: UNDO_WHY })));
  dm.forEach(x => add('ورق المناديب', x, `${{ load: 'تحميل', return: 'راجع', dead: 'نافق' }[x.kind] || x.kind} ${fmt(x.qty)} ${prod(x.product_id)?.name || ''} — ${pname(x.driver_id)}`, () => sb.rpc('cancel_driver_move', { p_id: x.id, p_reason: UNDO_WHY })));
  const D = { sale: [dS, 'approved'], purchase: [dP, 'posted'], customer: [dC, 'posted'], supplier: [dU, 'posted'], expense: [dX, 'posted'] };
  eds.forEach(e => { const d = byId(D[e.kind][0], e.doc_id); if (!d || d.status !== D[e.kind][1]) return;
    const ret = e.kind === 'sale' && (e.reason || '').startsWith('مرتجع: ');
    const what = { sale: () => `${ret ? 'مرتجع من' : 'تعديل'} فاتورة ${d.invoice_no || '#' + d.id} — ${icname(d)}`, purchase: () => `تعديل فاتورة شراء ${d.supplier_invoice_no || '#' + d.id} — ${sup(d.supplier_id)}`,
      customer: () => `تعديل تحصيل ${icname(d)}`, supplier: () => `تعديل سداد ${sup(d.supplier_id)}`, expense: () => 'تعديل مصروف' }[e.kind]();
    add(ret ? 'مرتجعات' : 'تعديلات', e, `${what}: ${money(e.old_total)} ← ${money(e.new_total)} (هيرجع زي ما كان)`, undoEditCall(e.kind, e.doc_id, e.o, e.n)); });
  return { ops, failed };
}
async function undoDialog() {
  const { ops, failed } = await undoOps(), r = S.me.role;
  ops.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const cnt = new Map(); ops.forEach(o => cnt.set(o.g, (cnt.get(o.g) || 0) + 1));
  const who = new Map(); ops.forEach(o => who.set(o.by, (who.get(o.by) || 0) + 1));
  const warn = failed ? '<div class="alert alert-warn">جزء من العمليات ماتحمّلش. اقفل النافذة وافتحها تاني.</div>' : '';
  modal({ title: 'التراجع عن عملية', wide: true, body: warn + (ops.length ? `<p class="muted" style="margin-top:0">دي كل عمليات النهارده لكل المستخدمين. التراجع بيلغي العملية ويسجل إنك رجعت فيها، ومفيش حاجة بتتمسح.</p>
      <div class="chips" style="margin-bottom:8px;flex-wrap:wrap"><button class="chip on" data-g="">الكل (${ops.length})</button>${[...cnt].map(([g, n]) => `<button class="chip" data-g="${esc(g)}">${esc(g)} (${n})</button>`).join('')}</div>
      <div class="row" style="margin-bottom:8px">${who.size > 1 ? `<select id="uw" style="flex:0 1 220px"><option value="">كل المستخدمين</option>${[...who].map(([u, n]) => `<option value="${esc(u || '')}">${esc(uname(u) || 'غير معروف')} (${n})</option>`).join('')}</select>` : ''}<input id="uq" placeholder="ابحث باسم أو مبلغ" style="flex:1 1 200px"></div><div id="ul"></div>`
    : failed ? '' : empty('مفيش عمليات النهارده تقدر ترجع فيها', r === 'bookings' ? 'المندوب تقدر تغيّره من الشاشة على طول' : '', 'check')) }, (m, close) => {
    let g = '';
    const draw = () => { const w = $('#uw', m)?.value || '', s = $('#uq', m).value.trim().replace(/,/g, '');
      const xs = ops.map((o, i) => [o, i]).filter(([o]) => (!g || o.g === g) && (!w || o.by === w) && (!s || o.t.replace(/,/g, '').includes(s)));
      $('#ul', m).innerHTML = xs.length ? table('<th>العملية</th><th>مين عملها</th><th>الوقت</th><th></th>', xs.map(([o, i]) => `<tr><td>${esc(o.t)}</td><td>${esc(uname(o.by))}</td><td class="num">${tm(o.at)}</td><td>${o.go ? `<button class="btn btn-ghost btn-sm text-danger" data-u="${i}">${ico('undo')} تراجع</button>` : ''}</td></tr>`).join('')) : empty('مفيش عملية بالبحث ده', '', 'check'); };
    if (ops.length) { draw(); $('#uq', m).oninput = draw; if ($('#uw', m)) $('#uw', m).onchange = draw; }
    m.addEventListener('click', async e => {
      const c = e.target.closest('[data-g]'); if (c) { g = c.dataset.g; $$('[data-g]', m).forEach(x => x.classList.toggle('on', x === c)); return draw(); }
      const b = e.target.closest('[data-u]'); if (!b || b.disabled) return; const o = ops[+b.dataset.u];
      if (!(await ask('ترجع ولا لا؟', `هتتراجع عن: <b>${esc(o.t)}</b>${o.by !== S.me.id ? `<br>العملية دي عملها: <b>${esc(uname(o.by) || 'غير معروف')}</b>` : ''}<br>العملية هتتلغي ومتسجلة باسمك. متأكد؟`, { ok: 'أيوه، ارجع', danger: true }))) return;
      b.disabled = true; const { error } = await o.go(); if (error) { b.disabled = false; return toast(error.message, 'err'); }
      toast('اتراجعت عن العملية'); close(); await loadRefs(); indicators(); route();
    });
  });
}

// تحديث لحظي: أي تعديل/إلغاء/اعتماد فاتورة بيظهر عند كل اليوزرات من غير ريفريش
function live() {
  if (!sb.channel) return;
  // مرة كل 15 ثانية بالكتير، والشاشة المخفية بتستنى لحد ما تتفتح: كل تحديث طلبات كتير بتتحسب على حد الموقع الشهري
  const GAP = 15000; let t = null, last = 0, missed = false;
  // سجل الفواتير مش هنا: المستخدم بيراجع فيه وعايزه يتحدّث بس لما يعمل ريفرش بنفسه
  const LIVE = ['bookings', 'today', 'approve', 'back', 'dash'];
  try {
    const onLive = () => {
      if (document.hidden) { missed = true; return; }
      if (t) return;
      t = setTimeout(() => {
        t = null; if (document.hidden) { missed = true; return; }
        last = Date.now(); missed = false; indicators();
        if (LIVE.includes(S.route) && !S.dirty && !$('.modal-bg') && !document.activeElement?.matches('input,textarea,select')) route();
      }, Math.max(800, last + GAP - Date.now()));
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && missed) onLive(); });
    sb.channel('invoices-live').on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, onLive).on('postgres_changes', { event: '*', schema: 'public', table: 'wh_shifts' }, () => { shiftBar(); onLive(); }).subscribe();
  } catch (e) { console.warn('live', e); }
}
async function route() {
  const routes = allRoutes();
  const hash = location.hash.slice(1);
  let [r, arg] = (hash || routes[0][0]).split('/');
  const okRoute = routes.some(x => x[0].split('/')[0] === r) || (r === 'stock' && routes.some(x => x[0] === 'stock'));
  if (!okRoute) { r = routes[0][0].split('/')[0]; arg = routes[0][0].split('/')[1]; }
  if (S.dirty && S.route !== r && !(await ask('فيه شغل مش متحفظ', 'الفاتورة المفتوحة فيها تعديلات مش متحفظة. تسيبها وتمشي؟', { ok: 'أيوه، سيبها', danger: true }))) {
    history.replaceState(null, '', '#' + S.route); return;
  }
  S.dirty = false; S.route = r;
  const full = arg ? `${r}/${arg}` : r;
  const cur = routes.find(x => x[0] === full) || routes.find(x => x[0].split('/')[0] === r);
  $$('.sb-item[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === cur?.[0]));
  $('#ptitle').textContent = cur?.[1] || '';
  $('#crumb').textContent = (NAV[S.me.role].find(g => g[1].includes(cur))?.[0] || '') + ' /';
  $('#lay').classList.remove('open');
  S.keys = null;
  indicators();
  // عنصر جديد كل مرة عشان أحداث الشاشة اللي قبلها متتراكمش
  const old = $('#main'), main = old.cloneNode(false); old.replaceWith(main); main.innerHTML = '<div class="loading">جاري التحميل...</div>';
  try { await SCREENS[r](main, arg); } catch (e) { console.error(e); main.innerHTML = isNetErr(e) ? empty('الصفحة دي محتاجة نت', 'مفيش نت دلوقتي. فاتورة المخزن والتحصيل والمصروفات شغالين من غير نت.', 'alert') : empty('حصل خطأ في تحميل الصفحة', String(e.message || ''), 'alert'); }
}

// اختصارات الكيبورد: كل شاشة بتسجل اختصاراتها في S.keys
function globalKeys(e) {
  if ($('.modal-bg')) return;
  if (e.key === 'F10') { e.preventDefault(); return accountSearch(); }
  if (e.key === '?' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); return showShortcuts(); }
  const h = S.keys?.[e.key];
  if (!h) return;
  if (!/^F\d+$/.test(e.key) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; // متعطلش الكتابة
  e.preventDefault(); h(e);
}
function showShortcuts() {
  const rows = [['F2', 'البحث عن صنف'], ['F3', 'البحث عن عميل'], ['F4', 'كمية آخر صنف'], ['F6', 'الخصم'], ['F7', 'حفظ تعديلات المحاسب من غير اعتماد'], ['F8', 'حفظ الفاتورة / اعتماد بس'], ['F9', 'حفظ / اعتماد وطباعة'], ['↑ ↓ Enter', 'اختيار صنف من نتايج البحث'], ['Esc', 'قفل النافذة'], ['?', 'الاختصارات دي']];
  modal({ title: 'اختصارات الكيبورد', body: `<table class="data-table"><tbody>${rows.map(([k, t]) => `<tr><td style="width:120px"><span class="kbd">${k}</span></td><td>${t}</td></tr>`).join('')}</tbody></table>` });
}

// ---------- مكونات مشتركة ----------
// إجمالي كمية الصنف في كل سطوره (نفس الصنف ممكن ييجي في أكتر من سطر بأسعار مختلفة)
const qtyIn = (lines, pid) => lines.reduce((a, l) => a + (l.product_id === pid ? Number(l.qty) || 0 : 0), 0);
const dupBtn = i => `<button type="button" class="btn btn-ghost btn-sm dup-l" data-dup="${i}" title="ضيف نفس الصنف في سطر تاني بسعر مختلف">+ سعر تاني</button>`;
const custLabel = c => c.name + (c.phone ? ' | ' + c.phone : '');
const customerOptions = () => S.customers.filter(c => c.active && !c.person_id).map(c => `<option value="${esc(custLabel(c))}">`).join('');
// خانة فاضية = مفيش عميل (كان فيه عميل متوقف اسمه فاضي، فالخانة الفاضية كانت بتتحسب عليه وسجل الفواتير يطلع فاضي)
const findCustomer = v => { v = (v || '').trim(); if (!v) return undefined; const C = S.customers.filter(c => !c.person_id); return C.find(c => custLabel(c) === v) || C.find(c => c.name === v) || C.find(c => c.phone && c.phone === v); };
// البيع لمورد والشراء من عميل (19/12): نفس الشخص بيتربط عميل ↔ مورد (customers.supplier_id، من 007)،
// والأرصدة وكشف الحساب بيحسبوه بالصافي، فالبيع له بينزل من اللي علينا له، والشراء منه بينزل من اللي عليه.
// لو مالوش وش تاني بيتعمل تلقائي بنفس الاسم والتليفون (أو بيتربط بنفس الاسم لو موجود ومش مربوط).
async function asCustomer(s) {
  // القايمة اللي في الصفحة ممكن تكون قديمة (عميل اتربط من تاب أو جهاز تاني بعد ما الصفحة اتفتحت)، فبندور في قاعدة البيانات الأول
  const keep = c => { const o = byId(S.customers, c.id); if (o) { Object.assign(o, c); return o; } S.customers.push(c); return c; };
  const linked = async () => { const { data } = await sb.from('customers').select('*').eq('supplier_id', s.id).limit(1); return data?.[0] && keep(data[0]); };
  let c = S.customers.find(x => x.supplier_id === s.id) || await linked(); if (c) return c;
  const { data: same } = await sb.from('customers').select('*').is('supplier_id', null).eq('name', s.name.trim()).limit(1);
  c = same?.[0] ? keep(same[0]) : S.customers.find(x => !x.supplier_id && x.name.trim() === s.name.trim());
  if (c) { await q(sb.from('customers').update({ supplier_id: s.id }).eq('id', c.id).is('supplier_id', null)); c.supplier_id = s.id; return c; }
  const { data, error } = await sb.from('customers').insert({ name: s.name, phone: s.phone || null, supplier_id: s.id }).select('*');
  if (error) { if (/duplicate key|unique/i.test(error.message || '') && (c = await linked())) return c; throw error; }
  c = keep(data[0]); toast(`«${s.name}» اتضاف كعميل ومربوط بحسابه كمورد`); return c;
}
// البيع لموظف/سواق (059/060): الفاتورة محتاجة customer_id، فبيتعمل للشخص سجل عميل مخفي مربوط بيه (customers.person_id)
// والفلوس كلها بتتحسب على حساب السلف بتاعه (v_person_balance + كشف حسابه)، ومش بيظهر في العملاء ولا أرصدتهم.
async function personAsCustomer(pe) {
  const keep = c => { const o = byId(S.customers, c.id); if (o) { Object.assign(o, c); return o; } S.customers.push(c); return c; };
  const linked = async () => { const { data } = await sb.from('customers').select('*').eq('person_id', pe.id).limit(1); return data?.[0] && keep(data[0]); };
  let c = S.customers.find(x => x.person_id === pe.id) || await linked(); if (c) return c;
  const { data, error } = await sb.from('customers').insert({ name: pe.name, person_id: pe.id }).select('*');
  if (error) { if (/duplicate key|unique/i.test(error.message || '') && (c = await linked())) return c; throw error; }
  return keep(data[0]);
}
async function asSupplier(c) {
  if (c.supplier_id) { const s = byId(S.suppliers || [], c.supplier_id); if (s) return s; }
  let s = (S.suppliers || []).find(x => x.name.trim() === c.name.trim() && !S.customers.some(y => y.supplier_id === x.id));
  if (!s) { s = (await q(sb.from('suppliers').insert({ name: c.name, phone: c.phone || null }).select('*')))[0]; (S.suppliers ||= []).push(s); toast(`«${c.name}» اتضاف كمورد ومربوط بحسابه كعميل`); }
  await q(sb.from('customers').update({ supplier_id: s.id }).eq('id', c.id)); c.supplier_id = s.id; return s;
}
const peopleOptions = (kind, sel) => `<option value="">—</option>` + S.people.filter(p => p.kind === kind && p.active)
  .map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
const productOptions = () => S.products.filter(p => p.active).map(p => `<option value="${esc(p.name)}">`).join('');
const isBird = p => ['طيور', 'كتاكيت'].includes(p?.kind);
// أمين المخزن مش بيشوف الكتاكيت والطيور خالص (أدوية ومستلزمات بس)
const whHide = p => S.me?.role === 'warehouse' && isBird(p);
const linesTotal = lines => lines.reduce((s, l) => s + Number(l.qty) * Number(l.price), 0);
// حساب الفاتورة زي كشف الحساب: الرصيد السابق ← المدفوع ← (لو المدفوع أكتر من الفاتورة: سدد من السابق) ← الرصيد بعدها. من غير أرقام بالسالب.
// بيرجع صفوف [العنوان، المبلغ، كلاس] — عرض بس، مفيش تغيير في الحسابات
function invAcct(net, paid, prev) {
  paid = Number(paid) || 0; net = Number(net) || 0; const R = [], extra = paid - net;
  if (prev != null) {
    prev = Number(prev) || 0; const after = prev + net - paid;
    R.push(['الرصيد السابق', prev]);
    if (paid) R.push(['المدفوع', paid]);
    if (extra > 0.009) R.push([prev > 0.009 ? 'منه سداد من الرصيد السابق' : 'زيادة عن الفاتورة', prev > 0.009 ? Math.min(extra, prev) : extra, 'sub']);
    R.push([after < -0.009 ? 'رصيد ليه عندنا' : 'الباقي عليه', Math.abs(after) < 0.009 ? 0 : Math.abs(after), 'bal']);
  } else if (paid) {
    R.push(['المدفوع', paid]);
    R.push(extra > 0.009 ? ['زيادة عن الفاتورة (سداد من حسابه)', extra] : ['المتبقي من الفاتورة', -extra]);
  }
  return R;
}
const table = (head, rows, { cls = '', foot = '', max = true } = {}) => `<div class="table-wrap" ${max ? '' : 'style="max-height:none"'}><table class="data-table ${cls}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>${foot}`;

function printInvoices(list, { compact = false, onlyHtml = false } = {}) {
  const paper = compact ? 'A4' : (localStorage.paper || 'A4');
  if (!onlyHtml) { let st = $('#page-size'); if (!st) { st = document.createElement('style'); st.id = 'page-size'; document.head.append(st); }
  st.textContent = `@page{size:${paper} portrait;margin:0;@top-left{content:""}@top-center{content:""}@top-right{content:""}@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}`; // من غير هوامش للمتصفح = مفيش لينك ولا تاريخ في الورقة، والهوامش جوه الفاتورة
  }
  const pa = $('#print-area'); if (!onlyHtml) pa.className = paper === 'A4' ? 'a4' : 'a5';
  // تليفون المحاسب من «السواقين والمناديب والمحاسبين» بالاسم
  // المطابقة بتتجاهل الهمزات والتاء المربوطة والياء، ولو مفيش تطابق كامل بتطابق بالاسم الأول
  const nz = t => String(t || '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  const accs = S.people.filter(p => p.phone).sort((a, b) => (b.kind === 'accountant') - (a.kind === 'accountant'));
  const accPhone = n => { n = nz(n); if (!n) return '';
    const hit = accs.find(p => nz(p.name) === n) || accs.find(p => nz(p.name).startsWith(n + ' ') || n.startsWith(nz(p.name) + ' '))
      || (accs.filter(p => nz(p.name).split(' ')[0] === n.split(' ')[0]).length === 1 ? accs.find(p => nz(p.name).split(' ')[0] === n.split(' ')[0]) : null);
    return hit?.phone || ''; };
  const html = list.map(({ inv, lines, prevBalance, paid = 0 }) => {
    // فاتورة الصعيد (045): بتتطبع بسعر قائمة قبلي وباسم العميل اللي اتكتب، ومن غير رصيد حساب أمان
    const qb = inv.price_mode === 'qebli';
    if (qb) { lines = lines.map(l => ({ ...l, price: l.print_price ?? l.price })); prevBalance = null; paid = 0; }
    const sub = linesTotal(lines), net = sub - (inv.discount || 0), c = (qb && inv.customer_text ? { name: inv.customer_text, phone: inv.customer_phone_text, address: inv.customer_address_text } : null) || byId(S.customers, inv.customer_id) || (inv.customer_text ? { name: inv.customer_text, phone: inv.customer_phone_text, address: inv.customer_address_text } : {}), acc = inv.approver_name || uname(inv.created_by) || '', accT = inv.approver_name ? 'المحاسب' : 'أمين المخزن';
    const row = (k, v, cls = '') => `<div class="${cls}"><span>${k}</span><b>${v}</b></div>`;
    return `<div class="inv2"><div class="i2-h"><div class="i2-co"><img src="img/logo.jpg"><b>${esc(C.COMPANY)}</b></div><div class="i2-title">فاتورة بيع${inv.sale_type === 'قطاعي' ? ' (قطاعي)' : ''}</div></div>
      <div class="i2-info"><div><span>دكتور /</span><b>${esc(c.name || '')}</b></div><div><span>رقم الفاتورة:</span><b>${inv.invoice_no || 'مبدئية ' + inv.id}</b></div>
        <div><span>التليفون:</span><b dir="ltr">${esc(c.phone || '—')}</b></div><div><span>التاريخ:</span><b>${esc(inv.biz_date || today())}</b></div>
        <div><span>العنوان:</span><b>${esc(c.address || '—')}</b></div><div><span>المندوب:</span><b>${esc(pname(inv.driver_id) || '—')}</b></div></div>
      <table><thead><tr><th class="c" style="text-align:center">م</th><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${esc(prod(l.product_id)?.name || 'صنف رقم ' + l.product_id)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.qty * l.price)}</td></tr>`).join('')}</tbody></table>
      <div class="i2-bottom">${inv.notes ? `<div class="i2-n"><b>ملاحظات:</b> ${esc(inv.notes)}</div>` : '<div class="i2-sp"></div>'}
      <div class="i2-t">${row('عدد الأصناف', lines.length)}${inv.discount ? row('الإجمالي', money(sub)) + row('الخصم', money(inv.discount)) : ''}${row('صافي الفاتورة', money(net) + ' ج', 'net')}
        ${invAcct(net, paid, prevBalance).map(([k, v, c]) => row(k, money(v) + (c === 'bal' ? ' ج' : ''), c === 'bal' ? 'bal' : '')).join('')}</div></div>
      <div class="i2-sp"></div>
      <div class="i2-f"><div class="i2-acc">${accT}: <b>${esc(acc)}</b>${accPhone(acc) ? ` · <b dir="ltr">${esc(accPhone(acc))}</b>` : ''}</div><div class="i2-cm">${esc(C.COMPLAINTS || '')}</div></div></div>`;
  });
  if (onlyHtml) return html;
  if (!compact) pa.innerHTML = html.join('');
  else { // الفاتورة الصغيرة (لحد 9 أصناف) تتحط اتنين في ورقة A4، والكبيرة لوحدها
    const out = []; let pair = [];
    const flush = () => { if (pair.length) out.push(`<div class="duo-page">${pair.join('')}</div>`); pair = []; };
    list.forEach((x, k) => { if (x.lines.length <= 9) { pair.push(html[k]); if (pair.length === 2) flush(); } else { flush(); out.push(html[k]); } });
    flush(); pa.innerHTML = out.join('');
  }
  setTimeout(() => window.print(), 80);
}

// الورقة المجمعة (زي البرنامج القديم): صف لكل فاتورة — م، تأكيد، الاسم، السواق، الإجمالي، بيض، فرشة، ملاحظات
// كلمة «بيض» لوحدها: طبق سقاية / علافة / تحضين مش بيض. و«فرشة / نشارة» في أول كلمة: «بط بلنشار» و«فرش للشعر» مش فرشة
const EGG = /(^|\s)(ال)?بيض(\s|$)/, BED = /(^|\s)(ال)?(نشار|فرش[ةه](\s|$))/;
function printSummary(list, day) {
  const qtyOf = (lines, re) => lines.filter(l => re.test(prod(l.product_id)?.name || '')).reduce((t, l) => t + Number(l.qty), 0);
  const rows = list.map(({ inv, lines }) => ({ inv, total: linesTotal(lines) - Number(inv.discount || 0), egg: qtyOf(lines, EGG), bed: qtyOf(lines, BED) }));
  const sum = k => rows.reduce((t, r) => t + r[k], 0);
  const pad = Math.max(0, 30 - rows.length);
  printReport(`الورقة المجمعة — يوم ${day || today()}`, `عدد الفواتير: ${rows.length} • إجمالي اليوم: ${money(sum('total'))} • أطباق البيض: ${fmt(sum('egg'))} • الفرشة وبديل النشارة: ${fmt(sum('bed'))}`,
    `<table class="sumt"><thead><tr><th style="width:5%">م</th><th style="width:6%">تأكيد</th><th>الاسم</th><th style="width:14%">المندوب</th><th style="width:11%">الإجمالي</th><th style="width:7%">بيض</th><th style="width:7%">فرشة / بديل نشارة</th><th style="width:22%">ملاحظات</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td></td><td>${esc(icname(r.inv))}</td><td>${esc(pname(r.inv.driver_id) || '')}</td><td>${money(r.total)}</td><td>${r.egg ? fmt(r.egg) : ''}</td><td>${r.bed ? fmt(r.bed) : ''}</td><td></td></tr>`).join('')}
    ${Array.from({ length: pad }, (_, i) => `<tr><td>${rows.length + i + 1}</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table>`);
}

async function fetchInvoices(ids) {
  if (!ids.length) return [];
  const [invs, lines] = await Promise.all([
    q(sb.from('invoices').select('*').in('id', ids)),
    q(sb.from('invoice_lines').select('*').in('invoice_id', ids).eq('active', true).order('id')),
  ]);
  await ensureCustomers(invs.map(i => i.customer_id));
  // المدفوع + الرصيد السابق لكل فاتورة معتمدة (061، نفس حساب لينك الفاتورة) عشان الطباعة والـPDF يكتبوا الباقي عليه
  const [pays, pv] = canMoney() ? await Promise.all([
    sb.from('customer_payments').select('invoice_id,amount').in('invoice_id', ids).eq('status', 'posted').then(r => r.data || []),
    sb.rpc('invoice_prev_balances', { p_ids: ids }).then(r => r.data || []).catch(() => [])]) : [[], []];
  return ids.map(id => invs.find(i => i.id === id)).filter(Boolean).map(inv => { const b = pv.find(x => x.id === inv.id);
    return { inv, lines: lines.filter(l => l.invoice_id === inv.id), paid: pays.filter(p => p.invoice_id === inv.id).reduce((a, p) => a + Number(p.amount), 0),
      ...(b && b.prev != null ? { prevBalance: Number(b.prev) } : {}) }; });
}
async function balanceOf(customerId) {
  if (!canMoney()) return null;
  const local = () => S.balances && customerId in S.balances ? S.balances[customerId] : null;
  if (!navigator.onLine) return local();
  const r = await sb.from('v_customer_balance').select('balance').eq('customer_id', customerId).maybeSingle();
  if (r.error && isNetErr(r.error)) return local();
  if (!r.data) return null;
  // عميل ومورد في نفس الوقت: الرصيد بالصافي (عليه لينا − علينا له)
  // موظف/سواق (060): الحساب هو حساب السلف بتاعه
  const pid = byId(S.customers, customerId)?.person_id;
  if (pid) { const x = await sb.from('v_person_balance').select('balance').eq('person_id', pid).maybeSingle(); if (x.data) return Number(x.data.balance); }
  const sid = byId(S.customers, customerId)?.supplier_id;
  if (sid) { const x = await sb.from('v_supplier_balance').select('balance').eq('supplier_id', sid).maybeSingle(); if (x.data) return Number(r.data.balance) - Number(x.data.balance); }
  return Number(r.data.balance);
}

// الرصيد السابق لفاتورة = رصيد العميل لحظة اعتمادها (من غيرها ومن غير اللي اتدفع عليها) — نفس حساب 032 من غير تعديل في القاعدة.
// الرصيد الحالي ناقص كل اللي حصل من وقت الاعتماد (الفاتورة دي والفواتير اللي بعدها والسداد من ساعتها أو عليها)
async function prevBalanceAt(inv) {
  const now = await balanceOf(inv.customer_id); if (now == null) return null;
  if (inv.status !== 'approved' || !inv.approved_at) return { prev: now, now };
  const [later, pays] = await Promise.all([
    q(sb.from('invoices').select('id,discount,approved_at').eq('customer_id', inv.customer_id).eq('status', 'approved').gte('approved_at', inv.approved_at)),
    q(sb.from('customer_payments').select('amount').eq('customer_id', inv.customer_id).eq('status', 'posted').or(`created_at.gte.${inv.approved_at},invoice_id.eq.${inv.id}`)),
  ]);
  const aft = later.filter(x => x.id === inv.id || x.approved_at > inv.approved_at || x.id > inv.id);
  const ls = aft.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', aft.map(x => x.id)).eq('active', true)) : [];
  const after = linesTotal(ls) - aft.reduce((a, x) => a + Number(x.discount || 0), 0);
  return { prev: now - after + pays.reduce((a, p) => a + Number(p.amount), 0), now };
}

// ---------- إشعار استلام / صرف نقدية (طباعة) ----------
function printVoucher({ kind, no, date, party, amount, statement, method, notes }) {
  let st = $('#page-size'); if (!st) { st = document.createElement('style'); st.id = 'page-size'; document.head.append(st); }
  st.textContent = '@page{size:A5 landscape;margin:0;@top-left{content:""}@top-center{content:""}@top-right{content:""}@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}';
  const pa = $('#print-area'); pa.className = '';
  pa.innerHTML = `<div class="inv voucher"><div class="inv-h"><div class="co"><img src="img/logo.jpg"><div><b>${esc(C.COMPANY)}</b>أمانة · ضمان · جودة</div></div>
    <div class="no"><b>${kind === 'in' ? 'إشعار استلام نقدية' : 'إشعار صرف نقدية'}</b>رقم: ${esc(no)}<br>التاريخ: ${esc(date)}</div></div>
    <div class="vbody"><p>${kind === 'in' ? 'استلمنا من' : 'صرفنا إلى'}: <b>${esc(party)}</b></p>
    <p>مبلغ وقدره: <b class="vamt">${money(amount)} جنيه</b>${method ? ` · ${esc(METHOD[method] || method)}` : ''}</p>
    <p>وذلك عن: ${esc(statement || '')}</p>${notes ? `<p>ملاحظات: ${esc(notes)}</p>` : ''}</div>
    <div class="inv-s"><div>${kind === 'in' ? 'المستلم (المحاسب)' : 'المحاسب'}<br>${esc(S.me.full_name)}</div><div>${kind === 'in' ? 'توقيع الدافع' : 'توقيع المستلم'}</div><div>المدير</div></div>
    <div class="inv-f">${esc(C.COMPANY)}</div></div>`;
  setTimeout(() => window.print(), 80);
}

// ---------- سداد سريع من غير أصناف ----------
async function quickPay(customerId, after) {
  const collectors = S.people.filter(p => ['driver', 'rep'].includes(p.kind) && p.active);
  const c0 = byId(S.customers, customerId);
  modal({ title: `${ico('cash')} سداد سريع`, body: `<div class="form-group"><label class="req">العميل</label><input id="qc" list="qcl" value="${c0 ? esc(custLabel(c0)) : ''}"><datalist id="qcl">${customerOptions()}</datalist></div>
    <div class="row"><div class="form-group"><label class="req">المبلغ</label><input id="qa" type="number" min="0"></div><div class="form-group acc-sel"><label>استلمت في</label><select id="qm">${partyAccOptions()}</select></div></div>
    <div class="row"><div class="form-group"><label>اتحصل مع</label><select id="qco"><option value="">—</option>${collectors.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div><div class="form-group" style="flex:2"><label>ملاحظات</label><input id="qn"></div></div>
    ${attachZone()}<div class="summary" id="qbal" hidden></div>`,
    foot: `<button class="btn btn-success" id="qs">حفظ</button><button class="btn btn-info" id="qsp">${ico('print')} حفظ وطباعة إشعار</button>` },
  (m, close) => {
    let cur = null;
    const show = () => { const a = Number($('#qa', m).value) || 0; $('#qbal', m).hidden = cur == null; if (cur != null) $('#qbal', m).innerHTML = `<div class="r"><span class="muted">الرصيد قبل</span><b class="num">${money(cur)}</b></div><div class="r net"><span>الرصيد بعد</span><b>${money(cur - a)}</b></div>`; };
    const load = async () => { const c = findCustomer($('#qc', m).value); cur = c ? await balanceOf(c.id) : null; show(); };
    const getAtt = bindAttach(m); $('#qc', m).onchange = load; $('#qa', m).oninput = show;
    load(); setTimeout(() => $(c0 ? '#qa' : '#qc', m)?.focus(), 50);
    const save = async (btn, pr) => {
      const c = findCustomer($('#qc', m).value), a = Number($('#qa', m).value);
      if (!c || !(a > 0)) return toast('اختار العميل واكتب المبلغ', 'err');
      await busy(btn, async () => {
        const pq = partyOf($('#qm', m).value);
        if (pq) { const x = await q(sb.rpc('post_party_transfer', { p: { cr: { t: 'customer', id: c.id }, dr: pq, amount: a, notes: $('#qn', m).value } })); await uploadAttachments('customer', x.cr_row, getAtt()); toast('اتسجل التحويل'); close(); after?.(); return; }
        const r = await submitOrQueue({ type: 'insert', table: 'customer_payments', row: { customer_id: c.id, amount: a, kind: 'payment', account_id: +$('#qm', m).value || null, collector_id: $('#qco', m).value ? +$('#qco', m).value : null, notes: $('#qn', m).value || null } }, `سداد ${money(a)} ج من ${c.name}`);
        if (r.queued) { localEffect({ customer: c.id, delta: -a }); close(); after?.(); return; }
        const [row] = r.data || []; await uploadAttachments('customer', row?.id, getAtt());
        toast('اتسجل السداد'); close(); after?.(); if (!row) return;
        if (pr) printVoucher({ kind: 'in', no: 'ق-' + row.id, date: row.pay_date, party: c.name, amount: a, statement: 'سداد من الحساب' + (accName(row.account_id) ? ' · في ' + accName(row.account_id) : ''), method: row.method, notes: row.notes });
      });
    };
    $('#qs', m).onclick = e => save(e.currentTarget, false);
    $('#qsp', m).onclick = e => save(e.currentTarget, true);
  });
}

// =====================================================================
const SCREENS = {};

// ---------- أمين المخزن: فاتورة جديدة ----------
// ---------- بحث سريع: جزء من الاسم (أو كذا كلمة) من غير ما الهمزات والتاء المربوطة تفرق ----------
// ---------- الأسعار الخاصة للعملاء (045) ----------
// السعر بيتحسب في قاعدة البيانات (special_prices) عشان أمين المخزن ميشوفش سعر الشراء، وبيتخزن على بند الفاتورة
const PMODES = { k75: 'سعر خاص: أحمد خليفة (الشراء + 75% من هامش الربح)', cost: 'مخزن بني سويف: بسعر الشراء', qebli: 'عملاء الصعيد: الفاتورة بسعر قائمة قبلي' };
const PMSHORT = { k75: 'سعر خاص', cost: 'بسعر الشراء', qebli: 'قائمة قبلي' };
// عرض لمدة محددة: منتجات د. حسام خفاجي بأسعار ثابتة + السرنجات والأسنان بخصم 10%. بيختفي لوحده بعد آخر يوم
const OFFER = { from: '2027-01-01', to: '2027-01-07', fixed: { 7: 390, 8: 250, 9: 290, 10: 180, 16: 260 }, company: 'سرنجات وأسنان', off: 0.1, skip: [373, 379, 390, 391] }; // skip: الخصم بينزلهم تحت سعر الشراء
const offerOn = () => today() >= OFFER.from && today() <= OFFER.to;
const offerPrice = p => OFFER.fixed[p?.id] ?? (p?.company === OFFER.company && !OFFER.skip.includes(p.id) && Number(p.sale_price) > 0 ? Math.round(Number(p.sale_price) * (1 - OFFER.off) * 100) / 100 : null);
const offerEnd = () => OFFER.to.split('-').reverse().map(Number).slice(0, 2).join('/');
const pmOptions = sel => `<option value="">السعر العادي</option>` + Object.entries(PMODES).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
const SPC = {};
async function spMap(mode) {
  if (!mode) return null;
  if (SPC[mode]) return SPC[mode];
  let rows;
  try { rows = await q(sb.rpc('special_prices', { p_mode: mode })); try { localStorage['sp:' + mode] = JSON.stringify(rows); } catch (e) { } }
  catch (e) { rows = JSON.parse(localStorage['sp:' + mode] || '[]'); if (!rows.length) throw e; }
  return SPC[mode] = new Map(rows.map(r => [r.id, { price: Number(r.price), print: r.print_price == null ? null : Number(r.print_price), miss: r.missing }]));
}
const spWarn = (miss) => miss ? `<br><small class="text-danger">⚠ ناقص ${esc(miss)} للصنف ده: اكتب السعر بإيدك أو كلّم عبدالفتاح</small>` : '';
// مفتاح مطابقة الأسماء مع قائمة قبلي: من غير مسافات ولا أقواس ولا علامات، والأرقام العربي زي الإنجليزي
const qKey = t => normAr(t).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/ڤ/g, 'ف').replace(/[^0-9a-z\u0621-\u064a]/g, '');
const normAr = t => String(t || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
const matchAr = (hay, q) => { const h = normAr(hay); return normAr(q).split(' ').every(w => h.includes(w)); };
// تنقل زي الإكسل جوه جدول إدخال: Enter للخانة اللي بعدها (وآخر السطر ينزل للسطر اللي تحته)، والأسهم بين الخانات
function gridNav(box, { enter = true, onNewRow } = {}) {
  const cells = tr => [...tr.querySelectorAll('input:not([type=checkbox]):not([readonly]),select')].filter(x => !x.disabled && x.offsetParent);
  const go = x => { if (!x) return false; x.focus(); x.select?.(); return true; };
  box.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey) return;
    const t = e.target, tr = t.closest('tr'); if (!tr || !box.contains(tr) || !t.matches('input,select')) return;
    const rows = [...tr.parentElement.children], ri = rows.indexOf(tr), cs = cells(tr), ci = cs.indexOf(t); if (ci < 0) return;
    const at = (r, i) => { const c = r ? cells(r) : []; return c[Math.min(i, c.length - 1)]; };
    const rtl = getComputedStyle(box).direction === 'rtl';
    let k = e.key; if (k === 'ArrowLeft' || k === 'ArrowRight') { if (['text', 'search'].includes(t.type) && t.value) return; k = (k === 'ArrowLeft') === rtl ? 'next' : 'prev'; }
    if (k === 'Enter' && enter) { e.preventDefault(); if (go(cs[ci + 1])) return; let nx = rows[ri + 1]; if (!nx && onNewRow) { onNewRow(); nx = tr.parentElement.children[ri + 1]; } go(nx && cells(nx)[0]); }
    else if (k === 'ArrowDown' && t.tagName !== 'SELECT') { e.preventDefault(); go(at(rows[ri + 1], ci)); }
    else if (k === 'ArrowUp' && t.tagName !== 'SELECT') { e.preventDefault(); go(at(rows[ri - 1], ci)); }
    else if (k === 'next') { e.preventDefault(); go(cs[ci + 1]); }
    else if (k === 'prev') { e.preventDefault(); go(cs[ci - 1]); }
  });
}
// قايمة منسدلة تحت الخانة: ↑ ↓ Enter، أو دوس
function picker(input, { items, text, label, sub, onPick, max = 12 }) {
  input.removeAttribute('list'); input.setAttribute('autocomplete', 'off');
  const box = document.createElement('div'); box.className = 'pick-box'; box.hidden = true;
  input.parentElement.style.position ||= 'relative'; input.after(box);
  let res = [], hi = 0;
  const show = () => {
    const v = input.value.trim(); if (!v) { box.hidden = true; res = []; return; }
    const all = items(); res = all.filter(x => matchAr(text(x), v));
    const nv = normAr(v); res.sort((a, b) => (normAr(text(b)).startsWith(nv) ? 1 : 0) - (normAr(text(a)).startsWith(nv) ? 1 : 0)); res = res.slice(0, max);
    hi = 0; box.hidden = !res.length;
    box.innerHTML = res.map((x, i) => `<div class="pick ${i === hi ? 'hl' : ''}" data-i="${i}"><span>${esc(label(x))}</span>${sub ? `<small>${sub(x)}</small>` : ''}</div>`).join('');
  };
  const mark = () => $$('.pick', box).forEach((d, i) => d.classList.toggle('hl', i === hi));
  const choose = i => { const x = res[i]; if (!x) return false; box.hidden = true; onPick(x); return true; };
  input.addEventListener('input', show);
  input.addEventListener('keydown', e => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); hi = Math.min(hi + 1, res.length - 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hi = Math.max(hi - 1, 0); mark(); }
    else if (e.key === 'Enter') { if (choose(hi)) { e.preventDefault(); e.stopImmediatePropagation(); } }
    else if (e.key === 'Escape') { box.hidden = true; }
  }, true);
  box.addEventListener('mousedown', e => { const d = e.target.closest('.pick'); if (d) { e.preventDefault(); choose(+d.dataset.i); } });
  input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
  return { close: () => { box.hidden = true; } };
}
// الأصناف الأكتر استخدامًا (من آخر الفواتير)
let _top = null;
async function topProducts(n = 10, filterFn = () => true) {
  if (!_top) { const r = await sb.from('invoice_lines').select('product_id').eq('active', true).order('id', { ascending: false }).limit(800);
    const c = new Map(); (r.data || []).forEach(l => c.set(l.product_id, (c.get(l.product_id) || 0) + 1)); _top = [...c].sort((a, b) => b[1] - a[1]).map(([id]) => id); }
  return _top.map(id => prod(id)).filter(p => p && p.active && filterFn(p)).slice(0, n);
}
// آخر سعر اتباع بيه كل صنف للعميل ده
async function lastPrices(customerId) {
  if (!customerId) return new Map();
  const r = await sb.from('invoices').select('id,biz_date').eq('customer_id', customerId).eq('status', 'approved').order('id', { ascending: false }).limit(40);
  const invs = r.data || []; if (!invs.length) return new Map();
  const l = await sb.from('invoice_lines').select('invoice_id,product_id,price').in('invoice_id', invs.map(i => i.id)).eq('active', true);
  const M = new Map(); invs.forEach(i => (l.data || []).filter(x => x.invoice_id === i.id).forEach(x => { if (!M.has(x.product_id)) M.set(x.product_id, { price: Number(x.price), d: i.biz_date }); }));
  return M;
}
const prodSub = p => { const a = S.stock.get(p.id)?.available; return `${money(p.sale_price)} ج${a != null ? ` · متاح ${fmt(a)}` : ''}${p.company ? ' · ' + esc(p.company) : ''}`; };
// أسعار د طارق جاد (من عبدالفتاح 20/12): بتظهر لأمين المخزن كملحوظة، وهو بيكتب السعر بإيده حسب الكمية
const TAREK_ID = 67;
const TAREK = [
  { t: 'سعر العبوة حسب الكمية', h: ['الصنف', 'أقل من كرتونة', 'في الكرتونة', 'العادي'], r: [
    ['امينوماكس', 390, 380, 420], ['بيوجارليك', 250, 230, 275], ['سنت تكس', 290, 275, 310], ['متروكير', 180, 170, 195], ['الكتروسي بلس', 330, 320, 350], ['ميجا اويل', 13, 12.5, 14],
    ['فيروم', 375, 370, 395], ['فيتا داي كلازو', 350, 340, 365], ['انرو سول', 400, 390, 420], ['سالساليك فيتا سي', 260, 255, 275], ['ديفلوفلور', 310, 300, 330], ['كولي برو', 270, 250, 280]] },
  { t: 'قائمة د طارق صبح', h: ['الصنف', 'سعر د طارق', 'العادي'], r: [
    ['مالتي فايتمين', 155, 195], ['ديكسجان', 250, 325], ['ليفا برو', 155, 195], ['اكوا بليكس 100 سم حقن', null, 200], ['اكوا بليكس 100 سم شراب', 55, 79]] },
  { t: 'قائمة د عامر راغب', h: ['الصنف', 'سعر د طارق', 'العادي'], r: [
    ['اينروكس 100 مل (شراب دواجن)', 21, 24], ['تلمنيكس 100مل', 18, 21], ['مينتولوكس 100مل', 15, 18], ['توب اميون 100 مل', 17, 20], ['توكس فري 100مل', 15, 18], ['اكس ستريس 100 مل', 13, 16],
    ['ليفربليكس 100مل', 17, 20], ['امبروكوكس 100مل', 24, 27], ['كود ليفر 100مل', 17, 20], ['بيوفلاجيل 100مل', 20, 23], ['جرو فوس 100مل', 11, 14], ['جرو ماكس 100مل', 16, 19],
    ['هيبا رينال لتر', 220, 250], ['فيتابيوتك', 250, 270], ['توكس كلير', 250, 270], ['فينتولين', 190, 210], ['فيتروكس 100 مل', 14, 17], ['ارثرومايسن', 310, 340],
    ['اينروكس 100مل (حقن لارج)', 210, 230], ['جارليك بلس', 13, 16], ['كولستين', 190, 220], ['بوفر', 970, 1200], ['سيجما فلور', 14, 17], ['ايج ماكس', 17, 20],
    ['فانج ستوب', 35, 43], ['نيوديارستين', 23, 27], ['جي جروث', 12, 15]] }];
// أصناف في قوايم طارق مش موجودة في السيستم باسمها
const TAREK_MISSING = ['امينوماكس', 'ديكسجان', 'ارثرومايسن', 'بوفر', 'هيبا رينال لتر'];
const tarekNote = () => `<details open class="tarek"><summary><b>أسعار د طارق جاد</b>: اكتب السعر بإيدك في الفاتورة حسب الكمية</summary>
  <div class="alert alert-warn" style="margin:6px 0">⚠ ${TAREK_MISSING.join('، ')}: لو طلبها اتأكد من سعرها ضروري الأول. وأي صنف من غير سعر هنا اتأكد من سعره برضه.</div>
  ${TAREK.map(g => `<div class="section-title" style="margin-top:8px">${esc(g.t)}</div><table class="data-table"><thead><tr>${g.h.map((x, i) => `<th${i ? ' class="n"' : ''}>${esc(x)}</th>`).join('')}</tr></thead><tbody>
    ${g.r.map(r => `<tr>${r.map((x, i) => i ? `<td class="n">${x == null ? '<span class="text-danger">اتأكد</span>' : money(x)}</td>` : `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}</details>`;
// كل تاب في المتصفح ليه معرّف خاص (sessionStorage)، فكل تاب فاتورة مخزن لوحدها ومسودتها لوحدها.
// «تكرار التاب» بينسخ sessionStorage، فبنسأل التابات التانية: لو حد معاه نفس المعرّف، التاب الجديد ياخد معرّف جديد.
const rid = () => Math.random().toString(36).slice(2, 10);
let TAB = sessionStorage.tabId || (sessionStorage.tabId = rid());
let _bc = null; const _live = new Set();
try { _bc = new BroadcastChannel('erp-tabs'); const t0 = Date.now();
  _bc.onmessage = e => { const m = e.data || {};
    if (m.ask === TAB) _bc.postMessage({ dup: TAB });
    if (m.dup === TAB && Date.now() - t0 < 3000) TAB = sessionStorage.tabId = rid();
    if (m.ping) _bc.postMessage({ pong: TAB }); if (m.pong) _live.add(m.pong); };
  _bc.postMessage({ ask: TAB }); } catch {}
const whKey = () => 'whDraft_' + S.me.id + '_' + TAB;
// التابات المفتوحة دلوقتي (عشان نعرف المسودات اللي تابها اتقفل)
async function liveTabs() { _live.clear(); _live.add(TAB); if (_bc) { _bc.postMessage({ ping: 1 }); await new Promise(r => setTimeout(r, 250)); } return new Set(_live); }
// مسودات فواتير اتسابت في تابات اتقفلت (أو من النسخة القديمة اللي كانت مسودة واحدة للكل)
async function orphanDrafts() {
  const pre = 'whDraft_' + S.me.id, live = await liveTabs(), out = [];
  for (const k of Object.keys(localStorage)) { if (k !== pre && !k.startsWith(pre + '_')) continue;
    const t = k.slice(pre.length + 1); if (t && live.has(t)) continue;
    let d; try { d = JSON.parse(localStorage[k]); } catch { d = null; }
    if (!d || !(d.cart || []).length || (d.at && Date.now() - d.at > 3 * 864e5)) { localStorage.removeItem(k); continue; }
    out.push({ k, d }); }
  return out;
}
// شريط الشفت عند أمين المخزن: بداية / قفل
async function shiftBar() {
  if (!$('#shft')) return;
  try { await loadShifts(); } catch { return; }
  const last = (S.shifts || [])[0], open = last && shiftOpen(last) ? last : null, inDay = last && !open && last.closed_at && !last.auto_closed && shiftDay(last) === workDay() && Date.now() - new Date(last.closed_at) < 4 * 3600e3;   // نفس حد الإضافة المتأخرة في 078
  const cnt = async x => (await sb.from('invoices').select('id', { count: 'exact', head: true }).eq('shift_id', x.id).neq('status', 'cancelled')).count || 0;
  const n = open || inDay ? await cnt(last) : 0, box = $('#shft'); if (!box) return;
  box.innerHTML = open ? `<div class="shft on"><span class="dot"></span><b>الشفت شغال</b><span>من ${tm(open.opened_at)} · <b class="num">${n}</b> فاتورة${open.auto_opened ? ' · اتفتح لوحده مع أول فاتورة' : ''}</span><span class="sp"></span><button class="btn btn-danger" id="shx">■ قفل الشفت</button></div>`
    : `<div class="shft"><b>${inDay ? 'الشفت اتقفل' : 'مفيش شفت مفتوح'}</b><span>${inDay ? `${tm(last.closed_at)} · <b class="num">${n}</b> فاتورة راحت للمحاسب. لو عملت فاتورة دلوقتي هتتضاف عليه وتروحله على طول` : 'افتح الشفت قبل ما تبدأ فواتير النهارده'}</span><span class="sp"></span>${inDay ? '<button class="btn btn-ghost btn-sm" id="shr">قفلته بالغلط؟ افتحه تاني</button>' : ''}<button class="btn btn-success" id="sho">▶ بداية شفت${inDay ? ' جديد' : ''}</button></div>`;
  const run = (b, fn, args, msg) => busy(b, async () => { await q(sb.rpc(fn, args)); toast(msg); await shiftBar(); });
  if ($('#sho')) $('#sho').onclick = async e => { const b = e.currentTarget; if (inDay && !await ask('شفت جديد', 'فيه شفت اتقفل النهارده. تبدأ واحد جديد؟ لو لسه بتكمّل نفس الشغل، افتح القديم أحسن.', { ok: 'ابدأ جديد' })) return; run(b, 'wh_shift_open', {}, 'الشفت بدأ'); };
  if ($('#shr')) $('#shr').onclick = e => run(e.currentTarget, 'wh_shift_reopen', { p_id: last.id }, 'الشفت اتفتح تاني');
  if ($('#shx')) $('#shx').onclick = async e => { const b = e.currentTarget, k = await cnt(open);
    if (!await ask('قفل الشفت', `فيه <b class="num">${k}</b> فاتورة من ${tm(open.opened_at)} لدلوقتي. هيروحوا للمحاسب مع بعض. خلصت؟`, { ok: 'أيوه، اقفل الشفت' })) return;
    run(b, 'wh_shift_close', { p_id: open.id }, `الشفت اتقفل، و${k} فاتورة راحت للمحاسب`); };
}
SCREENS.invoice = async (el) => {
  const DK = whKey();
  const draft = JSON.parse(localStorage[DK] || 'null');
  const cart = draft?.cart || [];
  let filter = 'الكل', term = '', hl = 0, shown = [], sel = -1, qid = null;
  const kinds = ['الكل', ...new Set(S.products.filter(p => !whHide(p)).map(p => p.kind))];
  const editId = draft?.editId || null;
  el.innerHTML = `<div class="page-header"><h2>${editId ? 'تعديل فاتورة #' + editId : 'فاتورة جديدة'}</h2><span class="status-badge ${editId ? 'st-pending' : 'st-info'}">${editId ? 'تعديل' : 'جديدة'}</span>
      <div class="meta"><span>${ico('calendar')} ${today()}</span><span>أمين المخزن: ${esc(S.me.full_name)}</span></div><span class="sp"></span>
      <button class="btn btn-ghost btn-sm" id="keys">اختصارات <span class="kbd">?</span></button></div>
    <div id="shft"></div><div id="orph"></div>
    <div class="split wh-inv"><div>
      <div class="search-box">${ico('search')}<input class="search-lg" id="ps" placeholder="ابحث باسم الصنف أو الشركة... (F2)" autocomplete="off"></div>
      <div class="chips">${kinds.map(k => `<button class="chip ${k === filter ? 'on' : ''}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}<span class="faint" id="pc" style="margin-inline-start:auto;align-self:center"></span></div>
      <div class="results"><div class="res-head"><span>الصنف</span><span>سعر البيع</span><span>المتاح</span></div><div id="pl"></div></div></div>
    <div class="page-section sticky">
      <div class="section-title">بيانات العميل</div>
      <div style="position:relative"><input id="cu" placeholder="اكتب حرف من اسم العميل أو رقمه واختار (F3)، أو اكتب الاسم بإيدك" autocomplete="off"></div>
      <div id="cinfo"></div>
      <div class="form-group" style="margin-top:8px"><label>نوع السعر</label><select id="pm"><option value="">السعر العادي</option><optgroup label="سعر خاص: سعر مين؟"><option value="k75">${PMODES.k75}</option><option value="tarek">د طارق جاد (أسعاره في الجنب، والسعر بإيدك)</option></optgroup><option value="cost">${PMODES.cost}</option><option value="qebli">${PMODES.qebli}</option>${offerOn() ? `<option value="offer">أسعار العرض (لحد ${offerEnd()})</option>` : ''}</select><div id="pmw"></div><div id="tkn"></div></div>
      <div id="newc" hidden><div class="alert alert-warn" style="margin-top:8px">✍ اسم مكتوب بإيدك: هيتكتب على الفاتورة بس، ومش هيتسجل عميل في السيستم. الحسابات هي اللي هتربطه بالعميل الصح وقت الاعتماد.</div>
        <div class="row"><div class="form-group"><label>تليفون</label><input id="cph" dir="ltr"></div><div class="form-group"><label>المندوب</label><select id="crep">${peopleOptions('rep')}</select></div></div>
        <div class="form-group"><label>العنوان</label><input id="cad"></div></div>
      <div class="section-title" style="margin-top:16px">الأصناف <small id="cnt"></small></div>
      <div id="cart"></div>
      <div class="summary"><div class="r"><span class="muted">إجمالي الأصناف</span><b class="num" id="sub">0</b></div>
        <div class="r"><span class="muted">الخصم (F6)</span><input id="disc" type="number" min="0" value="${draft?.discount || 0}"></div>
        <div class="r net"><span>الصافي</span><b id="net">0</b></div></div>
      <div class="form-group"><label>ملاحظات</label><textarea id="notes" rows="2">${esc(draft?.notes || '')}</textarea></div>
      <button class="btn btn-primary btn-lg btn-block" id="savep">حفظ وطباعة <span class="kbd">F9</span></button>
      <div class="btn-row" style="margin-top:8px"><button class="btn btn-secondary" id="save">حفظ بس <span class="kbd">F8</span></button><button class="btn btn-ghost" id="clr">${ico('x')} تفريغ</button></div>
    </div></div>`;
  shiftBar();
  if (draft?.customer) $('#cu').value = draft.customer;
  if (draft?.cph) $('#cph').value = draft.cph;
  if (draft?.cad) $('#cad').value = draft.cad;
  let pm = draft?.pm || '', SP = null, tk = !!draft?.tk, of = !!draft?.of && offerOn();
  const showTk = () => { $('#tkn').innerHTML = tk ? tarekNote() : ''; if (tk) $('#pm').value = 'tarek'; if (of) $('#pm').value = 'offer'; };
  const wPrice = p => { if (of && offerPrice(p) != null) return offerPrice(p); if (!pm || isBird(p)) return Number(p.sale_price); const s = SP?.get(p.id); return s ? (pm === 'qebli' ? s.print : s.price) : Number(p.sale_price); };
  const persist = () => { localStorage[DK] = JSON.stringify({ at: Date.now(), editId, pm, tk, of, cart, customer: $('#cu').value, cph: $('#cph').value, cad: $('#cad').value, discount: $('#disc').value, notes: $('#notes').value }); S.dirty = cart.length > 0; };
  const list = () => {
    const t = term.toLowerCase();
    shown = S.products.filter(p => p.active && !whHide(p) && (filter === 'الكل' || p.kind === filter) && (!t || p.name.toLowerCase().includes(t) || (p.company || '').toLowerCase().includes(t)));
    $('#pc').textContent = `${shown.length} صنف`;
    hl = Math.min(hl, Math.max(shown.length - 1, 0));
    $('#pl').innerHTML = shown.length ? shown.slice(0, 150).map((p, i) => {
      const s = S.stock.get(p.id), a = s?.available ?? 0, [st] = stockState(s);
      const cls = { out: 'st-out', low: 'st-low' }[st] || 'st-ok';
      const inL = cart.filter(l => l.product_id === p.id), inC = inL.length ? { qty: qtyIn(inL, p.id) } : null;
      return `<div class="res ${i === hl ? 'hl' : ''} ${a <= 0 ? 'out' : ''} ${inC ? 'inc' : ''}" data-id="${p.id}"><div><div class="nm">${esc(p.name)}${inC ? ` <span class="status-badge st-info">في الفاتورة ${fmt(inC.qty)}${inL.length > 1 ? ` (${inL.length} سطور)` : ''}</span>` : ''}</div><div class="co">${esc(p.company || p.kind)}</div></div>
        <div class="pr">${money(p.sale_price)}</div><div class="av"><span class="status-badge ${cls}">${fmt(a)}</span></div>
        ${p.id === qid ? `<div class="qbox"><label>العدد</label><input type="number" min="1" step="1" id="qn" value="${inC ? inC.qty : ''}" placeholder="اكتب العدد" inputmode="numeric"><button class="btn btn-primary btn-sm" id="qok">${inC ? 'تعديل' : 'إضافة'} <span class="kbd">Enter</span></button><button class="btn btn-ghost btn-sm" id="qx">إلغاء <span class="kbd">Esc</span></button></div>` : ''}</div>`;
    }).join('') : empty('مفيش أصناف بالاسم ده', 'جرب كلمة تانية', 'search');
  };
  const draw = () => {
    $('#cnt').textContent = cart.length ? `(${cart.length})` : '';
    $('#cart').innerHTML = cart.length ? table('<th>م</th><th>الصنف</th><th>الكمية</th><th>السعر</th><th class="n">الإجمالي</th><th></th>', cart.map((l, i) => {
      const p = prod(l.product_id), a = S.stock.get(l.product_id)?.available ?? 0, over = qtyIn(cart, l.product_id) > a;
      return `<tr class="${i === sel ? 'sel' : ''}" data-row="${i}"><td class="idx">${i + 1}</td><td>${esc(p.name)}<br><small class="muted num">مخزونك: <b class="${over ? 'text-danger' : ''}">${fmt(a)}</b>${of && offerPrice(p) === Number(l.price) ? `<br><span class="text-success">سعر العرض، بدل ${money(p.sale_price)}</span>` : !pm && Number(l.price) !== Number(p.sale_price) ? ` · سعر الحسابات ${money(p.sale_price)}` : ''}</small>${pm ? spWarn(SP?.get(l.product_id)?.miss) : ''}${!pm || isBird(p) ? dupBtn(i) : ''}</td>
        <td style="width:80px"><input type="number" min="1" step="1" value="${l.qty}" data-i="${i}" class="${over ? 'changed' : ''}"></td>
        <td style="width:95px"><input type="number" min="0" step="0.01" value="${l.price}" data-pi="${i}" class="${!(l.price > 0) || (pm && !isBird(p) && Number(l.price) !== wPrice(p)) ? 'changed' : ''}" title="${pm ? `${PMSHORT[pm]}: السعر جاي أوتوماتيك، وتقدر تعدّله للفاتورة دي` : 'السعر جاي من سعر البيع في الحسابات، وتقدر تعدّله للفاتورة دي'}">${pm && !isBird(p) && Number(l.price) !== wPrice(p) ? `<small class="muted num">كان ${money(wPrice(p))}</small>` : ''}</td>
        <td class="n">${money(l.qty * l.price)}</td><td style="width:40px"><button class="icon-btn" data-del="${i}" title="حذف">${ico('x')}</button></td></tr>`;
    }).join(''), { max: false }) : `<div class="empty" style="padding:16px">${ico('cart')}<div>دوس على الصنف من القائمة أو اكتب اسمه واضغط Enter</div></div>`;
    totals();
  };
  const totals = () => {
    const sub = linesTotal(cart);
    const miss = pm ? cart.filter(l => !isBird(prod(l.product_id)) && SP?.get(l.product_id)?.miss).length : 0;
    $('#pmw').innerHTML = of ? `<div class="alert alert-info" style="margin-top:6px">العرض شغال لحد ${offerEnd()}: منتجات د. حسام خفاجي بأسعار العرض، والسرنجات والأسنان بخصم 10% (ما عدا سرنجة 50 سم حقن، 3 سم بشري، سن بلاستيك وسط، سن معدن مقاس 1). باقي الأصناف بسعرها العادي.</div>` : pm ? `<div class="alert ${miss ? 'alert-danger' : 'alert-info'}" style="margin-top:6px">${esc(PMODES[pm])}${pm === 'qebli' ? ' (الأسعار اللي قدامك هي اللي هتتطبع)' : ''}${miss ? `<br>⚠ ${miss} صنف ناقصه سعر: اكتبه بإيدك أو كلّم عبدالفتاح` : ''}</div>` : '';
    $('#sub').textContent = money(sub);
    $('#net').textContent = money(sub - Number($('#disc').value || 0)) + ' ج';
    persist();
  };
  const custInfo = () => {
    const v = $('#cu').value.trim(), c = findCustomer(v);
    const anyMatch = v && S.customers.some(x => x.active && matchAr(x.name + ' ' + (x.phone || ''), v));
    $('#newc').hidden = !v || !!c || (document.activeElement === $('#cu') && anyMatch);
    $('#cinfo').innerHTML = c ? `<div class="cust-card"><span>${ico('phone')} ${esc(c.phone || '—')}</span><span>${esc(c.address || '')}</span>${c.rep_id ? `<span>المندوب: ${esc(pname(c.rep_id))}</span>` : ''}</div>` : '';
    persist();
  };
  const add = (p, n = null) => {
    const ex = cart.findIndex(l => l.product_id === p.id);
    if (ex >= 0) { cart[ex].qty = n ?? cart[ex].qty + 1; sel = ex; } else { cart.push({ product_id: p.id, qty: n ?? 1, price: wPrice(p) }); sel = cart.length - 1; }
    if (pm && !isBird(p) && SP?.get(p.id)?.miss) toast(`${p.name}: ناقص ${SP.get(p.id).miss}، كلّم عبدالفتاح`, 'warn');
    if ((S.stock.get(p.id)?.available ?? 0) <= 0) toast(`${p.name}: مفيش كمية متاحة في المخزون`, 'warn');
    draw();
  };
  el.querySelector('.chips').onclick = e => { const k = e.target.dataset.k; if (!k) return; filter = k; $$('.chip', el).forEach(c => c.classList.toggle('on', c.dataset.k === k)); hl = 0; list(); };
  const ps = $('#ps');
  ps.oninput = () => { term = ps.value.trim(); hl = 0; qid = null; list(); };
  ps.onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); hl = Math.min(hl + 1, shown.length - 1); list(); $('.res.hl')?.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(hl - 1, 0); list(); $('.res.hl')?.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter' && shown[hl]) { e.preventDefault(); openQty(shown[hl].id); }
  };
  // دوسة على الصنف (أو Enter) بتفتح جنبه خانة العدد: اكتب العدد واضغط Enter يتضاف
  const openQty = id => {
    // الصنف في أكتر من سطر بأسعار مختلفة: الكمية تتعدل من سطرها في الفاتورة
    if (cart.filter(l => l.product_id === id).length > 1) { const k = cart.findIndex(l => l.product_id === id); qid = null; sel = k; draw(); list(); toast(`${prod(id).name} في أكتر من سطر، عدّل كمية السطر اللي عاوزه من الفاتورة`, 'warn'); $(`#cart input[data-i="${k}"]`)?.select(); return; }
    qid = id; const i = shown.findIndex(p => p.id === id); if (i >= 0) hl = i; list();
    const n = $('#qn'); if (!n) return; n.closest('.res').scrollIntoView({ block: 'nearest' }); n.focus(); n.select(); };
  const closeQty = () => { qid = null; list(); ps.focus(); ps.select(); };
  const okQty = () => { const p = prod(qid), v = Math.floor(Number($('#qn')?.value)); if (!p) return closeQty();
    if (!(v > 0)) { $('#qn').focus(); return toast('اكتب العدد', 'err'); }
    add(p, v); closeQty(); };
  $('#pl').onclick = e => { if (e.target.closest('.qbox')) { if (e.target.closest('#qok')) okQty(); if (e.target.closest('#qx')) closeQty(); return; }
    const it = e.target.closest('.res'); if (it) openQty(+it.dataset.id); };
  $('#pl').onkeydown = e => { if (e.target.id !== 'qn') return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); okQty(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeQty(); } };
  $('#cart').oninput = e => { const i = e.target.dataset.i, pi = e.target.dataset.pi;
    if (i != null) { const v = Math.floor(Number(e.target.value)); cart[i].qty = v > 0 ? v : 0; totals(); }
    if (pi != null) { const v = Number(e.target.value); cart[pi].price = v >= 0 ? v : 0; totals(); }
    const k = i ?? pi, td = e.target.closest('tr')?.querySelector('td.n'); if (k != null && td) td.textContent = money(cart[k].qty * cart[k].price); };
  $('#cart').onchange = () => setTimeout(draw);
  $('#cart').onclick = async e => {
    const d = e.target.closest('[data-del]'); if (d) { cart.splice(+d.dataset.del, 1); sel = -1; draw(); list(); return; }
    const du = e.target.closest('[data-dup]'); if (du) { const k = +du.dataset.dup; cart.splice(k + 1, 0, { product_id: cart[k].product_id, qty: 1, price: cart[k].price }); sel = k + 1; draw(); list(); $(`#cart input[data-i="${k + 1}"]`)?.select(); return; }
    const tr = e.target.closest('tr[data-row]'); if (tr) { sel = +tr.dataset.row; $$('#cart tr').forEach(r => r.classList.toggle('sel', r === tr)); }
  };
  $('#disc').oninput = totals; $('#notes').oninput = persist;
  $('#cu').oninput = custInfo;
  $('#cu').addEventListener('blur', () => setTimeout(custInfo, 200));
  picker($('#cu'), { items: () => S.customers.filter(c => c.active && !c.person_id), text: c => c.name + ' ' + (c.phone || '') + ' ' + (c.address || ''), label: c => c.name, sub: c => esc([c.phone, c.address].filter(Boolean).join(' · ')), max: 30,
    onPick: c => { $('#cu').value = custLabel(c); custInfo(); $('#ps').focus(); const want = c.id === TAREK_ID ? 'tarek' : (c.price_mode || ''), cur = tk ? 'tarek' : pm;
      if (want !== cur) { setMode(want); toast(want === 'tarek' ? 'د طارق جاد: أسعاره ظاهرة في الجنب، اكتب السعر بإيدك' : c.price_mode ? `العميل ده بـ«${PMSHORT[c.price_mode]}»` : 'رجعت للسعر العادي', 'warn'); } } });
  const setMode = async m => { of = m === 'offer'; if (of) m = ''; if (m === 'tarek') { tk = true; m = ''; } else tk = false; pm = m; $('#pm').value = tk ? 'tarek' : of ? 'offer' : m; showTk();
    try { SP = await spMap(m); } catch (e) { pm = ''; $('#pm').value = ''; SP = null; toast('مقدرتش أحسب الأسعار الخاصة: ' + (e.message || ''), 'err'); }
    cart.forEach(l => { const p = prod(l.product_id); if (p) l.price = wPrice(p); }); draw(); };
  $('#pm').onchange = e => setMode(e.target.value);
  $('#keys').onclick = showShortcuts;
  $('#clr').onclick = async () => { if (!cart.length || await ask('تفريغ الفاتورة', 'هتتمسح كل الأصناف اللي في الفاتورة. متأكد؟', { ok: 'تفريغ', danger: true })) { delete localStorage[DK]; S.dirty = false; SCREENS.invoice(el); } };
  const save = async (printIt, btn) => {
    const cv = $('#cu').value.trim(); if (!cv) { $('#cu').focus(); return toast('اختار العميل الأول', 'err'); }
    if (!cart.length) return toast('الفاتورة فاضية', 'err');
    if (cart.some(l => !(l.qty > 0))) return toast('في صنف كميته صفر أو غلط', 'err');
    const noPrice = cart.filter(l => !(l.price > 0));
    if (noPrice.length) return toast(`اكتب سعر: ${noPrice.map(l => prod(l.product_id).name).join('، ')}`, 'err');
    const over = cart.filter((l, i) => cart.findIndex(x => x.product_id === l.product_id) === i && qtyIn(cart, l.product_id) > (S.stock.get(l.product_id)?.available ?? 0));
    if (over.length && !(await ask('الكمية أكبر من المتاح', `في ${over.length} صنف الكمية المطلوبة أكبر من المتاح في المخزون: ${over.map(l => esc(prod(l.product_id).name)).join('، ')}. تكمل برضه؟`, { ok: 'كمل' }))) return;
    // اللي عدّل سعره بإيده مش محتاج سؤال
    const miss = pm ? cart.filter(l => !isBird(prod(l.product_id)) && SP?.get(l.product_id)?.miss && Number(l.price) === wPrice(prod(l.product_id))) : [];
    if (miss.length && !(await ask('أصناف ناقصها سعر', `${miss.map(l => esc(prod(l.product_id).name) + ' (ناقص ' + esc(SP.get(l.product_id).miss) + ')').join('، ')}<br>اكتب السعر بإيدك، أو احفظ بسعر البيع العادي. تحفظ كده؟`, { ok: 'احفظ برضه' }))) return;
    const c = findCustomer(cv);
    const p = { price_mode: pm || null, lines: cart.map(l => { const sp = pm && !isBird(prod(l.product_id)) ? SP?.get(l.product_id) : null;
      // قبلي: اللي قدام أمين المخزن هو السعر المطبوع، وسعر الحسابات بيتحسب لوحده. غيره: السعر المكتوب هو اللي بيتحفظ (079)
      return { product_id: l.product_id, qty: l.qty, ...(!pm || isBird(prod(l.product_id)) ? { price: l.price } : pm === 'qebli' ? { price: sp?.price || l.price, print: l.price } : { price: l.price, manual: true }) }; }), discount: Number($('#disc').value || 0), notes: $('#notes').value };
    if (c) p.customer_id = c.id; else p.customer = { name: cv.split(' | ')[0], phone: $('#cph').value, address: $('#cad').value, rep_id: $('#crep').value || null };
    await busy(btn, async () => {
      let newId = null;
      if (!editId) {
        const r = await submitOrQueue({ type: 'rpc', name: 'create_warehouse_invoice2', args: { p } }, `فاتورة مخزن: ${c ? c.name : p.customer.name} (${p.lines.length} صنف)`);
        if (r.queued) { localEffect({ stock: p.lines.map(l => [l.product_id, l.qty, true]) }); delete localStorage[DK]; S.dirty = false; if (printIt) toast('الطباعة هتبقى متاحة بعد ما الفاتورة تترفع', 'warn'); return SCREENS.invoice(el); }
        newId = r.data;
      }
      const id = editId ? await q(sb.rpc('update_warehouse_invoice2', { p_id: editId, p })) : null;
      toast(editId ? `اتعدلت الفاتورة #${id}` : `اتحفظت الفاتورة #${newId}`);
      delete localStorage[DK]; S.dirty = false;
      await loadRefs();
      if (printIt && (id || newId)) printInvoices(await fetchInvoices([id || newId]));
      SCREENS.invoice(el); indicators();
    });
  };
  $('#savep').onclick = e => save(true, e.currentTarget);
  $('#save').onclick = e => save(false, e.currentTarget);
  S.keys = {
    F2: () => ps.focus(), F3: () => $('#cu').focus(), F6: () => $('#disc').select(),
    F4: () => { const ins = $$('#cart input[data-i]'); (ins[sel] || ins[ins.length - 1])?.select(); },
    F8: () => $('#save').click(), F9: () => $('#savep').click(),
    Delete: async e => { if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || sel < 0 || !cart[sel]) return;
      if (await ask('حذف صنف', `تحذف «${esc(prod(cart[sel].product_id).name)}» من الفاتورة؟`, { ok: 'حذف', danger: true })) { cart.splice(sel, 1); sel = -1; draw(); } },
  };
  list(); draw(); custInfo(); ps.focus();
  if (pm) setMode(pm); else if (tk) setMode('tarek');
  if (!cart.length && !editId) orphanDrafts().then(os => { const box = $('#orph'); if (!box || !os.length || !el.contains(box)) return;
    box.innerHTML = `<div class="alert alert-warn" style="margin-bottom:10px">في ${os.length === 1 ? 'فاتورة متحفظتش' : os.length + ' فواتير متحفظتش'} من تاب اتقفل:
      ${os.map((o, i) => `<div style="margin-top:6px">${o.d.editId ? 'تعديل #' + o.d.editId + ' · ' : ''}<b>${esc(o.d.customer || 'من غير عميل')}</b> · ${o.d.cart.length} صنف <button class="btn btn-secondary btn-sm" data-ot="${i}">افتحها هنا</button> <button class="btn btn-ghost btn-sm" data-ox="${i}">امسحها</button></div>`).join('')}</div>`;
    box.onclick = async e => { const t = e.target.closest('[data-ot]'), x = e.target.closest('[data-ox]');
      if (t) { const o = os[+t.dataset.ot]; if (!localStorage[o.k]) return toast('المسودة دي اتفتحت في تاب تاني', 'warn'); localStorage[DK] = localStorage[o.k]; localStorage.removeItem(o.k); SCREENS.invoice(el); }
      if (x && await ask('مسح مسودة', 'تمسح الفاتورة دي اللي متحفظتش؟', { ok: 'امسح', danger: true })) { localStorage.removeItem(os[+x.dataset.ox].k); x.parentElement.remove(); } }; });
};

// ---------- سجل الفواتير ----------
SCREENS.history = async (el) => {
  el.innerHTML = `<div class="page-section"><div class="row" style="align-items:flex-end">
    <div class="form-group"><label>من</label><input type="date" id="d1" value="${addDays(today(), -1)}"></div>
    <div class="form-group"><label>إلى</label><input type="date" id="d2" value="${today()}"></div>
    <div class="form-group"><label>الحالة</label><select id="st"><option value="">الكل</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="form-group" style="flex:2"><label>العميل</label><input id="cs" list="cul2" placeholder="الكل"><datalist id="cul2">${customerOptions()}</datalist></div>
    <div class="form-group" style="flex:0"><button class="btn btn-primary" id="go">${ico('search')} بحث</button></div></div></div><div id="res"></div>`;
  const run = async () => {
    $('#res').innerHTML = '<div class="loading">جاري البحث...</div>';
    let qq = sb.from('invoices').select('*').gte('created_at', $('#d1').value + 'T00:00:00+02:00').lte('created_at', $('#d2').value + 'T23:59:59+02:00').order('id', { ascending: false }).limit(500);
    if ($('#st').value) qq = qq.eq('status', $('#st').value);
    const c = findCustomer($('#cs').value); if (c) qq = qq.eq('customer_id', c.id);
    const invs = await q(qq);
    await ensureCustomers(invs.map(i => i.customer_id));
    const lines = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
    const tot = id => linesTotal(lines.filter(l => l.invoice_id === id));
    $('#res').innerHTML = invs.length ? table('<th>#</th><th>رقم الفاتورة</th><th>العميل</th><th>أمين المخزن</th><th>السواق</th><th class="n">الصافي</th><th>الحالة</th><th>اتعملت</th><th>اعتمدها</th>',
      invs.map(i => `<tr class="click" data-id="${i.id}"><td class="faint">${i.id}</td><td class="num"><b>${i.invoice_no || '—'}</b></td><td>${esc(icname(i))}</td><td>${esc(uname(i.created_by))}</td><td>${esc(pname(i.driver_id))}</td>
      <td class="n">${money(tot(i.id) - i.discount)}</td><td>${stBadge(i.status)}</td><td class="num">${dt(i.created_at)}</td><td>${esc(i.approver_name || '')}</td></tr>`).join(''),
      { cls: 'cards', foot: `<div class="tbl-foot"><span>${invs.length} فاتورة</span><span>إجمالي المعتمد: <b class="num">${money(invs.filter(i => i.status === 'approved').reduce((a, i) => a + tot(i.id) - i.discount, 0))}</b></span></div>` })
      : `<div class="page-section">${empty('مفيش فواتير في الفترة دي', 'غيّر التاريخ أو الحالة')}</div>`;
    $$('#res tr[data-id]').forEach(tr => tr.querySelectorAll('td').forEach((td, k) => td.dataset.l = $$('#res th')[k]?.textContent || ''));
  };
  $('#go').onclick = run;
  $('#res').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) showInvoice(+tr.dataset.id, run); };
  run();
};

// اختيار العميل: عملاء + موردين (بيتربطوا كعميل) + موظفين وسواقين (على حساب السلف). في اعتماد الفواتير وتعديلها
const PARTY_PICK = { items: () => [...S.customers.filter(c => c.active && !c.person_id), ...(S.suppliers || []).filter(x => x.active && !S.customers.some(c => c.supplier_id === x.id)).map(x => ({ ...x, _s: true })),
      ...(S.people || []).filter(x => x.active && (x.kind !== 'partner' || isMgr())).map(x => ({ ...x, _p: true }))],
    text: c => c.name + ' ' + (c._p ? '' : (c.phone || '') + ' ' + (c.address || '')), label: c => c.name, sub: c => (c._s ? '<b>مورد</b> · البيع ينزل من حسابه' : c._p ? `<b>${esc(KIND_AR[c.kind] || 'موظف')}</b> · على حساب السلف بتاعه` : (c.supplier_id ? '<b>عميل ومورد</b> · ' : '')) + esc(c._p ? '' : [c.phone, c.address].filter(Boolean).join(' · ')), };
async function partyCustomer(c) {
  if (c._s) { try { return await asCustomer(byId(S.suppliers, c.id)); } catch (e) { toast('مقدرتش أربط المورد كعميل: ' + (e.message || ''), 'err'); return null; } }
  if (c._p) { try { return await personAsCustomer(byId(S.people, c.id)); } catch (e) { toast('مقدرتش أعمل حساب عميل للموظف: ' + (e.message || ''), 'err'); return null; } }
  return c;
}

// ---------- تعديل فاتورة بيع معتمدة (كل البيانات: عميل/مندوب/تاريخ/أصناف/أسعار/خصم/مدفوع/ملاحظات) بسبب ----------
async function editSaleInvoice(id, after) {
  const [x] = await fetchInvoices([id]); if (!x) return;
  const inv = x.inv;
  if (inv.status !== 'approved') return toast('التعديل ده للفواتير المعتمدة؛ المستنية بتتعدل من اعتماد الفواتير', 'warn');
  const L = x.lines.map(l => ({ product_id: l.product_id, qty: +l.qty, price: +l.price, ...(l.print_price == null ? {} : { print: +l.print_price }) })), oldT = linesTotal(L) - Number(inv.discount || 0);
  const [log, pays] = await Promise.all([q(sb.from('invoice_edits').select('*').eq('kind', 'sale').eq('doc_id', id).order('id', { ascending: false })),
    q(sb.from('customer_payments').select('id,amount,account_id,kind,party_xfer_id').eq('invoice_id', id).eq('status', 'posted').order('id'))]);
  // المدفوع اللي بيتعدل من هنا: الدفع العادي بس (الخصومات والتحويل بين طرفين بيفضلوا زي ما هم)
  const own = pays.filter(p => p.kind === 'payment' && !p.party_xfer_id), paid0 = own.reduce((a, p) => a + +p.amount, 0), other = x.paid - paid0, acc0 = own[own.length - 1]?.account_id || defAccount() || '';
  const H = { customer_id: inv.customer_id, price_mode: inv.price_mode || '' }; let SP = H.price_mode ? await spMap(H.price_mode).catch(() => null) : null;
  const cName = c => !c ? '' : c.person_id ? c.name : custLabel(c), bird = p => ['طيور', 'كتاكيت'].includes(p?.kind);
  const priceOf = p => H.price_mode && !bird(p) && SP?.get(p.id) ? SP.get(p.id).price : Number(p?.sale_price || 0);
  const chg = r => { const o = r.old_data || {}, n = r.new_data || {}, out = [];
    [['customer', 'العميل'], ['driver', 'المندوب'], ['biz_date', 'التاريخ'], ['notes', 'ملاحظات']].forEach(([k, t]) => { if (k in n && (o[k] || '') !== (n[k] || '')) out.push(`${t}: ${esc(o[k] || '—')} ← ${esc(n[k] || '—')}`); });
    if ('paid' in n && +o.paid !== +n.paid) out.push(`المدفوع: ${money(o.paid)} ← ${money(n.paid)}`);
    return out.map(t => `<div class="muted">${t}</div>`).join(''); };
  modal({ wide: true, title: `تعديل فاتورة ${inv.invoice_no ? 'رقم ' + inv.invoice_no : '#' + id} · ${esc(icname(inv))}`,
    body: `<div class="alert alert-info">عدّل أي حاجة في الفاتورة. المخزون ومديونية العميل بيتظبطوا لوحدهم بالفرق، والقديم بيفضل في السجل.</div>
      <div class="row"><div class="form-group" style="flex:2 1 220px"><label>العميل</label><input id="xec" autocomplete="off" value="${esc(cName(byId(S.customers, inv.customer_id)))}"></div>
        <div class="form-group" style="flex:1 1 150px"><label>المندوب</label><select id="xev">${peopleOptions('driver')}</select></div>
        <div class="form-group" style="flex:0 0 150px"><label>تاريخ الفاتورة</label><input type="date" id="xedt" value="${inv.biz_date}" max="${today()}"></div>
        <div class="form-group" style="flex:1 1 150px"><label>نوع السعر</label><select id="xem">${pmOptions(H.price_mode)}</select></div></div>
      <div class="form-group" style="margin-bottom:8px"><label>ضيف صنف (ولو موجود بيتضاف سطر تاني بسعر مختلف)</label><div class="search-box">${ico('search')}<input id="xep" placeholder="اكتب جزء من اسم الصنف واختار" style="padding-inline-start:40px"></div></div>
      <div id="xel"></div>
      <div class="row" style="margin-top:10px;align-items:flex-end"><div class="form-group" style="flex:0 0 120px"><label>الخصم</label><input id="xed" type="number" min="0" value="${+inv.discount || 0}"></div>
        <div class="form-group" style="flex:0 0 140px"><label>المدفوع</label><input id="xepd" type="number" min="0" inputmode="decimal" value="${paid0}"></div>
        <div class="form-group" style="flex:1 1 170px"><label>اتدفع في</label><select id="xepm" class="acc-sel">${accountOptions(acc0)}</select></div>
        <div class="form-group" style="flex:2 1 220px"><label>ملاحظات</label><input id="xen" value="${esc(inv.notes || '')}"></div></div>
      <div class="form-group"><label class="req">سبب التعديل</label><input id="xer" placeholder="مثلًا: السعر اتكتب غلط"></div>
      <div class="summary" id="xes"></div>
      ${log.length ? `<details style="margin-top:10px"><summary>سجل تعديلات الفاتورة دي (${log.length})</summary>${table('<th>إمتى</th><th>مين</th><th>السبب</th><th class="n">قبل</th><th class="n">بعد</th>', log.map(r => `<tr><td class="num">${dt(r.created_at)}</td><td>${esc(uname(r.created_by))}</td><td>${esc(r.reason)}${chg(r)}</td><td class="n">${money(r.old_total)}</td><td class="n">${money(r.new_total)}</td></tr>`).join(''), { max: false })}</details>` : ''}`,
    foot: `<button class="btn btn-primary" id="xesv">حفظ التعديل</button>` },
  (m, close) => {
    const vEl = $('#xev', m), dEl = $('#xedt', m), cEl = $('#xec', m);
    // مندوب موقوف مش في القايمة: يفضل ظاهر على الفاتورة القديمة
    if (inv.driver_id && ![...vEl.options].some(o => +o.value === inv.driver_id)) vEl.insertAdjacentHTML('beforeend', `<option value="${inv.driver_id}">${esc(pname(inv.driver_id))}</option>`);
    vEl.value = inv.driver_id || '';
    const draw = focus => { $('#xel', m).innerHTML = table('<th>الصنف</th><th>الكمية</th><th>السعر</th><th class="n">الإجمالي</th><th></th>', L.map((l, i) => `<tr><td>${esc(prod(l.product_id)?.name)}<br>${dupBtn(i)}</td>
        <td><input type="number" min="0" data-i="${i}" data-f="qty" value="${l.qty}" style="width:100px"></td><td><input type="number" min="0" data-i="${i}" data-f="price" value="${l.price}" style="width:110px">${H.price_mode === 'qebli' && !bird(prod(l.product_id)) ? `<label class="prnt">المطبوع للعميل<input type="number" min="0" data-i="${i}" data-f="print" value="${l.print ?? SP?.get(l.product_id)?.print ?? ''}"></label>` : ''}</td>
        <td class="n">${money(l.qty * l.price)}</td><td><button class="icon-btn" data-rm="${i}" title="شيل السطر">×</button></td></tr>`).join(''), { max: false }); sum(); if (focus != null) $(`[data-f="qty"][data-i="${focus}"]`, m)?.select(); };
    const paidNow = () => Number($('#xepd', m).value) || 0;
    const sum = () => { const nt = linesTotal(L) - (Number($('#xed', m).value) || 0), pd = paidNow() + other;
      $('#xes', m).innerHTML = `<div class="r"><span class="muted">قبل التعديل</span><b class="num">${money(oldT)}</b></div><div class="r net"><span>بعد التعديل</span><b>${money(nt)}</b></div><div class="r"><span class="muted">الفرق على العميل</span><b class="num ${nt < oldT ? 'text-success' : 'text-danger'}">${nt >= oldT ? '+' : ''}${money(nt - oldT)}</b></div>
        ${other ? `<div class="r"><span class="muted">خصم/تحويل مربوط بالفاتورة</span><span class="num">${money(other)}</span></div>` : ''}<div class="r"><span class="muted">المدفوع عليها</span><span class="num">${money(pd)}</span></div><div class="r"><span class="muted">الباقي من الفاتورة</span><b class="num">${money(nt - pd)}</b></div>`; };
    // نفس الصنف بيتحط تحت سطره القديم على طول
    const addLine = (p, price) => { let k = L.length; L.forEach((l, i) => { if (l.product_id === p.id) k = i + 1; }); L.splice(k, 0, { product_id: p.id, qty: 1, price }); draw(k); };
    m.addEventListener('input', e => { const t = e.target; if (t.dataset.f) { L[t.dataset.i][t.dataset.f] = Number(t.value) || 0; t.closest('tr').querySelector('.n').textContent = money(L[t.dataset.i].qty * L[t.dataset.i].price); sum(); } if (t.id === 'xed' || t.id === 'xepd') sum(); });
    m.addEventListener('click', e => { const r = e.target.closest('[data-rm]'), d = e.target.closest('[data-dup]'); if (r) { L.splice(+r.dataset.rm, 1); draw(); } if (d) { const k = +d.dataset.dup; L.splice(k + 1, 0, { ...L[k], qty: 1 }); draw(k + 1); } });
    gridNav($('#xel', m), {});
    picker($('#xep', m), { items: () => S.products.filter(p => p.active), text: p => p.name + ' ' + (p.company || ''), label: p => p.name, sub: prodSub,
      onPick: p => { $('#xep', m).value = ''; addLine(p, priceOf(p)); } });
    picker(cEl, { ...PARTY_PICK, onPick: async c => { c = await partyCustomer(c); if (!c) return; H.customer_id = c.id; cEl.value = cName(c); } });
    cEl.addEventListener('change', () => { const v = cEl.value.trim(), cur = byId(S.customers, H.customer_id); if (v === cName(cur)) return; const c = findCustomer(v); H.customer_id = c?.id || null; });
    $('#xem', m).onchange = async e => { const v = e.target.value; try { SP = v ? await spMap(v) : null; } catch (er) { e.target.value = H.price_mode; return toast('مقدرتش أحسب الأسعار الخاصة: ' + (er.message || ''), 'err'); }
      H.price_mode = v; L.forEach(l => { const p = prod(l.product_id); delete l.print; if (p && !bird(p)) { l.price = priceOf(p); if (v === 'qebli' && SP?.get(p.id)?.print) l.print = SP.get(p.id).print; } }); draw(); toast('الأسعار اتحسبت من جديد (غير الكتاكيت)', 'warn'); };
    $('#xesv', m).onclick = e => { const reason = $('#xer', m).value.trim(), drv = +vEl.value || null, day = dEl.value;
      if (!H.customer_id) { cEl.focus(); return toast('اختار العميل من القايمة', 'err'); }
      if (!L.length) return toast('الفاتورة مينفعش تبقى فاضية، لو عاوز تلغيها استخدم «إلغاء»', 'err');
      if (L.some(l => !(l.qty > 0) || l.price < 0)) return toast('راجع الكميات والأسعار', 'err');
      if (!day || day > today()) { dEl.focus(); return toast('راجع تاريخ الفاتورة', 'err'); }
      if (!drv && inv.driver_id && L.some(l => bird(prod(l.product_id)))) { vEl.focus(); return toast('الفاتورة فيها كتاكيت/طيور: اختار المندوب', 'err'); }
      if (paidNow() < 0) return toast('المدفوع مينفعش يبقى بالسالب', 'err');
      if (!reason) { $('#xer', m).focus(); return toast('اكتب سبب التعديل', 'err'); }
      const p = { reason, discount: Number($('#xed', m).value) || 0, lines: L, notes: $('#xen', m).value.trim(), price_mode: H.price_mode };
      // بيتبعت المتغير بس، عشان لو حد سجل دفع من جهاز تاني ميتلغيش
      if (H.customer_id !== inv.customer_id) p.customer_id = H.customer_id;
      if (drv !== (inv.driver_id || null)) p.driver_id = drv;
      if (day !== inv.biz_date) p.biz_date = day;
      const acc = +$('#xepm', m).value || null, accCh = paid0 > 0 && acc !== (+acc0 || null);
      if (Math.abs(paidNow() - paid0) > 0.009 || (accCh && paidNow() > 0)) { p.paid = paidNow(); p.old_paid = paid0; if (accCh || !paid0) p.pay_account = acc; }
      busy(e.currentTarget, async () => { const r = await q(sb.rpc('edit_sale_invoice3', { p_id: id, p }));
        toast(`اتعدلت الفاتورة: ${money(r.old_total)} ← ${money(r.new_total)}${r.paid_changed ? ` · المدفوع ${money(r.old_paid)} ← ${money(r.paid)}` : ''}`); close(); await loadRefs(); after?.(); }); };
    draw();
  });
}

// ---------- فاتورة شراء: عرض وتعديل ----------
// الأصناف اللي اتضافت/اتحذفت في تعديل فاتورة شراء (من السجل)
function purLinesDiff(o, n) {
  const names = (a, b) => (a || []).filter(l => !(b || []).some(x => x.id === l.id)).map(l => `${esc(prod(l.product_id)?.name || '#' + l.product_id)} (${fmt(l.qty)} × ${money(l.cost)})`).join('، ');
  const add = names(n, o), rem = names(o, n);
  return (add ? `<div class="muted">اتضاف: ${add}</div>` : '') + (rem ? `<div class="muted">اتحذف: ${rem}</div>` : '');
}
// إلغاء فاتورة شراء بسبب (مفيش مسح): المخزون ورصيد المورد والمدفوع معاها بيرجعوا زي ما كانوا
async function cancelPurchase(id, after) {
  const [[pu], ls, pays, prq] = await Promise.all([q(sb.from('purchases').select('*').eq('id', id)), q(sb.from('purchase_lines').select('product_id,qty,cost').eq('purchase_id', id)),
    q(sb.from('supplier_payments').select('amount,account_id').eq('purchase_id', id).eq('status', 'posted')), qSoft(sb.from('price_requests').select('product_id').eq('purchase_id', id).eq('status', 'approved'))]);
  if (!pu || pu.status !== 'posted') { toast('الفاتورة دي اتلغت قبل كده', 'warn'); after?.(); return false; }
  const net = ls.reduce((a, l) => a + l.qty * l.cost, 0) - Number(pu.discount || 0), paid = pays.reduce((a, p) => a + +p.amount, 0), sg = pu.is_return ? 1 : -1;
  const by = new Map(); ls.forEach(l => by.set(l.product_id, (by.get(l.product_id) || 0) + +l.qty));
  const neg = pu.no_stock ? [] : [...by].filter(([pid, n]) => (S.stock.get(pid)?.available ?? 0) + sg * n < 0).map(([pid]) => prod(pid)?.name).filter(Boolean);
  const why = await ask(pu.is_return ? 'إلغاء مرتجع المورد' : 'إلغاء فاتورة الشراء', `<b>${esc(byId(S.suppliers, pu.supplier_id)?.name || '')}</b> · ${esc(pu.supplier_invoice_no || '#' + id)} · ${pu.purchase_date} · <b class="num">${money(net)}</b> ج
    <br>${pu.no_stock ? 'المخزون مش هيتأثر (فاتورة قديمة من غير مخزون)' : pu.is_return ? 'الكميات هترجع للمخزون' : 'الكميات هتتشال من المخزون'}، ورصيد المورد هيرجع زي ما كان.
    ${paid ? `<br>المدفوع معاها <b class="num">${money(paid)}</b> هيتلغي ويرجع لـ ${esc([...new Set(pays.map(p => byId(S.accounts || [], p.account_id)?.name).filter(Boolean))].join('، ') || 'الخزنة')}.` : ''}
    ${neg.length ? `<br><b class="text-danger">⚠ المخزون هيبقى بالسالب في: ${neg.map(esc).join('، ')}</b>` : ''}
    ${prq?.length ? `<br><span class="text-danger">⚠ سعر الجملة اللي اعتمدته بسببها في ${prq.length} صنف مش هيرجع لوحده.</span>` : ''}<br>اكتب السبب:`, { ok: 'إلغاء الفاتورة', danger: true, input: 'سبب الإلغاء' });
  if (!why) return false;
  await q(sb.rpc('cancel_purchase', { p_id: id, p_reason: why }));
  toast('اتلغت الفاتورة'); await loadRefs(); indicators(); after?.(); return true;
}
async function showPurchase(id, after) {
  const [[pu], ls, pays, log] = await Promise.all([q(sb.from('purchases').select('*').eq('id', id)), q(sb.from('purchase_lines').select('*').eq('purchase_id', id).order('id')),
    q(sb.from('supplier_payments').select('amount,account_id,party_xfer_id').eq('purchase_id', id).eq('status', 'posted')), q(sb.from('invoice_edits').select('*').eq('kind', 'purchase').eq('doc_id', id).order('id', { ascending: false }))]);
  if (!pu) return;
  const L = ls.map(l => ({ id: l.id, product_id: l.product_id, qty: +l.qty, cost: +l.cost })), oldT = L.reduce((a, l) => a + l.qty * l.cost, 0) - Number(pu.discount || 0);
  const paid = pays.reduce((a, p) => a + +p.amount, 0), payAcc = pays.find(p => !p.party_xfer_id && p.account_id)?.account_id || defAccount(), canEd = canMoney() && pu.status === 'posted' && !pu.is_return;
  modal({ wide: true, title: `${pu.is_return ? 'مرتجع للمورد' : 'فاتورة شراء'} ${esc(pu.supplier_invoice_no || '#' + id)} · ${esc(byId(S.suppliers, pu.supplier_id)?.name || '')}`,
    body: `<div class="muted" style="margin-bottom:8px">${pu.purchase_date} · سجّلها ${esc(uname(pu.created_by))}${pu.received_name ? ' · استلمها ' + esc(pu.received_name) : ''}${pu.status !== 'posted' ? ' · <b class="text-danger">ملغية</b>' + (pu.cancel_reason ? ': ' + esc(pu.cancel_reason) : '') : ''}</div>
      ${canEd ? `<div class="form-group" style="margin-bottom:8px"><label>ضيف صنف للفاتورة</label><div class="search-box">${ico('search')}<input id="pep" placeholder="اكتب جزء من اسم الصنف واختار" style="padding-inline-start:40px"></div></div>` : ''}
      <div id="pel"></div>
      ${canEd ? `<div class="form-group" style="margin-top:10px"><label>ملحوظات</label><textarea id="pent" rows="2" placeholder="اختياري">${esc(pu.notes || '')}</textarea></div>` : pu.notes ? `<p style="margin-top:10px"><b>ملحوظات:</b> ${esc(pu.notes)}</p>` : ''}
      <div id="peatt"></div>
      ${canEd ? `<div class="row" style="margin-top:10px;align-items:flex-end"><div class="form-group" style="flex:0 0 160px"><label>التاريخ</label><input id="pedt" type="date" max="${today()}" value="${pu.purchase_date}"></div><div class="form-group" style="flex:1 1 200px"><label>المورد</label><select id="pesup" data-search>${(S.suppliers || []).filter(s => s.id === pu.supplier_id || !s.is_expense).map(s => `<option value="${s.id}"${s.id === pu.supplier_id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div><div class="form-group" style="flex:0 0 140px"><label>خصم المورد</label><input id="ped" type="number" min="0" value="${+pu.discount || 0}"></div>
        <div class="form-group" style="flex:0 0 140px"><label>المدفوع</label><input id="pepd" type="number" min="0" value="${paid}"></div>
        <div class="form-group" style="flex:1 1 170px"><label>اتدفع من</label><select id="pepm" class="acc-sel">${accountOptions(payAcc)}</select></div>
        <div class="form-group" style="flex:2"><label class="req">سبب التعديل</label><input id="per" placeholder="مثلًا: سعر الجملة اتكتب غلط"></div></div>` : ''}
      <div class="summary" id="pes"></div>
      ${log.length ? `<details style="margin-top:10px"><summary>سجل تعديلات الفاتورة دي (${log.length})</summary>${table('<th>إمتى</th><th>مين</th><th>السبب</th><th class="n">قبل</th><th class="n">بعد</th>', log.map(r => `<tr><td class="num">${dt(r.created_at)}</td><td>${esc(uname(r.created_by))}</td><td>${esc(r.reason)}${r.old_data?.lines && r.new_data?.lines ? purLinesDiff(r.old_data.lines, r.new_data.lines) : ''}${r.old_data?.purchase_date ? `<div class="muted">التاريخ: ${r.old_data.purchase_date} ← ${r.new_data?.purchase_date || ''}</div>` : ''}${r.old_data?.supplier_id && r.old_data.supplier_id !== r.new_data?.supplier_id ? `<div class="muted">المورد: ${esc(r.old_data.supplier || '')} ← ${esc(r.new_data.supplier || '')}</div>` : ''}${r.new_data && 'paid' in r.new_data && (+r.old_data?.paid || 0) !== (+r.new_data.paid || 0) ? `<div class="muted">المدفوع: ${money(r.old_data?.paid || 0)} ← ${money(r.new_data.paid || 0)}${r.new_data.pay_account ? ' (من ' + esc(accName(r.new_data.pay_account)) + ')' : ''}</div>` : ''}${r.new_data && 'notes' in r.new_data && (r.old_data?.notes || '') !== (r.new_data.notes || '') ? `<div class="muted">الملحوظات: ${esc(r.old_data?.notes || '—')} ← ${esc(r.new_data.notes || '—')}</div>` : ''}</td><td class="n">${money(r.old_total)}</td><td class="n">${money(r.new_total)}</td></tr>`).join(''), { max: false })}</details>` : ''}`,
    foot: canMoney() && pu.status === 'posted' && pu.is_return ? '<button class="btn btn-danger" id="pcan">إلغاء المرتجع</button>' : canEd ? `<button class="btn btn-danger" id="pcan">إلغاء الفاتورة</button><button class="btn btn-secondary" id="pret">مرتجع للمورد</button><button class="btn btn-primary" id="pesv">حفظ التعديل</button>` : '' },
  (m, close) => {
    const sum = () => { const nt = L.reduce((a, l) => a + l.qty * l.cost, 0) - (Number($('#ped', m)?.value ?? pu.discount) || 0);
      $('#pes', m).innerHTML = `<div class="r"><span class="muted">${canEd ? 'قبل التعديل' : 'الصافي'}</span><b class="num">${money(oldT)}</b></div>${canEd ? `<div class="r net"><span>بعد التعديل</span><b>${money(nt)}</b></div>` : ''}<div class="r"><span class="muted">اتدفع منها</span><span class="num">${money(canEd ? (Number($('#pepd', m).value) || 0) : paid)}</span></div>${canEd ? `<div class="r"><span class="muted">الباقي للمورد</span><span class="num">${money(nt - (Number($('#pepd', m).value) || 0))}</span></div>` : ''}`; };
    const draw = focus => { $('#pel', m).innerHTML = table(`<th>الصنف</th><th>الكمية</th><th>سعر الجملة</th><th class="n">الإجمالي</th>${canEd ? '<th></th>' : ''}`, L.map((l, i) => `<tr><td>${esc(prod(l.product_id)?.name)}${l.id ? '' : ' <small class="text-success">جديد</small>'}</td>
      <td>${canEd ? `<input type="number" min="0" data-i="${i}" data-f="qty" value="${l.qty}" style="width:100px">` : fmt(l.qty)}</td><td>${canEd ? `<input type="number" min="0" data-i="${i}" data-f="cost" value="${l.cost}" style="width:110px">` : money(l.cost)}</td><td class="n">${money(l.qty * l.cost)}</td>${canEd ? `<td><button type="button" class="btn btn-ghost btn-sm text-danger" data-rm="${i}" title="احذف الصنف من الفاتورة">× حذف</button></td>` : ''}</tr>`).join(''), { max: false }); sum(); if (focus != null) $(`[data-f="qty"][data-i="${focus}"]`, m)?.select(); };
    m.addEventListener('input', e => { const t = e.target; if (t.dataset.f) { L[t.dataset.i][t.dataset.f] = Number(t.value) || 0; t.closest('tr').querySelector('.n').textContent = money(L[t.dataset.i].qty * L[t.dataset.i].cost); } sum(); });
    if (canEd) {
      m.addEventListener('click', e => { const x = e.target.closest('[data-rm]'); if (!x) return;
        if (L.length === 1) return toast('الفاتورة مينفعش تبقى فاضية. ضيف الصنف الصح الأول، أو الغي الفاتورة كلها من «تراجع»', 'err');
        L.splice(+x.dataset.rm, 1); draw(); });
      picker($('#pep', m), { items: () => S.products.filter(p => p.active), text: p => p.name + ' ' + (p.company || ''), label: p => p.name, sub: p => `جملة ${money(p.wholesale_price)} ج${p.company ? ' · ' + esc(p.company) : ''}`,
        onPick: p => { $('#pep', m).value = ''; const k = L.findIndex(l => l.product_id === p.id); if (k >= 0) toast('الصنف ده موجود في الفاتورة، اتضاف في سطر تاني', 'warn');
          L.push({ product_id: p.id, qty: 1, cost: +p.wholesale_price || 0 }); draw(L.length - 1); } });
    }
    draw();
    gridNav($('#pel', m), {});
    const shots = async () => { const rs = await qSoft(sb.from('attachments').select('id,path').eq('ref_table', 'purchase').eq('ref_id', id).eq('hidden', false).order('id'));
      const us = rs.length ? (await sb.storage.from('receipts').createSignedUrls(rs.map(r => r.path), 3600)).data || [] : [], box = $('#peatt', m); if (!box) return;
      box.innerHTML = rs.length || canMoney() ? `<div class="att-prev att-saved">${us.map((u, i) => `<a class="att-th" href="${esc(u.signedUrl || '#')}" target="_blank" rel="noopener" title="دوس تكبّرها"><img src="${esc(u.signedUrl || '')}" alt="صورة ${i + 1}"></a>`).join('')}${canMoney() ? `<button class="btn btn-ghost btn-sm" data-att="purchase:${id}">📎 ${rs.length ? 'إضافة / إخفاء صور' : 'إضافة صورة'}</button>` : ''}</div>` : ''; };
    const reShots = () => m.isConnected ? shots() : document.removeEventListener('att-changed', reShots);
    document.addEventListener('att-changed', reShots); shots();
    if ($('#pcan', m)) $('#pcan', m).onclick = e => busy(e.currentTarget, async () => { if (await cancelPurchase(id, after)) close(); });
    if (canEd) $('#pret', m).onclick = () => { close(); purchaseReturn(pu, ls, after); };
    if (canEd) $('#pepm', m).onchange = sum;
    if (canEd) $('#pesv', m).onclick = e => { const np = Number($('#pepd', m).value) || 0, nacc = +$('#pepm', m).value || null, payCh = np !== paid || (np > 0 && nacc !== payAcc);
      const gone = ls.filter(x => !L.some(l => l.id === x.id)), linesSame = !gone.length && L.every(l => { const x = ls.find(y => y.id === l.id); return x && l.qty === +x.qty && l.cost === +x.cost; });
      const same = linesSame && (Number($('#ped', m).value) || 0) === (+pu.discount || 0) && (Number($('#pesup', m)?.value) || pu.supplier_id) === pu.supplier_id;
      const onlyPaid = payCh && same && $('#pent', m).value.trim() === (pu.notes || '');
      if (np < 0) return toast('المدفوع مينفعش يبقى بالسالب', 'err');
      if (np > 0 && !nacc) return toast('اختار الحساب اللي اتدفع منه', 'err');
      const onlyNotes = !payCh && ($('#pent', m).value.trim() !== (pu.notes || '')) && linesSame && (Number($('#ped', m).value) || 0) === (+pu.discount || 0) && (Number($('#pesup', m)?.value) || pu.supplier_id) === pu.supplier_id;
      const nd = $('#pedt', m).value, dCh = nd !== pu.purchase_date;
      if (!nd || nd > today()) { $('#pedt', m).focus(); return toast('راجع تاريخ الفاتورة', 'err'); }
      const onlyDate = dCh && !payCh && same && $('#pent', m).value.trim() === (pu.notes || '');
      const reason = $('#per', m).value.trim() || (onlyDate ? 'تعديل التاريخ' : onlyNotes ? 'تعديل الملحوظات' : onlyPaid ? 'تعديل المدفوع' : '');
      if (!reason) { $('#per', m).focus(); return toast('اكتب سبب التعديل', 'err'); }
      if (L.some(l => !(l.qty > 0))) return toast('الكمية لازم تبقى أكبر من صفر', 'err');
      if (L.some(l => !l.id && !(l.cost > 0)) && !confirm('في صنف جديد سعر جملته صفر. تكمل برضه؟')) return;
      // الصنف المحذوف ممكن يكون اتباع منه خلاص، فالمخزون هينزل بالسالب
      const neg = [...new Set(gone.map(x => x.product_id))].filter(pid => { const tot = a => a.reduce((t, l) => t + (l.product_id === pid ? +l.qty : 0), 0); return (S.stock.get(pid)?.available ?? 0) + tot(L) - tot(ls) < 0; });
      if (neg.length && !confirm(`المخزون هيبقى بالسالب بعد الحذف في: ${neg.map(pid => prod(pid)?.name).join('، ')}. تكمل برضه؟`)) return;
      busy(e.currentTarget, async () => { const sid = Number($('#pesup', m)?.value) || pu.supplier_id;
        if (sid !== pu.supplier_id && !confirm(`هتنقل الفاتورة من «${byId(S.suppliers, pu.supplier_id)?.name || ''}» لـ «${byId(S.suppliers, sid)?.name || ''}»، وقيمتها هتتشال من رصيد الأول وتتحط على التاني. تمام؟`)) return;
        if (payCh && sid !== pu.supplier_id && paid > 0) return toast('غيّر المدفوع لوحده الأول، وبعدين غيّر المورد', 'err');
        if (dCh) await q(sb.rpc('edit_purchase_date', { p_id: id, p_date: nd, p_reason: reason }));
        if (onlyDate) { toast(`تاريخ الفاتورة بقى ${nd}`); close(); after?.(); return; }
        const r = await q(sb.rpc('edit_purchase', { p_id: id, p: { reason, discount: Number($('#ped', m).value) || 0, supplier_id: sid, notes: $('#pent', m).value.trim(), lines: L, ...(gone.length ? { remove: gone.map(x => x.id) } : {}), ...(payCh ? { paid: np, pay_account: nacc } : {}) } }));
        toast(`اتعدلت فاتورة الشراء: ${money(r.old_total)} ← ${money(r.new_total)}${r.added ? ` · اتضاف ${r.added} صنف` : ''}${r.removed ? ` · اتحذف ${r.removed} صنف` : ''}${r.supplier_changed ? ' · المورد بقى ' + r.supplier : ''}${r.paid_changed ? ` · المدفوع ${money(r.old_paid)} ← ${money(r.paid)}` : ''}`); close(); await loadRefs(); after?.(); }); };
  });
}

async function showInvoice(id, after) {
  const [{ inv, lines, paid, prevBalance }] = await fetchInvoices([id]);
  // السابق / التالي زي البرنامج القديم
  const [pv, nx] = await Promise.all([sb.from('invoices').select('id').lt('id', id).order('id', { ascending: false }).limit(1), sb.from('invoices').select('id').gt('id', id).order('id').limit(1)]);
  const prevId = pv.data?.[0]?.id, nextId = nx.data?.[0]?.id;
  const canCancel = canMoney() && ['pending', 'approved'].includes(inv.status);
  const sub = linesTotal(lines);
  // الرصيد السابق زي كشف الحساب (للفاتورة المعتمدة اللي على عميل)
  const pb = prevBalance != null ? { prev: prevBalance } : null;
  const acct = invAcct(sub - inv.discount, paid, pb ? pb.prev : null);
  modal({
    wide: true, title: `فاتورة ${inv.invoice_no ? 'رقم ' + inv.invoice_no : '#' + inv.id} ${stBadge(inv.status)}`,
    body: `<div class="cust-card" style="margin:0 0 12px"><span>العميل: <b>${esc(icname(inv))}</b></span><span>السواق: ${esc(pname(inv.driver_id) || '—')}</span><span>أمين المخزن: ${esc(uname(inv.created_by) || '—')}</span></div>
      ${table('<th>م</th><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th>', lines.map((l, i) => `<tr><td class="idx">${i + 1}</td><td>${esc(prod(l.product_id)?.name)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.qty * l.price)}</td></tr>`).join(''), { max: false })}
      <div class="summary"><div class="r"><span class="muted">الإجمالي</span><span class="num">${money(sub)}</span></div><div class="r"><span class="muted">الخصم</span><span class="num">${money(inv.discount)}</span></div><div class="r net"><span>الصافي</span><b>${money(sub - inv.discount)}</b></div>${acct.map(([k, v, c]) => c === 'bal' ? `<div class="r net"><span>${k}</span><b>${money(v)}</b></div>` : `<div class="r"><span class="muted">${k}</span><span class="num">${money(v)}</span></div>`).join('')}</div>
      ${inv.notes ? `<p><b>ملاحظات:</b> ${esc(inv.notes)}</p>` : ''}
      ${inv.cancel_reason ? `<div class="alert alert-danger">سبب الإلغاء: ${esc(inv.cancel_reason)}</div>` : ''}
      ${inv.merged_into ? `<div class="alert alert-info">الفاتورة دي اتسحبت في فاتورة #${inv.merged_into}</div>` : ''}
      <p class="muted" style="font-size:13px">اتعملت ${dt(inv.created_at)}${inv.approved_at ? ' · اعتمدها ' + esc(inv.approver_name) + ' ' + dt(inv.approved_at) : ''}</p>`,
    foot: `<button class="btn btn-outline" id="nv-p" ${prevId ? '' : 'disabled'}>→ السابق</button><button class="btn btn-outline" id="nv-n" ${nextId ? '' : 'disabled'}>التالي ←</button><span style="flex:1"></span><button class="btn btn-info" id="pr">${ico('print')} طباعة</button>${canMoney() && inv.status === 'approved' ? `<button class="btn btn-warning" id="ied">تعديل الفاتورة</button>` : ''}${canCancel ? `<button class="btn btn-danger" id="cx">إلغاء الفاتورة</button>` : ''}`,
  }, (m, close) => {
    $('#pr', m).onclick = () => printInvoices([{ inv, lines, paid, prevBalance: pb ? pb.prev : null }]);
    $('#ied', m) && ($('#ied', m).onclick = () => { close(); editSaleInvoice(inv.id, () => { after?.(); showInvoice(inv.id, after); }); });
    $('#nv-p', m).onclick = () => { close(); showInvoice(prevId, after); };
    $('#nv-n', m).onclick = () => { close(); showInvoice(nextId, after); };
    if (canCancel) $('#cx', m).onclick = async () => {
      const r = await ask('إلغاء الفاتورة', 'الفاتورة هتتلغي ولو كانت معتمدة المخزون والمديونية هيرجعوا. اكتب السبب:', { ok: 'إلغاء الفاتورة', danger: true, input: 'سبب الإلغاء' });
      if (!r) return;
      await q(sb.rpc('cancel_invoice', { p_id: inv.id, p_reason: r }));
      toast('اتلغت الفاتورة'); close(); await loadRefs(); after?.(); indicators();
    };
  });
}

// ---------- المخزون ----------
SCREENS.stock = async (el, arg) => {
  await loadRefs();
  let mode = ['low', 'stale'].includes(arg) ? arg : 'all', days = 30, term = '', kind = 'الكل', sortK = 'name', dir = 1;
  const showCost = !['warehouse', 'gm'].includes(S.me.role), canMin = ['warehouse', 'accountant', 'manager'].includes(S.me.role), canAdj = S.me.role === 'manager';
  // زراير التصنيف: الطيور لوحدها، وكل اللي مش طيور لوحده، وبعدهم كل تصنيف بمفرده
  const NOBIRD = 'الدواء والمستلزمات', ks = [...new Set(S.products.filter(p => !whHide(p)).map(p => p.kind))], hasBird = ks.includes('طيور');
  const kinds = ['الكل', ...(hasBird ? ['طيور', NOBIRD] : []), ...ks.filter(k => k !== 'طيور')];
  const inKind = s => kind === 'الكل' || (kind === NOBIRD ? !isBird(s.p || s) : s.kind === kind);
  el.innerHTML = `<div class="stats" id="sst"></div>${showCost ? '<div class="stats" id="ssv"></div>' : ''}<div class="page-section"><div class="row" style="align-items:center">
    <div class="search-box" style="flex:2">${ico('search')}<input id="ss" placeholder="بحث بالصنف" style="padding-inline-start:40px"></div>
    <span class="muted" style="flex:0 0 auto">الراكد: أكتر من <input id="dd" type="number" value="30" style="width:64px;height:34px"> يوم</span></div>
    <div class="chips" id="sk"><span class="muted" style="align-self:center">التصنيف:</span>${kinds.map(k => `<button class="chip" data-k="${esc(k)}">${k === 'الكل' ? 'كل المخزون' : k === 'طيور' ? 'الطيور' : esc(k)}</button>`).join('')}</div>
    <div class="chips"><span class="muted" style="align-self:center">الحالة:</span>${[['all', 'كل الأصناف'], ['low', 'نواقص (تحت حد الطلب)'], ['out', 'نفد'], ['stale', 'رواكد']].map(([k, t]) => `<button class="chip" data-m="${k}">${t}</button>`).join('')}</div><div id="sr"></div></div>`;
  const draw = () => {
    $$('.chip', el).forEach(c => c.classList.toggle('on', c.dataset.k ? c.dataset.k === kind : c.dataset.m === mode));
    const all = [...S.stock.values()].map(s => ({ ...s, st: stockState(s, days), p: prod(s.product_id) })).filter(s => !whHide(s.p || s));
    const shown = all.filter(inKind), cnt = k => shown.filter(s => s.st[0] === k).length;
    // قيمة المخزون بسعر الجملة: الطيور لوحدها، وباقي الأصناف (دواء/مستلزمات/أخرى) لوحدها
    const valOf = rs => rs.reduce((t, s) => t + Math.max(s.on_hand, 0) * (s.p?.wholesale_price || 0), 0);
    const val = valOf(all), birdVal = valOf(all.filter(s => isBird(s.p || s))), otherVal = valOf(all.filter(s => (s.p || s).kind === 'أخرى'));
    $('#sst').innerHTML = `<div class="stat-card"><span class="lb">عدد الأصناف</span><span class="v">${shown.length}</span></div>
      <div class="stat-card click s-warn" data-m="low"><span class="lb">تحت حد الطلب</span><span class="v text-warning">${cnt('low')}</span></div>
      <div class="stat-card click s-danger" data-m="out"><span class="lb">نفد</span><span class="v text-danger">${cnt('out')}</span></div>
      <div class="stat-card click" data-m="stale"><span class="lb">رواكد</span><span class="v">${cnt('stale')}</span></div>`;
    if (showCost) $('#ssv').innerHTML = [['قيمة الطيور', birdVal, '', 'طيور'], ['قيمة الدواء والمستلزمات', val - birdVal, otherVal ? `منها أصناف «أخرى»: ${money(otherVal)}` : '', NOBIRD], ['إجمالي قيمة المخزون', val, '', 'الكل']]
      .map(([t, v, d, k]) => `<div class="stat-card accent click" data-k="${k}"><span class="lb">${t} <small>(بسعر الجملة)</small></span><span class="v">${money(v)}</span>${d ? `<span class="d">${d}</span>` : ''}</div>`).join('');
    let rows = shown.filter(s => s.name.includes(term));
    if (mode !== 'all') rows = rows.filter(s => s.st[0] === mode);
    rows.sort((a, b) => (sortK === 'name' ? a.name.localeCompare(b.name, 'ar') : (a[sortK] ?? 0) - (b[sortK] ?? 0)) * dir);
    const th = (k, t, n) => `<th class="sortable ${n ? 'n' : ''}" data-s="${k}">${t}${sortK === k ? (dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    $('#sr').innerHTML = rows.length ? table(`${th('name', 'الصنف')}<th>التصنيف</th>${th('on_hand', 'الرصيد', 1)}${th('reserved', 'محجوز', 1)}${th('available', 'المتاح', 1)}${th('min_qty', 'حد الطلب', 1)}${showCost ? '<th class="n">سعر الجملة</th>' : ''}<th class="n">سعر البيع</th><th>آخر صرف</th><th>الحالة</th>`,
      rows.map(s => `<tr><td><b>${esc(s.name)}</b><br><small class="muted">${esc(s.company || '')}</small></td><td>${esc(s.kind)}</td><td class="n">${fmt(s.on_hand)}${canAdj ? ` <button class="btn btn-secondary btn-sm" data-adj="${s.product_id}" title="تعديل رصيد الصنف">تعديل</button>` : ''}</td><td class="n">${fmt(s.reserved)}</td><td class="n"><b>${fmt(s.available)}</b></td><td class="n">${canMin ? `<input type="number" min="0" class="mq" data-p="${s.product_id}" value="${Number(s.min_qty) || 0}" title="حد النواقص: لما المتاح يوصل له يظهر في النواقص" style="width:80px;height:32px;text-align:center">` : fmt(s.min_qty)}</td>
      ${showCost ? `<td class="n">${money(s.p?.wholesale_price)}</td>` : ''}<td class="n">${money(s.sale_price)}</td><td class="num">${s.last_out || '—'}</td><td>${badge(s.st[0], s.st[1])}</td></tr>`).join(''),
      { cls: 'cards', foot: `<div class="tbl-foot"><span>${rows.length} صنف</span>${showCost ? `<span>قيمتهم بسعر الجملة: <b class="num">${money(valOf(rows))}</b></span>` : ''}</div>` }) : empty('مفيش أصناف هنا');
    $$('#sr tbody tr').forEach(tr => tr.querySelectorAll('td').forEach((td, k) => td.dataset.l = $$('#sr th')[k]?.textContent || ''));
  };
  // 071: تعديل رصيد صنف واحد (المدير بس). الفرق بيتسجل حركة «تسوية» وبيظهر في «حركة صنف»
  const adjust = async pid => {
    const [st] = await q(sb.from('v_stock').select('*').eq('warehouse_id', 1).eq('product_id', pid)); if (!st) return toast('الصنف مش موجود', 'err');
    S.stock.set(pid, st); draw();
    const cur = Number(st.on_hand), res = Number(st.reserved);
    modal({ title: 'تعديل رصيد: ' + esc(st.name),
      body: `<p style="margin-top:0">الرصيد دلوقتي: <b class="num">${fmt(cur)}</b>${res ? ` · منه محجوز <b class="num">${fmt(res)}</b>` : ''}</p>
        ${res ? `<p class="muted">المحجوز فواتير لسه متعتمدتش. لو بضاعتها خرجت من المخزن، زوّد الـ${fmt(res)} على اللي عدّيته، لأنها هتتخصم وقت الاعتماد.</p>` : ''}
        <label>الرصيد الصحيح<input id="aq" inputmode="decimal" autocomplete="off"></label>
        <label style="display:block;margin-top:10px">السبب<input id="ar" placeholder="مثلًا: جرد فعلي، تالف، غلطة إدخال"></label>
        <p id="ad" class="muted" style="min-height:1.6em;margin-bottom:0"></p>`,
      foot: `<button class="btn btn-primary" id="aok">حفظ الرصيد</button><button class="btn btn-secondary" data-x>رجوع</button>` }, (m, close) => {
      const val = () => $('#aq', m).value.trim() === '' ? NaN : numAr($('#aq', m).value);
      $('#aq', m).focus();
      $('#aq', m).oninput = () => { const v = val(), d = v - cur; $('#ad', m).innerHTML = !(v >= 0) ? '' : Math.abs(d) < 1e-9 ? 'مفيش فرق' : `هيتسجل ${d > 0 ? 'زيادة' : 'نقص'} <b class="num">${fmt(Math.abs(d))}</b>${res ? ` · المتاح هيبقى <b class="num">${fmt(v - res)}</b>` : ''}`; };
      $('#aok', m).onclick = e => busy(e.currentTarget, async () => {
        const v = val(), why = $('#ar', m).value.trim();
        if (!(v >= 0)) { $('#aq', m).focus(); return toast('اكتب الرصيد الصحيح', 'err'); }
        if (!why) { $('#ar', m).focus(); return toast('اكتب السبب', 'err'); }
        await q(sb.rpc('adjust_stock', { p_product: pid, p_qty: v, p_seen: cur, p_reason: why }));
        close(); S.stock.set(pid, { ...st, on_hand: v, available: v - res }); draw(); toast(`رصيد ${st.name} بقى ${fmt(v)}`);
      });
    });
  };
  el.onclick = e => {
    const a = e.target.closest('[data-adj]'); if (a) return busy(a, () => adjust(+a.dataset.adj));
    const k = e.target.closest('[data-k]')?.dataset.k; if (k) { kind = k; draw(); }
    const m = e.target.closest('[data-m]')?.dataset.m; if (m) { mode = m; draw(); }
    const s = e.target.closest('[data-s]')?.dataset.s; if (s) { dir = sortK === s ? -dir : 1; sortK = s; draw(); }
  };
  el.addEventListener('change', async e => {
    const i = e.target.closest('.mq'); if (!i) return;
    const v = Number(i.value); if (!(v >= 0)) return toast('اكتب رقم صحيح', 'err');
    await q(sb.rpc('set_min_qty', { p_id: +i.dataset.p, p_qty: v }));
    const st = S.stock.get(+i.dataset.p); if (st) st.min_qty = v; const p = prod(+i.dataset.p); if (p) p.min_qty = v;
    toast('اتحفظ حد النواقص'); draw();
  });
  $('#ss').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#dd').oninput = e => { days = Number(e.target.value) || 30; draw(); };
  draw();
};

// ---------- فواتير اليوم ----------
SCREENS.today = (el) => dayInvoices(el, 'warehouse');

// ---------- استلام المشتريات ----------
const WH_KINDS = ['دواء', 'مستلزمات'];
// «راجعلك»: أمين المخزن يشوف الفواتير اللي هو عملها بس؛ المدير يشوف كل فواتير المخزن
const backQ = qq => S.me.role === 'warehouse' ? qq.eq('created_by', S.me.id) : qq.eq('source', 'warehouse');
SCREENS.receive = async (el) => {
  const ps0 = await q(sb.from('purchases').select('*').is('received_at', null).eq('status', 'posted').order('id'));
  const lines = ps0.length ? await q(sb.from('purchase_lines').select('*').in('purchase_id', ps0.map(p => p.id))) : [];
  // لأمين المخزن: فواتير الشراء اللي فيها أصناف مخزن بس (دواء/مستلزمات)، مش الطيور ولا الجاز
  const ps = ps0.filter(p => lines.some(l => l.purchase_id === p.id && WH_KINDS.includes(prod(l.product_id)?.kind)));
  el.innerHTML = ps.length ? ps.map(p => `<div class="page-section"><div class="section-title">فاتورة شراء #${p.id} <small>· ${esc(byId(S.suppliers, p.supplier_id)?.name || '')} · ${p.purchase_date} · دخّلها ${esc(uname(p.created_by))}</small></div>
    ${table('<th>م</th><th>الصنف</th><th class="n">الكمية</th><th>الصلاحية</th><th>التشغيلة</th>', lines.filter(l => l.purchase_id === p.id).map((l, i) => `<tr><td class="idx">${i + 1}</td><td>${esc(prod(l.product_id)?.name)}</td><td class="n">${fmt(l.qty)}</td><td class="num">${l.expiry ? l.expiry.slice(0, 7) : '—'}</td><td>${esc(l.batch || '')}</td></tr>`).join(''), { max: false })}
    <button class="btn btn-success btn-block" style="margin-top:12px" data-id="${p.id}">${ico('check')} أقر أنا ${esc(S.me.full_name)} إني استلمت الأصناف دي</button></div>`).join('')
    : `<div class="page-section">${empty('مفيش مشتريات مستنية استلام', 'أول ما المحاسب يدخّل فاتورة شراء هتظهر هنا', 'truck')}</div>`;
  el.onclick = async e => { const b = e.target.closest('[data-id]'); if (!b) return; await busy(b, async () => { await q(sb.rpc('receive_purchase', { p_id: +b.dataset.id })); toast('اتسجل الاستلام'); SCREENS.receive(el); }); };
};

// ---------- راجعلك ----------
SCREENS.back = async (el) => {
  const invs = await q(backQ(sb.from('invoices').select('*').eq('status', 'cancelled').is('delivered_ack_at', null)).order('id'));
  const bl = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,product_id,qty').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  const items = id => bl.filter(l => l.invoice_id === id).map(l => `${esc(prod(l.product_id)?.name || '')} <b class="num">${fmt(l.qty)}</b>`).join('، ');
  const logs = invs.length ? await q(sb.from('audit_log').select('row_id,at,user_name,new_data').eq('table_name', 'invoices').in('row_id', invs.map(i => String(i.id))).order('id', { ascending: false })).catch(() => []) : [];
  const who = id => logs.find(l => l.row_id === String(id) && l.new_data?.status === 'cancelled');
  el.innerHTML = `<div class="page-section"><div class="section-title">فواتير اتلغت ومستنية تأكيدك <small>(${invs.length})</small></div>
    ${invs.length ? table('<th>#</th><th>العميل</th><th>السبب</th><th>اتلغت</th><th></th>', invs.map(i => `<tr><td class="faint">${i.id}</td><td>${esc(icname(i))}</td><td>${esc(i.cancel_reason)}<br><small class="muted">${items(i.id)}</small></td><td class="num">${who(i.id) ? esc(who(i.id).user_name || '') + ' · ' + dt(who(i.id).at) : '—'}</td><td><button class="btn btn-success btn-sm" data-id="${i.id}">${ico('check')} استلمت</button></td></tr>`).join(''))
      : empty('مفيش حاجة راجعة', 'كل حاجة تمام', 'check')}</div>`;
  el.onclick = async e => { const b = e.target.closest('[data-id]'); if (!b) return; await q(sb.rpc('ack_invoice', { p_id: +b.dataset.id })); SCREENS.back(el); indicators(); };
};

// ---------- المراجع (يوسف): كل فواتير المخزن + طلب رجوع اللي متباعش آخر اليوم ----------
const revState = i => i.status === 'approved' ? badge('approved', 'اعتمدت' + (i.approver_name ? ' · ' + i.approver_name : ''))
  : i.status === 'merged' ? badge('approved', 'اتسحبت لفاتورة')
  : i.status === 'cancelled' ? badge('cancelled', i.returned_at ? 'رجعت المخزن' : 'اتلغت')
  : i.return_requested_at ? badge('low', 'مطلوب رجوعها') : badge('pending', 'لسه');
SCREENS.review = async (el) => {
  const d = sessionStorage.rvDate || today();
  const invs = await q(sb.from('invoices').select('*').eq('source', 'warehouse').gte('created_at', d + 'T00:00:00+02:00').lt('created_at', addDays(d, 1) + 'T00:00:00+02:00').order('id'));
  await ensureCustomers(invs.map(i => i.customer_id));
  const lines = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  const tot = i => linesTotal(lines.filter(l => l.invoice_id === i.id)) - Number(i.discount || 0);
  const c = f => invs.filter(f).length;
  el.innerHTML = `<div class="page-header"><h2>مراجعة فواتير المخزن</h2><input type="date" id="rd" value="${d}" style="width:170px"></div>
    <div class="stats"><div class="stat-card accent"><span class="lb">فواتير اليوم</span><span class="v">${invs.length}</span></div>
      <div class="stat-card s-ok"><span class="lb">اعتمدت</span><span class="v text-success">${c(i => ['approved', 'merged'].includes(i.status))}</span></div>
      <div class="stat-card s-warn"><span class="lb">لسه</span><span class="v text-warning">${c(i => i.status === 'pending' && !i.return_requested_at)}</span></div>
      <div class="stat-card"><span class="lb">مطلوب رجوعها / رجعت</span><span class="v">${c(i => i.status === 'pending' && i.return_requested_at)} / ${c(i => i.returned_at)}</span></div></div>
    <div class="page-section">${invs.length ? `<div class="btn-row" style="margin-bottom:10px;flex-wrap:wrap">
      <button class="btn btn-ghost btn-sm" id="rp">تحديد اللي لسه متعتمدتش</button><span class="muted" id="rc">0 محدد</span><span class="sp"></span>
      <button class="btn btn-secondary btn-sm" id="rpr">${ico('print')} طباعة المراجعة</button>
      <button class="btn btn-danger btn-sm" id="rr">${ico('undo')} رجّع المحدد للمخزن</button></div>
      ${table('<th style="width:36px"></th><th>#</th><th>العميل</th><th>المندوب</th><th>أمين المخزن</th><th class="n">الإجمالي</th><th>الحالة</th>', invs.map(i => `<tr><td>${i.status === 'pending' && !i.return_requested_at ? `<input type="checkbox" class="rck" value="${i.id}">` : ''}</td>
        <td class="faint">${i.invoice_no || i.id}</td><td><b>${esc(icname(i))}</b></td><td>${esc(pname(i.driver_id) || '—')}</td><td>${esc(uname(i.created_by))}</td><td class="n">${money(tot(i))}</td><td>${revState(i)}</td></tr>`).join(''))}
      <p class="muted" style="font-size:12.5px">«رجّع للمخزن» بيبعت طلب للمحاسب (عمر / إبراهيم) يأكده. بعد التأكيد الفاتورة بتتقفل مرتجع والمخزون مش بيتأثر لأنها متباعتش، وبتظهر عند أمين المخزن في «راجعلك».</p>`
      : empty('مفيش فواتير مخزن اليوم ده', '', 'file')}</div>`;
  $('#rd').onchange = e => { sessionStorage.rvDate = e.target.value; route(); };
  if (!invs.length) return;
  const picked = () => $$('.rck:checked', el).map(x => +x.value);
  el.addEventListener('change', e => { if (e.target.classList.contains('rck')) $('#rc').textContent = picked().length + ' محدد'; });
  $('#rp').onclick = () => { $$('.rck', el).forEach(x => x.checked = true); $('#rc').textContent = picked().length + ' محدد'; };
  $('#rpr').onclick = () => printReport('مراجعة فواتير المخزن — يوم ' + d, `${invs.length} فاتورة`, `<table class="sumt"><thead><tr><th>م</th><th>الاسم</th><th>المندوب</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>
    ${invs.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(icname(i))}</td><td>${esc(pname(i.driver_id) || '')}</td><td>${money(tot(i))}</td><td>${revState(i).replace(/<[^>]+>/g, '')}</td></tr>`).join('')}</tbody></table>`);
  $('#rr').onclick = async () => { const ids = picked(); if (!ids.length) return toast('حدد الفواتير الأول', 'warn');
    if (!(await ask('ترجعها للمخزن؟', `${ids.length} فاتورة هتتبعت للمحاسب يأكد رجوعها للمخزن. تكمل؟`, { ok: 'أيوه، رجّعها' }))) return;
    const n = await q(sb.rpc('request_return', { p_ids: ids })); toast(`اتبعت طلب رجوع ${n} فاتورة للمحاسب`); route(); };
};

// ---------- واتساب آخر اليوم: رسالة جاهزة لكل عميل بفاتورته ورصيده (wa.me ببلاش) ----------
// PDF الفاتورة (نفس شكل الطباعة) ← Supabase Storage بلينك عشوائي طويل مستحيل يتخمن
// بنرسم الفاتورة بمحرك المتصفح نفسه (SVG foreignObject) عشان العربي يطلع مظبوط، وبعدين jsPDF يجمّع الصفحات
let _jspdf = null, _css = null, _logo = null;
const loadJsPDF = () => _jspdf ||= new Promise((ok, no) => { const x = document.createElement('script'); x.src = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js'; x.onload = () => ok(window.jspdf.jsPDF); x.onerror = () => { _jspdf = null; no(new Error('مقدرتش أحمّل أداة الـ PDF، اتأكد من النت')); }; document.head.append(x); });
const toDataURL = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
// نفس خط الرسم في pageImage، ومن غير تكبير الموبايل التلقائي للخط، عشان القياس يطلع زي الرسم بالظبط
const PDF_FONT = "'Segoe UI',Tahoma,Arial,sans-serif", PDF_W = 794, PDF_H = 1123;
// الفاتورة الأطول من ورقة A4 بتتقسم على صفحات: الأصناف بتكمل في اللي بعدها، والإجمالي والرصيد في آخر صفحة
function pdfPages(html) {
  const host = document.createElement('div'); host.className = 'pdfwrap'; host.style.fontFamily = PDF_FONT;
  host.innerHTML = `<div class="pdfbox">${html}</div>`; document.body.append(host);
  try {
    const inv = host.querySelector('.inv2'), H = PDF_H - 10; // 10 = هامش أمان لفرق التقريب
    if (inv.offsetHeight <= PDF_H) return [html];
    const box = e => e.getBoundingClientRect(), top0 = box(inv).top, tb = inv.querySelector('tbody'), rows = [...tb.rows].map(x => box(x).height);
    const first = box(tb).top - top0, tail = box(inv).bottom - box(tb).bottom, padB = parseFloat(getComputedStyle(inv).paddingBottom);
    const vals = [...inv.querySelectorAll('.i2-info b')].map(b => b.textContent);
    const cont = document.createElement('div'); cont.className = 'i2-cont'; cont.innerHTML = `<b>تابع فاتورة رقم ${esc(vals[1])}</b><span>${esc(vals[0])}</span><span class="pg"></span>`;
    const more = document.createElement('div'); more.className = 'i2-more'; more.textContent = 'باقي الأصناف والإجمالي في الصفحة اللي بعدها';
    // بداية الجدول في صفحات التكملة، وارتفاع سطر «الباقي»
    const probe = inv.cloneNode(true); probe.querySelector('.i2-info').remove(); probe.querySelector('.i2-h').replaceWith(cont.cloneNode(true)); probe.append(more.cloneNode(true)); host.firstElementChild.append(probe);
    const next = box(probe.querySelector('tbody')).top - box(probe).top, moreH = box(probe.querySelector('.i2-more')).height + 10;
    const pages = [[]]; let used = first;
    rows.forEach((h, i) => { if (pages.at(-1).length && used + h + moreH + padB > H) { pages.push([]); used = next; } pages.at(-1).push(i); used += h; });
    // الإجمالي مش مكفي في آخر صفحة: ينزل لصفحة جديدة ومعاه آخر أصناف
    if (used + tail > H) { const l = pages.at(-1); if (l.length > 1) pages.push(l.splice(-Math.min(3, l.length - 1))); else pages.push([]); }
    return pages.map((ix, k) => {
      const c = inv.cloneNode(true), t = c.querySelector('tbody'), last = k === pages.length - 1, pg = `صفحة ${k + 1} من ${pages.length}`;
      [...t.rows].forEach((x, i) => { if (!ix.includes(i)) x.remove(); });
      if (!ix.length) c.querySelector('table').remove();
      if (k) { c.querySelector('.i2-info').remove(); const h = cont.cloneNode(true); h.querySelector('.pg').textContent = pg; c.querySelector('.i2-h').replaceWith(h); }
      if (!last) { c.querySelectorAll(':scope>.i2-bottom,:scope>.i2-sp,:scope>.i2-f').forEach(x => x.remove()); const m = more.cloneNode(true); m.textContent += ' · ' + pg; c.append(m); }
      return c.outerHTML;
    });
  } finally { host.remove(); }
}
// متصفح غمّق الصفحة غصب عننا: نرجّع الأبيض أبيض والكلام غامق (بنفس اللون)، ونرسم اللوجو من جديد بألوانه
async function undark(cx, cv, logo) {
  const im = cx.getImageData(0, 0, cv.width, cv.height), d = im.data, bg = d[16 * cv.width + 16], k = 255 / (255 - bg);
  for (let i = 0; i < d.length; i += 4) { const a = (d[i] - bg) * k, b = (d[i + 1] - bg) * k, c = (d[i + 2] - bg) * k, t = 255 - Math.max(a, b, c) - Math.min(a, b, c); d[i] = a + t; d[i + 1] = b + t; d[i + 2] = c + t; }
  cx.putImageData(im, 0, 0);
  if (!logo) return;
  const g = new Image(); g.src = _logo; await g.decode(); const [x, y, w, h] = logo;
  cx.fillStyle = '#fff'; cx.fillRect(x, y, w, h); cx.save(); cx.beginPath(); cx.arc(x + w / 2, y + h / 2, w / 2, 0, 7); cx.clip(); cx.drawImage(g, x, y, w, h); cx.restore();
}
async function pageImage(html, W, H) {
  _css ||= (await (await fetch('css/app.css?v=' + Date.now())).text()).replace(/@import[^;]+;/g, '');
  _logo ||= await toDataURL(await (await fetch('img/logo.jpg')).blob());
  const host = document.createElement('div'); host.className = 'pdfwrap';
  host.innerHTML = `<div class="pdfbox">${html.replace(/src="img\/logo\.jpg"/g, `src="${_logo}"`)}</div>`; document.body.append(host);
  const node = host.firstElementChild;
  const xhtml = new XMLSerializer().serializeToString(node);
  const lg = node.querySelector('.i2-co img'), nb = node.getBoundingClientRect(), lb = lg?.getBoundingClientRect();
  host.remove();
  // only light: الموبايل اللي على الوضع الداكن كان بيطلّع الفاتورة سودا
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="color-scheme:only light"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" dir="rtl" style="color-scheme:only light;background:#fff;width:${W}px;height:${H}px;font-family:${PDF_FONT}"><style>${_css.replace(/</g, '&lt;')}</style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const k = 2, cv = document.createElement('canvas'); cv.width = W * k; cv.height = H * k;
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.scale(k, k); cx.drawImage(img, 0, 0);
  if (cx.getImageData(4, 4, 1, 1).data[0] < 128) await undark(cx, cv, lb && [lb.left - nb.left, lb.top - nb.top, lb.width, lb.height]);
  return cv.toDataURL('image/jpeg', 0.85);
}
async function invoicePdfBlob(list) {
  const jsPDF = await loadJsPDF();
  const pages = printInvoices(list, { onlyHtml: true }).flatMap(pdfPages);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  for (let k = 0; k < pages.length; k++) { if (k) pdf.addPage(); pdf.addImage(await pageImage(pages[k], PDF_W, PDF_H), 'JPEG', 0, 0, 210, 297); }
  return pdf.output('blob');
}
// الموبايل يقدر يشارك ملفات؟ (أندرويد/آيفون: أيوه — الكمبيوتر غالبًا لأ)
const canShareFiles = () => { try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }); } catch { return false; } };
async function invoicePdfLink(list, fname = 'invoice.pdf') {
  const blob = await invoicePdfBlob(list);
  const rnd = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  const path = `${today()}/${rnd}/${fname}`;   // اسم الملف مفهوم والفولدر عشوائي محدش يخمّنه
  const { error } = await sb.storage.from('invoice-pdf').upload(path, blob, { contentType: 'application/pdf', upsert: false });
  if (error) throw new Error('رفع الـ PDF: ' + error.message);
  return sb.storage.from('invoice-pdf').getPublicUrl(path).data.publicUrl;
}
const waUrl = (ph, text) => (matchMedia('(pointer:coarse)').matches ? `https://api.whatsapp.com/send?phone=${ph}&text=` : `https://web.whatsapp.com/send?phone=${ph}&text=`) + encodeURIComponent(text);
// لينك الفاتورة للعميل: صفحة مستقلة (f/) مفيهاش أي حاجة من البرنامج
const invLink = tk => new URL('f/?t=' + tk.map(t => t.token).join(','), location.origin + location.pathname.replace(/[^/]*$/, '')).href;
const okMobile = d => /^201[0125]\d{8}$/.test(d);
const waPhone = p => { let d = String(p || '').replace(/[^\d]/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('0')) d = '2' + d; if (d.length === 10 && d.startsWith('1')) d = '20' + d; return d.length >= 11 ? d : ''; };
SCREENS.wa = async (el) => {
  const d = sessionStorage.waDate || today();
  const invs = await q(sb.from('invoices').select('*').eq('status', 'approved').eq('biz_date', d).order('id'));
  const ids = invs.map(i => i.id);
  const [lines, bals, pays] = ids.length ? await Promise.all([
    q(sb.from('invoice_lines').select('invoice_id,product_id,qty,price').in('invoice_id', ids).eq('active', true)),
    q(sb.from('v_customer_balance').select('customer_id,balance').in('customer_id', [...new Set(invs.map(i => i.customer_id))])),
    q(sb.from('customer_payments').select('invoice_id,amount').in('invoice_id', ids).eq('status', 'posted'))]) : [[], [], []];
  const groups = [...new Set(invs.map(i => i.customer_id))].map(cid => ({ c: byId(S.customers, cid) || { name: cname(cid) }, invs: invs.filter(i => i.customer_id === cid) }));
  const net = i => linesTotal(lines.filter(l => l.invoice_id === i.id)) - Number(i.discount || 0);
  const msgShort = (g, link) => { const bal = bals.find(b => b.customer_id === g.c.id);
    return `مساء الخير يا دكتور ${g.c.name}
مع حضراتكم حسابات ${C.COMPANY}.

فاتورة حضرتك ${g.invs.map(i => 'رقم ' + (i.invoice_no || i.id)).join(' و ')} بإجمالي ${money(g.invs.reduce((t, i) => t + net(i), 0))} ج.`
      + (bal ? `
رصيد حضرتك الحالي: ${money(bal.balance)} ج` : '') + `

الفاتورة (دوس على اللينك تفتح، وتقدر تحفظها PDF):
${link}

لو في أي حاجة في الفاتورة، أو أي تعديل أو استفسار، إحنا تحت أمر حضرتك في أي وقت.
شكرًا لثقتكم
${C.COMPLAINTS || ''}`; };
  const msgFile = g => { const bal = bals.find(b => b.customer_id === g.c.id);
    return `مساء الخير يا دكتور ${g.c.name}\nمع حضراتكم حسابات ${C.COMPANY}.\nفاتورة حضرتك ${g.invs.map(i => 'رقم ' + (i.invoice_no || i.id)).join(' و ')} بإجمالي ${money(g.invs.reduce((t, i) => t + net(i), 0))} ج.`
      + (bal ? `\nرصيد حضرتك الحالي: ${money(bal.balance)} ج` : '') + `\n\nلو في أي حاجة في الفاتورة، أو أي تعديل أو استفسار، إحنا تحت أمر حضرتك في أي وقت.\nشكرًا لثقتكم`; };
  const share = canShareFiles();
  const msg = g => {
    const parts = g.invs.map(i => { const L = lines.filter(l => l.invoice_id === i.id), paid = pays.filter(p => p.invoice_id === i.id).reduce((t, p) => t + Number(p.amount), 0);
      return `فاتورة رقم ${i.invoice_no || i.id} بتاريخ ${i.biz_date || d}\n` + L.map(l => `• ${prod(l.product_id)?.name || ''} × ${fmt(l.qty)} = ${money(l.qty * l.price)}`).join('\n')
        + (Number(i.discount) ? `\nخصم: ${money(i.discount)}` : '') + `\nإجمالي الفاتورة: ${money(net(i))} ج` + (paid ? `\nالمدفوع: ${money(paid)} ج` : ''); }).join('\n\n');
    const bal = bals.find(b => b.customer_id === g.c.id);
    return `مساء الخير يا دكتور ${g.c.name}\nمع حضراتكم حسابات ${C.COMPANY}.\n\n${parts}\n` + (bal ? `\nرصيد حضرتك الحالي: ${money(bal.balance)} ج\n` : '')
      + `\nلو في أي حاجة في الفاتورة، أو أي تعديل أو استفسار، إحنا تحت أمر حضرتك في أي وقت.\nشكرًا لثقتكم\n${C.COMPLAINTS || ''}`;
  };
  const sent = g => g.invs.every(i => i.wa_sent_at);
  const left = groups.filter(g => !sent(g)).length;
  el.innerHTML = `<div class="page-header"><h2>واتساب آخر اليوم</h2><input type="date" id="wd" value="${d}" style="width:170px"><span class="sp"></span>
      <div class="meta"><span>${groups.length} عميل</span><span class="text-warning">${left} لسه متبعتلهمش</span></div></div>
    <div class="alert alert-info" style="margin-bottom:12px">دوسة واحدة: الشات بيفتح والرسالة فيها لينك الفاتورة. العميل يدوس عليه تفتحله الفاتورة بنفس شكل الطباعة، ويقدر يحفظها PDF. اللينك شغال على طول ومش بياخد مساحة، وأي تعديل معتمد على الفاتورة بيظهر فيه. العميل اللي ملوش رقم: بيفتح الواتس وانت تختار الشات.</div>
    <div class="page-section">${groups.length ? `<label style="display:flex;gap:6px;align-items:center;margin-bottom:10px"><input type="checkbox" id="wl" ${sessionStorage.waLeft === '1' ? 'checked' : ''}> اللي لسه متبعتلهمش بس</label><div class="wa-list">
      ${groups.map((g, k) => { const ph = waPhone(g.c.phone), done = sent(g);
        const si = g.invs.find(i => i.wa_sent_at), hasLink = g.invs.some(i => i.share_token);
        return `<div class="wa-card ${done ? 'done' : ''}" data-k="${k}"><div class="wa-h"><b>${esc(g.c.name)}</b>${done ? badge('approved', 'اتبعتت') : ''}</div>
          ${si ? `<div class="wa-sent">✓ اتبعتت ${esc(tm(si.wa_sent_at))}${si.wa_sent_by ? ' · ' + esc(uname(si.wa_sent_by) || '') : ''} على <span dir="ltr">${esc(g.c.phone || 'شات اتختار بالإيد')}</span></div>` : ''}
          <div class="muted">${g.invs.map(i => 'فاتورة ' + (i.invoice_no || i.id)).join('، ')} · ${money(g.invs.reduce((t, i) => t + net(i), 0))} ج · <span dir="ltr">${esc(g.c.phone || 'مفيش رقم')}</span></div>
          ${ph && !okMobile(ph) ? `<div class="text-danger" style="font-size:12.5px">⚠ الرقم شكله غلط، راجعه في بيانات العميل</div>` : ''}${!ph ? `<div class="text-danger" style="font-size:12.5px">⚠ العميل ملوش رقم: سجّل رقمه الأول عشان الفاتورة متروحش لحد غلط</div>` : ''}
          <div class="btn-row" style="margin-top:8px"><button class="btn btn-success btn-sm" data-send="${k}">${ico('phone')} ${done ? 'ابعت تاني' : 'ابعت الفاتورة على رقمه'}</button>
          <button class="btn btn-ghost btn-sm" data-show="${k}">شوف الرسالة</button>${hasLink ? `<button class="btn btn-ghost btn-sm text-danger" data-revoke="${k}" title="لو اللينك اتبعت لحد غلط: يبطل فورًا وتقدر تبعت لينك جديد">إلغاء اللينك</button>` : ''}</div></div>`; }).join('')}</div>`
      : empty('مفيش فواتير اتعتمدت اليوم ده', '', 'phone')}</div>`;
  $('#wd').onchange = e => { sessionStorage.waDate = e.target.value; route(); };
  const filt = () => { const on = $('#wl')?.checked; sessionStorage.waLeft = on ? '1' : '0'; $$('.wa-card', el).forEach(c => c.hidden = on && c.classList.contains('done')); };
  if ($('#wl')) { $('#wl').onchange = filt; filt(); }
  el.onclick = async e => {
    const sh = e.target.closest('[data-show]'); if (sh) return modal({ title: 'الرسالة', body: `<pre style="white-space:pre-wrap;font-family:inherit;margin:0">${esc(msg(groups[+sh.dataset.show]))}</pre>` });
    const rv = e.target.closest('[data-revoke]');
    if (rv) { const g = groups[+rv.dataset.revoke];
      const r = await ask('إلغاء لينك الفاتورة', `اللينك اللي اتبعت لـ <b>${esc(g.c.name)}</b> هيبطل فورًا (اللي يفتحه هيلاقي «اللينك مش شغال»)، والفاتورة هترجع «لسه متبعتتش» عشان تبعتها تاني بلينك جديد. اكتب السبب:`, { ok: 'ألغي اللينك', danger: true, input: 'مثلًا: اتبعت لعميل غلط' });
      if (!r) return; await q(sb.rpc('revoke_share_links', { p_ids: g.invs.map(i => i.id), p_reason: r })); toast('اللينك اتلغى'); return route(); }
    const a = e.target.closest('[data-send]'); if (!a) return;
    const g = groups[+a.dataset.send], ph = waPhone(g.c.phone);
    if (!ph) return modal({ title: 'العميل ملوش رقم', body: `<p><b>${esc(g.c.name)}</b> ملوش رقم تليفون متسجل.</p><p>عشان الفاتورة متروحش لحد غلط، الإرسال بيكون على رقم العميل المتسجل بس. ضيف رقمه من «البيانات الأساسية ← العملاء» وارجع ابعت.</p>` });
    if (!okMobile(ph) && !(await ask('الرقم شكله غلط', `رقم <b>${esc(g.c.name)}</b> المتسجل <b dir="ltr">${esc(g.c.phone)}</b> مش شكل رقم موبايل مصري (11 رقم يبدأ بـ 01). تبعت عليه برضه؟`, { ok: 'ابعت برضه' }))) return;
    const prevSent = g.invs.find(i => i.wa_sent_at);
    if (prevSent && !(await ask('اتبعتت قبل كده', `فواتير <b>${esc(g.c.name)}</b> اتبعتت الساعة ${esc(tm(prevSent.wa_sent_at))}${prevSent.wa_sent_by ? ' من ' + esc(uname(prevSent.wa_sent_by) || '') : ''}. تبعتها تاني؟`, { ok: 'ابعت تاني' }))) return;
    const markSent = async () => { try { await q(sb.rpc('mark_wa_sent', { p_ids: g.invs.map(i => i.id) })); g.invs.forEach(i => i.wa_sent_at = new Date().toISOString()); } catch (err) { console.warn(err); }
      const card = a.closest('.wa-card'); card.classList.add('done'); if (!card.querySelector('.status-badge')) card.querySelector('.wa-h').insertAdjacentHTML('beforeend', badge('approved', 'اتبعت')); };
    if (false && !ph && share) {   // (قديم) ملف PDF مرفق عن طريق قايمة المشاركة
      if (!g.file) {
        try { a.disabled = true; a.textContent = 'بجهّز الـ PDF...';
          const blob = await invoicePdfBlob(await fetchInvoices(g.invs.map(i => i.id)));
          g.file = new File([blob], `invoice-${g.invs.map(i => i.invoice_no || i.id).join('-')}.pdf`, { type: 'application/pdf' });
        } catch (err) { a.disabled = false; a.innerHTML = `${ico('file')} جهّز الفاتورة PDF`; return toast(err.message || String(err), 'err'); }
        a.disabled = false; a.innerHTML = `${ico('phone')} ابعت PDF على الواتس`; return;
      }
      // بعض الأجهزة/التطبيقات بترفض ملف + نص مع بعض، فبنجرب الملف لوحده، ولو فشل بننزّل الملف على الجهاز
      const tries = [{ files: [g.file], text: msgFile(g) }, { files: [g.file] }];
      let lastErr;
      for (const data of tries) {
        if (navigator.canShare && !navigator.canShare(data)) continue;
        try { await navigator.share(data); await markSent(); a.innerHTML = `${ico('phone')} ابعت تاني`; return; }
        catch (err) { if (err?.name === 'AbortError') return; lastErr = err; console.warn('share', err); if (err?.name === 'NotAllowedError') break; }
      }
      const u = URL.createObjectURL(g.file), dl = document.createElement('a'); dl.href = u; dl.download = g.file.name; document.body.appendChild(dl); dl.click(); dl.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
      g.file = null; a.innerHTML = `${ico('file')} جهّز الفاتورة PDF`;
      modal({ title: 'المشاركة موقفت', body: `<p>الموبايل رفض يفتح قايمة المشاركة${lastErr ? ` <small class="muted" dir="ltr">(${esc(lastErr.name || '')}: ${esc(lastErr.message || '')})</small>` : ''}.</p><p>نزّلتلك الفاتورة PDF على الجهاز (في التنزيلات). افتح شات العميل على الواتس ودوس 📎 واختار الملف.</p>${waPhone(g.c.phone) ? `<a class="btn btn-success" target="_blank" href="${waUrl(waPhone(g.c.phone), msgFile(g))}">افتح شات العميل</a>` : ''}` });
      return;
    }
    // دوسة واحدة: لينك الفاتورة (صفحة بتتولد من البرنامج نفسه، من غير ملفات على السيرفر) ويتفتح الشات برسالة فيها اللينك
    { const w = window.open('', '_blank');
      try { a.disabled = true; a.textContent = 'بجهّز اللينك...';
        const tk = await q(sb.rpc('invoice_share_tokens', { p_ids: g.invs.map(i => i.id) }));
        const link = invLink(tk);
        const url = waUrl(ph, msgShort(g, link));
        if (w) w.location.href = url; else location.href = url;
        a.disabled = false; a.innerHTML = `${ico('phone')} ابعت تاني`; await markSent();
        const nx = [...$$('.wa-card:not(.done) [data-send]', el)][0]; if (nx) { nx.scrollIntoView({ block: 'center', behavior: 'smooth' }); nx.focus(); } return;
      } catch (err) { w?.close(); a.disabled = false; a.innerHTML = `${ico('phone')} ابعت الفاتورة`; return toast(err.message || String(err), 'err'); } }
    const fname = `invoice-${g.invs.map(i => i.invoice_no || i.id).join('-')}.pdf`;
    const w = window.open('', '_blank');   // بنفتح التاب فورًا عشان المتصفح ميمنعهوش، وبعدين نوديه للواتس
    let full, link;
    try { a.disabled = true; a.textContent = 'بجهّز الفاتورة...';
      full = await fetchInvoices(g.invs.map(i => i.id));
      link = await invoicePdfLink(full, fname);
    } catch (err) {
      console.warn(err);
      // لو الرفع فشل: ننزّل الملف ونفتح الشات، والمحاسب يرفقه بإيده
      try { if (!full) throw err; saveBlob(await invoicePdfBlob(full), fname); }
      catch (e2) { w?.close(); a.disabled = false; a.innerHTML = `${ico('phone')} ابعت الفاتورة على رقمه`; return toast(e2.message || String(e2), 'err'); }
      if (w) w.location.href = waUrl(ph, msgFile(g)); else location.href = waUrl(ph, msgFile(g));
      a.disabled = false; a.innerHTML = `${ico('phone')} ابعت تاني`;
      modal({ title: 'اللينك متعملش، فنزّلنا الملف', body: `<p>معرفناش نرفع الفاتورة على السيرفر (${esc(err.message || String(err))}).</p><p>الفاتورة نزلت على الجهاز باسم <b dir="ltr">${esc(fname)}</b>، وشات العميل اتفتح. ارفقها بـ 📎 أو اسحبها جوه الشات.</p>` });
      return markSent();
    }
    const url = waUrl(ph, msgShort(g, link));
    if (w) w.location.href = url; else location.href = url;
    a.disabled = false; a.innerHTML = `${ico('phone')} ابعت تاني`;
    await markSent();
  };
};

// ---------- المحاسب: تأكيد مرتجع آخر اليوم ----------
SCREENS.returns = async (el) => {
  const invs = await q(sb.from('invoices').select('*').eq('status', 'pending').not('return_requested_at', 'is', null).order('id'));
  const bl = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,product_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  el.innerHTML = `<div class="page-section"><div class="section-title">فواتير المراجع طالب رجوعها للمخزن <small>(${invs.length})</small><span class="sp"></span>
      ${invs.length ? `<button class="btn btn-danger btn-sm" id="cfa">${ico('check')} تأكيد رجوع الكل</button>` : ''}</div>
    ${invs.length ? table('<th>#</th><th>العميل</th><th>المندوب</th><th>الأصناف</th><th class="n">الإجمالي</th><th>طلبها</th><th></th>', invs.map(i => { const L = bl.filter(l => l.invoice_id === i.id);
      return `<tr><td class="faint">${i.id}</td><td><b>${esc(icname(i))}</b></td><td>${esc(pname(i.driver_id) || '—')}</td><td><small>${L.map(l => `${esc(prod(l.product_id)?.name || '')} <b class="num">${fmt(l.qty)}</b>`).join('، ')}</small></td>
        <td class="n">${money(linesTotal(L) - Number(i.discount || 0))}</td><td class="num">${esc(uname(i.return_requested_by))} · ${tm(i.return_requested_at)}</td><td><button class="btn btn-ghost btn-sm" data-cf="${i.id}">تأكيد الرجوع</button></td></tr>`; }).join(''))
      : empty('مفيش طلبات رجوع', 'المراجع بيطلب رجوع الفواتير اللي متباعتش آخر اليوم', 'check')}
    <p class="muted" style="font-size:12.5px">التأكيد بيقفل الفاتورة «مرتجع للمخزن» من غير أي حركة مخزون (لأنها متعتمدتش أصلًا)، وبتظهر عند أمين المخزن عشان يستلم البضاعة.</p></div>`;
  const go = async ids => { if (!(await ask('تأكيد الرجوع', `${ids.length} فاتورة هترجع للمخزن ومش هتتحسب مبيعات. متأكد؟`, { ok: 'أيوه، أكد' }))) return;
    const n = await q(sb.rpc('confirm_return', { p_ids: ids })); toast(`رجعت ${n} فاتورة للمخزن`); route(); indicators(); };
  el.onclick = e => { const b = e.target.closest('[data-cf]'); if (b) go([+b.dataset.cf]); if (e.target.closest('#cfa')) go(invs.map(i => i.id)); };
};

// ---------- مسؤول الحجوزات: فواتير اليوم + السواقين + الطباعة (زي «فواتير اليوم» في برنامج المخزن القديم) ----------
// ---------- المحاسب: تنزيل فواتير يوم كملفات PDF في فولدر بتاريخ اليوم ----------
const _crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = _crcT[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
// ZIP بسيط من غير ضغط (الـ PDF مضغوط أصلًا)، والأسماء UTF-8 عشان العربي
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(h, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    cen.push(c, name); off += 30 + name.length + data.length;
  }
  const cs = cen.reduce((t, x) => t + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, e], { type: 'application/zip' });
}
const safeName = t => String(t || '').replace(/[\\/:*?"<>|\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
const saveBlob = (blob, name) => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.parentNode.removeChild(a); setTimeout(() => URL.revokeObjectURL(u), 120000); };
SCREENS.dlpdf = async (el) => {
  const d = sessionStorage.dlDate || today(), all = sessionStorage.dlAll === '1';
  let qq = sb.from('invoices').select('*').eq('biz_date', d).order('id');
  qq = all ? qq.neq('status', 'cancelled') : qq.eq('status', 'approved');
  const invs = await q(qq);
  await ensureCustomers(invs.map(i => i.customer_id));
  const lines = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  const tot = i => linesTotal(lines.filter(l => l.invoice_id === i.id)) - Number(i.discount || 0);
  const folder = 'فواتير ' + d;
  const allBox = `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="dall" ${all ? 'checked' : ''}> ومعاها اللي لسه متعتمدتش</label>`;
  el.innerHTML = `<div class="page-header"><h2>تنزيل فواتير اليوم PDF</h2><input type="date" id="dd" value="${d}" style="width:170px"><span class="sp"></span>
      <div class="meta"><span>${invs.length} فاتورة</span><span>${money(invs.reduce((t, i) => t + tot(i), 0))} ج</span></div></div>
    <div class="alert alert-info" style="margin-bottom:12px">حدد الفواتير ودوس «تنزيل». كل فاتورة بتنزل ملف PDF لوحدها جوه فولدر اسمه «${folder}». ${window.showDirectoryPicker ? 'هيسألك تحفظ الفولدر فين على الجهاز.' : 'على الموبايل الفولدر بينزل ملف مضغوط (ZIP) في التنزيلات، افتحه من «الملفات» وهتلاقي الفواتير جواه.'}</div>
    <div class="page-section">${invs.length ? `<div class="btn-row" style="margin-bottom:10px;flex-wrap:wrap">
        <label style="display:flex;gap:6px;align-items:center;font-weight:700"><input type="checkbox" id="da" checked> تحديد الكل</label>${allBox}
        <span class="muted" id="dc"></span><span class="sp"></span>
        <button class="btn btn-primary" id="dgo">${ico('file')} تنزيل المحدد PDF</button></div>
      ${table('<th style="width:36px"></th><th>رقم</th><th>العميل</th><th>المندوب</th><th class="n">الإجمالي</th><th>الحالة</th>', invs.map(i => `<tr><td><input type="checkbox" class="dck" value="${i.id}" checked></td><td class="num">${i.invoice_no || i.id}</td>
        <td><b>${esc(icname(i))}</b></td><td>${esc(pname(i.driver_id) || '—')}</td><td class="n">${money(tot(i))}</td><td>${stBadge(i.status)}</td></tr>`).join(''))}`
      : allBox + empty(all ? 'مفيش فواتير اليوم ده' : 'مفيش فواتير اتعتمدت اليوم ده', '', 'file')}</div>`;
  $('#dd').onchange = e => { sessionStorage.dlDate = e.target.value; route(); };
  $('#dall').onchange = e => { sessionStorage.dlAll = e.target.checked ? '1' : '0'; route(); };
  if (!invs.length) return;
  const picked = () => $$('.dck:checked', el).map(c => +c.value);
  const cnt = () => { $('#dc').textContent = picked().length + ' محدد'; }; cnt();
  $('#da').onchange = e => { $$('.dck', el).forEach(c => c.checked = e.target.checked); cnt(); };
  el.addEventListener('change', e => { if (e.target.classList.contains('dck')) cnt(); });
  $('#dgo').onclick = async e => {
    const btn = e.currentTarget, ids = picked(); if (!ids.length) return toast('حدد الفواتير الأول', 'warn');
    let dir = null;
    if (window.showDirectoryPicker) {   // الكمبيوتر: يختار مكان، ونعمل جواه فولدر بالتاريخ
      try { dir = await (await window.showDirectoryPicker({ id: 'vet-erp-invoices', mode: 'readwrite' })).getDirectoryHandle(folder, { create: true }); }
      catch (err) { if (err?.name === 'AbortError') return; dir = null; }
    }
    btn.disabled = true; const files = [], bad = [];
    try {
      const full = await fetchInvoices(ids);
      for (let k = 0; k < full.length; k++) {
        const x = full[k]; btn.textContent = `بجهّز ${k + 1} من ${full.length}...`;
        const name = `${x.inv.invoice_no || x.inv.id} - ${safeName(icname(x.inv)) || 'عميل'}.pdf`;
        try {
          const data = new Uint8Array(await (await invoicePdfBlob([x])).arrayBuffer());
          if (dir) { const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(data); await w.close(); }
          else files.push({ name: folder + '/' + name, data });
        } catch (err) { console.warn(err); bad.push(x.inv.invoice_no || x.inv.id); }
      }
      if (!dir && files.length) saveBlob(makeZip(files), 'invoices-' + d + '.zip');
      const ok = ids.length - bad.length;
      toast(bad.length ? `نزل ${ok} فاتورة، ومنزلش: ${bad.join('، ')}` : `نزلوا ${ok} فاتورة في فولدر «${folder}»`, bad.length ? 'warn' : 'ok');
    } catch (err) { toast(err.message || String(err), 'err'); }
    finally { btn.disabled = false; btn.innerHTML = `${ico('file')} تنزيل المحدد PDF`; }
  };
};
// ---------- المحاسب: تحميل الكتاكيت/الطيور على المناديب + الباقي مع كل مندوب + تقفيل اليوم ----------
const DMV_AR = { load: 'تحميل', dead: 'نافق', return: 'رجوع للشركة' };
async function driverLeftText(drv, d = today()) {
  if (!drv) return '';
  const { data } = await sb.rpc('driver_day', { d });
  const rows = (data || []).filter(r => r.driver_id === drv);
  if (!rows.length) return 'مفيش تحميل عليه النهارده';
  return 'معاه دلوقتي: ' + rows.map(r => `${prod(r.product_id)?.name || ''} ${fmt(r.remaining)}`).join('، ') + (rows[0].closed ? ' (اليوم مقفول)' : '');
}
// أصناف ورقة التوزيع: الطيور + أي صنف متعلّم «في ورقة التوزيع» (on_sheet، زي بديل النشارة) بعدهم — 040
const sheetList = () => [...birdList(), ...S.products.filter(p => p.kind !== 'طيور' && p.on_sheet && p.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ar'))];
const birdList = () => S.products.filter(p => p.kind === 'طيور' && p.active !== false).sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || a.name.localeCompare(b.name, 'ar'));
// =====================================================================
// تقفيل اليوم: جدول الأصناف والمجموعات (بايت/شراء/بيع/راجع/نافق/عجز)
// =====================================================================
// الأصناف المتجاورة اللي ليها نفس المجموعة (sheet_group) في عمود واحد مدمج
const grpRuns = birds => birds.reduce((a, b) => { const l = a[a.length - 1]; if (b.sheet_group && l && l.g === b.sheet_group) l.ids.push(b.id); else a.push({ g: b.sheet_group || null, ids: [b.id] }); return a; }, []);
function dayCloseHTML(src, shut, birds) {
  const by = new Map(src.map(r => [r.product_id, r])), ord = birds.filter(b => by.has(b.id));
  src.forEach(r => { if (!ord.some(b => b.id === r.product_id) && prod(r.product_id)) ord.push(prod(r.product_id)); });
  const nz = v => +v ? fmt(v) : '<span class="z">—</span>';
  const sh = v => +v > 0 ? `<span class="pill bad">عجز ${fmt(v)}</span>` : +v < 0 ? `<span class="pill over">زيادة ${fmt(-v)}</span>` : '<span class="pill ok">مظبوط</span>';
  const T = (rs, f) => rs.reduce((a, r) => a + (+r[f] || 0), 0);
  const cells = (o, inp, inl) => `<td class="c">${inp ?? nz(o.carry)}</td><td class="c">${nz(o.bought)}</td><td class="c">${nz(o.sold)}</td><td class="c">${nz(o.ret)}</td><td class="c dd">${nz(o.dead)}</td><td class="c lf">${inl ?? nz(o.left_qty)}</td><td class="c">${sh(o.short)}</td>`;
  const sumOf = rs => ({ carry: T(rs, 'carry'), bought: T(rs, 'bought'), sold: T(rs, 'sold'), ret: T(rs, 'ret'), dead: T(rs, 'dead'), left_qty: T(rs, 'left_qty'), short: T(rs, 'short') });
  const inp = (cls, r, v) => `<input class="${cls}" type="number" min="0" inputmode="numeric" data-p="${r.product_id}" value="${+v || ''}" ${shut ? 'disabled' : ''} placeholder="0">`;
  const row = (r, cls = '') => `<tr class="${cls}"><th class="nm">${esc(prod(r.product_id)?.name || '')}</th>${cells(r, inp('dc', r, r.carry), inp('dl', r, r.left_qty))}</tr>`;
  let html = '', done = new Set(), gi = 0;
  ord.forEach(b => { if (done.has(b.id)) return; const g = by.get(b.id).grp;
    const mem = (g ? ord.filter(x => by.get(x.id).grp === g) : [b]).map(x => by.get(x.id)); mem.forEach(r => done.add(r.product_id));
    if (mem.length > 1) { gi++;
      html += `<tbody class="grp g${gi % 3}"><tr class="gh"><th colspan="8">${esc(g)} <small>بيتحسبوا على بعض</small></th></tr>${mem.map(r => row(r, 'in')).join('')}
        <tr class="gt"><th class="nm">إجمالي المجموعة</th>${cells(sumOf(mem))}</tr></tbody>`;
    } else html += `<tbody class="solo">${row(mem[0])}</tbody>`; });
  const all = sumOf(src);
  return `<div id="dcp"><style>
    .dayc-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:12px}
    .dayc-stats div{border:1px solid var(--border,#e2e8f0);border-radius:10px;padding:8px 12px;background:#fff}
    .dayc-stats b{display:block;font-size:20px} .dayc-stats span{font-size:12px;color:#64748b}
    .dayc-wrap{overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px}
    .dayc{width:100%;min-width:640px;border-collapse:collapse;font-size:15px}
    .dayc thead th{position:sticky;top:0;background:#164A5B;color:#fff;font-weight:600;padding:9px 8px;text-align:center;white-space:nowrap}
    .dayc thead th:first-child{text-align:right}
    .dayc td,.dayc th{border-bottom:1px solid #eef2f6;padding:6px 8px}
    .dayc th.nm{text-align:right;font-weight:500;white-space:nowrap;position:sticky;right:0;background:inherit}
    .dayc td.c{text-align:center;font-variant-numeric:tabular-nums;width:12%}
    .dayc td.dd{color:#b42318}
    .dayc .z{color:#cbd5e1}
    .dayc td.lf{background:rgba(22,74,91,.04)}
    .dayc input.dc,.dayc input.dl{width:84px;height:32px;padding:2px 6px;text-align:center;font-size:15px;border:1px solid #cbd5e1;border-radius:8px;background:#fffbea}
    .dayc input.dl{background:#eef6ff}
    .dayc input.dc:disabled,.dayc input.dl:disabled{background:transparent;border-color:transparent;color:inherit}
    .dayc tbody.solo tr{background:#fff}
    .dayc tbody.grp{border-top:3px solid #fff}
    .dayc tbody.grp tr.gh th{text-align:right;font-weight:700;padding:7px 10px;font-size:14px}
    .dayc tbody.grp tr.gh small{font-weight:400;opacity:.7;margin-right:6px}
    .dayc tbody.grp.g1 tr{background:#f0f7ff} .dayc tbody.grp.g1 tr.gh th{background:#dbeafe;color:#1e3a8a}
    .dayc tbody.grp.g2 tr{background:#f2fbf5} .dayc tbody.grp.g2 tr.gh th{background:#d1fae5;color:#065f46}
    .dayc tbody.grp.g0 tr{background:#fdf6ee} .dayc tbody.grp.g0 tr.gh th{background:#fde7cc;color:#7c2d12}
    .dayc tr.in th.nm{padding-right:22px}
    .dayc tr.gt th,.dayc tr.gt td{font-weight:700;border-top:1px dashed #94a3b8;border-bottom:2px solid #94a3b8}
    .dayc tfoot th,.dayc tfoot td{background:#164A5B !important;color:#fff;font-weight:700;padding:10px 8px}
    .dayc tfoot td.dd{color:#fecaca}
    .pill{display:inline-block;min-width:74px;padding:3px 10px;border-radius:999px;font-weight:700;font-size:13px;white-space:nowrap}
    .pill.bad{background:#fee4e2;color:#b42318} .pill.over{background:#fef0c7;color:#93370d} .pill.ok{background:#dcfae6;color:#067647}
    @media (max-width:700px){.dayc{font-size:13px}.dayc input.dc,.dayc input.dl{width:64px}.pill{min-width:0;padding:2px 7px}}
    @media print{.dayc thead th,.dayc tfoot th,.dayc tfoot td{background:#eee !important;color:#000}.dayc-wrap{border:0}}
  </style>
  <div class="dayc-stats"><div><span>البايت</span><b>${fmt(all.carry)}</b></div><div><span>الشراء</span><b>${fmt(all.bought)}</b></div><div><span>البيع</span><b>${fmt(all.sold)}</b></div>
    <div><span>الراجع</span><b>${fmt(all.ret)}</b></div><div><span>النافق</span><b class="text-danger">${fmt(all.dead)}</b></div><div><span>باقي في المخزن</span><b>${fmt(all.left_qty)}</b></div><div><span>العجز الإجمالي</span><b>${sh(all.short)}</b></div></div>
  <div id="dcl" class="dayc-wrap"><table class="dayc"><thead><tr><th>الصنف</th><th>بايت</th><th>شراء</th><th>بيع</th><th>راجع</th><th>نافق</th><th>باقي في المخزن</th><th>عجز / زيادة</th></tr></thead>
    ${html}<tfoot><tr><th class="nm">الإجمالي</th>${cells(all)}</tr></tfoot></table></div></div>`;
}
SCREENS.drivers = async (el) => {
  const d = sessionStorage.drvDate || today(), view = sessionStorage.drvView || 'sheet';
  const birds = sheetList(), drivers = S.people.filter(p => p.kind === 'driver' && p.active && p.birds_sheet !== false);
  const [rows, moves, closes, invs] = await Promise.all([q(sb.rpc('driver_day', { d })),
    q(sb.from('driver_moves').select('*').eq('biz_date', d).order('id')),
    q(sb.from('driver_closes').select('*').eq('biz_date', d).eq('status', 'closed')),
    q(sb.from('invoices').select('id,invoice_no,customer_id,driver_id,status').eq('biz_date', d).neq('status', 'cancelled').not('driver_id', 'is', null).order('id'))]);
  await ensureCustomers(invs.map(i => i.customer_id));
  const ls = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,product_id,qty').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  const R = (drv, pr) => rows.find(r => r.driver_id === drv && r.product_id === pr) || { loaded: 0, sold: 0, dead: 0, ret: 0, remaining: 0 };
  const closed = drv => closes.some(c => c.driver_id === drv);
  const T = rows.reduce((t, r) => ({ l: t.l + +r.loaded, s: t.s + +r.sold, dd: t.dd + +r.dead, r: t.r + +r.ret, m: t.m + +r.remaining }), { l: 0, s: 0, dd: 0, r: 0, m: 0 });
  const n0 = v => +v ? fmt(v) : '';
  const tabs = [['sheet', 'ورقة التوزيع'], ['report', 'الكشف التفصيلي'], ['hist', 'سجل الراجع والنافق'], ['day', 'تقفيل اليوم']];
  const drvView = /^\d+$/.test(view) ? +view : null;
  const head = `<div class="page-header"><h2>تحميل المناديب</h2><input type="date" id="dd" value="${d}" style="width:170px"><span class="sp"></span>
      <div class="meta"><span>حمّلوا ${fmt(T.l)}</span><span>باعوا ${fmt(T.s)}</span><span class="text-danger">نافق ${fmt(T.dd)}</span><span>رجّعوا ${fmt(T.r)}</span><span class="text-warning">لسه معاهم ${fmt(T.m)}</span></div></div>
    <div class="chips" style="margin-bottom:12px;display:flex;gap:6px;flex-wrap:wrap">${tabs.map(([k, t]) => `<button class="chip ${view === k ? 'on' : ''}" data-v="${k}">${t}</button>`).join('')}
      ${drivers.map(p => `<button class="chip ${drvView === p.id ? 'on' : ''}" data-v="${p.id}">ورقة ${esc(p.name)}</button>`).join('')}</div>`;
  const moveForm = `<div class="page-section"><div class="section-title">نافق / رجوع / تحميل زيادة</div>
      <div class="row" style="align-items:flex-end;flex-wrap:wrap">
        <div class="form-group"><label class="req">المندوب</label><select id="mdrv">${peopleOptions('driver', drvView)}</select></div>
        <div class="form-group"><label class="req">الصنف</label><select id="mpr">${birds.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
        <div class="form-group" style="flex:0 0 110px"><label class="req">العدد</label><input id="mq" type="number" min="1" inputmode="numeric"></div>
        <div class="form-group" style="flex:2"><label>السبب</label><input id="mr" placeholder="مثلًا: نافق عند د/ فلان، نزل غلط..."></div>
        <div class="btn-row" style="margin-bottom:14px;flex:0 0 auto;display:flex;flex-direction:row;flex-wrap:nowrap;gap:8px"><button class="btn btn-danger" data-k="dead">نافق</button><button class="btn btn-secondary" data-k="return">رجوع للشركة</button><button class="btn btn-ghost" data-k="load">${ico('plus')} تحميل زيادة</button></div></div>
      <div class="muted" id="mleft"></div></div>`;
  const cellCss = 'style="width:58px;min-width:58px;padding:4px;text-align:center"';
  const msRow = (r, k, msShut = false) => `<tr class="mir"><td style="padding:2px"><input class="mil" data-r="${k}" value="${esc(r.label || '')}" placeholder="المورد / المزرعة" ${msShut ? 'disabled' : ''} style="width:130px;padding:4px"></td>${birds.map(p => `<td style="padding:2px"><input class="mi" type="number" min="0" inputmode="numeric" data-r="${k}" data-p="${p.id}" value="${+(r.q || {})[p.id] || ''}" ${msShut ? 'disabled' : ''} style="width:56px;padding:4px;text-align:center"></td>`).join('')}<td class="n num" data-irt="${k}"></td></tr>`;
  let drvRowHTML = null;
  // صفوف الوارد زي ما هي مكتوبة دلوقتي (الصف الفاضي بيتشال)
  const msInputs = () => $$('.mir', el).map(tr => { const lb = $('.mil', tr)?.value.trim() || '', qq = {};
    $$('.mi', tr).forEach(i => { const v = Number(i.value) || 0; if (v) qq[i.dataset.p] = v; }); return { label: lb, q: qq }; }).filter(r => r.label || Object.keys(r.q).length);
  let body = '';
  if (!birds.length) body = `<div class="alert alert-warning">مفيش أصناف طيور. دوس «إضافة صنف طيور».</div>`;
  else if (view === 'sheet') {
    // ورقة التوزيع = ورقة المخزن الرئيسية (زي «مجمل حركة البيع والشراء» القديمة) — 057
    // فوق: الوارد بالإيد (مورد/مزرعة + عدد كل نوع). تحت: تحميل المناديب. آخر صف: المتبقي = الوارد − التحميل
    const ms = (await q(sb.from('main_sheet').select('*').eq('biz_date', d)).catch(() => []))[0] || { inputs: [], status: 'open' };
    const msShut = ms.status === 'closed', ins = Array.isArray(ms.inputs) && ms.inputs.length ? ms.inputs : [{ label: '', q: {} }];
    // تحت: المناديب اللي عليهم تحميل أو اللي اخترتهم من القايمة بس. المخزن مبيتحمّلش، مبيعاته بتنزل من الفواتير
    const wh = S.people.find(x => x.kind === 'driver' && String(x.name || '').trim() === 'المخزن');
    const picked = JSON.parse(sessionStorage['drvShow:' + d] || '[]');
    const shownDrv = drivers.filter(x => x !== wh && (picked.includes(x.id) || birds.some(p => +R(x.id, p.id).loaded)));
    drvRowHTML = dr => `<tr><td><b>${esc(dr.name)}</b>${closed(dr.id) ? ' ' + badge('approved', 'مقفول') : ''}</td>${birds.map(p => `<td style="padding:2px"><input class="sg" type="number" min="0" inputmode="numeric" data-d="${dr.id}" data-p="${p.id}" value="${n0(R(dr.id, p.id).loaded).replace(/,/g, '')}" ${closed(dr.id) || msShut ? 'disabled' : ''} style="width:56px;padding:4px;text-align:center"></td>`).join('')}<td class="n num" data-rt="${dr.id}"></td></tr>`;
    const drvRow = drvRowHTML;
    const sep = t => `<tr><th colspan="${birds.length + 2}" style="text-align:right;background:#164A5B;color:#fff;padding:6px 10px">${t}</th></tr>`;
    body = `<div class="page-section"><div class="section-title">ورقة التوزيع (ورقة المخزن) يوم ${d} ${msShut ? badge('approved', 'مقفولة') : badge('pending', 'مفتوحة')}<small>الوارد فوق والتحميل تحت، والمتبقي بيتحسب وإنت بتكتب. دوس حفظ</small><span class="sp"></span>
        <button class="btn btn-ghost btn-sm" id="mngd">المناديب في الورقة</button><button class="btn btn-ghost btn-sm" id="addb">${ico('plus')} إضافة صنف طيور</button><button class="btn btn-ghost btn-sm" id="shp">${ico('print')} طباعة</button>
        ${msShut ? '<button class="btn btn-ghost btn-sm" id="msreo">فتح الورقة</button>' : `<button class="btn btn-primary btn-sm" id="shs">${ico('check')} حفظ الورقة</button><button class="btn btn-success btn-sm" id="mscls">تقفيل الورقة</button>`}</div>
      ${msShut ? `<div class="alert alert-success" style="margin-bottom:10px">اتقفلت ${tm(ms.closed_at)} بواسطة ${esc(uname(ms.closed_by))}${ms.close_notes ? ' — ' + esc(ms.close_notes) : ''}. علشان تعدّل دوس «فتح الورقة».</div>` : ''}
      <div class="tbl-wrap" style="overflow-x:auto"><table class="tbl sheet-grid" id="shg"><thead><tr><th style="min-width:130px">الاسم</th>${birds.map(p => `<th ${cellCss}><small>${esc(p.name)}</small></th>`).join('')}<th class="n">الإجمالي</th></tr></thead>
        <tbody id="msin">${sep('الوارد: اللي دخل المخزن (المشتريات) — اكتب اسم المورد والأعداد')}${ins.map((r, k) => msRow(r, k, msShut)).join('')}</tbody>
        <tbody>${msShut ? '' : `<tr><td colspan="${birds.length + 2}" style="padding:4px"><button class="btn btn-ghost btn-sm" id="msadd">${ico('plus')} صف وارد</button></td></tr>`}
        <tr class="tot"><td><b>إجمالي الوارد</b></td>${birds.map(p => `<td class="num" data-it="${p.id}"></td>`).join('')}<td class="num" data-it="all"></td></tr>
        ${sep('الخارج: تحميل المناديب — اختار المندوب من القايمة واكتب تحميله، بيروح ورقته على طول')}
        ${shownDrv.map(drvRow).join('')}
        ${msShut ? '' : `<tr class="addrow"><td colspan="${birds.length + 2}" style="padding:4px"><select id="msdrv" style="width:240px"><option value="">+ اختار مندوب وحطله تحميله</option>${drivers.filter(x => !shownDrv.includes(x)).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></td></tr>`}
        ${wh ? `<tr style="background:#f0f7ff"><td><b>مبيعات المخزن</b><br><small class="muted">من فواتير البيع اللي عليها «المخزن»</small></td>${birds.map(p => `<td class="num" style="text-align:center" data-ws="${p.id}">${n0(R(wh.id, p.id).sold)}</td>`).join('')}<td class="n num">${fmt(birds.reduce((t, p) => t + +R(wh.id, p.id).sold, 0))}</td></tr>` : ''}
        <tr class="tot"><td><b>إجمالي الخارج</b><br><small class="muted">التحميل + مبيعات المخزن</small></td>${birds.map(p => `<td class="num" data-ct="${p.id}"></td>`).join('')}<td class="num" data-ct="all"></td></tr>
        <tr class="tot" style="border-top:2px solid #164A5B"><td><b>المتبقي</b><br><small class="muted">الوارد − الخارج</small></td>${birds.map(p => `<td class="num" data-rm="${p.id}"></td>`).join('')}<td class="num" data-rm="all"></td></tr></tbody></table></div>
      ${drivers.length ? '' : '<div class="alert alert-warning">مفيش سواقين. المدير يضيفهم من البيانات الأساسية ← السواقين والمناديب.</div>'}
      <div class="muted" style="margin-top:6px;font-size:13px">المتبقي بالموجب = لسه في المخزن أو عجز، وبالسالب (أحمر) = خرج أكتر من الوارد. الوارد هنا بالإيد ومش مربوط بفواتير الشراء.</div></div>` + moveForm;
    S._ms = { ins, shut: msShut };
  } else if (view === 'report') {
    const act = S.people.filter(p => p.kind === 'driver').filter(dr => rows.some(r => r.driver_id === dr.id)), used = birds.filter(p => rows.some(r => r.product_id === p.id));
    body = `<div class="page-section"><div class="section-title">الكشف التفصيلي للمناديب يوم ${d}<span class="sp"></span><button class="btn btn-ghost btn-sm" id="rpp">${ico('print')} طباعة</button></div>
      ${act.length ? `<div id="rpt" style="overflow-x:auto">${table(`<th>المندوب</th><th></th>${used.map(p => `<th class="n"><small>${esc(p.name)}</small></th>`).join('')}<th class="n">الإجمالي</th>`,
        act.map(dr => [['حمّل', 'loaded', ''], ['باع', 'sold', ''], ['نافق', 'dead', 'text-danger'], ['رجّع', 'ret', ''], ['الباقي معاه', 'remaining', 'b']].map(([t, f, c], k) => {
          const tot = used.reduce((x, p) => x + +R(dr.id, p.id)[f], 0);
          return `<tr${k === 4 ? ' style="border-bottom:2px solid #164A5B"' : ''}>${k ? '' : `<td rowspan="5" style="vertical-align:top"><b class="click" data-v="${dr.id}">${esc(dr.name)}</b><br>${closed(dr.id) ? badge('approved', 'مقفول') : badge('pending', 'مفتوح')}</td>`}<td class="${c === 'b' ? '' : 'muted'}">${t}</td>
            ${used.map(p => { const v = +R(dr.id, p.id)[f]; return `<td class="n ${c === 'b' ? (v < 0 ? 'text-danger' : v > 0 ? 'text-warning' : '') : c}">${c === 'b' ? `<b>${n0(v)}</b>` : n0(v)}</td>`; }).join('')}<td class="n"><b>${fmt(tot)}</b></td></tr>`; }).join('')).join(''), { max: false })}</div>`
      : empty('مفيش تحميل اليوم ده', 'اكتب التحميل في «ورقة التوزيع»', 'box')}</div>`;
  } else if (view === 'day' && (sessionStorage.dayTo || '') > d) {
    // تقفيل كذا يوم على بعض: بايت أول يوم + شراء وبيع ونافق كل الأيام − راجع وباقي مخزن آخر يوم
    // (الراجع بتاع كل يوم بيرجع المخزن ويتباع تاني، فهو داخل في بيع اليوم اللي بعده)
    const to = sessionStorage.dayTo, days = []; for (let x = d; x <= to && days.length < 31; x = addDays(x, 1)) days.push(x);
    const all = await Promise.all(days.map(x => q(sb.rpc('day_summary', { d: x }))));
    const M = new Map();
    all.forEach((rs, k) => rs.forEach(r => { const m = M.get(r.product_id) || { product_id: r.product_id, grp: r.grp, carry: 0, bought: 0, sold: 0, ret: 0, dead: 0, left_qty: 0 };
      if (k === 0) m.carry = +r.carry; m.bought += +r.bought; m.sold += +r.sold; m.dead += +r.dead;
      if (k === days.length - 1) { m.ret = +r.ret; m.left_qty = +r.left_qty || 0; } m.grp = r.grp; M.set(r.product_id, m); }));
    const src = [...M.values()].map(m => ({ ...m, short: m.carry + m.bought - m.sold - m.dead - m.ret - m.left_qty }));
    body = `<div class="page-section" id="drange"><div class="section-title">تقفيل من ${d} لحد ${to} <small>(${days.length} أيام على بعض)</small><span class="sp"></span>
        <label class="muted" style="font-size:13px">لحد <input type="date" id="dto" value="${to}" style="width:160px"></label><button class="btn btn-ghost btn-sm" id="dto0">يوم واحد بس</button>
        <button class="btn btn-ghost btn-sm" id="dpp">${ico('print')} طباعة</button></div>
      <div class="alert alert-info" style="margin-bottom:10px">البايت = بايت ${d} بس. الشراء والبيع والنافق = مجموع الأيام كلها. الراجع وباقي المخزن = بتوع ${to} بس، لأن راجع كل يوم بيرجع المخزن ويتباع تاني في اليوم اللي بعده.<br>
        العجز = بايت أول يوم + الشراء − البيع − النافق − راجع آخر يوم − باقي مخزن آخر يوم. علشان تعدّل بايت أو باقي مخزن، افتح اليوم ده لوحده.</div>
      ${dayCloseHTML(src, true, birds)}</div>`;
  } else if (view === 'day') {
    // تقفيل اليوم (052): بايت بإيدك + شراء + بيع من الفواتير + راجع ونافق من ورق المناديب. صوري، مبيحرّكش المخزن
    const [live, dcl] = await Promise.all([q(sb.rpc('day_summary', { d })), q(sb.from('day_closes').select('*').eq('biz_date', d).eq('status', 'closed').limit(1))]);
    // 21/12: حتى لو اليوم مقفول الأرقام بتتعرض لايف (تعديل فاتورة بعد التقفيل بيبان على طول)، واللقطة المتثبّتة بتتقارن بيها
    const shut = dcl[0], src = shut && !live.length ? shut.summary : live;
    const DF = [['carry', 'البايت'], ['bought', 'الشراء'], ['sold', 'البيع'], ['ret', 'الراجع'], ['dead', 'النافق'], ['left_qty', 'الباقي في المخزن']];
    const chg = shut && live.length ? (() => { const old = new Map((shut.summary || []).map(r => [r.product_id, r])), o = [];
      live.forEach(r => { const x = old.get(r.product_id) || {}; DF.forEach(([f, t]) => { if (Math.abs((+x[f] || 0) - (+r[f] || 0)) > 1e-9) o.push(`${t} ${esc(prod(r.product_id)?.name || '')}: ${fmt(+x[f] || 0)} ← ${fmt(+r[f] || 0)}`); }); });
      return o; })() : [];
    body = `<div class="page-section"><div class="section-title">تقفيل يوم ${d} ${shut ? badge('approved', 'مقفول') : badge('pending', 'مفتوح، الأرقام لايف')}<span class="sp"></span>
        <label class="muted" style="font-size:13px" title="لتقفيل كذا يوم على بعض">لحد <input type="date" id="dto" value="${d}" min="${d}" style="width:160px"></label>
        ${isMgr() ? '<button class="btn btn-ghost btn-sm" id="dgrp">المجموعات</button>' : ''}<button class="btn btn-ghost btn-sm" id="dpp">${ico('print')} طباعة</button>
        ${shut ? '<button class="btn btn-ghost btn-sm" id="dreo">فتح التقفيل</button>' : '<button class="btn btn-success btn-sm" id="dcls">تقفيل اليوم</button>'}</div>
      ${shut ? `<div class="alert alert-success" style="margin-bottom:10px">اتقفل ${tm(shut.closed_at)} بواسطة ${esc(uname(shut.closed_by))}. الأرقام اللي قدامك لايف من الفواتير والورق دلوقتي.</div>
        ${chg.length ? `<div class="alert alert-warn" style="margin-bottom:10px"><b>اتعدّل بعد التقفيل:</b> ${chg.join(' · ')}<br><small>(الرقم القديم وقت التقفيل ← الرقم دلوقتي)</small></div>` : ''}` : ''}
      ${dayCloseHTML(src, !!shut, birds)}
      <div class="muted" style="margin-top:8px;font-size:13px">البايت بتكتبه بإيدك وبيتحفظ أول ما تسيب الخانة. الشراء والبيع من كل الفواتير، والراجع والنافق من ورق المناديب. «باقي في المخزن» بتكتبه بإيدك برضه. العجز = بايت + شراء − بيع − راجع − نافق − باقي في المخزن. التقفيل صوري ومبيحرّكش المخزن. <span id="dcsave"></span></div></div>`;
  } else if (view === 'hist') {
    // كل ورقة اتكتب فيها راجع أو نافق: التاريخ والمندوب والصنف (الصافي بعد أي تعديل أو إلغاء)
    const hf = sessionStorage.drvHF || addDays(today(), -30), ht = sessionStorage.drvHT || today();
    const hm = await q(sb.from('driver_moves').select('biz_date,driver_id,product_id,kind,qty').in('kind', ['dead', 'return']).eq('status', 'posted').gte('biz_date', hf).lte('biz_date', ht).order('biz_date', { ascending: false }));
    const G = new Map();
    hm.forEach(m => { const key = m.biz_date + '|' + m.driver_id + '|' + m.product_id; const g = G.get(key) || { d: m.biz_date, drv: m.driver_id, pr: m.product_id, ret: 0, dead: 0 };
      g[m.kind === 'dead' ? 'dead' : 'ret'] += +m.qty; G.set(key, g); });
    const hdrv = +(sessionStorage.drvHD || 0);
    const L = [...G.values()].filter(g => (g.ret || g.dead) && (!hdrv || g.drv === hdrv)).sort((a, b) => b.d.localeCompare(a.d) || pname(a.drv).localeCompare(pname(b.drv), 'ar'));
    const tr = L.reduce((t, g) => t + g.ret, 0), td = L.reduce((t, g) => t + g.dead, 0);
    // إجمالي كل صنف في المدة (وللمندوب المختار)، بترتيب أصناف الورقة
    const P = new Map(); L.forEach(g => { const x = P.get(g.pr) || { pr: g.pr, ret: 0, dead: 0, days: new Set() }; x.ret += g.ret; x.dead += g.dead; x.days.add(g.d + '|' + g.drv); P.set(g.pr, x); });
    const ord = birds.map(b => b.id), PS = [...P.values()].sort((a, b) => ((ord.indexOf(a.pr) + 1) || 999) - ((ord.indexOf(b.pr) + 1) || 999));
    const hdrs = [...new Set([...G.values()].map(g => g.drv))].sort((a, b) => pname(a).localeCompare(pname(b), 'ar'));
    body = `<div class="page-section"><div class="section-title">سجل الراجع والنافق <small>إجمالي كل صنف في المدة، وتحته التفصيل لكل ورقة. دوس على اسم المندوب يفتح ورقته</small><span class="sp"></span><button class="btn btn-ghost btn-sm" id="hpp">${ico('print')} طباعة</button></div>
      <div class="row" style="align-items:flex-end;flex-wrap:wrap;gap:8px"><div class="form-group" style="flex:0 0 170px"><label>من</label><input type="date" id="hf" value="${hf}"></div><div class="form-group" style="flex:0 0 170px"><label>لحد</label><input type="date" id="ht" value="${ht}"></div>
        <div class="form-group" style="flex:0 0 200px"><label>المندوب</label><select id="hd"><option value="0">كل المناديب</option>${hdrs.map(i => `<option value="${i}" ${i === hdrv ? 'selected' : ''}>${esc(pname(i))}</option>`).join('')}</select></div></div>
      <div id="hpr"><div class="stats"><div class="stat-card"><span class="lb">إجمالي الراجع</span><span class="v">${fmt(tr)}</span></div><div class="stat-card s-danger"><span class="lb">إجمالي النافق</span><span class="v text-danger">${fmt(td)}</span></div><div class="stat-card"><span class="lb">الراجع + النافق</span><span class="v">${fmt(tr + td)}</span></div></div>
      ${L.length ? `<div class="section-title" style="margin-top:10px">إجمالي كل صنف</div>` + table('<th>الصنف</th><th class="n">الراجع</th><th class="n">النافق</th><th class="n">الإجمالي</th><th class="n">عدد الأوراق</th>',
          PS.map(x => `<tr><td><b>${esc(prod(x.pr)?.name || '')}</b></td><td class="n">${n0(x.ret)}</td><td class="n text-danger">${n0(x.dead)}</td><td class="n"><b>${fmt(x.ret + x.dead)}</b></td><td class="n muted">${x.days.size}</td></tr>`).join(''),
          { max: false, foot: '' }).replace('</tbody>', `<tr class="tot"><td><b>الإجمالي</b></td><td class="n"><b>${fmt(tr)}</b></td><td class="n text-danger"><b>${fmt(td)}</b></td><td class="n"><b>${fmt(tr + td)}</b></td><td></td></tr></tbody>`)
        + `<details style="margin-top:14px"><summary class="section-title" style="cursor:pointer">التفصيل لكل ورقة (${L.length})</summary>` + table('<th>التاريخ</th><th>المندوب</th><th>الصنف</th><th class="n">الراجع</th><th class="n">النافق</th>', L.map(g => `<tr><td class="num">${g.d}</td><td><b class="click" data-hd="${g.d}" data-hv="${g.drv}">${esc(pname(g.drv))}</b></td><td>${esc(prod(g.pr)?.name || '')}</td><td class="n">${n0(g.ret)}</td><td class="n text-danger">${n0(g.dead)}</td></tr>`).join(''), { max: false }) + '</details>'
        : empty('مفيش راجع ولا نافق في المدة دي', 'اكتبهم في ورقة كل مندوب', 'box')}</div></div>`;
  } else if (drvView) {
    // ورقة المندوب زي الورقة الورق: المجموع، وتحته التوزيع على العملاء، وتحت خالص الراجع والنافق والباقي
    const dr = byId(S.people, drvView) || { name: '' }, mine = invs.filter(i => i.driver_id === drvView), cl = closed(drvView);
    const custs = [...new Set(mine.map(i => i.customer_id))].map(c => { const ids = mine.filter(i => i.customer_id === c).map(i => i.id);
      return { c, q: pid => ls.filter(l => l.product_id === pid && ids.includes(l.invoice_id)).reduce((t, l) => t + +l.qty, 0), nos: mine.filter(i => i.customer_id === c).map(i => i.invoice_no || '#' + i.id).join('، ') }; })
      .filter(x => birds.some(p => x.q(p.id)));
    const mv = moves.filter(m => m.driver_id === drvView);
    const inp = (k, p) => `<td style="padding:2px"><input class="ds" type="number" min="0" inputmode="numeric" data-f="${k}" data-p="${p.id}" value="${+R(drvView, p.id)[k] ? +R(drvView, p.id)[k] : ''}" ${cl ? 'disabled' : ''} style="width:52px;padding:4px;text-align:center"></td>`;
    const th = `<th style="min-width:120px">الاسم</th>${birds.map(p => `<th ${cellCss}><small>${esc(p.name)}</small></th>`).join('')}<th>ملاحظات</th>`;
    body = `<div class="page-section"><div class="section-title">ورقة توزيع ${esc(dr.name)} يوم ${d} ${cl ? badge('approved', 'مقفول') : badge('pending', 'مفتوح')}<span class="sp"></span>
        <button class="btn btn-ghost btn-sm" id="dsp">${ico('print')} طباعة</button>
        ${cl ? `<button class="btn btn-ghost btn-sm" data-reo="${drvView}">فتح التقفيل</button>` : `<button class="btn btn-primary btn-sm" id="dcalc">${ico('check')} حساب الورقة</button><button class="btn btn-success btn-sm" data-cls="${drvView}">تقفيل اليوم</button>`}</div>
      <div class="muted" style="margin-bottom:8px">صف «المجموع» = اللي حمّله الصبح، والصفوف تحته = اللي باعه لكل عميل من الفواتير. الراجع والنافق بيتحفظوا لوحدهم أول ما تكتب الرقم وتسيب الخانة. <span id="dsave"></span>${cl ? '<br><b class="text-danger">اليوم ده مقفول، فخانات الراجع والنافق مقفولة. علشان تكتبهم دوس «فتح التقفيل»، اكتبهم، وبعدين قفّل تاني.</b>' : ''}</div>
      <div id="dsh" class="tbl-wrap" style="overflow-x:auto"><table class="tbl sheet-grid"><thead><tr>${th}</tr></thead><tbody>
        <tr class="tot"><td><b>المجموع</b></td>${birds.map(p => { const v = +R(drvView, p.id).loaded; return `<td class="n">${v < 0 ? `<b class="text-danger">${fmt(v)}</b>` : n0(v) || '0'}</td>`; }).join('')}<td></td></tr>
        ${custs.map(x => `<tr><td>${esc(cname(x.c))}</td>${birds.map(p => `<td class="n">${n0(x.q(p.id))}</td>`).join('')}<td class="muted"><small>فاتورة ${esc(x.nos)}</small></td></tr>`).join('')}
        ${custs.length ? '' : `<tr><td colspan="${birds.length + 2}" class="muted" style="text-align:center">لسه مفيش فواتير بيع باسمه اليوم ده</td></tr>`}
        <tr class="tot"><td><b>إجمالي التوزيع</b></td>${birds.map(p => `<td class="n">${n0(R(drvView, p.id).sold)}</td>`).join('')}<td></td></tr>
        <tr><td><b>الراجع</b></td>${birds.map(p => inp('ret', p)).join('')}<td></td></tr>
        <tr><td><b class="text-danger">النافق</b></td>${birds.map(p => inp('dead', p)).join('')}<td></td></tr>
        <tr class="tot"><td><b>الباقي معاه</b></td>${birds.map(p => `<td class="n" data-rem="${p.id}"></td>`).join('')}<td></td></tr>
        <tr class="tot grem"><td><b>الباقي بالمجموعات</b><br><small class="muted">الأصناف اللي بتتحسب على بعض</small></td>${grpRuns(birds).map(r => `<td class="n" colspan="${r.ids.length}" data-grem="${r.ids.join(',')}" style="${r.g ? 'background:#eef4ff;border-inline:2px solid #94a3b8' : ''}"></td>`).join('')}<td></td></tr>
      </tbody></table></div>
      ${mv.length ? `<details style="margin-top:14px"><summary class="section-title" style="cursor:pointer">سجل الحركات (${mv.length})</summary>` + table('<th>الوقت</th><th>النوع</th><th>الصنف</th><th class="n">العدد</th><th>السبب</th><th>سجّلها</th><th></th>', mv.map(m => `<tr class="${m.status === 'cancelled' ? 'faint' : ''}"><td class="num">${tm(m.created_at)}</td><td>${DMV_AR[m.kind]}</td><td>${esc(prod(m.product_id)?.name || '')}</td><td class="n">${fmt(m.qty)}</td><td><small>${esc(m.reason || '')}${m.status === 'cancelled' ? ` <span class="text-danger">(اتلغت: ${esc(m.cancel_reason || '')})</span>` : ''}</small></td><td>${esc(uname(m.created_by))}</td>
          <td>${m.status === 'posted' && !cl ? `<button class="btn btn-ghost btn-sm text-danger" data-cxm="${m.id}">إلغاء</button>` : ''}</td></tr>`).join(''), { max: false }) + '</details>' : ''}</div>`;
  }
  el.innerHTML = head + body;
  $('#dd').onchange = e => { sessionStorage.drvDate = e.target.value; route(); };
  // المجاميع في ورقة التوزيع بتتحسب وإنت بتكتب
  const sums = () => { let all = 0;
    const ws = p => Number(String($(`[data-ws="${p.id}"]`, el)?.textContent || '').replace(/,/g, '')) || 0;
    birds.forEach(p => { const v = $$(`.sg[data-p="${p.id}"]`, el).reduce((t, i) => t + (Number(i.value) || 0), 0) + ws(p); all += v; const c = $(`[data-ct="${p.id}"]`, el); if (c) c.textContent = v ? fmt(v) : '0'; });
    drivers.forEach(dr => { const c = $(`[data-rt="${dr.id}"]`, el); if (c) c.textContent = fmt($$(`.sg[data-d="${dr.id}"]`, el).reduce((t, i) => t + (Number(i.value) || 0), 0)); });
    const a = $('[data-ct="all"]', el); if (a) a.textContent = fmt(all);
    // الوارد والمتبقي (ورقة المخزن)
    if (!$('#msin', el)) return; let ia = 0, ra = 0;
    birds.forEach(p => { const iv = $$(`.mi[data-p="${p.id}"]`, el).reduce((t, i) => t + (Number(i.value) || 0), 0), lv = $$(`.sg[data-p="${p.id}"]`, el).reduce((t, i) => t + (Number(i.value) || 0), 0) + ws(p);
      ia += iv; ra += iv - lv; const c = $(`[data-it="${p.id}"]`, el); if (c) c.textContent = iv ? fmt(iv) : '0';
      const r = $(`[data-rm="${p.id}"]`, el); if (r) r.innerHTML = iv - lv ? `<b class="${iv - lv < 0 ? 'text-danger' : 'text-warning'}">${fmt(iv - lv)}</b>` : (iv || lv ? '<span class="text-success">0</span>' : ''); });
    $$('[data-irt]', el).forEach(c => { c.textContent = fmt($$(`.mi[data-r="${c.dataset.irt}"]`, el).reduce((t, i) => t + (Number(i.value) || 0), 0)); });
    const ic = $('[data-it="all"]', el); if (ic) ic.textContent = fmt(ia);
    const rc = $('[data-rm="all"]', el); if (rc) rc.innerHTML = `<b class="${ra < 0 ? 'text-danger' : ''}">${fmt(ra)}</b>`; };
  $('#msdrv', el) && ($('#msdrv', el).onchange = e => { const id = +e.target.value; if (!id || !drvRowHTML) return; const dr = byId(S.people, id); if (!dr) return;
    const k = 'drvShow:' + d, l = JSON.parse(sessionStorage[k] || '[]'); if (!l.includes(id)) sessionStorage[k] = JSON.stringify([...l, id]);
    const t = document.createElement('tbody'); t.innerHTML = drvRowHTML(dr); const tr = t.firstElementChild; e.target.closest('tr').before(tr);
    e.target.selectedOptions[0].remove(); e.target.value = ''; sums(); $('.sg', tr)?.focus(); });
  if ($('#shg')) { sums(); el.addEventListener('input', e => { if (e.target.matches('.sg,.mi,.mil')) { S.dirty = true; sums(); } });
    // Enter ينزل للخانة اللي تحتها زي الإكسل
    el.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('.sg,.mi')) return; e.preventDefault();
      const all = $$(e.target.classList.contains('mi') ? '.mi' : '.sg', el), i = all.indexOf(e.target), nx = all[i + birds.length]; (nx || all[(i % birds.length) + 1])?.focus(); }); }
  const remCell = (v, any) => v ? `<b class="${v < 0 ? 'text-danger' : 'text-warning'}">${fmt(v)}</b>` : (any ? '<span class="text-success">0</span>' : '');
  const calcGrp = () => $$('[data-grem]', el).forEach(c => { const ids = c.dataset.grem.split(',').map(Number);
    const v = ids.reduce((t, id) => t + +R(drvView, id).loaded - +R(drvView, id).sold - (Number($(`.ds[data-f="dead"][data-p="${id}"]`, el)?.value) || 0) - (Number($(`.ds[data-f="ret"][data-p="${id}"]`, el)?.value) || 0), 0);
    const any = ids.some(id => +R(drvView, id).loaded || +R(drvView, id).sold);
    c.innerHTML = (ids.length > 1 && any ? `<small class="muted">${esc(prod(ids[0])?.sheet_group || '')}</small><br>` : '') + remCell(v, any); });
  const calcRem = () => (calcGrp(), birds.forEach(p => { const c = $(`[data-rem="${p.id}"]`, el); if (!c) return; const g = k => Number($(`.ds[data-f="${k}"][data-p="${p.id}"]`, el)?.value) || 0;
    const v = +R(drvView, p.id).loaded - +R(drvView, p.id).sold - g('dead') - g('ret'); c.innerHTML = v ? `<b class="${v < 0 ? 'text-danger' : 'text-warning'}">${fmt(v)}</b>` : (+R(drvView, p.id).loaded ? '<span class="text-success">0</span>' : ''); }));
  if (drvView) { calcRem(); el.addEventListener('input', e => { if (e.target.classList.contains('ds')) { S.dirty = true; calcRem(); } });
    // حفظ تلقائي للراجع والنافق أول ما الخانة تتساب (عشان الرقم ميضيعش لو خرجت من الصفحة من غير «حساب الورقة»)
    let chain = Promise.resolve();
    const saveCell = pid => { const g = k => Number($(`.ds[data-f="${k}"][data-p="${pid}"]`, el)?.value) || 0, c = { product_id: pid, dead: g('dead'), ret: g('ret') };
      const r0 = R(drvView, pid); if (c.dead === +r0.dead && c.ret === +r0.ret) return;
      if (c.dead < 0 || c.ret < 0) return toast('مفيش أعداد بالسالب', 'err');
      const st = $('#dsave', el); if (st) st.innerHTML = '<span class="text-warning">بيتحفظ…</span>';
      chain = chain.then(async () => { try { await q(sb.rpc('set_driver_sheet', { p_date: d, p_driver: drvView, p: [c] }));
        let r = rows.find(x => x.driver_id === drvView && x.product_id === pid); if (!r) rows.push(r = { driver_id: drvView, product_id: pid, loaded: 0, sold: 0, dead: 0, ret: 0, remaining: 0 });
        r.dead = c.dead; r.ret = c.ret; r.remaining = +r.loaded - +r.sold - c.dead - c.ret;
        S.dirty = $$('.ds', el).some(i => (Number(i.value) || 0) !== +R(drvView, +i.dataset.p)[i.dataset.f]);
        if (st) st.innerHTML = `<b class="text-success">✓ اتحفظ ${esc(prod(pid)?.name || '')}</b>`; } catch (er) { if (st) st.innerHTML = '<b class="text-danger">محفظش، دوس «حساب الورقة»</b>'; } }); };
    el.addEventListener('change', e => { if (e.target.classList.contains('ds')) saveCell(+e.target.dataset.p); }); }
  // تحديث خانات «تقفيل اليوم» في مكانها: الخلية اللي اتغيرت بس هي اللي بتتبدّل، والخانة اللي إنت واقف فيها متتلمسش
  const patchDay = async () => {
    const fresh = await q(sb.rpc('day_summary', { d })), tmp = document.createElement('div'); tmp.innerHTML = dayCloseHTML(fresh, false, birds);
    const sel = '.dayc-stats b, .dayc td', oc = $$(sel, $('#dcp', el) || el), nc = $$(sel, tmp);
    if (!oc.length || oc.length !== nc.length) { if (!document.activeElement?.matches('input,textarea,select') && !$('.modal-bg')) route(); return; }
    oc.forEach((o, k) => { const n = nc[k], oi = $('input', o), ni = $('input', n);
      if (oi && ni) { if (oi !== document.activeElement && oi.value !== ni.value) oi.value = ni.value; }
      else if (o.innerHTML !== n.innerHTML) o.innerHTML = n.innerHTML; });
  };
  if (view === 'day') {
    $$('.dc,.dl', el).forEach(i => i.onchange = async () => { const st = $('#dcsave', el); if (st) st.innerHTML = '<span class="text-warning">بيتحفظ…</span>';
      const k = i.classList.contains('dl') ? 'left' : 'qty';
      try { await q(sb.rpc('set_day_carry', { p_date: d, p: [{ product_id: +i.dataset.p, [k]: Number(i.value) || 0 }] })); await patchDay();
        if (st) st.innerHTML = `<b class="text-success">✓ اتحفظ ${esc(prod(+i.dataset.p)?.name || '')}</b>`; } catch { if (st) st.innerHTML = '<b class="text-danger">محفظش</b>'; } });
    $('#dpp').onclick = () => printSheet($('#drange') ? `تقفيل من ${d} لحد ${sessionStorage.dayTo}` : 'تقفيل يوم ' + d, $('#dcp').innerHTML);
    $('#dto') && ($('#dto').onchange = e => { const v = e.target.value; if (v && v > d) sessionStorage.dayTo = v; else delete sessionStorage.dayTo; route(); });
    $('#dto0') && ($('#dto0').onclick = () => { delete sessionStorage.dayTo; route(); });
    $('#dcls') && ($('#dcls').onclick = async () => { const r = await ask('تقفيل يوم ' + d, 'الأرقام هتتثبّت زي ما هي دلوقتي (من غير حركة مخزن). المحاسب يقدر يفتحه تاني. اكتب ملاحظة لو حابب:', { ok: 'تقفيل', input: 'ملاحظة' }); if (r === null || r === false) return;
      await q(sb.rpc('close_day', { p_date: d, p_notes: r || null })); toast('اتقفل يوم ' + d); route(); });
    $('#dreo') && ($('#dreo').onclick = async () => { const r = await ask('فتح تقفيل يوم ' + d, 'الأرقام هترجع لايف. اكتب السبب:', { ok: 'فتح', input: 'السبب' }); if (!r) return;
      await q(sb.rpc('reopen_day', { p_date: d, p_reason: r })); toast('اتفتح التقفيل'); route(); });
    $('#dgrp') && ($('#dgrp').onclick = () => modal({ title: 'الأصناف اللي بتتحسب على بعض', body: '<p class="muted">الأصناف اللي ليها نفس اسم المجموعة بتتجمع في سطر إجمالي واحد. سيبها فاضية لو الصنف لوحده.</p>' + birds.map(b => `<div class="row" style="align-items:center;gap:8px;padding:3px 0"><span style="flex:1">${esc(b.name)}</span><input data-g="${b.id}" value="${esc(b.sheet_group || '')}" style="flex:1" placeholder="لوحده"></div>`).join(''), foot: '<button class="btn btn-primary" data-x>تمام</button>' },
      m => { m.addEventListener('change', async ev => { const id = +ev.target.dataset.g; if (!id) return; await q(sb.rpc('set_sheet_group', { p_id: id, p_group: ev.target.value })); const pp = prod(id); if (pp) pp.sheet_group = ev.target.value.trim() || null; toast('اتحفظ'); });
        m.addEventListener('click', ev => { if (ev.target.closest('[data-x]')) setTimeout(route, 50); }); }));
    // لايف: يتحدّث كل 20 ثانية طول ما اليوم مفتوح ومحدش بيكتب
    // لايف: كل 20 ثانية الأرقام بس بتتحدّث في مكانها (من غير ما الصفحة تترسم تاني ولا اللي بتكتبه يضيع)
    if (!$('#dreo') && !$('#drange')) { const iv = setInterval(() => { if (!el.isConnected || sessionStorage.drvView !== 'day' || sessionStorage.drvDate && sessionStorage.drvDate !== d) return clearInterval(iv);
      if (!document.hidden) patchDay().catch(() => {}); }, 20000); }
  }
  if ($('#hf')) { $('#hf').onchange = e => { sessionStorage.drvHF = e.target.value; route(); }; $('#ht').onchange = e => { sessionStorage.drvHT = e.target.value; route(); };
    $('#hd').onchange = e => { sessionStorage.drvHD = e.target.value; route(); };
    $('#hpp').onclick = () => { const x = $('#hpr').cloneNode(true); $$('details', x).forEach(dt => dt.setAttribute('open', '')); printReport('سجل الراجع والنافق', `من ${$('#hf').value} لحد ${$('#ht').value}${+$('#hd').value ? ' — ' + pname(+$('#hd').value) : ''}`, x.innerHTML.replace(/<summary[^>]*>([\s\S]*?)<\/summary>/g, '<h3>$1</h3>')); }; }
  const showLeft = async () => { const v = +$('#mdrv')?.value; if ($('#mleft')) $('#mleft').textContent = v ? await driverLeftText(v, d) : ''; };
  if ($('#mdrv')) { $('#mdrv').onchange = showLeft; showLeft(); }
  const printSheet = (title, html) => printReport(title, 'يوم ' + d, '<div class="land-sheet">' + html.replace(/<input[^>]*value="([^"]*)"[^>]*>/g, '$1').replace(/<button[^>]*>.*?<\/button>/g, '').replace(/<details[^>]*>[\s\S]*<\/details>/g, '') + '</div>', { landscape: true });
  $('#shp') && ($('#shp').onclick = () => printSheet('ورقة تسليم الكتاكيت للمناديب', $('#shg').outerHTML));
  $('#rpp') && ($('#rpp').onclick = () => printSheet('الكشف التفصيلي للمناديب', $('#rpt').innerHTML));
  $('#dsp') && ($('#dsp').onclick = () => printSheet('ورقة توزيع ' + pname(drvView), $('#dsh').innerHTML));
  el.onclick = async e => {
    const hv = e.target.closest('[data-hv]');
    if (hv) { sessionStorage.drvDate = hv.dataset.hd; sessionStorage.drvView = hv.dataset.hv; return route(); }
    const v = e.target.closest('[data-v]');
    if (v) { if (S.dirty && (view === 'sheet' || drvView) && !(await ask('ورقة التوزيع', 'في أعداد اتكتبت ومتحفظتش. تسيبها؟', { ok: 'أيوه', danger: true }))) return; S.dirty = false; sessionStorage.drvView = v.dataset.v; return route(); }
    if (e.target.closest('#shs')) return busy(e.target.closest('#shs'), async () => {
      const cells = $$('.sg:not([disabled])', el).filter(i => (Number(i.value) || 0) !== (Number(R(+i.dataset.d, +i.dataset.p).loaded) || 0))
        .map(i => ({ driver_id: +i.dataset.d, product_id: +i.dataset.p, qty: Number(i.value) || 0 }));
      const insNow = msInputs(), insChanged = JSON.stringify(insNow) !== JSON.stringify((S._ms?.ins || []).filter(r => (r.label || '').trim() || Object.keys(r.q || {}).length));
      if (!cells.length && !insChanged) return toast('مفيش تغيير', 'warn');
      if (cells.some(c => c.qty < 0) || insNow.some(r => Object.values(r.q).some(v => v < 0))) return toast('مفيش أعداد بالسالب', 'err');
      if (insChanged) await q(sb.rpc('set_main_sheet_inputs', { p_date: d, p: insNow }));
      if (cells.length) await q(sb.rpc('set_driver_loads', { p_date: d, p: cells }));
      S.dirty = false; toast('اتحفظت الورقة'); route(); });
    if (e.target.closest('#msadd')) { const k = $$('.mir', el).length, tb = $('#msin', el), t = document.createElement('tbody'); t.innerHTML = msRow({ label: '', q: {} }, k); tb.append(t.firstElementChild); $(`.mil[data-r="${k}"]`, el)?.focus(); return; }
    if (e.target.closest('#mscls')) { if (S.dirty) return toast('احفظ الورقة الأول', 'warn');
      const r = await ask('تقفيل ورقة ' + d, `المتبقي (الوارد − التحميل): <b>${esc($('[data-rm="all"]', el)?.textContent || '0')}</b><br>اكتب ملاحظة لو حابب:`, { ok: 'تقفيل', input: 'ملاحظة' }); if (r === null || r === false) return;
      await q(sb.rpc('close_main_sheet', { p_date: d, p_notes: r || null })); toast('اتقفلت الورقة'); return route(); }
    if (e.target.closest('#msreo')) { const r = await ask('فتح ورقة ' + d, 'اكتب السبب:', { ok: 'فتح', input: 'السبب' }); if (!r) return;
      await q(sb.rpc('reopen_main_sheet', { p_date: d, p_reason: r })); toast('اتفتحت الورقة'); return route(); }
    if (e.target.closest('#dcalc')) return busy(e.target.closest('#dcalc'), async () => {
      const cells = birds.map(p => { const g = k => Number($(`.ds[data-f="${k}"][data-p="${p.id}"]`, el)?.value) || 0; return { product_id: p.id, dead: g('dead'), ret: g('ret') }; })
        .filter(c => c.dead !== +R(drvView, c.product_id).dead || c.ret !== +R(drvView, c.product_id).ret);
      if (cells.some(c => c.dead < 0 || c.ret < 0)) return toast('مفيش أعداد بالسالب', 'err');
      if (cells.length) await q(sb.rpc('set_driver_sheet', { p_date: d, p_driver: drvView, p: cells }));
      S.dirty = false; toast(cells.length ? 'اتحسبت الورقة واتحفظ الراجع والنافق' : 'الورقة محسوبة'); route(); });
    if (e.target.closest('#mngd')) { const all = S.people.filter(p => p.kind === 'driver' && p.active);
      return modal({ title: 'المناديب اللي في ورقة التوزيع', body: `<p class="muted">اللي مش متعلّم مش هيظهر في ورقة التوزيع (حساباته القديمة زي ما هي).</p>` + all.map(p => `<label style="display:flex;gap:8px;align-items:center;padding:6px 0"><input type="checkbox" data-bs="${p.id}" ${p.birds_sheet !== false ? 'checked' : ''}> ${esc(p.name)}</label>`).join(''),
        foot: '<button class="btn btn-primary" data-x>تمام</button>' }, m => { m.addEventListener('change', async ev => { const id = +ev.target.dataset.bs; if (!id) return;
          await q(sb.rpc('set_birds_sheet', { p_id: id, p_on: ev.target.checked })); const pp = byId(S.people, id); if (pp) pp.birds_sheet = ev.target.checked; toast('اتحفظ'); }); m.addEventListener('click', ev => { if (ev.target.closest('[data-x]')) setTimeout(route, 50); }); }); }
    if (e.target.closest('#addb')) { const nm = await ask('إضافة صنف طيور', 'اسم الصنف الجديد (هيتحط في آخر الورقة):', { ok: 'إضافة', input: 'مثلًا: نعام' }); if (!nm) return;
      await q(sb.rpc('add_bird_product', { p_name: nm })); await loadRefs(); toast('اتضاف ' + nm); return route(); }
    const kb = e.target.closest('[data-k]');
    if (kb) { const drv = +$('#mdrv').value, pr = +$('#mpr').value, n = Number($('#mq').value);
      if (!drv) { $('#mdrv').focus(); return toast('اختار المندوب', 'err'); }
      if (!(n > 0)) { $('#mq').focus(); return toast('اكتب العدد', 'err'); }
      const k = kb.dataset.k;
      if (!(await ask(DMV_AR[k], `${DMV_AR[k]} <b class="num">${fmt(n)}</b> ${esc(prod(pr)?.name)} ${k === 'load' ? 'على' : 'من'} <b>${esc(pname(drv))}</b>`, { ok: 'تسجيل', danger: k === 'dead' }))) return;
      return busy(kb, async () => { await q(sb.rpc('add_driver_move', { p: { biz_date: d, driver_id: drv, product_id: pr, kind: k, qty: n, reason: $('#mr').value.trim() } }));
        toast(`اتسجل ${DMV_AR[k]} ${fmt(n)} لـ ${pname(drv)}`); route(); }); }
    const cx = e.target.closest('[data-cxm]');
    if (cx) { const r = await ask('إلغاء الحركة', 'اكتب السبب (هيتسجل باسمك):', { ok: 'إلغاء الحركة', danger: true, input: 'السبب' }); if (!r) return;
      await q(sb.rpc('cancel_driver_move', { p_id: +cx.dataset.cxm, p_reason: r })); toast('اتلغت الحركة'); return route(); }
    const cls = e.target.closest('[data-cls]');
    if (cls && drvView === +cls.dataset.cls) {
      // قبل التقفيل: احفظ أي راجع/نافق مكتوب في الورقة ولسه متحفظش (كان بيضيع لو دوست «تقفيل» على طول)
      const pend = birds.map(p => { const g = k => Number($(`.ds[data-f="${k}"][data-p="${p.id}"]`, el)?.value) || 0; return { product_id: p.id, dead: g('dead'), ret: g('ret') }; })
        .filter(c => c.dead !== +R(drvView, c.product_id).dead || c.ret !== +R(drvView, c.product_id).ret);
      if (pend.some(c => c.dead < 0 || c.ret < 0)) return toast('مفيش أعداد بالسالب', 'err');
      if (pend.length) { await q(sb.rpc('set_driver_sheet', { p_date: d, p_driver: drvView, p: pend }));
        pend.forEach(c => { let r = rows.find(x => x.driver_id === drvView && x.product_id === c.product_id); if (!r) rows.push(r = { driver_id: drvView, product_id: c.product_id, loaded: 0, sold: 0, dead: 0, ret: 0, remaining: 0 });
          r.dead = c.dead; r.ret = c.ret; r.remaining = +r.loaded - +r.sold - c.dead - c.ret; });
        S.dirty = false; toast('اتحفظ الراجع والنافق'); } }
    if (cls) { const id = +cls.dataset.cls, sh = rows.filter(r => r.driver_id === id && +r.remaining);
      const r = await ask('تقفيل يوم ' + pname(id), sh.length ? `لسه معاه: ${sh.map(x => `<b>${esc(prod(x.product_id)?.name)} ${fmt(x.remaining)}</b>`).join('، ')}<br>الفرق الإجمالي: <b class="${sh.reduce((t, x) => t + +x.remaining, 0) > 0 ? 'text-danger' : 'text-warning'}">${fmt(sh.reduce((t, x) => t + +x.remaining, 0))}</b> (موجب = عجز، سالب = زيادة).<br>التقفيل صوري للمراجعة بس، مبيحرّكش المخزن.<br>اكتب ملاحظة التقفيل:` : 'الحساب مظبوط (مفيش باقي). اكتب ملاحظة لو حابب:', { ok: 'تقفيل', danger: !!sh.length, input: 'ملاحظة' });
      if (!r) return; await q(sb.rpc('close_driver_day', { p_date: d, p_driver: id, p_notes: r })); toast('اتقفل يوم ' + pname(id)); return route(); }
    const reo = e.target.closest('[data-reo]');
    if (reo) { const id = +reo.dataset.reo; const r = await ask('فتح تقفيل ' + pname(id), 'الورقة هتتفتح للتعديل (مفيش حركة مخزن). اكتب السبب:', { ok: 'فتح', input: 'السبب' }); if (!r) return;
      await q(sb.rpc('reopen_driver_day', { p_date: d, p_driver: id, p_reason: r })); toast('اتفتح التقفيل'); route(); }
  };
};
// =====================================================================
// النقديات: نقدية السواق آخر اليوم (زي شيت النقدية) — كل عميل اداله كام + المصروفات، والباقي يدخل الخزنة
// =====================================================================
// خزن/محافظ/بنوك من غير العهد
const cashAccOptions = (sel = defAccount()) => Object.entries(ACC_KIND).map(([k, v]) => { const xs = (S.accounts || []).filter(a => a.active && a.kind === k);
  return xs.length ? `<optgroup label="${v}">${xs.map(a => `<option data-acc value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : ''; }).join('');
const daysAgo = d => Math.round((new Date(today()) - new Date(d)) / 864e5);

SCREENS.dcash = async (el) => {
  await loadRefs();
  const tab = sessionStorage.dcTab || 'entry';
  const d = sessionStorage.dcDate || today(), drv = +sessionStorage.dcDrv || null;
  const tabs = `<div class="ptabs">${[['entry', 'مطابقة الدفتر'], ['pending', 'النقديات المعلّقة'], ['sheet', 'شيت النقدية']].map(([k, v]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${v}<span id="tb-${k}"></span></button>`).join('')}</div>`;
  const pend = await q(sb.from('driver_cash').select('*').eq('status', 'posted').is('delivered_at', null).order('biz_date'));
  const setTab = () => { el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { sessionStorage.dcTab = b.dataset.tab; route(); });
    const n = new Set(pend.map(p => p.driver_id)).size; if (n) $('#tb-pending').innerHTML = ` <span class="status-badge st-pending">${n}</span>`; };

  // ---------- النقديات المعلّقة ----------
  if (tab === 'pending') {
    const byDrv = [...new Set(pend.map(p => p.driver_id))].map(id => ({ id, xs: pend.filter(p => p.driver_id === id) }));
    const bal = await q(sb.from('v_account_balance').select('holder_id,balance').eq('kind', 'custody'));
    const done = await q(sb.from('driver_cash').select('*').eq('status', 'posted').not('delivery_id', 'is', null).order('delivered_at', { ascending: false }).limit(60));
    const groups = [...new Map(done.map(x => [x.driver_id + '|' + x.delivered_at, x])).values()].slice(0, 15);
    el.innerHTML = tabs + `<div class="page-section"><div class="section-title">نقديات السواق حصّلها ولسه مسلّمهاش</div>
      <div class="muted" style="margin-bottom:10px">هنا بس الفلوس اللي المحاسب أكّد إن السواق حصّلها فعلًا من العملاء. أي فاتورة متكتبش لها دفع بتفضل آجل على العميل، مش على السواق.</div>
      ${byDrv.length ? byDrv.map(g => { const old = Math.max(...g.xs.map(x => daysAgo(x.biz_date))), sum = g.xs.reduce((t, x) => t + +x.net, 0), b = bal.find(x => x.holder_id === g.id);
        return `<div class="card-box" data-drv="${g.id}" style="border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:12px">
          <div class="row" style="align-items:center"><b style="font-size:16px">${esc(pname(g.id))}</b>${old >= 2 ? badge('out', `بقاله ${old} أيام`) : old === 1 ? badge('pending', 'من امبارح') : badge('info', 'النهارده')}<span style="flex:1"></span>
            <span>المطلوب منه <b class="num">${money(sum)}</b></span>${b && Math.abs(+b.balance - sum) >= 0.01 ? `<small class="muted">(رصيد عهدته كلها ${money(b.balance)})</small>` : ''}</div>
          ${table('<th></th><th>اليوم</th><th class="n">التحصيل</th><th class="n">المصروفات</th><th class="n">الصافي</th><th>سجّلها</th>', g.xs.map(x => `<tr><td><input type="checkbox" class="pk" data-id="${x.id}" data-net="${x.net}" checked></td><td class="num">${x.biz_date} <small class="muted">${daysAgo(x.biz_date) ? `(${daysAgo(x.biz_date)} يوم)` : ''}</small></td>
            <td class="n">${money(x.collected)}</td><td class="n text-danger">${money(x.spent)}</td><td class="n"><b>${money(x.net)}</b></td><td>${esc(uname(x.created_by))}</td></tr>`).join(''), { max: false })}
          <div class="row" style="align-items:flex-end;margin-top:8px"><div class="form-group"><label>استلمت منه</label><input type="number" min="0" class="ram" value="${sum}"></div>
            <div class="form-group"><label>دخلت</label><select class="racc">${cashAccOptions()}</select></div><div class="form-group"><label>التاريخ</label><input type="date" class="rdt" value="${today()}"></div>
            <button class="btn btn-success" data-recv="${g.id}" style="flex:0 0 auto">${ico('check')} استلام النقدية</button></div><small class="rshort text-danger"></small></div>`; }).join('')
        : empty('مفيش نقديات معلّقة', 'كل السواقين سلّموا نقدياتهم')}</div>
      <div class="page-section"><div class="section-title">آخر استلامات</div>${groups.length ? table('<th>السواق</th><th>اتسلمت</th><th>الأيام</th><th class="n">المطلوب</th><th></th>', groups.map(x => { const xs = done.filter(y => y.driver_id === x.driver_id && y.delivered_at === x.delivered_at);
        return `<tr><td>${esc(pname(x.driver_id))}</td><td class="num">${dt(x.delivered_at)}</td><td class="num">${xs.map(y => y.biz_date).join('، ')}</td><td class="n">${money(xs.reduce((t, y) => t + +y.net, 0))}</td>
          <td><button class="btn btn-ghost btn-sm text-danger" data-undo="${x.driver_id}" data-at="${x.delivered_at}">إلغاء الاستلام</button></td></tr>`; }).join(''), { max: false }) : empty('لسه مفيش')}</div>`;
    setTab();
    el.addEventListener('change', e => { const box = e.target.closest('[data-drv]'); if (box && e.target.matches('.pk')) $('.ram', box).value = $$('.pk', box).filter(c => c.checked).reduce((t, c) => t + +c.dataset.net, 0); });
    el.addEventListener('input', e => { const box = e.target.closest('[data-drv]'); if (!box || !e.target.matches('.ram')) return; const due = $$('.pk', box).filter(c => c.checked).reduce((t, c) => t + +c.dataset.net, 0), a = Number(e.target.value) || 0;
      $('.rshort', box).textContent = due - a >= 0.01 ? `ناقص ${money(due - a)}: هيفضل عليه في عهدته لحد ما يسلّمه` : a - due >= 0.01 ? `زيادة ${money(a - due)} عن المطلوب` : ''; });
    el.onclick = async e => {
      const r = e.target.closest('[data-recv]');
      if (r) { const box = r.closest('[data-drv]'), ids = $$('.pk', box).filter(c => c.checked).map(c => +c.dataset.id), a = Number($('.ram', box).value);
        if (!ids.length) return toast('حدد الأيام اللي سلّمها', 'err'); if (!(a >= 0)) return toast('اكتب المبلغ', 'err');
        const due = $$('.pk', box).filter(c => c.checked).reduce((t, c) => t + +c.dataset.net, 0);
        if (!(await ask('استلام نقدية ' + pname(+r.dataset.recv), `المطلوب <b class="num">${money(due)}</b> · استلمت <b class="num">${money(a)}</b> في ${esc(accName(+$('.racc', box).value))}${due - a >= 0.01 ? `<br><span class="text-danger">الناقص ${money(due - a)} هيفضل عليه</span>` : ''}`, { ok: 'استلام' }))) return;
        return busy(r, async () => { await q(sb.rpc('deliver_driver_cash', { p_driver: +r.dataset.recv, p_ids: ids, p_account: +$('.racc', box).value, p_amount: a, p_date: $('.rdt', box).value, p_notes: null })); toast('اتسجل الاستلام'); route(); }); }
      const u = e.target.closest('[data-undo]');
      if (u) { const why = await ask('إلغاء الاستلام', 'الفلوس هتخرج من الخزنة والنقديات ترجع معلّقة على السواق. اكتب السبب:', { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!why) return;
        await q(sb.rpc('undo_driver_delivery', { p_driver: +u.dataset.undo, p_delivered_at: u.dataset.at, p_reason: why })); toast('اتلغى الاستلام'); route(); }
    };
    return;
  }

  // ---------- شيت النقدية (نفس شكل شيت النقدية القديم: عمود لكل سواق) ----------
  if (tab === 'sheet') {
    const sheets = await q(sb.from('driver_cash').select('*').eq('biz_date', d).eq('status', 'posted').order('id'));
    const ids = sheets.map(s => s.id);
    const [ps, xs, items] = ids.length ? await Promise.all([q(sb.from('customer_payments').select('cash_id,customer_id,invoice_id,amount').in('cash_id', ids).eq('status', 'posted')),
      q(sb.from('expenses').select('cash_id,item_id,amount').in('cash_id', ids).eq('status', 'posted')), q(sb.from('expense_items').select('id,name'))]) : [[], [], []];
    const cols = [...new Set(sheets.map(s => s.driver_id))].map(id => { const ss = sheets.filter(s => s.driver_id === id), sid = ss.map(s => s.id);
      return { id, ss, rows: [...ps.filter(p => sid.includes(p.cash_id)).map(p => [+p.amount, icname(p)]), ...xs.filter(x => sid.includes(x.cash_id)).map(x => [-x.amount, items.find(i => i.id === x.item_id)?.name || 'مصروف'])] }; });
    const n = Math.max(0, ...cols.map(c => c.rows.length));
    const st = c => c.ss.every(s => s.delivered_at) ? 'اتسلمت' : 'معلّقة';
    const grid = cols.length ? `<div class="table-wrap" style="max-height:none"><table class="data-table sheet-grid cash-sheet"><tbody>
      <tr class="tot">${cols.map(() => `<td>اليوم</td><td>${d}</td>`).join('')}</tr>
      <tr>${cols.map(c => `<td>المندوب</td><td><b>${esc(pname(c.id))}</b></td>`).join('')}</tr>
      <tr>${cols.map(c => `<td>المحاسب</td><td>${esc([...new Set(c.ss.map(s => uname(s.created_by)))].join('، '))}</td>`).join('')}</tr>
      <tr class="tot">${cols.map(c => `<td>الاجمالى</td><td class="num"><b>${money(c.ss.reduce((t, s) => t + +s.net, 0))}</b> <small>${st(c)}</small></td>`).join('')}</tr>
      ${Array.from({ length: n }, (_, i) => `<tr>${cols.map(c => { const r = c.rows[i]; return r ? `<td class="num ${r[0] < 0 ? 'text-danger' : ''}">${money(r[0])}</td><td>${esc(r[1])}</td>` : '<td></td><td></td>'; }).join('')}</tr>`).join('')}
      </tbody></table></div>` : empty('مفيش نقديات اليوم ده');
    el.innerHTML = tabs + `<div class="page-section"><div class="row" style="align-items:center"><input type="date" id="dcd" value="${d}" style="width:170px;flex:0 0 auto"><span style="flex:1"></span>
      ${cols.length ? `<span class="meta">الإجمالي <b class="num">${money(sheets.reduce((t, s) => t + +s.net, 0))}</b></span><button class="btn btn-info btn-sm" id="shpr" style="flex:0 0 auto">${ico('print')} طباعة</button>` : ''}</div>
      <div id="shg" style="margin-top:10px">${grid}</div></div>`;
    setTab();
    $('#dcd').onchange = e => { sessionStorage.dcDate = e.target.value; route(); };
    $('#shpr') && ($('#shpr').onclick = () => printReport('شيت النقدية', 'يوم ' + d, $('#shg').innerHTML, { landscape: cols.length > 3 }));
    return;
  }

  // ---------- مطابقة الدفتر: فاتورة فاتورة ----------
  const [items, vehicles, sheets] = await Promise.all([q(sb.from('expense_items').select('*').eq('active', true).order('name')), q(sb.from('vehicles').select('*').order('name')),
    q(sb.from('driver_cash').select('*').eq('biz_date', d).order('id'))]);
  let invs = [], ls = [], pays = [];
  if (drv) {
    invs = await q(sb.from('invoices').select('id,invoice_no,customer_id,discount,status,driver_paid').eq('biz_date', d).eq('driver_id', drv).neq('status', 'cancelled').order('id'));
    if (invs.length) [ls, pays] = await Promise.all([q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)),
      q(sb.from('customer_payments').select('invoice_id,amount').in('invoice_id', invs.map(i => i.id)).eq('status', 'posted').eq('kind', 'payment'))]);
  }
  const tot0 = i => linesTotal(ls.filter(l => l.invoice_id === i.id)) - Number(i.discount || 0);
  const paid0 = i => pays.filter(p => p.invoice_id === i.id).reduce((t, p) => t + +p.amount, 0);
  const itemOpts = `<option value="">البند</option>` + items.map(i => `<option value="${i.id}" data-v="${i.needs_vehicle ? 1 : 0}">${esc(i.name)}</option>`).join('');
  const vehOpts = `<option value="">العربية</option>` + vehicles.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('');
  const invRow = i => { const t = tot0(i), p = paid0(i), rem = t - p;
    return `<tr class="ir" data-inv="${i.id}" data-c="${i.customer_id}" data-rem="${rem}"><td class="num">${i.invoice_no || '#' + i.id}</td><td><b>${esc(icname(i))}</b>${i.status === 'pending' ? ' <small class="muted">(لسه متعتمدتش)</small>' : ''}</td>
      <td class="n">${money(t)}</td><td class="n">${p ? money(p) : '—'}</td><td class="n"><b>${rem > 0.009 ? money(rem) : '<span class="text-success">خالصة</span>'}</b></td>
      <td class="n">${+i.driver_paid ? `<span class="status-badge st-pending">${money(i.driver_paid)}</span>` : '—'}</td>
      <td><input class="pa" type="number" min="0" inputmode="decimal" style="width:120px" ${rem <= 0.009 ? 'placeholder="خالصة"' : ''} ${+i.driver_paid && !p && rem > 0.009 ? `value="${+i.driver_paid}"` : ''}></td><td>${rem > 0.009 ? `<button class="btn btn-ghost btn-sm" data-all title="دفع الباقي كله">كله</button>` : ''}</td></tr>`; };
  const payRow = () => `<tr class="pr"><td><input class="pc" placeholder="اسم العميل" autocomplete="off"></td><td><input class="pa" type="number" min="0" inputmode="decimal" style="width:120px"></td><td><input class="pn" placeholder="ملاحظة"></td><td><button class="icon-btn" data-rm title="شيل السطر">×</button></td></tr>`;
  const expRow = () => `<tr class="er"><td><select class="ei">${itemOpts}</select></td><td><select class="ev">${vehOpts}</select></td><td><input class="ea" type="number" min="0" inputmode="decimal" style="width:120px"></td><td><input class="en" placeholder="ملاحظة"></td><td><button class="icon-btn" data-rm title="شيل السطر">×</button></td></tr>`;
  const live = sheets.filter(s => s.status === 'posted');
  el.innerHTML = tabs + `<div class="page-header"><h2>مطابقة دفتر السواق</h2><input type="date" id="dcd" value="${d}" style="width:170px"><span class="sp"></span>
      <div class="meta"><span>${live.length} نقدية</span><span>تحصيل ${money(live.reduce((t, s) => t + +s.collected, 0))}</span><span class="text-danger">مصروفات ${money(live.reduce((t, s) => t + +s.spent, 0))}</span><span class="text-success">صافي ${money(live.reduce((t, s) => t + +s.net, 0))}</span></div></div>
    <div class="page-section">
      <div class="row" style="align-items:flex-end;flex-wrap:wrap"><div class="form-group"><label class="req">السواق</label><select id="dcv">${peopleOptions('driver', drv)}</select></div>
        <div class="form-group"><label class="req">الفلوس</label><select id="dca"><option value="">⏳ لسه مع السواق (معلّقة لحد ما يسلّمها)</option>${cashAccOptions()}</select></div>
        <div class="form-group" style="flex:2"><label>ملاحظات</label><input id="dcn"></div></div>
      ${drv ? `<div class="alert alert-info" style="margin:6px 0 10px">طابق الدفتر فاتورة فاتورة: اكتب كل فاتورة اتدفع منها كام. اللي اتكتب بيتسجل في ذمة العميل إنه دفع، و<b>اللي متكتبش له حاجة بيفضل آجل على العميل</b>.</div>
      <div class="section-title">فواتير ${esc(pname(drv))} يوم ${d} (${invs.length})</div>
      ${invs.length ? table('<th>رقم</th><th>العميل</th><th class="n">الفاتورة</th><th class="n">مدفوع قبل كده</th><th class="n">الباقي</th><th class="n">مكتوب مع الفاتورة</th><th>المدفوع المؤكد</th><th></th>', invs.map(invRow).join(''), { max: false }) : empty('مفيش فواتير عليه اليوم ده')}` : `<div class="alert alert-info">اختار السواق عشان تظهر فواتيره.</div>`}
      <div class="section-title" style="margin-top:12px">دفع من حساب قديم (مش من فواتير اليوم)</div>
      ${table('<th>العميل</th><th>دفع</th><th>ملاحظة</th><th></th>', payRow(), { max: false })}
      <button class="btn btn-ghost btn-sm" id="addp">${ico('plus')} سطر عميل</button>
      <div class="section-title" style="margin-top:12px">المصروفات (جاز، زيت، كارتة...)</div>
      ${table('<th>البند</th><th>العربية</th><th>المبلغ</th><th>ملاحظة</th><th></th>', expRow() + expRow(), { max: false })}
      <button class="btn btn-ghost btn-sm" id="adde">${ico('plus')} سطر مصروف</button>
      <div class="stats" style="margin-top:12px"><div class="stat-card s-ok"><span class="lb">المدفوع فعلًا</span><span class="v" id="sc">0</span></div><div class="stat-card s-danger"><span class="lb">المصروفات</span><span class="v" id="ss">0</span></div>
        <div class="stat-card s-info"><span class="lb">صافي النقدية</span><span class="v" id="sn">0</span></div><div class="stat-card s-warn"><span class="lb">يفضل آجل على العملاء</span><span class="v" id="sr">0</span></div></div>
      <div class="btn-row"><button class="btn btn-primary btn-lg" id="dcgo">${ico('check')} تأكيد المدفوع</button></div></div>
    <div class="page-section"><div class="section-title">نقديات اليوم ده<span class="sp"></span>${sheets.length ? `<button class="btn btn-ghost btn-sm" id="dcp">${ico('print')} طباعة</button>` : ''}</div>
      ${sheets.length ? `<div id="dct">${table('<th>#</th><th>السواق</th><th class="n">التحصيل</th><th class="n">المصروفات</th><th class="n">الصافي</th><th>الحالة</th><th>سجّلها</th><th></th>', sheets.map(s => `<tr class="${s.status === 'cancelled' ? 'faint' : 'click'}" data-sh="${s.id}"><td class="num">${s.id}</td><td><b>نقدية ${esc(pname(s.driver_id))}</b>${s.status === 'cancelled' ? ` <span class="text-danger">(اتلغت: ${esc(s.cancel_reason || '')})</span>` : ''}</td>
        <td class="n">${money(s.collected)}</td><td class="n text-danger">${money(s.spent)}</td><td class="n"><b>${money(s.net)}</b></td><td>${s.status !== 'posted' ? '' : s.delivered_at ? badge('approved', 'اتسلمت: ' + esc(accName(s.account_id).startsWith('عهدة') ? 'استلام' : accName(s.account_id))) : badge('pending', 'معلّقة مع السواق')}</td><td>${esc(uname(s.created_by))}</td>
        <td>${s.status === 'posted' && !s.delivery_id ? `<button class="btn btn-ghost btn-sm text-danger" data-cxs="${s.id}">إلغاء</button>` : ''}</td></tr>`).join(''), { max: false })}</div>` : empty('لسه مفيش نقديات اليوم ده')}</div>`;
  setTab();
  $$('.pc', el).forEach(attachCust);
  function attachCust(inp) { picker(inp, { items: () => S.customers.filter(c => c.active && !c.person_id), text: c => c.name + ' ' + (c.phone || ''), label: c => c.name, sub: c => esc(c.phone || ''), onPick: c => { inp.value = custLabel(c); inp.closest('tr').querySelector('.pa').focus(); } }); }
  const tot = () => { const c = $$('.pa', el).reduce((t, i) => t + (Number(i.value) || 0), 0), s = $$('.ea', el).reduce((t, i) => t + (Number(i.value) || 0), 0);
    const r = $$('.ir', el).reduce((t, tr) => t + Math.max(0, +tr.dataset.rem - (Number($('.pa', tr).value) || 0)), 0);
    $('#sc').textContent = money(c); $('#ss').textContent = money(s); $('#sn').textContent = money(c - s); $('#sr').textContent = money(r); };
  el.addEventListener('input', e => { if (e.target.matches('.pa,.ea')) { S.dirty = true; tot(); } });
  el.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('.ir .pa')) return; e.preventDefault(); const rs = $$('.ir .pa', el), i = rs.indexOf(e.target); (rs[i + 1] || $('.pr .pc', el)).focus(); });
  $('#dcd').onchange = e => { sessionStorage.dcDate = e.target.value; route(); };
  $('#dcv').onchange = e => { sessionStorage.dcDrv = e.target.value; route(); };
  $('#dcp') && ($('#dcp').onclick = () => printReport('نقديات السواقين', 'يوم ' + d, $('#dct').innerHTML.replace(/<button[^>]*>.*?<\/button>/g, '')));
  el.onclick = async e => {
    if (e.target.closest('[data-rm]')) { e.target.closest('tr').remove(); return tot(); }
    const all = e.target.closest('[data-all]'); if (all) { const tr = all.closest('tr'); $('.pa', tr).value = (+tr.dataset.rem).toFixed(2).replace(/\.00$/, ''); return tot(); }
    if (e.target.closest('#addp')) { $$('.pr', el).pop().insertAdjacentHTML('afterend', payRow()); return attachCust($$('.pr .pc', el).pop()); }
    if (e.target.closest('#adde')) return $$('.er', el).pop().insertAdjacentHTML('afterend', expRow());
    const cx = e.target.closest('[data-cxs]');
    if (cx) { e.stopPropagation(); const r = await ask('إلغاء النقدية', 'كل المدفوعات والمصروفات اللي فيها هتتلغي، والفواتير ترجع آجل على العملاء. اكتب السبب:', { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!r) return;
      await q(sb.rpc('cancel_driver_cash', { p_id: +cx.dataset.cxs, p_reason: r })); toast('اتلغت النقدية'); return route(); }
    const sh = e.target.closest('[data-sh]');
    if (sh) { const id = +sh.dataset.sh, s = sheets.find(x => x.id === id);
      const [ps, xs] = await Promise.all([q(sb.from('customer_payments').select('customer_id,invoice_id,amount,notes').eq('cash_id', id)), q(sb.from('expenses').select('item_id,amount,vehicle_id,notes').eq('cash_id', id))]);
      const it = id2 => items.find(i => i.id === id2)?.name || '';
      const html = table('<th>البيان</th><th class="n">المبلغ</th><th>ملاحظة</th>', ps.map(p => `<tr><td>${esc(icname(p))}${p.invoice_id ? ` <small class="muted">فاتورة ${esc(invs.find(i => i.id === p.invoice_id)?.invoice_no || '#' + p.invoice_id)}</small>` : ''}</td><td class="n">${money(p.amount)}</td><td><small>${esc(p.notes || '')}</small></td></tr>`).join('')
        + xs.map(x => `<tr><td>${esc(it(x.item_id))}${x.vehicle_id ? ' · ' + esc(vehicles.find(v => v.id === x.vehicle_id)?.name || '') : ''}</td><td class="n text-danger">-${money(x.amount)}</td><td><small>${esc(x.notes || '')}</small></td></tr>`).join('')
        + `<tr class="tot"><td><b>الصافي</b></td><td class="n"><b>${money(s.net)}</b></td><td></td></tr>`, { max: false });
      return modal({ title: `نقدية ${pname(s.driver_id)} يوم ${s.biz_date}`, body: html, foot: `<button class="btn btn-info" id="shp">${ico('print')} طباعة</button>` }, m => { $('#shp', m).onclick = () => printReport('نقدية ' + pname(s.driver_id), 'يوم ' + s.biz_date, html); }); }
    const go = e.target.closest('#dcgo');
    if (go) {
      const dv = +$('#dcv').value; if (!dv) { $('#dcv').focus(); return toast('اختار السواق', 'err'); }
      const payments = [], expenses = [];
      for (const r of $$('.ir', el)) { const a = Number($('.pa', r).value) || 0; if (a > 0) payments.push({ customer_id: +r.dataset.c, invoice_id: +r.dataset.inv, amount: a });
        if (a - +r.dataset.rem > 0.009) toast(`فاتورة ${cname(+r.dataset.c)}: المدفوع أكتر من الباقي، الزيادة هتنزل من حسابه القديم`, 'warn'); }
      for (const r of $$('.pr', el)) { const a = Number($('.pa', r).value) || 0, t = $('.pc', r).value.trim(); if (!a) continue;
        const c = findCustomer(t); if (!c) { $('.pc', r).focus(); return toast('العميل «' + t + '» مش موجود', 'err'); } payments.push({ customer_id: c.id, amount: a, notes: $('.pn', r).value.trim() }); }
      for (const r of $$('.er', el)) { const a = Number($('.ea', r).value) || 0, it = $('.ei', r); if (!a) continue;
        if (!it.value) { it.focus(); return toast('اختار بند المصروف', 'err'); }
        if (it.selectedOptions[0].dataset.v === '1' && !$('.ev', r).value) { $('.ev', r).focus(); return toast('المصروف ده لازم يتسجل على عربية', 'err'); }
        expenses.push({ item_id: +it.value, vehicle_id: $('.ev', r).value || null, amount: a, notes: $('.en', r).value.trim() }); }
      if (!payments.length && !expenses.length) return toast('اكتب المدفوع الأول', 'err');
      const c = payments.reduce((t, x) => t + x.amount, 0), s = expenses.reduce((t, x) => t + x.amount, 0), acc = +$('#dca').value || null;
      if (!(await ask('تأكيد نقدية ' + pname(dv), `مدفوع فعلًا من ${payments.length} فاتورة/عميل: <b class="num">${money(c)}</b><br>مصروفات: <b class="num">${money(s)}</b><br>الصافي <b class="num">${money(c - s)}</b> ${acc ? 'يدخل ' + esc(accName(acc)) : '<b class="text-warning">يفضل معلّق مع السواق لحد ما يسلّمه</b>'}<br><small class="muted">الباقي من الفواتير (${$('#sr').textContent}) يفضل آجل على العملاء.</small>`, { ok: 'تأكيد' }))) return;
      return busy(go, async () => { await q(sb.rpc('post_driver_cash', { p: { biz_date: d, driver_id: dv, account_id: acc, notes: $('#dcn').value.trim(), payments, expenses } }));
        S.dirty = false; toast(acc ? 'اتسجل المدفوع ودخل ' + accName(acc) : 'اتسجل المدفوع، والنقدية معلّقة مع ' + pname(dv)); route(); indicators(); });
    }
  };
  tot();
};

// =====================================================================
// العربيات: مصاريف كل عربية (من المصروفات اللي اتسجلت عليها) + تحليل ومقارنة
// =====================================================================
SCREENS.vehicles = async (el) => {
  const f = sessionStorage.vhFrom || addDays(today(), -90), t = sessionStorage.vhTo || today(), vs = sessionStorage.vhV || '', is = sessionStorage.vhI || '';
  const [items, vehicles] = await Promise.all([q(sb.from('expense_items').select('id,name').order('name')), q(sb.from('vehicles').select('*').order('name'))]);
  let qq = sb.from('expenses').select('id,exp_date,item_id,amount,vehicle_id,person_id,notes,created_by').eq('status', 'posted').not('vehicle_id', 'is', null).gte('exp_date', f).lte('exp_date', t).order('exp_date', { ascending: false });
  if (vs) qq = qq.eq('vehicle_id', +vs); if (is) qq = qq.eq('item_id', +is);
  const xs = await q(qq);
  const fIds = items.filter(i => isFuelName(i.name)).map(i => i.id);
  let fq = sb.from('fuel_logs').select('vehicle_id,liters,amount,status').neq('status', 'cancelled').gte('log_date', f).lte('log_date', t); if (vs) fq = fq.eq('vehicle_id', +vs); if (fIds.length) fq = fq.in('item_id', fIds);   // الجاز بس (الزيت 058 في نفس الجدول)
  const fl = is && !isFuelName(items.find(i => String(i.id) === is)?.name) ? [] : ((await fq).data || []);   // جاز على حساب البنزينة (047)
  const iname = id => items.find(i => i.id === id)?.name || '—', vname = id => vehicles.find(v => v.id === id)?.name || '—';
  const sum = a => a.reduce((s, x) => s + +x.amount, 0), tot = sum(xs);
  const months = Math.max(1, (new Date(t) - new Date(f)) / (30.44 * 864e5));
  const vIds = [...new Set(xs.map(x => x.vehicle_id))].sort((a, b) => sum(xs.filter(x => x.vehicle_id === b)) - sum(xs.filter(x => x.vehicle_id === a)));
  const iIds = [...new Set(xs.map(x => x.item_id))].sort((a, b) => sum(xs.filter(x => x.item_id === b)) - sum(xs.filter(x => x.item_id === a)));
  const top = xs.reduce((m, x) => !m || +x.amount > +m.amount ? x : m, null);
  const cmp = vIds.length ? table('<th>العربية</th>' + iIds.map(i => `<th class="n">${esc(iname(i))}</th>`).join('') + '<th class="n">الإجمالي</th><th class="n">متوسط شهري</th><th class="n">عدد المصروفات</th>',
    vIds.map(v => { const vx = xs.filter(x => x.vehicle_id === v); return `<tr class="click" data-vv="${v}"><td><b>${esc(vname(v))}</b></td>${iIds.map(i => { const a = sum(vx.filter(x => x.item_id === i)); return `<td class="n">${a ? money(a) : ''}</td>`; }).join('')}<td class="n"><b>${money(sum(vx))}</b></td><td class="n">${money(sum(vx) / months)}</td><td class="n">${vx.length}</td></tr>`; }).join('')
    + `<tr class="tot"><td><b>الإجمالي</b></td>${iIds.map(i => `<td class="n"><b>${money(sum(xs.filter(x => x.item_id === i)))}</b></td>`).join('')}<td class="n"><b>${money(tot)}</b></td><td class="n"><b>${money(tot / months)}</b></td><td class="n">${xs.length}</td></tr>`, { max: false }) : '';
  const det = xs.length ? table('<th>التاريخ</th><th>العربية</th><th>البند</th><th>البيان</th><th class="n">المبلغ</th><th>مين</th>', xs.map(x => `<tr><td class="num">${x.exp_date}</td><td>${esc(vname(x.vehicle_id))}</td><td>${esc(iname(x.item_id))}</td><td>${esc(x.notes || '')}${x.person_id ? ` <small class="muted">(${esc(pname(x.person_id))})</small>` : ''}</td><td class="n">${money(x.amount)}</td><td><small>${esc(uname(x.created_by))}</small></td></tr>`).join('')
    + `<tr class="tot"><td colspan="4"><b>الإجمالي</b></td><td class="n"><b>${money(tot)}</b></td><td></td></tr>`, { max: false }) : '';
  const fG = new Map(); fl.forEach(x => { const o = fG.get(x.vehicle_id) || { n: 0, l: 0, a: 0, oa: 0 }; o.n++; o.l += +x.liters; o.a += +x.amount; if (x.status === 'open') o.oa += +x.amount; fG.set(x.vehicle_id, o); });
  const fT = [...fG.values()].reduce((s, o) => ({ n: s.n + o.n, l: s.l + o.l, a: s.a + o.a, oa: s.oa + o.oa }), { n: 0, l: 0, a: 0, oa: 0 });
  const fuelHtml = fG.size ? `<div class="page-section"><div class="section-title">⛽ استهلاك الجاز من البنزينة <small>(${fmt(fT.l)} لتر · ${money(fT.a)})</small></div>
    ${table('<th>العربية</th><th class="n">تفويلات</th><th class="n">لترات</th><th class="n">التكلفة</th><th class="n">متوسط سعر اللتر</th><th class="n">لتر في الشهر</th><th class="n">منها لسه على الحساب</th>',
      [...fG].sort((a, b) => b[1].a - a[1].a).map(([v, o]) => `<tr class="click" data-vv="${v}"><td><b>${esc(vname(v))}</b></td><td class="n">${o.n}</td><td class="n">${fmt(o.l)}</td><td class="n"><b>${money(o.a)}</b></td><td class="n">${money(o.a / o.l)}</td><td class="n">${fmt(Math.round(o.l / months))}</td><td class="n">${o.oa ? money(o.oa) : ''}</td></tr>`).join('')
      + `<tr class="tot"><td><b>الإجمالي</b></td><td class="n">${fT.n}</td><td class="n"><b>${fmt(fT.l)}</b></td><td class="n"><b>${money(fT.a)}</b></td><td class="n">${money(fT.a / fT.l)}</td><td class="n">${fmt(Math.round(fT.l / months))}</td><td class="n">${fT.oa ? money(fT.oa) : ''}</td></tr>`, { max: false })}
    <p class="muted" style="font-size:12.5px;margin:6px 0 0">«لسه على الحساب» = متسجل على حساب البنزينة ولسه متحولش مصروف، فمش ظاهر في جدول المصاريف تحت لحد تحويل الشهر.</p></div>` : '';
  el.innerHTML = `<div class="page-header"><h2>${ico('truck')} مصاريف العربيات</h2><span class="sp"></span>${xs.length ? `<button class="btn btn-ghost btn-sm" id="vxl">Excel</button><button class="btn btn-info btn-sm" id="vpr">${ico('print')} طباعة</button>` : ''}</div>
    <div class="page-section"><div class="row" style="align-items:flex-end;flex-wrap:wrap">
      <div class="form-group"><label>العربية</label><select id="vv"><option value="">كل العربيات</option>${vehicles.map(v => `<option value="${v.id}" ${String(v.id) === vs ? 'selected' : ''}>${esc(v.name)}${v.plate ? ' · ' + esc(v.plate) : ''}</option>`).join('')}</select></div>
      <div class="form-group"><label>البند</label><select id="vi"><option value="">كل البنود</option>${items.map(i => `<option value="${i.id}" ${String(i.id) === is ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label>من</label><input type="date" id="vf" value="${f}"></div><div class="form-group"><label>إلى</label><input type="date" id="vt" value="${t}"></div></div>
      <div class="chips">${[['الشهر ده', today().slice(0, 8) + '01', today()], ['آخر 3 شهور', addDays(today(), -90), today()], ['السنة دي', today().slice(0, 5) + '01-01', today()]].map(([n, a, b]) => `<button class="chip" data-rg="${a}|${b}">${n}</button>`).join('')}</div></div>
    <div class="stats"><div class="stat-card s-danger"><span class="lb">إجمالي المصاريف</span><span class="v">${money(tot)}</span></div><div class="stat-card s-info"><span class="lb">متوسط شهري</span><span class="v">${money(tot / months)}</span></div>
      <div class="stat-card s-warn"><span class="lb">أعلى مصروف</span><span class="v">${top ? money(top.amount) : '—'}</span>${top ? `<small class="muted">${esc(vname(top.vehicle_id))} · ${esc(iname(top.item_id))} · ${top.exp_date}</small>` : ''}</div><div class="stat-card"><span class="lb">عدد العربيات</span><span class="v">${vIds.length}</span></div></div>
    <div id="vrep">${fuelHtml}${xs.length ? `<div class="page-section"><div class="section-title">مقارنة العربيات حسب البند</div>${cmp}</div><div class="page-section"><div class="section-title">كشف المصاريف (${xs.length})</div>${det}</div>`
      : `<div class="page-section">${empty('مفيش مصاريف على عربيات في الفترة دي', 'سجّل المصروف من «المصروفات» واختار العربية')}</div>`}</div>`;
  const set = () => { sessionStorage.vhV = $('#vv').value; sessionStorage.vhI = $('#vi').value; sessionStorage.vhFrom = $('#vf').value; sessionStorage.vhTo = $('#vt').value; route(); };
  ['#vv', '#vi', '#vf', '#vt'].forEach(s => $(s).onchange = set);
  el.onclick = e => { const r = e.target.closest('[data-rg]'); if (r) { const [a, b] = r.dataset.rg.split('|'); $('#vf').value = a; $('#vt').value = b; return set(); }
    const v = e.target.closest('[data-vv]'); if (v) { $('#vv').value = v.dataset.vv; set(); } };
  const sub = `${vs ? vname(+vs) + ' · ' : ''}${is ? iname(+is) + ' · ' : ''}من ${f} إلى ${t}`;
  $('#vpr') && ($('#vpr').onclick = () => printReport('مصاريف العربيات', sub, $('#vrep').innerHTML, { landscape: iIds.length > 4 }));
  $('#vxl') && ($('#vxl').onclick = () => exportExcel('vehicle-expenses-' + f + '_' + t, [
    { name: 'مقارنة', rows: [['العربية', ...iIds.map(iname), 'الإجمالي', 'متوسط شهري', 'العدد'], ...vIds.map(v => { const vx = xs.filter(x => x.vehicle_id === v); return [vname(v), ...iIds.map(i => sum(vx.filter(x => x.item_id === i))), sum(vx), Math.round(sum(vx) / months), vx.length]; })] },
    { name: 'الكشف', rows: [['التاريخ', 'العربية', 'البند', 'البيان', 'المبلغ', 'مين'], ...xs.map(x => [x.exp_date, vname(x.vehicle_id), iname(x.item_id), x.notes || '', +x.amount, uname(x.created_by)])] }]));
};

// =====================================================================
// مراجعة يوم: كل اللي حصل في يوم في صفحة واحدة
// =====================================================================
SCREENS.dayrev = async (el) => {
  const d = sessionStorage.drDate || today();
  const [invs, purs, exps, cps, sps, trs] = await Promise.all([
    q(sb.from('invoices').select('id,invoice_no,customer_id,driver_id,discount,approver_name,status').eq('biz_date', d).eq('status', 'approved').order('invoice_no')),
    q(sb.from('purchases').select('*').eq('status', 'posted').eq('purchase_date', d).order('id')),
    q(sb.from('expenses').select('*').eq('status', 'posted').eq('exp_date', d).order('id')),
    q(sb.from('customer_payments').select('*').eq('status', 'posted').eq('kind', 'payment').eq('pay_date', d).order('id')),
    q(sb.from('supplier_payments').select('*').eq('status', 'posted').eq('pay_date', d).order('id')),
    q(sb.from('account_transfers').select('*').eq('status', 'posted').eq('t_date', d).order('id'))]);
  const [il, pl, items] = await Promise.all([invs.length ? q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [],
    purs.length ? q(sb.from('purchase_lines').select('purchase_id,qty,cost').in('purchase_id', purs.map(p => p.id))) : [], q(sb.from('expense_items').select('id,name'))]);
  const iT = i => linesTotal(il.filter(l => l.invoice_id === i.id)) - Number(i.discount || 0);
  const pT = p => pSign(p) * pl.filter(l => l.purchase_id === p.id).reduce((t, l) => t + l.qty * l.cost, 0) - Number(p.discount || 0);
  const S1 = invs.reduce((t, i) => t + iT(i), 0), S2 = purs.reduce((t, p) => t + pT(p), 0), S3 = exps.reduce((t, x) => t + +x.amount, 0), S4 = cps.reduce((t, x) => t + +x.amount, 0), S5 = sps.reduce((t, x) => t + +x.amount, 0);
  const it = id => items.find(i => i.id === id)?.name || '';
  const sec = (t, n, sum, head, rows) => `<div class="section-title" style="margin-top:14px">${t} <small>(${n})</small><span class="sp"></span><b class="num">${money(sum)}</b></div>` + (n ? table(head, rows, { max: false }) : `<div class="muted">مفيش</div>`);
  const body = `<div class="stats"><div class="stat-card s-ok"><span class="lb">المبيعات</span><span class="v">${money(S1)}</span></div><div class="stat-card s-warn"><span class="lb">المشتريات</span><span class="v">${money(S2)}</span></div>
      <div class="stat-card s-danger"><span class="lb">المصروفات</span><span class="v">${money(S3)}</span></div><div class="stat-card s-info"><span class="lb">بيع − شراء − مصروفات</span><span class="v">${money(S1 - S2 - S3)}</span></div></div>
    <div class="muted">التحصيلات من العملاء ${money(S4)} · السداد للموردين ${money(S5)} · ${trs.length} تحويل بين الحسابات</div>
    ${sec('فواتير البيع', invs.length, S1, '<th>رقم</th><th>العميل</th><th>السواق</th><th>المحاسب</th><th class="n">الصافي</th>', invs.map(i => `<tr><td class="num">${i.invoice_no || '#' + i.id}</td><td>${esc(icname(i))}</td><td>${esc(pname(i.driver_id) || '—')}</td><td>${esc(i.approver_name || '')}</td><td class="n">${money(iT(i))}</td></tr>`).join(''))}
    ${sec('فواتير الشراء', purs.length, S2, '<th>رقم</th><th>المورد</th><th class="n">الصافي</th>', purs.map(p => `<tr><td class="num">${p.supplier_invoice_no || '#' + p.id}</td><td>${esc((S.suppliers || []).find(s => s.id === p.supplier_id)?.name || '')}</td><td class="n">${money(pT(p))}</td></tr>`).join(''))}
    ${sec('المصروفات', exps.length, S3, '<th>البند</th><th>على</th><th>من حساب</th><th class="n">المبلغ</th>', exps.map(x => `<tr><td>${esc(it(x.item_id))}</td><td>${esc(pname(x.person_id) || '')}</td><td>${esc(accName(x.account_id))}</td><td class="n">${money(x.amount)}</td></tr>`).join(''))}
    ${sec('التحصيلات من العملاء', cps.length, S4, '<th>العميل</th><th>مع</th><th>دخلت</th><th class="n">المبلغ</th>', cps.map(x => `<tr><td>${esc(icname(x))}</td><td>${esc(pname(x.collector_id) || '')}</td><td>${esc(accName(x.account_id))}</td><td class="n">${money(x.amount)}</td></tr>`).join(''))}
    ${sec('السداد للموردين', sps.length, S5, '<th>المورد</th><th>من</th><th class="n">المبلغ</th>', sps.map(x => `<tr><td>${esc((S.suppliers || []).find(s => s.id === x.supplier_id)?.name || '')}</td><td>${esc(accName(x.account_id))}</td><td class="n">${money(x.amount)}</td></tr>`).join(''))}
    ${sec('التحويلات بين الحسابات', trs.length, trs.reduce((t, x) => t + +x.amount, 0), '<th>من</th><th>إلى</th><th>البيان</th><th class="n">المبلغ</th>', trs.map(x => `<tr><td>${esc(accName(x.from_id))}</td><td>${esc(accName(x.to_id))}</td><td>${esc(x.notes || '')}</td><td class="n">${money(x.amount)}</td></tr>`).join(''))}`;
  el.innerHTML = `<div class="page-header"><h2>مراجعة يوم</h2><input type="date" id="drd" value="${d}" style="width:170px"><span class="sp"></span>
    <button class="btn btn-info btn-sm" id="drp">${ico('print')} طباعة</button><button class="btn btn-secondary btn-sm" id="drx">Excel</button></div><div class="page-section" id="drb">${body}</div>`;
  $('#drd').onchange = e => { sessionStorage.drDate = e.target.value; route(); };
  $('#drp').onclick = () => printReport('مراجعة يوم', d, body);
  $('#drx').onclick = () => exportExcel('مراجعة يوم ' + d, [
    { name: 'ملخص', rows: [['البند', 'المبلغ'], ['المبيعات', S1], ['المشتريات', S2], ['المصروفات', S3], ['بيع − شراء − مصروفات', S1 - S2 - S3], ['التحصيلات', S4], ['السداد للموردين', S5]] },
    { name: 'البيع', rows: [['رقم', 'العميل', 'السواق', 'المحاسب', 'الصافي'], ...invs.map(i => [i.invoice_no || i.id, icname(i), pname(i.driver_id) || '', i.approver_name || '', iT(i)])] },
    { name: 'الشراء', rows: [['رقم', 'المورد', 'الصافي'], ...purs.map(p => [p.supplier_invoice_no || p.id, (S.suppliers || []).find(s => s.id === p.supplier_id)?.name || '', pT(p)])] },
    { name: 'المصروفات', rows: [['البند', 'على', 'من حساب', 'المبلغ'], ...exps.map(x => [it(x.item_id), pname(x.person_id) || '', accName(x.account_id), +x.amount])] },
    { name: 'التحصيلات', rows: [['العميل', 'مع', 'دخلت', 'المبلغ'], ...cps.map(x => [icname(x), pname(x.collector_id) || '', accName(x.account_id), +x.amount])] }]);
};
SCREENS.bookings = (el) => dayInvoices(el, 'bookings');
async function dayInvoices(el, mode) {
  const wh = mode === 'warehouse', me = S.me.id;
  const d = sessionStorage.bkDate || today();
  const invs = await q(sb.from('invoices').select('*').eq('source', 'warehouse').neq('status', 'cancelled')
    .gte('created_at', d + 'T00:00:00+02:00').lt('created_at', addDays(d, 1) + 'T00:00:00+02:00').order('id'));
  await ensureCustomers(invs.map(i => i.customer_id));
  const lines = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  const tot = id => linesTotal(lines.filter(l => l.invoice_id === id)) - Number(invs.find(i => i.id === id)?.discount || 0);
  const drv = i => !wh && i.status === 'pending' ? `<select class="sm" data-id="${i.id}" style="min-width:140px">${peopleOptions('driver', i.driver_id)}</select>` : `<b>${esc(pname(i.driver_id) || '—')}</b>`;
  el.innerHTML = (wh ? '<div id="shft"></div>' : '') + `<div class="page-header"><h2>فواتير يوم</h2><input type="date" id="bd" value="${d}" style="width:170px"><span class="sp"></span>
      <div class="meta"><span>${invs.length} فاتورة</span><span>${money(invs.reduce((t, i) => t + tot(i.id), 0))} ج</span>
      <span class="text-warning">${invs.filter(i => !i.driver_id).length} من غير مندوب</span><span>${invs.filter(i => !i.printed_at).length} لسه متطبعتش</span></div></div>
    <div class="page-section">${invs.length ? `<div class="btn-row" style="margin-bottom:10px;flex-wrap:wrap">
        <label style="display:flex;gap:6px;align-items:center;font-weight:700"><input type="checkbox" id="ia"> تحديد الكل</label>
        <button class="btn btn-ghost btn-sm" id="inp">اللي متطبعتش بس</button><span class="muted" id="ic">0 محدد</span><span class="sp"></span>
        <button class="btn btn-secondary btn-sm" id="ipr">${ico('print')} تصدير المحدد (PDF)</button>
        <button class="btn btn-primary btn-sm" id="icp">${ico('print')} طباعة مجمعة (توفير ورق)</button>
        <button class="btn btn-info btn-sm" id="isum">${ico('file')} طلب الورقة المجمعة</button></div>
      ${table('<th style="width:36px"></th><th>#</th><th>العميل</th><th>الوقت</th><th class="n">الإجمالي</th><th>المندوب</th><th>الحالة</th><th>الطباعة</th>' + (wh ? '<th></th>' : ''), invs.map(i => `<tr><td><input type="checkbox" class="ick" value="${i.id}"></td><td class="faint">${i.id}</td>
        <td><b>${esc(icname(i))}</b>${i.notes ? `<br><small class="muted">${esc(i.notes)}</small>` : ''}</td><td class="num">${tm(i.created_at)}</td><td class="n">${money(tot(i.id))}</td>
        <td>${drv(i)}</td><td>${stBadge(i.status)}</td><td>${i.printed_at ? badge('approved', 'اتطبعت' + (i.print_count > 1 ? ' ×' + i.print_count : '')) : badge('pending', 'لسه')}</td>${wh ? `<td style="white-space:nowrap">${i.status === 'pending' && i.created_by === me ? `<button class="btn btn-ghost btn-sm" data-ed="${i.id}">تعديل</button> <button class="btn btn-ghost btn-sm text-danger" data-cx="${i.id}">إلغاء</button>` : '<span class="faint">—</span>'}</td>` : ''}</tr>`).join(''))}`
      : empty('مفيش فواتير من المخزن اليوم ده', 'أول ما أمين المخزن يعمل فاتورة هتظهر هنا', 'file')}</div>`;
  if (wh) shiftBar();
  const picked = () => $$('.ick:checked', el).map(c => +c.value);
  const cnt = () => { const n = $('#ic'); if (n) n.textContent = picked().length + ' محدد'; };
  const again = () => route();
  $('#bd').onchange = e => { sessionStorage.bkDate = e.target.value; again(); };
  if (!invs.length) return;
  if (wh) el.onclick = async e => {
    const ed = e.target.closest('[data-ed]'), cx = e.target.closest('[data-cx]');
    if (ed) return editWarehouseInvoice(+ed.dataset.ed);
    if (cx) { const id = +cx.dataset.cx, r = await ask('إلغاء فاتورة #' + id, 'الفاتورة هتتلغي ومش هتروح للحسابات. اكتب السبب (هيتسجل باسمك):', { ok: 'إلغاء الفاتورة', danger: true, input: 'سبب الإلغاء' }); if (!r) return;
      await q(sb.rpc('cancel_warehouse_invoice', { p_id: id, p_reason: r })); toast('اتلغت الفاتورة'); again(); indicators(); }
  };
  $('#ia').onchange = e => { $$('.ick', el).forEach(c => c.checked = e.target.checked); cnt(); };
  $('#inp').onclick = () => { $$('.ick', el).forEach(c => c.checked = !invs.find(i => i.id === +c.value).printed_at); cnt(); };
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.classList.contains('ick')) return cnt();
    if (t.tagName === 'SELECT' && t.dataset.id) {
      await q(sb.rpc('set_driver', { p_kind: 'invoice', p_id: +t.dataset.id, p_driver: t.value ? +t.value : null }));
      const i = invs.find(x => x.id === +t.dataset.id); if (i) i.driver_id = t.value ? +t.value : null; toast('اتسجل السواق');
    }
  });
  const need = () => { const ids = picked(); if (!ids.length) toast('حدد الفواتير الأول', 'warn'); return ids; };
  const go = async (btn, compact) => busy(btn, async () => { const ids = need(); if (!ids.length) return;
    printInvoices(await fetchInvoices(ids), { compact }); await q(sb.rpc('mark_printed', { p_ids: ids }));
    setTimeout(() => location.hash === '#' + (wh ? 'today' : 'bookings') && again(), 1500); });
  $('#ipr').onclick = e => go(e.currentTarget, false);
  $('#icp').onclick = e => go(e.currentTarget, true);
  $('#isum').onclick = e => busy(e.currentTarget, async () => { const ids = need(); if (!ids.length) return; printSummary(await fetchInvoices(ids), d); });
}
// تعديل فاتورة مخزن لسه متعتمدتش: بتتفتح في شاشة «فاتورة جديدة» بنفس بياناتها
async function editWarehouseInvoice(id) {
  const [x] = await fetchInvoices([id]); if (!x) return;
  if (x.inv.status !== 'pending') return toast('الفاتورة دي اتعتمدت أو اتلغت، ومينفعش تتعدل', 'err');
  const c = byId(S.customers, x.inv.customer_id);
  localStorage[whKey()] = JSON.stringify({ at: Date.now(), editId: id, pm: x.inv.price_mode || '', cart: x.lines.map(l => ({ product_id: l.product_id, qty: Number(l.qty), price: Number(x.inv.price_mode === 'qebli' && l.print_price != null ? l.print_price : l.price) })),
    customer: c ? custLabel(c) : (x.inv.customer_text || ''), cph: x.inv.customer_phone_text || '', cad: x.inv.customer_address_text || '', discount: x.inv.discount || 0, notes: x.inv.notes || '' });
  location.hash = '#invoice';
}

// مراجعة فواتير يوم واحدة واحدة: ← → للتنقل، وتعديل المدفوع على كل فاتورة (من دفتر النقدية)
async function reviewInvoices({ date = today(), driver = '', startId = null, onDone } = {}) {
  let ids = [], names = [], hay = [], i = 0, changed = false;
  // الترتيب برقم الفاتورة = ترتيب ما المحاسب دخّلها. الترتيب بـ id كان بيطلّع فواتير المخزن (اللي اتعملت امبارح) في الأول
  const load = async () => { let qq = sb.from('invoices').select('id,customer_id,customer_text,customer_phone_text,invoice_no').eq('biz_date', date).neq('status', 'cancelled').order('invoice_no', { ascending: true, nullsFirst: false }).order('id'); if (driver) qq = qq.eq('driver_id', +driver);
    const rs = await q(qq); await ensureCustomers(rs.map(r => r.customer_id)); ids = rs.map(r => r.id); names = rs.map(r => `${r.invoice_no || '#' + r.id} · ${icname(r)}`);
    hay = rs.map((r, k) => `${names[k]} ${r.customer_phone_text || ''} ${byId(S.customers, r.customer_id)?.phone || ''}`); };
  await load();
  i = Math.max(0, startId ? ids.indexOf(startId) : 0);
  modal({ wide: true, title: `مراجعة فواتير اليوم${driver ? ' · ' + esc(pname(+driver)) : ''}`, body: `<div class="row" style="align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px"><button class="btn btn-ghost btn-sm" id="rvdp" title="اليوم اللي قبله">→</button><input type="date" id="rvd" value="${date}" style="width:160px"><button class="btn btn-ghost btn-sm" id="rvdn" title="اليوم اللي بعده">←</button><select id="rvj" style="flex:1;min-width:180px" title="روح لفاتورة"></select><div style="flex:1;min-width:180px"><input id="rvq" type="search" placeholder="ابحث: اسم العميل أو رقم الفاتورة"></div></div><div id="rvb"></div>`,
    foot: `<button class="btn btn-secondary" id="rvp" title="اللي قبلها (→ أو PageUp)">→ اللي قبلها</button><span id="rvn" class="muted" style="flex:1;text-align:center"></span><button class="btn btn-secondary" id="rvx" title="اللي بعدها (← أو PageDown)">اللي بعدها ←</button>` },
  (m, close) => {
    const bg = m.parentElement, b = $('#rvb', m);
    const obs = new MutationObserver(() => { if (!bg.isConnected) { obs.disconnect(); document.removeEventListener('keydown', key, true); if (changed) onDone?.(); } }); obs.observe(document.body, { childList: true });
    const fillJ = () => { $('#rvj', m).innerHTML = ids.length ? names.map((n, k) => `<option value="${k}">${k + 1}. ${esc(n)}</option>`).join('') : '<option>—</option>'; };
    const setDay = async d => { if (!d) return; date = d; $('#rvd', m).value = d; b.innerHTML = empty('بيحمّل...'); await load(); i = 0; fillJ(); show(); };
    $('#rvd', m).onchange = e => setDay(e.target.value);
    $('#rvdp', m).onclick = () => setDay(addDays(date, -1)); $('#rvdn', m).onclick = () => setDay(addDays(date, 1));
    $('#rvj', m).onchange = e => { i = +e.target.value; show(); };
    fillJ();
    picker($('#rvq', m), { items: () => ids.map((_, k) => k), text: k => hay[k], label: k => `${k + 1}. ${names[k]}`, max: 30, onPick: k => { $('#rvq', m).value = ''; i = k; show(); } });
    const show = async () => {
      if (!ids.length) { $('#rvn', m).textContent = ''; $('#rvp', m).disabled = $('#rvx', m).disabled = true; b.innerHTML = empty(`مفيش فواتير يوم ${date}`); return; }
      $('#rvn', m).textContent = `فاتورة ${i + 1} من ${ids.length}`; $('#rvp', m).disabled = i === 0; $('#rvx', m).disabled = i === ids.length - 1; $('#rvj', m).value = i;
      b.innerHTML = empty('بيحمّل...');
      const [x] = await fetchInvoices([ids[i]]); if (!x) return;
      const cur = ids[i], inv = x.inv, disc = Number(inv.discount || 0), sub = linesTotal(x.lines), t = sub - disc, rem = t - x.paid;
      const [pb, oldPay] = await Promise.all([inv.customer_id ? prevBalanceAt(inv).catch(() => null) : null,
        x.paid > 0.009 ? qSoft(sb.from('customer_payments').select('id,account_id').eq('invoice_id', inv.id).eq('status', 'posted').eq('kind', 'payment').order('id')) : []]); if (ids[i] !== cur) return;
      // متسجل عليها مدفوع قبل كده: يفضل على نفس حسابه إلا لو غيّره
      const payAcc0 = (S.accounts || []).find(a => a.active && a.kind !== 'custody' && a.id === (oldPay || []).filter(p => p.account_id).pop()?.account_id)?.id || bookAcc();
      const sg = v => `<b class="num ${v > 0.009 ? 'text-danger' : v < -0.009 ? 'text-success' : ''}">${money(v)}</b>${v < -0.009 ? ' <small class="muted">(له)</small>' : ''}`;
      const cu = inv.customer_id ? byId(S.customers, inv.customer_id) : null, ph = cu?.phone || inv.customer_phone_text, ad = cu?.address || inv.customer_address_text;
      const info = [['التاريخ', inv.biz_date], ['اتعملت', tm(inv.created_at)], inv.approved_at && ['اتعتمدت', tm(inv.approved_at)], ['المندوب', pname(inv.driver_id) || 'من غير مندوب'],
        inv.rep_id && ['المندوب (بيع)', pname(inv.rep_id)], inv.approver_name && ['المحاسب', inv.approver_name], ['النوع', inv.sale_type + (inv.price_mode ? ' · ' + (PMSHORT[inv.price_mode] || inv.price_mode) : '')],
        ph && ['تليفون', ph], ad && ['العنوان', ad]].filter(Boolean);
      b.innerHTML = `<div class="row" style="align-items:center;flex-wrap:wrap;gap:8px"><b style="font-size:17px">${esc(icname(inv))}</b>${stBadge(inv.status)}<span class="muted">${inv.invoice_no ? 'رقم ' + inv.invoice_no : '#' + inv.id}</span></div>
        ${inv.status === 'approved' ? `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin:8px 0;padding:10px 12px;border:2px solid var(--success,#1e8e5a);border-radius:10px;background:rgba(30,142,90,.06)">
          ${pb ? `<span>السابق: ${sg(pb.prev)}</span>` : ''}<span>الفاتورة: <b class="num">${money(t)}</b></span>${pb ? `<span>مع السابق: ${sg(pb.prev + t)}</span>` : ''}
          <span style="display:flex;align-items:center;gap:6px"><b>مدفوع</b><input id="rvi" type="number" min="0" inputmode="decimal" value="${x.paid || ''}" placeholder="0" style="width:120px;font-size:16px;font-weight:700"><span class="muted">على</span>${bookAccSelect('id="rvacc"', payAcc0)}<button class="btn btn-success btn-sm" id="rvs" title="يتسجل في حساب العميل ويروح للفاتورة اللي بعدها (Enter)">حفظ</button><button class="btn btn-ghost btn-sm" id="rva" title="الفاتورة كلها اتدفعت">كلها</button></span><span style="display:flex;gap:6px"><button class="btn btn-outline btn-sm" id="rvr" title="ينزّل كمية مرتجعة من أصناف الفاتورة ويرجّعها المخزن">↩ مرتجع</button><button class="btn btn-outline btn-sm" id="rvd2" title="خصم بمبلغ من إجمالي الفاتورة">خصم</button></span>
          ${pb ? `<span>الرصيد بعد: <b class="num" id="rvafter"></b></span>` : ''}</div>` : '<div class="alert alert-warning" style="margin:8px 0;padding:6px 10px">الفاتورة لسه متعتمدتش، اعتمدها الأول من القايمة عشان تكتب المدفوع</div>'}
        <div class="muted" style="display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0;font-size:13px">${info.map(([k, v]) => `<span>${k}: <b style="color:var(--text,inherit)">${esc(String(v))}</b></span>`).join('')}</div>
        ${inv.notes ? `<div class="alert alert-warning" style="margin:6px 0;padding:6px 10px">ملاحظات: ${esc(inv.notes)}</div>` : ''}
        ${table('<th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th>', x.lines.map(l => `<tr${Number(l.price) ? '' : ' style="background:rgba(192,57,43,.08)" title="السعر صفر"'}><td>${esc(prod(l.product_id)?.name)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.qty * l.price)}</td></tr>`).join('')
          + `<tr style="font-weight:700"><td>${x.lines.length} صنف</td><td class="n">${fmt(x.lines.reduce((a, l) => a + Number(l.qty), 0))}</td><td></td><td class="n">${money(sub)}</td></tr>`, { max: false })}
        <div class="summary" style="margin-top:10px">${pb ? `<div class="r"><span class="muted">الرصيد السابق (قبل الفاتورة)</span>${sg(pb.prev)}</div>` : ''}
          ${disc ? `<div class="r"><span class="muted">الإجمالي</span><b class="num">${money(sub)}</b></div><div class="r"><span class="muted">الخصم</span><b class="num">${money(disc)}</b></div>` : ''}
          <div class="r"><span class="muted">صافي الفاتورة</span><b class="num">${money(t)}</b></div>
          ${pb ? `<div class="r"><span class="muted">الإجمالي مع السابق</span>${sg(pb.prev + t)}</div>` : ''}
          <div class="r"><span class="muted">المدفوع على الفاتورة</span><b class="num">${money(x.paid)}</b></div>
          <div class="r"><span class="muted">الباقي آجل من الفاتورة</span><b class="num">${money(Math.max(0, rem))}</b></div>${rem < -0.009 ? `<div class="r"><span class="muted">${pb && pb.prev > 0.009 ? 'منه سداد من الرصيد السابق' : 'زيادة عن الفاتورة'}</span><b class="num">${money(pb && pb.prev > 0.009 ? Math.min(-rem, pb.prev) : -rem)}</b></div>` : ''}
          ${pb ? `<div class="r net"><span>الرصيد بعد الفاتورة</span><b>${money(pb.prev + t - x.paid)}</b></div>${Math.abs(pb.now - (pb.prev + t - x.paid)) > 0.009 ? `<div class="r"><span class="muted">رصيد العميل دلوقتي (بعد اللي جه بعدها)</span>${sg(pb.now)}</div>` : ''}` : ''}
          ${x.inv.status === 'approved' ? `<div class="r"><span></span><button class="btn btn-warning btn-sm" id="rve">تعديل الفاتورة</button></div>` : ''}</div>`;
      const inp = $('#rvi', b); if (inp) { setTimeout(() => inp.select(), 30);
        const aft = () => { const o = $('#rvafter', b); if (o && pb) { const v = pb.prev + t - (Number(inp.value) || 0); o.textContent = money(v); o.className = 'num ' + (v > 0.009 ? 'text-danger' : v < -0.009 ? 'text-success' : ''); } };
        aft(); inp.oninput = aft;
        const save = () => busy($('#rvs', b), async () => { const v = Number(inp.value) || 0; if (v < 0) return toast('المبلغ غلط', 'err'); const acc = +$('#rvacc', b).value || bookAcc();
          if (Math.abs(v - x.paid) < 0.01) { if (i < ids.length - 1) { i++; show(); } return; }
          if (v > x.paid) await q(sb.from('customer_payments').insert({ customer_id: x.inv.customer_id, amount: v - x.paid, kind: 'payment', invoice_id: x.inv.id, collector_id: x.inv.driver_id || null, account_id: acc, notes: 'من دفتر النقدية' }));
          else { const ps = await q(sb.from('customer_payments').select('id').eq('invoice_id', x.inv.id).eq('status', 'posted').eq('kind', 'payment'));
            for (const p of ps) await q(sb.rpc('cancel_payment', { p_table: 'customer', p_id: p.id, p_reason: 'تعديل المدفوع على الفاتورة' }));
            if (v > 0) await q(sb.from('customer_payments').insert({ customer_id: x.inv.customer_id, amount: v, kind: 'payment', invoice_id: x.inv.id, collector_id: x.inv.driver_id || null, account_id: acc, notes: 'من دفتر النقدية (تعديل)' })); }
          changed = true; toast(`اتسجل المدفوع على ${icname(x.inv)}: ${money(v)} (${accName(acc)})`); if (i < ids.length - 1) i++; show(); });
        $('#rvs', b).onclick = save; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
        $('#rva', b).onclick = () => { inp.value = Math.max(t, 0); aft(); inp.focus(); };
        $('#rve', b).onclick = () => editSaleInvoice(x.inv.id, () => { changed = true; show(); });
        // مرتجع وخصم: بيستخدموا edit_sale_invoice (سبب + سجل تعديلات + المخزون بيرجع بالفرق)
        const saveEdit = (btn, lines, discount, reason, msg, close) => busy(btn, async () => {
          await q(sb.rpc('edit_sale_invoice', { p_id: inv.id, p: { reason, discount, lines } })); close(); changed = true; toast(msg); show(); });
        $('#rvr', b).onclick = () => modal({ wide: true, title: `مرتجع من فاتورة ${inv.invoice_no || '#' + inv.id} · ${esc(icname(inv))}`,
          body: `${table('<th>الصنف</th><th class="n">في الفاتورة</th><th class="n">السعر</th><th class="n">الكمية المرتجعة</th><th class="n">القيمة</th>', x.lines.map((l, k) => `<tr><td>${esc(prod(l.product_id)?.name)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n"><input type="number" min="0" max="${l.qty}" data-rq="${k}" placeholder="0" style="width:100px"></td><td class="n" data-rv="${k}">—</td></tr>`).join(''), { max: false })}
            <div class="form-group"><label class="req">سبب المرتجع</label><input id="rrn" placeholder="مثلًا: نافق عند العميل / رجّع صنف / غلط في الكمية"></div><div class="summary"><div class="r net"><span>قيمة المرتجع</span><b id="rrt">0.00</b></div><div class="r"><span class="muted">صافي الفاتورة بعد المرتجع</span><b class="num" id="rra">${money(t)}</b></div></div>
            <p class="muted" style="font-size:12.5px">الكمية المرتجعة بتتشال من الفاتورة وبترجع المخزن، وقيمتها بتنزل من حساب العميل. بيتسجل في سجل تعديلات الفاتورة بالسبب.</p>`,
          foot: `<button class="btn btn-danger" id="rrs">سجّل المرتجع</button><button class="btn btn-secondary" data-x>رجوع</button>` }, (mm, close) => {
          const rq = k => Math.min(Number(x.lines[k].qty), Math.max(0, Number($(`[data-rq="${k}"]`, mm).value) || 0));
          const sum = () => { let tot = 0; x.lines.forEach((l, k) => { const v = rq(k) * l.price; tot += v; $(`[data-rv="${k}"]`, mm).textContent = v ? money(v) : '—'; }); $('#rrt', mm).textContent = money(tot); $('#rra', mm).textContent = money(t - tot); };
          mm.addEventListener('input', sum); setTimeout(() => $('[data-rq="0"]', mm)?.focus(), 30);
          $('#rrs', mm).onclick = e => { const rsn = $('#rrn', mm).value.trim(); if (!x.lines.some((l, k) => rq(k) > 0)) return toast('اكتب الكمية المرتجعة', 'err');
            if (!rsn) { $('#rrn', mm).focus(); return toast('اكتب سبب المرتجع', 'err'); }
            const lines = x.lines.map((l, k) => ({ product_id: l.product_id, qty: Number(l.qty) - rq(k), price: Number(l.price) })).filter(l => l.qty > 0);
            if (!lines.length) return toast('ده مرتجع للفاتورة كلها: استخدم «إلغاء الفاتورة» من سجل الفواتير', 'err');
            const val = x.lines.reduce((a, l, k) => a + rq(k) * l.price, 0);
            saveEdit(e.currentTarget, lines, disc, 'مرتجع: ' + rsn, `اتسجل مرتجع ${money(val)} على ${icname(inv)}`, close); }; });
        $('#rvd2', b).onclick = () => modal({ title: `خصم على فاتورة ${inv.invoice_no || '#' + inv.id} · ${esc(icname(inv))}`,
          body: `<div class="row"><div class="form-group"><label class="req">مبلغ الخصم</label><input id="rdv" type="number" min="0" inputmode="decimal" placeholder="0"><small class="muted">${disc ? 'خصم موجود قبل كده ' + money(disc) + '، المبلغ ده بيتزود عليه' : 'إجمالي الفاتورة ' + money(sub)}</small></div>
            <div class="form-group" style="flex:2"><label class="req">السبب</label><input id="rdn" placeholder="مثلًا: خصم كمية / تسوية مع العميل"></div></div><div class="summary"><div class="r net"><span>صافي الفاتورة بعد الخصم</span><b id="rda">${money(t)}</b></div></div>`,
          foot: `<button class="btn btn-warning" id="rds">سجّل الخصم</button><button class="btn btn-secondary" data-x>رجوع</button>` }, (mm, close) => {
          const v = () => Math.max(0, Number($('#rdv', mm).value) || 0); setTimeout(() => $('#rdv', mm).focus(), 30);
          $('#rdv', mm).oninput = () => $('#rda', mm).textContent = money(t - v());
          $('#rds', mm).onclick = e => { const a = v(), rsn = $('#rdn', mm).value.trim(); if (!a) return toast('اكتب مبلغ الخصم', 'err'); if (disc + a > sub + 0.001) return toast('الخصم أكبر من الفاتورة', 'err');
            if (!rsn) { $('#rdn', mm).focus(); return toast('اكتب سبب الخصم', 'err'); }
            saveEdit(e.currentTarget, x.lines.map(l => ({ product_id: l.product_id, qty: Number(l.qty), price: Number(l.price) })), disc + a, 'خصم: ' + rsn, `اتسجل خصم ${money(a)} على ${icname(inv)}`, close); }; }); }
    };
    const go = d => { const n = i + d; if (n < 0 || n >= ids.length) return; i = n; show(); };
    $('#rvp', m).onclick = () => go(-1); $('#rvx', m).onclick = () => go(1);
    // RTL: السهم اليمين = اللي قبلها، والشمال = اللي بعدها
    const key = e => { if (!bg.isConnected) return; const inInput = e.target.matches?.('input,textarea,select');
      if (e.key === 'PageUp' || (e.key === 'ArrowRight' && (!inInput || e.altKey))) { e.preventDefault(); go(-1); }
      else if (e.key === 'PageDown' || (e.key === 'ArrowLeft' && (!inInput || e.altKey))) { e.preventDefault(); go(1); } };
    document.addEventListener('keydown', key, true);
    show();
  });
}

// ---------- المحاسب: اعتماد الفواتير ----------
// التاب وفلتر قايمة الفواتير: بيفضلوا زي ما هم بعد كل اعتماد أو تحديث لحظي، وبيرجعوا لـ«آخر شفت» لما تخرج من الشاشة
let apvF = 'y', apvT = 'inv', apvS = '';
window.addEventListener('hashchange', () => { apvF = 'y'; apvT = 'inv'; apvS = ''; });
SCREENS.approve = async (el) => {
  // من غير نت: آخر نسخة من الفواتير المستنية، ومن غير اللي اتعتمدت على الجهاز ده ومستنية الرفع
  const doneHere = new Set((await queueAll().catch(() => [])).filter(x => /^approve_invoice2?$/.test(x.op?.name)).flatMap(x => [x.op.args.p.id, ...(x.op.args.p.merge_ids || [])]).filter(Boolean));
  await loadShifts().catch(() => {});
  const [invs0, bks] = await Promise.all([
    qCached('approve_invs', sb.from('invoices').select('*').eq('status', 'pending').order('id')),
    qCached('approve_bks', sb.from('bookings').select('*').eq('status', 'open').lte('booking_date', addDays(today(), 1)).order('id')),
  ]);
  const invs = invs0.filter(i => !doneHere.has(i.id));
  const ids = invs0.map(i => i.id);
  const [il, bl] = await Promise.all([
    ids.length ? qCached('approve_lines', sb.from('invoice_lines').select('*').in('invoice_id', ids).eq('active', true).order('id')) : [],
    bks.length ? qCached('approve_blines', sb.from('booking_lines').select('*').in('booking_id', bks.map(b => b.id))) : [],
  ]);
  if (!navigator.onLine) toast('مفيش نت: الفواتير المستنية من آخر نسخة على الجهاز، والاعتماد هيتحفظ ويترفع لما النت يرجع', 'warn');
  const E = { id: null, customer_id: null, driver_id: null, lines: [], merge_ids: [], booking_ids: [], discount: 0, notes: '', sale_type: 'جملة', paid: 0, pay_account: defAccount(), held: [], price_mode: '', inv_date: today() };
  // تاريخ الفاتورة (biz_date): النهارده افتراضي، أو يوم من آخر 7 أيام لفاتورة اتنست
  const invDay = () => E.inv_date || today();
  const showDay = () => { const i = $('#edt'), l = $('#edtl'); if (!i) return; i.value = invDay(); const past = invDay() !== today();
    i.style.borderColor = past ? 'var(--danger, #c0392b)' : ''; i.style.fontWeight = past ? '700' : ''; l.className = past ? 'text-danger' : 'muted'; l.textContent = past ? (invDay() === addDays(today(), -1) ? 'امبارح' : 'يوم فات') + ': هتدخل في حسابات اليوم ده' : ''; };
  let SPA = null; // أسعار النوع الخاص المختار (045)
  const priceFor = p => E.price_mode && !['طيور', 'كتاكيت'].includes(p?.kind) && SPA?.get(p?.id) ? SPA.get(p.id).price : Number(E.sale_type === 'قطاعي' && Number(p?.retail_price) > 0 ? p.retail_price : p?.sale_price || 0);
  let tab = apvT, bal = null;
  const used = () => new Set([E.id, ...E.merge_ids].filter(Boolean));
  // المحاسبين: من «السواقين والمناديب والمحاسبين» + يوزرات المحاسبين، واليوزر الحالي لو محاسب
  const accts = [...new Set([...S.people.filter(p => p.kind === 'accountant' && p.active).map(p => p.name),
    ...S.profiles.filter(p => p.role === 'accountant' && p.active).map(p => p.full_name),
    ...(S.me.role === 'accountant' ? [S.me.full_name] : [])].filter(Boolean))].map(name => ({ name }));
  const defAcct = accts.some(a => a.name === localStorage.approver) ? localStorage.approver : (S.me.role === 'accountant' ? S.me.full_name : (accts.length === 1 ? accts[0].name : ''));
  const hourAgo = Date.now() - 3600e3;

  el.innerHTML = `<div class="split-3"><div class="page-section queue" id="qwrap"><div class="tabs"><button data-t="inv">فواتير (<span id="qi"></span>)</button><button data-t="pay" title="اكتب المدفوع على الفواتير المعتمدة من دفتر النقدية">المدفوع</button><button data-t="held" title="الفواتير اللي خرجت ولسه متقفلتش، والأصناف اللي اتفككت ولسه مع المناديب">مع المناديب (<span id="qh">·</span>)</button><span id="qb" hidden></span></div><div class="qsearch" id="qsw">${ico('search')}<input id="qs" type="search" placeholder="ابحث: عميل، رقم، صنف، مندوب" value="${esc(apvS)}" autocomplete="off"></div><div id="qu"></div></div>
    <div class="page-section"><div class="drop" id="drop">${ico('inbox')} اسحب فاتورة من المخزن هنا عشان يتضاف للفاتورة المفتوحة، أو دوس عليه من القائمة</div>
      <div class="ws-head"><h3 id="wt">فاتورة جديدة</h3><span id="wst"></span><div class="meta" id="wm"></div><span style="flex:1"></span><button class="btn btn-secondary btn-sm" id="erv" title="اتنقل بين فواتير النهارده واحدة واحدة (→ ←) واكتب المدفوع">→ ← الفواتير</button><button class="btn btn-success btn-sm" id="eqp">${ico('cash')} سداد سريع</button><button class="btn btn-ghost btn-sm" id="eclr">${ico('plus')} فاتورة جديدة</button></div>
      <div id="walert"></div>
      <div class="row"><div class="form-group" style="flex:2"><label class="req">العميل</label><input id="ec" autocomplete="off" placeholder="اكتب جزء من اسم العميل أو التليفون (F3)"><small id="ecbal"></small></div>
        <div class="form-group"><label>المندوب</label><select id="ed">${peopleOptions('driver')}</select><small class="muted" id="edl"></small></div>
        <div class="form-group"><label>نوع السعر</label><select id="epmd">${pmOptions('')}</select></div>
        <div class="form-group" style="flex:0 0 110px" hidden><label>نوع البيع</label><select id="est"><option>جملة</option><option>قطاعي</option></select></div>
        <div class="form-group"><label class="req">المحاسب</label><input id="ea" value="${esc(S.me.full_name)}" readonly title="الفاتورة بتتسجل باسم اليوزر اللي داخل تلقائي"></div>
        <div class="form-group" style="flex:0 0 150px"><label>تاريخ الفاتورة</label><input type="date" id="edt" value="${today()}" min="${addDays(today(), -7)}" max="${today()}" title="لو فاتورة اتنست من يوم فات: اختار يومها، وهتتحسب في ورقة المندوب والحسابات والتقارير بتاع اليوم ده"><small id="edtl"></small></div></div>
      <div class="search-box" style="margin-bottom:6px">${ico('search')}<input id="ep" placeholder="أضف صنف: اكتب أي جزء من الاسم، ↑↓ واختار بـ Enter (F2)" style="padding-inline-start:40px"></div>
      <div class="chips" id="etop" style="margin:0 0 10px"></div>
      <div class="bird-wrap"><button class="bird-tg" id="bgt" type="button"></button><div id="bgrid"></div></div>
      <div id="el"></div>
      <div class="cols-2" style="margin-top:12px"><div><div class="form-group"><label>ملاحظات</label><textarea id="en" rows="3"></textarea></div></div>
        <div class="summary" style="margin:0"><div class="r"><span class="muted">الإجمالي</span><b class="num" id="esub">0</b></div><div class="r"><span class="muted">الخصم (F6)</span><input id="edi" type="number" min="0" value="0"></div>
          <div class="r net"><span>الصافي</span><b id="et">0</b></div>
          <div class="r"><span class="muted">المدفوع (دفع)</span><span style="display:flex;gap:6px"><select id="epm" class="acc-sel" style="width:170px" title="استلمت في">${accountOptions()}</select><input id="epd" type="number" min="0" value="0" style="width:120px"></span></div>
          <div class="r"><span class="muted">المتبقي من الفاتورة</span><b class="num" id="erem">0</b></div><div id="ebal" class="ebal"></div></div></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn btn-success btn-lg" id="eok">${ico('check')} اعتماد وطباعة <span class="kbd">F9</span></button>
        <button class="btn btn-primary btn-lg" id="eok2" style="flex:0 0 auto">اعتماد بس <span class="kbd">F8</span></button>
        <button class="btn btn-secondary btn-lg" id="esv" style="flex:0 0 auto">${ico('save')} حفظ التعديلات <span class="kbd">F7</span></button>
        <button class="btn btn-danger btn-lg" id="ecx" style="flex:0 0 auto" hidden title="الفاتورة مش هتتعتمد وهترجع لأمين المخزن في «راجعلك»">↩ رجّعها لأمين المخزن</button></div></div></div>`;

  let PD = sessionStorage.payDate || today(), PV = sessionStorage.payDrv || '';
  const drawPay = async () => {
    $('#qu').innerHTML = `<div style="padding:8px;display:flex;gap:6px;flex-wrap:wrap"><input type="date" id="pyd" value="${PD}" style="flex:1;min-width:130px"><select id="pyv" style="flex:1;min-width:120px"><option value="">كل المناديب</option>${S.people.filter(p => p.kind === 'driver' && p.active).map(p => `<option value="${p.id}" ${String(p.id) === PV ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <button class="btn btn-secondary btn-sm" id="pyr" style="width:100%">→ ← راجعها واحدة واحدة</button>
      <small class="muted" style="width:100%">اكتب اللي العميل دفعه من دفتر النقدية واضغط Enter: بيتخصم من حسابه والباقي يفضل آجل. دوس على الفاتورة تفتحها.</small></div><div id="pyl">${empty('بيحمّل...')}</div>`;
    $('#pyd').onchange = e => { PD = sessionStorage.payDate = e.target.value; drawPay(); };
    $('#pyv').onchange = e => { PV = sessionStorage.payDrv = e.target.value; drawPay(); };
    $('#pyr').onclick = () => reviewInvoices({ date: PD, driver: PV, onDone: drawPay });
    let qq = sb.from('invoices').select('id,invoice_no,customer_id,driver_id,discount').eq('status', 'approved').eq('biz_date', PD).order('invoice_no'); if (PV) qq = qq.eq('driver_id', +PV);
    const xs = await q(qq); const ids2 = xs.map(i => i.id);
    const [ls, ps] = ids2.length ? await Promise.all([q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', ids2).eq('active', true)),
      q(sb.from('customer_payments').select('invoice_id,amount').in('invoice_id', ids2).eq('status', 'posted').eq('kind', 'payment'))]) : [[], []];
    const rows = xs.map(i => { const t = linesTotal(ls.filter(l => l.invoice_id === i.id)) - Number(i.discount || 0), pd = ps.filter(p => p.invoice_id === i.id).reduce((a, p) => a + +p.amount, 0); return { i, t, pd, rem: t - pd }; });
    const box = $('#pyl'); if (!box) return;
    box.innerHTML = rows.length ? `<div class="muted" style="padding:0 8px 6px;font-size:12px">${rows.length} فاتورة · فاضل آجل <b class="num">${money(rows.reduce((a, r) => a + Math.max(0, r.rem), 0))}</b></div>` + rows.map(r => `<div class="qcard pay-card" data-pi="${r.i.id}" data-c="${r.i.customer_id}" data-v="${r.i.driver_id || ''}" data-rem="${r.rem}">
        <div class="t"><b>${esc(icname(r.i))}</b><span class="num faint">${r.i.invoice_no || '#' + r.i.id}</span></div>
        <small>${esc(pname(r.i.driver_id) || 'من غير مندوب')} · الفاتورة <b class="num">${money(r.t)}</b>${r.pd ? ` · مدفوع ${money(r.pd)}` : ''}</small>
        <div style="display:flex;gap:6px;align-items:center;margin-top:4px">${r.rem > 0.009 ? `<input class="pyi" type="number" min="0" inputmode="decimal" placeholder="باقي ${money(r.rem)}" style="flex:1;min-width:0"><button class="btn btn-success btn-sm" data-py>حفظ</button>` : '<span class="status-badge st-approved">خالصة</span>'}</div>${r.rem > 0.009 ? `<label class="book-row">نزلت على ${bookAccSelect('data-pacc')}</label>` : ''}</div>`).join('') : empty('مفيش فواتير معتمدة في اليوم ده', '', 'check');
    const save = async card => { const inp = $('.pyi', card), a = Number(inp.value); if (!(a > 0)) return toast('اكتب المبلغ', 'err');
      if (a - +card.dataset.rem > 0.009 && !(await ask('المبلغ أكبر من الباقي', `الباقي ${money(card.dataset.rem)} بس. الزيادة هتنزل من حسابه القديم. تكمل؟`, { ok: 'كمل' }))) return;
      const acc = +$('[data-pacc]', card).value || bookAcc();
      await q(sb.from('customer_payments').insert({ customer_id: +card.dataset.c, amount: a, kind: 'payment', invoice_id: +card.dataset.pi, collector_id: +card.dataset.v || null, account_id: acc, notes: 'من دفتر النقدية' }));
      toast(`اتسجل ${money(a)} على ${cname(+card.dataset.c)} (${accName(acc)})`); const nx = card.nextElementSibling; const ni = nx && $('.pyi', nx) ? +nx.dataset.pi : null;
      await drawPay(); if (ni) $(`[data-pi="${ni}"] .pyi`)?.focus(); };
    box.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.pyi')) { e.preventDefault(); save(e.target.closest('.pay-card')); } };
    box.onclick = e => { const b = e.target.closest('[data-py]'); if (b) { e.stopPropagation(); return busy(b, () => save(b.closest('.pay-card'))); }
      const c = e.target.closest('.pay-card'); if (c && !e.target.closest('input,select,label')) reviewInvoices({ date: PD, driver: PV, startId: +c.dataset.pi, onDone: drawPay }); };
  };
  // فواتير نفس العميل اللي اتعتمدت بعد فاتورة المخزن (نفس اليوم لحد يومين بعده): بتقول مين المندوب اللي راحله، ولو نفس الأصناف جواها يبقى غالبًا مكررة
  let SEEN = [], SL = [];
  const loadSeen = async () => {
    const due = invs.filter(i => i.customer_id && pendBucket(i) !== 'new'); if (!due.length || !navigator.onLine) return;
    SEEN = await q(sb.from('invoices').select('id,invoice_no,customer_id,driver_id,biz_date,approved_at').eq('status', 'approved').in('customer_id', [...new Set(due.map(i => i.customer_id))]).gte('biz_date', due.map(invShiftDay).sort()[0]).order('id'));
    SL = SEEN.length ? await q(sb.from('invoice_lines').select('invoice_id,product_id,qty').in('invoice_id', SEEN.map(x => x.id)).eq('active', true)) : [];
    if (!$('#qwrap')?.isConnected || !qw.isConnected) return;
    if (tab === 'inv') drawQ(); else if (tab === 'held') drawHeld();
  };
  const seenOf = i => { const d = invShiftDay(i); return SEEN.filter(x => x.customer_id === i.customer_id && new Date(x.approved_at) > new Date(i.created_at) && x.biz_date >= d && x.biz_date <= addDays(d, 2)); };
  const sumQty = (ls, pid) => ls.filter(l => l.product_id === pid).reduce((a, l) => a + Number(l.qty), 0);
  const dupOf = i => { const ls = il.filter(l => l.invoice_id === i.id); return ls.length ? seenOf(i).find(x => { const xl = SL.filter(l => l.invoice_id === x.id); return ls.every(l => sumQty(xl, l.product_id) >= sumQty(ls, l.product_id)); }) : null; };
  const guess = i => i.driver_id ? null : seenOf(i).find(x => x.driver_id);
  const drvOf = i => i.driver_id || guess(i)?.driver_id || 0;
  // لون الكارت = حالته: أخضر آخر شفت، برتقالي متأخرة، رمادي لسه بتتجهز. والمندوب والمبلغ والتنبيه كل واحد بلونه
  const BKT = { y: 'آخر شفت', old: 'متأخرة', new: 'لسه بتتجهز' };
  const lateDays = i => Math.max(1, Math.round((new Date(lastReadyDay() + 'T12:00:00') - new Date(invShiftDay(i) + 'T12:00:00')) / 864e5));
  const invCard = (i, items) => { const ls = il.filter(l => l.invoice_id === i.id), k = pendBucket(i), late = k === 'old', g = guess(i), dup = dupOf(i), full = items || apvS;
    const names = ls.slice(0, full ? 99 : 3).map(l => `<span>${esc(prod(l.product_id)?.name)} <b class="num">${fmt(l.qty)}</b></span>`).join('') + (!full && ls.length > 3 ? `<span class="more">+${ls.length - 3}</span>` : '');
    return `<div class="qcard qc-${k}" draggable="true" data-t="inv" data-id="${i.id}"><div class="t"><b>${new Date(i.created_at) > hourAgo ? '<i class="new"></i>' : ''}${esc(icname(i))}</b><span class="num faint">#${i.id}</span></div>
      <div class="qrow"><span class="qamt num">${money(linesTotal(ls) - i.discount)} ج</span><span class="qtag n">${ls.length} صنف</span>${late ? `<span class="qtag late">متأخرة ${lateDays(i) === 1 ? 'يوم' : lateDays(i) === 2 ? 'يومين' : lateDays(i) + (lateDays(i) > 10 ? ' يوم' : ' أيام')}</span>` : k === 'new' ? '<span class="qtag prep">بتتجهز</span>' : ''}${i.driver_id ? `<span class="qtag drv">🚚 ${esc(pname(i.driver_id))}</span>` : '<span class="qtag nodrv">من غير مندوب</span>'}</div>
      <div class="qitems">${names}</div>
      <small>${esc(uname(i.created_by) || 'المخزن')} · ${late || items || apvS ? dt(i.created_at) : tm(i.created_at)}</small>
      ${i.notes ? `<div class="qnote">📝 ${esc(i.notes)}</div>` : ''}
      ${dup ? `<div class="qwarn">⚠ نفس الأصناف موجودة في فاتورة معتمدة ${dup.invoice_no || '#' + dup.id}: راجعها قبل ما تعتمد</div>` : ''}
      ${g ? `<div class="qhint">غالبًا مع ${esc(pname(g.driver_id))} (راح للعميل بفاتورة ${g.invoice_no || '#' + g.id})</div>` : ''}
      <select class="sm qdrv" data-qd="${i.id}" title="المندوب اللي خد الفاتورة: بيتحفظ على طول">${peopleOptions('driver', i.driver_id).replace('—', 'اختار المندوب')}</select>
      ${k !== 'new' ? `<button class="btn btn-sm qret" data-ret="${i.id}" title="مخرجتش أو رجعت: هتظهر عند أمين المخزن في «راجعلك» يستلمها">↩ رجّعها للمخزن</button>` : ''}</div>`; };
  // البحث في كل فواتير المخزن المستنية مهما كان التقسيم: العميل، التليفون، رقم الفاتورة، الصنف، المندوب، الملاحظات
  const digits = t => String(t).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const hayOf = i => normAr([icname(i), i.customer_text, i.notes, pname(i.driver_id), ...il.filter(l => l.invoice_id === i.id).map(l => prod(l.product_id)?.name)].filter(Boolean).join(' '));
  // الرقم: رقم الفاتورة من أوله، أو موجود في الكلام، أو 4 أرقام فأكتر من التليفون
  const hitQ = (i, q) => { const h = hayOf(i), ph = digits([i.customer_phone_text, byId(S.customers, i.customer_id)?.phone].join(' ')); return normAr(q).split(' ').every(w => { const d = w.replace('#', ''); return /^\d+$/.test(d) ? (d.length > 1 && String(i.id).startsWith(d)) || h.includes(d) || (d.length > 3 && ph.includes(d)) : h.includes(w); }); };
  // رجوع من القايمة على طول من غير ما نلمس الفاتورة المفتوحة (نفس اللي بيعمله زرار «رجّعها لأمين المخزن»)
  const retInv = async id => { const i = invs.find(x => x.id === id); if (!i) return;
    const why = await ask('ترجع للمخزن', `فاتورة <b>${esc(icname(i))}</b> #${i.id} مش هتتعتمد ومش هتتحسب على العميل، وهتظهر عند أمين المخزن في «راجعلك» يستلم البضاعة. اكتب السبب:`, { ok: '↩ رجّعها', danger: true, input: 'مثلًا: العميل مستلمش' }); if (!why) return;
    await q(sb.rpc('cancel_invoice', { p_id: id, p_reason: why })); invs.splice(invs.indexOf(i), 1); toast(`فاتورة #${id} رجعت للمخزن`); tab === 'held' ? drawHeld() : drawQ(); indicators(); };
  const setDrv = async t => { const i = invs.find(x => x.id === +t.dataset.qd), old = i.driver_id || '';
    try { await q(sb.rpc('set_driver', { p_kind: 'invoice', p_id: i.id, p_driver: t.value ? +t.value : null })); }
    catch (e) { t.value = old; return toast(isNetErr(e) ? 'مفيش نت: المندوب متسجلش' : e.message || 'المندوب متسجلش', 'err'); }
    i.driver_id = t.value ? +t.value : null; toast(i.driver_id ? `فاتورة #${i.id} مع ${pname(i.driver_id)}` : 'اتشال المندوب'); tab === 'held' ? drawHeld() : drawQ(); };
  const drawQ = () => {
    $('#qsw').hidden = tab !== 'inv';
    if (tab === 'pay' || tab === 'held') { $$('#qwrap .tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab)); return tab === 'pay' ? drawPay() : $('#hl') ? null : drawHeld(); }
    const u = used();
    const all = invs.filter(i => !u.has(i.id)), qb = bks.filter(b => !E.booking_ids.includes(b.id));
    const n = { y: 0, old: 0, new: 0 }; all.forEach(i => n[pendBucket(i)]++);
    const term = digits(apvS).trim(), qi = term ? ['y', 'old', 'new'].flatMap(k => all.filter(i => pendBucket(i) === k && hitQ(i, term))) : all.filter(i => pendBucket(i) === apvF);
    $('#qi').textContent = n.y; $('#qb').textContent = qb.length; heldCount();
    $$('#qwrap .tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    let day = '';
    const head = term ? `<div class="qf"><small class="muted"><b class="num">${qi.length}</b> نتيجة لـ «${esc(apvS)}» في كل الفواتير المستنية</small></div>` : `<div class="qf">${[['y', 'آخر شفت'], ['old', 'متأخرة'], ['new', 'لسه بتتجهز']].map(([k, t]) => `<button class="chip qk-${k} ${apvF === k ? 'on' : ''}" data-qf="${k}">${t} <b class="num">${n[k]}</b></button>`).join('')}
      <small class="muted">${apvF === 'y' ? `شفت ${dayName(lastReadyDay())}: اللي مستني الاعتماد` : apvF === 'old' ? 'من شفتات قبل كده، لسه لا اتعتمدت ولا رجعت المخزن' : 'المخزن لسه بيجهزها، وهتيجي هنا لما يقفل الشفت'}</small></div>`;
    $('#qu').innerHTML = (tab === 'inv' ? head : '') + ((tab === 'inv' ? qi.map(i => { const d = term ? pendBucket(i) : invShiftDay(i), sep = (term || apvF === 'old') && d !== day ? `<div class="qday">${term ? BKT[d] : 'شفت ' + dayName(d)}</div>` : ''; day = d; return sep + invCard(i); }).join('')
      : qb.map(b => `<div class="qcard" draggable="true" data-t="bk" data-id="${b.id}"><div class="t"><b>${esc(icname(b))}</b><span class="faint num">${b.booking_date}</span></div>
        <small>${bl.filter(l => l.booking_id === b.id).map(l => `${esc(prod(l.product_id)?.name)} ${fmt(l.qty)}`).join('، ')}</small><small>${esc(pname(b.driver_id) || 'من غير سواق')}</small></div>`).join(''))
      || empty(tab !== 'inv' ? 'مفيش حجوزات مستنية' : term ? 'مفيش فاتورة بالاسم ده' : apvF === 'y' ? 'فواتير آخر شفت كلها خلصت' : apvF === 'old' ? 'مفيش فواتير متأخرة' : 'مفيش فواتير بتتجهز دلوقتي', tab === 'inv' && !term && apvF === 'y' && n.old ? `فيه ${n.old} فاتورة متأخرة من شفتات قبله` : '', 'check'));
    // الأصناف اللي اتفككت من الفاتورة المفتوحة: بتبان فوق القايمة إنها لسه مع المندوب
    if (tab === 'inv' && E.held.length) $('#qu').insertAdjacentHTML('afterbegin', `<div class="held-now"><div class="muted" style="font-size:12px;padding:6px 8px 2px">✂ اتفكت من الفاتورة المفتوحة (هتتسجل مع الاعتماد)</div>${E.held.map((h, k) => `<div class="qcard held-card"><div class="t"><b>${esc(prod(h.product_id)?.name)}</b><span class="num">${fmt(h.qty)}</span></div>
      <small>لسه مع المندوب <b>${esc(pname(E.driver_id) || '— اختار المندوب')}</b> · ${esc(h.reason)}</small><button class="btn btn-ghost btn-sm" data-unh="${k}" title="يرجع للفاتورة ويتحسب على العميل">↩ رجّعه للفاتورة</button></div>`).join('')}</div>`);
  };
  // تفكيك صنف من فاتورة المخزن (كله أو جزء): مش مبيع، يتشال من الفاتورة ويفضل مع المندوب لحد ما المحاسب يسجل رجوعه
  const UNP_R = ['العميل رفضه / مستلمهوش', 'مش مطلوب للعميل ده', 'اتبعت بالغلط', 'هيتباع لعميل تاني'];
  const unpack = i => {
    const l = E.lines[i]; if (!l) return;
    modal({ title: `تفكيك: ${esc(prod(l.product_id)?.name)}`, body: `<p style="margin-top:0" class="muted">الكمية دي مش هتتحسب على العميل ومش هتنقص من المخزون، وهتفضل مسجلة إنها مع المندوب <b>${esc(pname(E.driver_id) || '(اختار المندوب قبل الاعتماد)')}</b> لحد ما ترجع.</p>
      <div class="row"><div class="form-group"><label class="req">الكمية المتفككة</label><input id="uq" type="number" min="0" max="${l.qty}" value="${l.qty}"><small class="muted">في الفاتورة ${fmt(l.qty)}</small></div>
      <div class="form-group" style="flex:2"><label class="req">السبب</label><input id="ur" list="urs" placeholder="ليه اتفك؟"><datalist id="urs">${UNP_R.map(r => `<option value="${esc(r)}">`).join('')}</datalist></div></div>`,
      foot: `<button class="btn btn-warning" id="uok">✂ فكّك</button><button class="btn btn-secondary" data-x>رجوع</button>` }, (m, close) => {
      const qi = $('#uq', m), ri = $('#ur', m); qi.select(); qi.focus();
      const go = () => { const q = Number(qi.value), r = ri.value.trim();
        if (!(q > 0) || q > l.qty) { qi.focus(); return toast(`الكمية لازم تبقى بين 0 و ${fmt(l.qty)}`, 'err'); }
        if (!r) { ri.focus(); return toast('اكتب السبب', 'err'); }
        const ex = E.held.find(h => h.product_id === l.product_id && h.src === l._src && h.price === l.price && h.reason === r);
        if (ex) ex.qty += q; else E.held.push({ product_id: l.product_id, qty: q, price: l.price, src: l._src, reason: r });
        l.qty = +(l.qty - q).toFixed(3); if (!(l.qty > 0)) E.lines.splice(i, 1);
        close(); drawE(); toast(`اتفك ${fmt(q)} ${prod(l.product_id)?.name || ''}: لسه مع المندوب`); };
      $('#uok', m).onclick = go; m.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    });
  };
  // رجوع صنف متفكك للفاتورة المفتوحة (قبل الاعتماد)
  const unhold = k => { const h = E.held[k]; if (!h) return; E.held.splice(k, 1);
    const l = E.lines.find(x => x.product_id === h.product_id && x._src === h.src && x.price === h.price);
    if (l) l.qty = +(l.qty + h.qty).toFixed(3); else { const x = { product_id: h.product_id, qty: h.qty, price: h.price, _src: h.src }; orig.set(x, { qty: h.qty, price: h.price }); E.lines.push(x); }
    drawE(); };
  // تاب «مع المناديب»: كل الأصناف المتفككة اللي لسه مرجعتش + فواتير امبارح والمتأخرة اللي لسه متقفلتش، والمحاسب يسجل رجوعها للمخزن (كله أو جزء) أو يقفلها بسبب
  let HV = sessionStorage.heldDrv || '', HS = false;
  const drawHeld = async () => {
    $('#qu').innerHTML = `<div style="padding:8px;display:flex;gap:6px;flex-wrap:wrap"><select id="hv" style="flex:1"><option value="">كل المناديب</option>${S.people.filter(p => p.kind === 'driver').map(p => `<option value="${p.id}" ${String(p.id) === HV ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <label style="display:flex;gap:4px;align-items:center;font-size:13px"><input type="checkbox" id="hs" ${HS ? 'checked' : ''}> اللي اتقفلت كمان</label>
      <small class="muted" style="width:100%">اللي المفروض يتقفل أو يرجع المخزن مع كل مندوب: الفواتير اللي لسه متعتمدتش (آخر شفت والمتأخرة)، والأصناف المتفككة. اللي لسه بتتجهز مش هنا.</small></div><div id="hl">${empty('بيحمّل...')}</div>`;
    $('#hv').onchange = e => { HV = sessionStorage.heldDrv = e.target.value; drawHeld(); };
    $('#hs').onchange = e => { HS = e.target.checked; drawHeld(); };
    let qq = sb.from('held_items').select('*').order('id', { ascending: false }).limit(300); if (!HS) qq = qq.eq('status', 'open'); if (HV) qq = qq.eq('driver_id', +HV);
    let xs; try { xs = await q(qq); } catch (e) { if (isNetErr(e)) xs = []; else { const b = $('#hl'); if (b) b.innerHTML = empty('مش قادر أجيب الأصناف المتفككة', /held_items/.test(e.message || '') ? 'قاعدة البيانات لسه متحدثتش (044)' : esc(e.message || ''), 'x'); return; } }
    const ev = xs.length ? await q(sb.from('held_item_events').select('*').in('held_id', xs.map(x => x.id)).order('id')).catch(() => []) : [];
    const box = $('#hl'); if (!box) return;
    heldCount(true);
    const by = new Map(), grp = k => { if (!by.has(k)) by.set(k, { rows: [], inv: [] }); return by.get(k); };
    dueInvs().filter(i => !HV || drvOf(i) === +HV).forEach(i => grp(drvOf(i)).inv.push(i)); xs.forEach(x => grp(x.driver_id || 0).rows.push(x));
    const nOpen = rows => rows.filter(r => r.status === 'open').length;
    // «من غير مندوب» في الآخر، واللي معاه أكتر في الأول
    const gs = [...by].sort(([a, x], [b, y]) => !a - !b || (y.inv.length + nOpen(y.rows)) - (x.inv.length + nOpen(x.rows)));
    box.innerHTML = gs.length ? gs.map(([d, { rows, inv }]) => `<div class="qday">${esc(pname(d) || 'لسه متحددش المندوب')} <small>${[inv.length ? `${inv.length} فاتورة لسه متقفلتش` : '', nOpen(rows) ? `${nOpen(rows)} صنف متفكك لسه مرجعش` : ''].filter(Boolean).join(' · ')}</small></div>` + inv.map(i => invCard(i, true)).join('') + rows.map(x => {
      const rem = +(x.qty - x.returned_qty - x.closed_qty).toFixed(3), hist = ev.filter(e => e.held_id === x.id);
      return `<div class="qcard held-card ${x.status === 'done' ? 'done' : ''}" data-h="${x.id}" data-rem="${rem}"><div class="t"><b>${esc(prod(x.product_id)?.name || '#' + x.product_id)}</b><span class="num">${fmt(rem)}${rem !== +x.qty ? ` <small class="faint">من ${fmt(x.qty)}</small>` : ''}</span></div>
        <small>${esc(cname(x.customer_id) || '')} · ${x.biz_date} · ${esc(x.reason)}</small>
        ${hist.map(e => `<small class="muted">${e.kind === 'return' ? '↩ رجع المخزن' : '✓ اتقفل'} ${fmt(e.qty)} · ${dt(e.created_at)}${e.created_by_name ? ' · ' + esc(e.created_by_name) : ''}${e.notes ? ' · ' + esc(e.notes) : ''}</small>`).join('')}
        ${x.status === 'open' ? `<div style="display:flex;gap:6px;margin-top:4px"><button class="btn btn-success btn-sm" data-hr="return">↩ رجع المخزن</button><button class="btn btn-ghost btn-sm" data-hr="close" title="مثلا اتباع في فاتورة تانية">قفل بسبب</button></div>` : badge('approved', 'اتقفل')}</div>`; }).join('')).join('')
      : empty(HV ? 'مفيش حاجة مع المندوب ده' : 'مفيش حاجة مع المناديب', '', 'check');
    box.onclick = e => { const b = e.target.closest('[data-hr]'); if (!b) return; const c = b.closest('[data-h]'), kind = b.dataset.hr, rem = +c.dataset.rem, nm = $('.t b', c).textContent;
      modal({ title: kind === 'return' ? `رجوع للمخزن: ${esc(nm)}` : `قفل: ${esc(nm)}`, body: `<div class="row"><div class="form-group"><label class="req">الكمية</label><input id="hq" type="number" min="0" max="${rem}" value="${rem}"><small class="muted">لسه مع المندوب ${fmt(rem)}</small></div>
        <div class="form-group" style="flex:2"><label class="${kind === 'close' ? 'req' : ''}">${kind === 'close' ? 'السبب' : 'ملاحظة'}</label><input id="hn" placeholder="${kind === 'close' ? 'مثلا: اتباع في فاتورة رقم ...' : 'اختياري'}"></div></div>`,
        foot: `<button class="btn ${kind === 'return' ? 'btn-success' : 'btn-warning'}" id="hok">${kind === 'return' ? 'سجّل الرجوع' : 'اقفل'}</button><button class="btn btn-secondary" data-x>رجوع</button>` }, (m, close) => {
        $('#hq', m).select(); $('#hq', m).focus();
        $('#hok', m).onclick = ev2 => { const qn = Number($('#hq', m).value), n = $('#hn', m).value.trim();
          if (!(qn > 0) || qn > rem) return toast(`الكمية لازم تبقى بين 0 و ${fmt(rem)}`, 'err'); if (kind === 'close' && !n) return toast('اكتب السبب', 'err');
          busy(ev2.currentTarget, async () => { await q(sb.rpc('settle_held_item', { p_id: +c.dataset.h, p_qty: qn, p_kind: kind, p_notes: n || null })); close(); toast(kind === 'return' ? `اتسجل رجوع ${fmt(qn)} ${nm} للمخزن` : 'اتقفل'); drawHeld(); }); };
      }); };
  };
  const dueInvs = () => { const u = used(); return invs.filter(i => !u.has(i.id) && pendBucket(i) !== 'new'); };
  let heldN = null; // الأصناف المتفككة المفتوحة، بتتقري من القاعدة أول مرة وبعد كل تسجيل رجوع
  const heldCount = async fresh => { if (heldN == null || fresh) { const r = await sb.from('held_items').select('id', { count: 'exact', head: true }).eq('status', 'open').then(r => r, () => null); if (r && !r.error) heldN = r.count; }
    const x = $('#qh'); if (x) x.textContent = dueInvs().length + (heldN || 0); };
  const orig = new Map(); // الكمية والسعر الأصليين لكل سطر جاي من المخزن
  const drawE = () => {
    const c = byId(S.customers, E.customer_id);
    $('#ec').value = c ? custLabel(c) : '';
    $('#ed').value = E.driver_id || ''; drvLeft(); $('#edi').value = E.discount; $('#en').value = E.notes;
    $('#est').value = E.sale_type; $('#epmd').value = E.price_mode || ''; $('#epd').value = E.paid; $('#epm').value = E.pay_account || '';
    const base = E.id ? invs.find(i => i.id === E.id) : null;
    $('#wt').textContent = base ? `فاتورة مخزن #${base.id}` : 'فاتورة جديدة';
    $('#wst').innerHTML = base ? stBadge('pending') : badge('info', 'جديدة');
    $('#wm').innerHTML = base ? `<span>أمين المخزن: ${esc(uname(base.created_by) || '—')}</span><span>${dt(base.created_at)}</span>` : '';
    $('#ecx').hidden = !E.id;
    const al = [];
    if (E.merge_ids.length) al.push(`اتسحب فيها فواتير: ${E.merge_ids.map(x => '#' + x).join(' ')}`);
    if (E.booking_ids.length) al.push(`حجوزات: ${E.booking_ids.length}`);
    if (E.price_mode) { const ms = E.lines.filter(l => !isBird(l) && SPA?.get(l.product_id)?.miss).length; al.push(`${esc(PMODES[E.price_mode])}: الأسعار بتتحسب لوحدها${E.price_mode === 'qebli' ? ' (في الحسابات: الشراء + 50% من الهامش)' : ''}، وتقدر تعدّلها${ms ? ` · <b class="text-danger">⚠ ${ms} صنف ناقصه سعر</b>` : ''}`); }
    const ft = !E.customer_id && [base, ...E.merge_ids.map(m => invs.find(i => i.id === m))].find(x => x?.customer_text);
    const notesW = [base, ...E.merge_ids.map(m => invs.find(i => i.id === m))].filter(x => x?.notes).map(x => esc(x.notes));
    const taken = [E.id, ...E.merge_ids].filter(Boolean);
    $('#walert').innerHTML = (taken.length ? `<div class="taken-bar">${taken.map(x => `<span class="taken" draggable="true" data-back-drag="${x}">فاتورة مخزن #${x} · ${esc(cname(invs.find(i => i.id === x)?.customer_id))}<button class="btn btn-ghost btn-sm" data-back="${x}" title="ترجع لقايمة فواتير المخزن زي ما كانت">↩ رجّعها للقايمة</button></span>`).join('')}</div>` : '')
      + (ft ? `<div class="alert alert-warn">✍ أمين المخزن كتب الاسم بإيده: <b>${esc(ft.customer_text)}</b>${ft.customer_phone_text ? ` · <span dir="ltr">${esc(ft.customer_phone_text)}</span>` : ''}${ft.customer_address_text ? ' · ' + esc(ft.customer_address_text) : ''}. اختار العميل الصح من خانة العميل، أو لو جديد فعلًا: <button class="btn btn-sm btn-primary" id="ftnew">ضيفه عميل جديد</button> <button class="btn btn-sm btn-secondary" id="ftfind">دوّر بالاسم ده</button></div>` : '')
      + (al.length ? `<div class="alert alert-info">${al.join(' · ')}</div>` : '') + (notesW.length ? `<div class="alert alert-warn">ملاحظات المخزن: ${notesW.join(' - ')}</div>` : '');
    drawBirds();
    const oth = E.lines.map((l, i) => [l, i]).filter(([l]) => !isBird(l));
    $('#el').innerHTML = oth.length ? table('<th>م</th><th>الصنف</th><th class="n">المطلوب</th><th>المعتمد</th><th>السعر</th><th class="n">الإجمالي</th><th></th>', oth.map(([l, i], n) => {
      const o = orig.get(l), sp = Number(prod(l.product_id)?.sale_price || 0);
      const qc = o && o.qty !== l.qty, pc = (o ? o.price : sp) !== l.price, isOffer = !E.price_mode && offerOn() && l.price < sp && offerPrice(prod(l.product_id)) === Number(l.price), low = !E.price_mode && !isOffer && l.price < sp, SPl = E.price_mode ? SPA?.get(l.product_id) : null;
      const lp = LP.get(l.product_id), av = S.stock.get(l.product_id)?.available, tq = qtyIn(E.lines, l.product_id);
      return `<tr><td class="idx">${n + 1}</td><td>${esc(prod(l.product_id)?.name)}${isOffer ? `<br><small class="text-success">سعر العرض (بدل ${money(sp)})</small>` : ''}${low ? `<br><small class="text-danger">أقل من سعر البيع العادي (${money(sp)})</small>` : ''}${lp ? `<br><small class="muted">آخر سعر للعميل ده: ${lp.price !== l.price ? `<a href="javascript:void 0" data-lp="${i}" title="دوس عشان تاخده">${money(lp.price)}</a>` : `<b>${money(lp.price)}</b>`}${lp.d ? ` (${lp.d})` : ""}</small>` : ''}${av != null && tq > av ? `<br><small class="text-danger">المتاح في المخزن ${fmt(av)} بس</small>` : ''}${E.price_mode ? '' : '<br>' + dupBtn(i)}</td>
        <td class="n faint">${o ? fmt(o.qty) : '—'}</td><td class="${qc ? 'changed' : ''}" style="width:110px"><input type="number" data-f="qty" data-i="${i}" value="${l.qty}"></td>
        <td class="${(E.price_mode ? SPl && l.price !== SPl.price : pc) ? 'changed' : ''}" style="width:130px">${E.price_mode === 'qebli' ? '<small class="muted">في الحسابات</small>' : ''}<input type="number" data-f="price" data-i="${i}" value="${l.price}">${SPl && l.price !== SPl.price ? `<small class="muted num">المحسوب ${money(SPl.price)}</small>` : ''}${E.price_mode && l.price < Number(prod(l.product_id)?.wholesale_price || 0) ? '<br><small class="text-danger">أقل من سعر الشراء</small>' : ''}${E.price_mode === 'qebli' ? `<label class="prnt">المطبوع للعميل<input type="number" min="0" data-f="print" data-i="${i}" value="${l.print ?? SPl?.print ?? ''}"></label>` : ''}${SPl?.miss ? `<br><small class="text-danger">⚠ ناقص ${esc(SPl.miss)}</small>` : ''}</td>
        <td class="n">${money(l.qty * l.price)}</td><td style="width:${l._src ? 96 : 40}px;white-space:nowrap">${l._src ? `<button class="btn btn-ghost btn-sm" data-unp="${i}" title="الصنف ده (كله أو جزء منه) مش هيتباع: يتشال من الفاتورة ويفضل مع المندوب لحد ما يرجعه">✂ تفكيك</button>` : ''}<button class="icon-btn" data-del="${i}">${ico('x')}</button></td></tr>`; }).join(''), { max: false })
      : (E.lines.length ? '' : empty('الأدوية والمستلزمات', 'الكتاكيت اكتبها في الجدول اللي فوق، والباقي ضيفه بالبحث أو اسحب فاتورة من المخزن', 'file'));
    totals(); drawQ();
    S.dirty = E.lines.length > 0;
    saveDraft();
    if (wantFocus) { const w = wantFocus; wantFocus = null; (w === 'ep' ? $('#ep') : $(`#el input[data-f="${w.f}"][data-i="${w.i}"]`))?.select?.(); if (w === 'ep') $('#ep').focus(); }
  };
  // جدول الكتاكيت: كل الأصناف مكتوبة تحت بعض جاهزة (زي شاشة البرنامج القديم)، والمحاسب يكتب الكمية ويتحرك بالأسهم
  const isBird = l => prod(l.product_id)?.kind === 'طيور';
  // كل صنف له خانة أو أكتر (نفس الصنف بسعرين = خانتين). الخانة: l = سطر الفاتورة (أو null لسه ملوش كمية)، p = سعر اتكتب قبل الكمية
  const bSlots = new Map();
  const slotsOf = id => {
    const mine = E.lines.filter(l => l.product_id === id); let ss = bSlots.get(id) || [{ l: null }];
    ss = ss.filter(x => !x.l || mine.includes(x.l));
    mine.filter(l => !ss.some(x => x.l === l)).forEach(l => { const free = ss.find(x => !x.l); if (free) free.l = l; else ss.push({ l }); });
    if (!ss.length) ss.push({ l: null });
    bSlots.set(id, ss); return ss;
  };
  let bOpen = localStorage.birdGrid !== '0';
  const bInfo = () => { const u = E.lines.filter(isBird); return u.length ? `${u.length} صنف · ${fmt(u.reduce((a, x) => a + Number(x.qty || 0), 0))} عدد · ${money(linesTotal(u))} ج` : 'اكتب الكمية قصاد الصنف، و↑↓ أو Enter للصنف اللي تحته'; };
  function drawBirds(force = false) {
    const box = $('#bgrid'), bl = birdList(); if (!box) return;
    $('#bgt').innerHTML = `${bOpen ? '▾' : '◂'} الكتاكيت والطيور <small class="muted">${bInfo()}</small>`;
    box.hidden = !bOpen || !bl.length; if (box.hidden) return;
    if (!force && box.contains(document.activeElement) && box.firstChild) return updBirds();
    box.innerHTML = `<table class="data-table bird-grid"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th class="n">الإجمالي</th></tr></thead><tbody>${bl.map(p => slotsOf(p.id).map((x, k) => {
      const l = x.l, pr = l ? l.price : (x.p ?? priceFor(p)), at = `data-k="${k}"`;
      return `<tr data-b="${p.id}" ${at} class="${l ? 'on' : ''}"><td>${esc(p.name)}${k ? ` <small class="muted">(سعر ${k + 1})</small> <button type="button" class="icon-btn b-x" data-bx="${p.id}" ${at} title="شيل السطر ده">×</button>` : ` <button type="button" class="b-add" data-badd="${p.id}" title="ضيف نفس الصنف في سطر تاني بسعر مختلف">+ سعر تاني</button>`}</td><td><input type="number" min="0" inputmode="numeric" data-bq="${p.id}" ${at} value="${l ? l.qty : ''}" placeholder="—"></td>
        <td><input type="number" min="0" inputmode="decimal" data-bp="${p.id}" ${at} value="${pr || ''}" class="${pr < Number(p.sale_price || 0) ? 'low' : ''}" title="${pr < Number(p.sale_price || 0) ? 'أقل من سعر البيع العادي ' + money(p.sale_price) : ''}"></td><td class="n" data-bt>${l ? money(l.qty * l.price) : ''}</td></tr>`; }).join('')).join('')}</tbody></table>`;
  }
  function updBirds() { $$('#bgrid tr[data-b]').forEach(tr => { const l = (bSlots.get(+tr.dataset.b) || [])[+tr.dataset.k]?.l;
    tr.classList.toggle('on', !!l); $('[data-bt]', tr).textContent = l ? money(l.qty * l.price) : ''; }); const s = $('#bgt small'); if (s) s.textContent = bInfo(); }
  const setBird = (id, k, f, v) => {
    const x = slotsOf(id)[k]; if (!x) return;
    if (f === 'qty') {
      if (v > 0) { if (x.l) x.l.qty = v; else { x.l = { product_id: id, qty: v, price: x.p ?? priceFor(prod(id)) }; E.lines.push(x.l); } }
      else if (x.l) { x.p = x.l.price; E.lines.splice(E.lines.indexOf(x.l), 1); x.l = null; }
    } else { x.p = v; if (x.l) x.l.price = v; const sp = Number(prod(id)?.sale_price || 0), i = $(`#bgrid [data-bp="${id}"][data-k="${k}"]`); i?.classList.toggle('low', v < sp); if (i) i.title = v < sp ? 'أقل من سعر البيع العادي ' + money(sp) : ''; }
    updBirds(); totals(); S.dirty = E.lines.length > 0; saveDraft();
  };
  const addSlot = id => { const ss = slotsOf(id); ss.push({ l: null, p: ss[0].l?.price ?? ss[0].p }); drawBirds(true); $(`#bgrid [data-bq="${id}"][data-k="${ss.length - 1}"]`)?.focus(); };
  const rmSlot = (id, k) => { const ss = slotsOf(id), x = ss[k]; if (!x) return; if (x.l) E.lines.splice(E.lines.indexOf(x.l), 1); ss.splice(k, 1); drawBirds(true); totals(); S.dirty = E.lines.length > 0; saveDraft(); };
  setTimeout(() => {
    const g = $('#bgrid'); if (!g) return;
    $('#bgt').onclick = () => { bOpen = !bOpen; localStorage.birdGrid = bOpen ? '1' : '0'; drawBirds(); if (bOpen) $('#bgrid input')?.focus(); };
    g.addEventListener('input', e => { const t = e.target, v = Number(t.value) || 0; if (t.dataset.bq) setBird(+t.dataset.bq, +t.dataset.k, 'qty', v); else if (t.dataset.bp) setBird(+t.dataset.bp, +t.dataset.k, 'price', v); });
    g.addEventListener('mousedown', e => { if (e.target.closest('[data-badd],[data-bx]')) e.preventDefault(); });
    g.addEventListener('click', e => { const a = e.target.closest('[data-badd]'), x = e.target.closest('[data-bx]'); if (a) addSlot(+a.dataset.badd); else if (x) rmSlot(+x.dataset.bx, +x.dataset.k); });
    g.addEventListener('focusin', e => e.target.select?.());
    g.addEventListener('focusout', () => setTimeout(() => { if (!g.contains(document.activeElement)) drawE(); }));
    gridNav(g, { enter: false });
    // Enter زي الإكسل: ينزل للصنف اللي تحته في نفس العمود، وبعد آخر صنف يروح لبحث الأدوية
    g.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('input')) return; e.preventDefault();
      const nx = e.target.closest('tr').nextElementSibling, col = e.target.dataset.bq != null ? 'bq' : 'bp';
      const n = nx && $(`[data-${col}]`, nx); if (n) n.focus(); else $('#ep').focus(); });
  });
  // مسودة تلقائية للفاتورة الجديدة (مش فواتير المخزن) عشان لو الصفحة اتقفلت
  const DK = 'accDraft_' + S.me.id;
  let wantFocus = null, LP = new Map();
  function saveDraft() { if (!E.id && !E.merge_ids.length && E.lines.length) localStorage[DK] = JSON.stringify({ ...E, at: Date.now() }); else if (!E.lines.length) localStorage.removeItem(DK); }
  const loadLast = async () => { LP = await lastPrices(E.customer_id); drawE(); };
  const totals = () => {
    const sub = linesTotal(E.lines);
    $('#esub').textContent = money(sub); $('#et').textContent = money(sub - E.discount) + ' ج';
    $('#erem').textContent = money(sub - E.discount - E.paid);
    // السابق والمديونية: الرصيد السابق = المعتمد قبل الفاتورة دي (المستنية مش محسوبة فيه)
    const net = sub - E.discount, sg = v => `<b class="num ${v > 0.009 ? 'text-danger' : v < -0.009 ? 'text-success' : ''}">${money(v)}</b>${v < -0.009 ? ' <small class="muted">(له)</small>' : ''}`;
    $('#ebal').innerHTML = !E.customer_id ? '' : bal == null ? (canMoney() ? '<div class="r"><span class="muted">الرصيد السابق</span><span class="faint">بيحمّل...</span></div>' : '')
      : `<div class="ebal-box"><div class="r"><span class="muted">الرصيد السابق</span>${sg(bal)}</div>
        <div class="r"><span class="muted">المديونية مع الفاتورة دي</span>${sg(bal + net)}</div>
        <div class="r"><span>المتبقي على العميل بعد المدفوع</span>${sg(bal + net - E.paid)}</div></div>`;
    const cb = $('#ecbal'); if (cb) cb.innerHTML = E.customer_id && bal != null ? `السابق: ${sg(bal)}` : '';
  };
  const loadBal = async () => { const cid = E.customer_id; bal = null; totals(); const b = cid ? await balanceOf(cid).catch(() => null) : null; if (E.customer_id === cid) { bal = b; totals(); } };
  const reset = () => { Object.assign(E, { id: null, customer_id: null, driver_id: null, lines: [], merge_ids: [], booking_ids: [], discount: 0, notes: '', sale_type: 'جملة', paid: 0, pay_account: defAccount(), held: [], price_mode: '', inv_date: today() }); SPA = null; showDay(); orig.clear(); bSlots.clear(); bal = null; LP = new Map(); localStorage.removeItem(DK); };
  const take = async (t, id) => {
    if (t === 'inv') {
      const inv = invs.find(i => i.id === id); const ls = il.filter(l => l.invoice_id === id);
      if (E.customer_id && E.customer_id !== inv.customer_id && !(await ask('عميل مختلف', `الفاتورة دي باسم <b>${esc(icname(inv))}</b> مش نفس عميل الفاتورة المفتوحة. تضيفها برضه؟`, { ok: 'ضيفها' }))) return;
      if (!E.lines.length && (inv.price_mode || '') !== E.price_mode) { E.price_mode = inv.price_mode || ''; SPA = await spMap(E.price_mode).catch(() => null); }
      if (!E.id && !E.lines.length) E.id = id; else E.merge_ids.push(id);
      E.customer_id ||= inv.customer_id; E.driver_id ||= inv.driver_id; E.discount += Number(inv.discount || 0); if (inv.sale_type && !E.lines.length) E.sale_type = inv.sale_type;
      ls.forEach(l => { const x = { product_id: l.product_id, qty: Number(l.qty), price: Number(l.price), ...(l.print_price == null ? {} : { print: Number(l.print_price) }), _src: id }; orig.set(x, { qty: x.qty, price: x.price }); E.lines.push(x); });
    } else {
      const b = bks.find(x => x.id === id);
      if (E.customer_id && E.customer_id !== b.customer_id && !(await ask('عميل مختلف', `الحجز ده باسم <b>${esc(icname(b))}</b>. تضيفه برضه؟`, { ok: 'ضيفه' }))) return;
      E.booking_ids.push(id); E.customer_id ||= b.customer_id; E.driver_id ||= b.driver_id;
      bl.filter(l => l.booking_id === id).forEach(l => { const x = { product_id: l.product_id, qty: Number(l.qty), price: priceFor(prod(l.product_id)) }; orig.set(x, { qty: x.qty, price: x.price }); E.lines.push(x); });
    }
    drawE(); loadBal(); loadLast();
  };
  // رجوع فاتورة مخزن اتسحبت بالغلط لقايمة اليمين (مفيش حاجة اتحفظت، فهي بترجع زي ما كانت)
  const giveBack = async id => {
    const mine = E.lines.filter(l => l._src === id), inv = invs.find(i => i.id === id);
    const changed = E.held.some(h => h.src === id) || mine.some(l => { const o = orig.get(l); return o && (o.qty !== l.qty || o.price !== l.price); }) || mine.length !== il.filter(l => l.invoice_id === id).length;
    if (changed && !(await ask('ترجّع الفاتورة؟', `فيه تعديلات على أصناف فاتورة #${id} هتضيع، والفاتورة هترجع للقايمة زي ما أمين المخزن عملها.`, { ok: 'رجّعها', danger: true }))) return;
    E.lines = E.lines.filter(l => l._src !== id); E.held = E.held.filter(h => h.src !== id);
    if (E.id === id) E.id = E.merge_ids.shift() || null; else E.merge_ids = E.merge_ids.filter(x => x !== id);
    E.discount = Math.max(0, E.discount - Number(inv?.discount || 0));
    if (!E.id && !E.merge_ids.length && !E.lines.some(l => !l._src)) { reset(); }
    drawE(); loadBal(); toast(`فاتورة #${id} رجعت للقايمة`);
  };
  $('#walert').onclick = async e => { const b = e.target.closest('[data-back]'); if (b) return giveBack(+b.dataset.back);
    const src = [E.id, ...E.merge_ids].map(x => invs.find(i => i.id === x)).find(x => x?.customer_text);
    if (e.target.closest('#ftfind') && src) { const i = $('#ec'); i.value = src.customer_text.split(' ').slice(0, 2).join(' '); i.focus(); i.dispatchEvent(new Event('input')); return; }
    if (e.target.closest('#ftnew') && src) {
      const same = S.customers.filter(c => !c.person_id).filter(c => matchAr(c.name, src.customer_text) || (src.customer_phone_text && c.phone && c.phone.replace(/\D/g, '').endsWith(src.customer_phone_text.replace(/\D/g, '').slice(-9))));
      if (same.length && !(await ask('فيه عملاء شبهه', `لقيت ${same.length} عميل شبه الاسم أو الرقم ده: <b>${same.slice(0, 5).map(c => esc(c.name)).join('، ')}</b>. متأكد إنه جديد؟`, { ok: 'أيوه، جديد' }))) return;
      const [c] = await q(sb.from('customers').insert({ name: src.customer_text, phone: src.customer_phone_text, address: src.customer_address_text, rep_id: src.rep_id || null }).select());
      S.customers.push(c); E.customer_id = c.id; toast(`اتضاف العميل ${c.name}`); drawE(); loadBal(); loadLast(); } };
  $('#walert').addEventListener('dragstart', e => { const c = e.target.closest('[data-back-drag]'); if (c) e.dataTransfer.setData('text', 'back:' + c.dataset.backDrag); });
  const qw = $('#qwrap');
  qw.ondragover = e => { e.preventDefault(); qw.classList.add('over'); };
  qw.ondragleave = () => qw.classList.remove('over');
  qw.ondrop = e => { e.preventDefault(); qw.classList.remove('over'); const [t, id] = e.dataTransfer.getData('text').split(':'); if (t === 'back') giveBack(+id); };
  $('#qs').oninput = e => { apvS = e.target.value; drawQ(); };
  $('#qs').onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.target.value = apvS = ''; drawQ(); } };
  $('#qwrap .tabs').onclick = e => { const t = e.target.closest('[data-t]')?.dataset.t; if (t) { tab = apvT = t; drawQ(); } };
  $('#qu').addEventListener('dragstart', e => { const c = e.target.closest('.qcard'); e.dataTransfer.setData('text', c.dataset.t + ':' + c.dataset.id); });
  $('#qu').onclick = async e => {
    if (e.target.closest('select')) return;
    const rt = e.target.closest('[data-ret]'); if (rt) return busy(rt, () => retInv(+rt.dataset.ret));
    const qf = e.target.closest('[data-qf]'); if (qf) { apvF = qf.dataset.qf; return drawQ(); }
    const uh = e.target.closest('[data-unh]'); if (uh) return unhold(+uh.dataset.unh);
    const c = e.target.closest('.qcard'); if (!c || c.classList.contains('pay-card') || c.classList.contains('held-card')) return;
    if (E.lines.length) {
      const keep = await ask('فيه فاتورة مفتوحة', 'تضيف دي على الفاتورة المفتوحة؟ ولا تقفل المفتوحة من غير حفظ وتفتح دي لوحدها؟', { ok: 'ضيفها على المفتوحة' });
      if (!keep) { if (!(await ask('تقفل المفتوحة؟', 'التعديلات اللي في الفاتورة المفتوحة هتضيع.', { ok: 'اقفلها وافتح الجديدة', danger: true }))) return; reset(); }
    }
    if (tab === 'held') { tab = apvT = 'inv'; apvF = pendBucket(invs.find(i => i.id === +c.dataset.id)); }
    take(c.dataset.t, +c.dataset.id);
  };
  $('#qu').addEventListener('change', e => { if (e.target.dataset.qd) setDrv(e.target); });
  const drop = $('#drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const [t, id] = e.dataTransfer.getData('text').split(':'); if (t && t !== 'back') take(t, +id); };
  $('#ec').onchange = e => { const cur = byId(S.customers, E.customer_id); if (cur?.person_id && cur.name === e.target.value.trim()) return; const c = findCustomer(e.target.value); if (c?.id === E.customer_id && c) return; E.customer_id = c?.id || null; if (!c && e.target.value) toast('العميل مش موجود، ضيفه من البيانات الأساسية الأول', 'err'); loadBal(); loadLast(); };
  // العملاء + الموردين اللي مش مربوطين بعميل (البيع لمورد بينزل من حسابه)
  // + كل الموظفين والسواقين (من حسابات الأشخاص): البيع ليهم بينزل على حساب السلف بتاعهم
  picker($('#ec'), { ...PARTY_PICK, onPick: async c => { c = await partyCustomer(c); if (!c) return;
      $('#ec').value = c.person_id ? c.name : custLabel(c); E.customer_id = c.id; loadBal(); loadLast(); $('#ep').focus(); if (c.price_mode && c.price_mode !== E.price_mode) { setModeA(c.price_mode); toast(`العميل ده بـ«${PMSHORT[c.price_mode]}»`, 'warn'); } } });
  // السعر اللي قدام المحاسب هو اللي بيتحفظ (079)
  const linesOut = () => E.lines.map(l => ({ ...l, ...(E.price_mode && !isBird(l) ? { manual: true } : {}) }));
  const setModeA = async m => { try { SPA = await spMap(m); } catch (e) { $('#epmd').value = E.price_mode; return toast('مقدرتش أحسب الأسعار الخاصة: ' + (e.message || ''), 'err'); }
    E.price_mode = m; E.lines.filter(l => !isBird(l)).forEach(l => { const p = prod(l.product_id); if (p) l.price = priceFor(p); delete l.print; const sp = m === 'qebli' && SPA?.get(l.product_id); if (sp?.print) l.print = sp.print; }); drawE(); };
  $('#epmd').onchange = e => setModeA(e.target.value);
  async function drvLeft() { const t = $('#edl'); if (t) t.textContent = E.driver_id ? await driverLeftText(E.driver_id) : ''; }
  $('#ed').onchange = e => { E.driver_id = e.target.value ? +e.target.value : null; drvLeft(); totals(); if (E.held.length) drawQ(); };
  const needDrv = () => { if (!E.driver_id && E.lines.some(l => prod(l.product_id)?.kind === 'طيور')) { $('#ed').focus(); toast('الفاتورة فيها كتاكيت/طيور: اختار المندوب عشان تتخصم من اللي معاه', 'err'); return true; } };
  $('#ea').onchange = e => localStorage.approver = e.target.value;
  $('#edi').oninput = e => { E.discount = Number(e.target.value) || 0; totals(); };
  $('#en').oninput = e => E.notes = e.target.value;
  $('#epd').oninput = e => { E.paid = Number(e.target.value) || 0; totals(); };
  $('#epm').onchange = e => E.pay_account = +e.target.value || null;
  $('#est').onchange = e => { E.sale_type = e.target.value; E.lines.forEach(l => l.price = priceFor(prod(l.product_id))); drawE(); toast(`الأسعار اتحسبت ${E.sale_type}`); };
  $('#eqp').onclick = () => quickPay(E.customer_id, () => loadBal());
  $('#erv').onclick = () => reviewInvoices({ date: today(), onDone: () => { if (tab === 'pay') drawPay(); } });
  const addProd = p => { if (p.kind === 'طيور' && document.getElementById('bgrid')) { if (!bOpen) { bOpen = true; localStorage.birdGrid = '1'; } document.getElementById('ep').value = ''; drawE(); const i = document.querySelector(`#bgrid [data-bq="${p.id}"]`); i?.scrollIntoView({ block: 'center' }); i?.focus(); return; }
    const ex = E.lines.findIndex(l => l.product_id === p.id && !l._src);
    // النوع الخاص سعره واحد أوتوماتيك، فالتكرار فيه ملوش لازمة. غير كده الصنف بيتضاف سطر تاني بسعره
    if (ex >= 0 && E.price_mode) { wantFocus = { f: 'qty', i: ex }; toast(`${p.name} موجود في الفاتورة، عدّل الكمية`, 'warn'); }
    else { if (ex >= 0) toast(`${p.name} اتضاف سطر تاني: اكتب كميته وسعره`, 'warn'); E.lines.push({ product_id: p.id, qty: 1, price: priceFor(p), ...(E.price_mode === 'qebli' && SPA?.get(p.id)?.print ? { print: SPA.get(p.id).print } : {}) }); wantFocus = { f: 'qty', i: E.lines.length - 1 }; }
    if ((S.stock.get(p.id)?.available ?? 1) <= 0) toast(`${p.name}: مفيش كمية متاحة في المخزن`, 'warn');
    $('#ep').value = ''; drawE(); };
  picker($('#ep'), { items: () => S.products.filter(p => p.active), text: p => p.name + ' ' + (p.company || ''), label: p => p.name, sub: prodSub, onPick: addProd });
  $('#ep').onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); const p = S.products.find(x => x.name.trim() === e.target.value.trim()); if (!p) return toast('اكتب جزء من اسم الصنف واختار من القايمة', 'err'); addProd(p); };
  gridNav($('#el'), { enter: false });
  // Enter: الكمية ← السعر ← خانة الصنف اللي بعده
  $('#el').addEventListener('keydown', e => { const t = e.target; if (e.key !== 'Enter' || !t.dataset.f) return; e.preventDefault();
    E.lines[t.dataset.i][t.dataset.f] = Number(t.value) || 0; wantFocus = t.dataset.f === 'qty' ? { f: 'price', i: t.dataset.i } : 'ep'; drawE(); });
  topProducts(10).then(ps => { const b = $('#etop'); if (b && ps.length) b.innerHTML = '<span class="faint" style="align-self:center">الأكتر:</span>' + ps.map(p => `<button class="chip" data-tp="${p.id}">${esc(p.name)}</button>`).join(''); });
  $('#etop').onclick = e => { const b = e.target.closest('[data-tp]'); if (b) addProd(prod(+b.dataset.tp)); };
  $('#el').oninput = e => { const { f, i } = e.target.dataset; if (f) { E.lines[i][f] = Number(e.target.value) || 0; totals(); } };
  $('#el').onchange = () => setTimeout(() => { if (!wantFocus && !$('#el').contains(document.activeElement)) drawE(); else if (!wantFocus) totals(); });
  $('#el').onclick = e => { const du = e.target.closest('[data-dup]'); if (du) { const k = +du.dataset.dup; E.lines.splice(k + 1, 0, { product_id: E.lines[k].product_id, qty: 1, price: E.lines[k].price }); wantFocus = { f: 'qty', i: k + 1 }; return drawE(); } const u = e.target.closest('[data-unp]'); if (u) return unpack(+u.dataset.unp); const d = e.target.closest('[data-del]'); if (d) { E.lines.splice(+d.dataset.del, 1); drawE(); } const lp = e.target.closest('[data-lp]'); if (lp) { const l = E.lines[+lp.dataset.lp]; l.price = LP.get(l.product_id).price; drawE(); } };
  $('#eclr').onclick = async () => { if (E.lines.length && !(await ask('فاتورة جديدة', 'الفاتورة المفتوحة هتتقفل من غير حفظ. متأكد؟', { ok: 'أيوه', danger: true }))) return; reset(); drawE(); };
  $('#ecx').onclick = async () => {
    const r = await ask('رجوع لأمين المخزن', `فاتورة #${E.id} مش هتتعتمد، وهترجع لأمين المخزن في «راجعلك» (من غير أي حركة مخزون). اكتب السبب:`, { ok: 'رجّعها', danger: true, input: 'السبب (مثلًا: متباعتش)' });
    if (!r) return;
    await q(sb.rpc('cancel_invoice', { p_id: E.id, p_reason: r })); toast('رجعت لأمين المخزن'); S.dirty = false; SCREENS.approve(el); indicators();
  };
  // تحذيرات بتحمي من الغلط قبل الاعتماد (مش بتمنع، بتنبه بس)
  async function smartWarnings(net) {
    const W = [], sub = linesTotal(E.lines);
    E.lines.forEach(l => { const p = prod(l.product_id), sp = Number(p?.sale_price || 0), av = S.stock.get(l.product_id)?.available, nm = esc(p?.name || '');
      if (sp > 0 && l.price > sp * 1.5) W.push(`سعر <b>${nm}</b> ${money(l.price)} أعلى من العادي (${money(sp)}) بكتير`);
      if (sp > 0 && l.qty >= 20 && Math.abs(l.qty - sp) < 0.01) W.push(`كمية <b>${nm}</b> (${fmt(l.qty)}) نفس سعره بالظبط: يمكن السعر اتكتب مكان الكمية؟`);
      const nq = qtyIn(E.lines.filter(x => !x._src), l.product_id);
      if (p?.kind !== 'طيور' && av != null && !l._src && nq > av && E.lines.find(x => !x._src && x.product_id === l.product_id) === l) W.push(`<b>${nm}</b>: الكمية ${fmt(nq)} والمتاح في المخزن ${fmt(av)} بس`); });
    if (E.paid > net + 0.009) W.push(`المدفوع ${money(E.paid)} أكبر من الفاتورة بـ ${money(E.paid - net)}: الزيادة هتنزل من رصيده القديم`);
    if (sub > 0 && E.discount > sub * 0.15) W.push(`الخصم ${money(E.discount)} أكتر من 15% من الفاتورة`);
    const c = byId(S.customers, E.customer_id); if (c && !c.phone) W.push('العميل ملوش رقم تليفون: مش هتعرف تبعتله الفاتورة واتساب');
    try { const ts = await q(sb.from('invoices').select('id,invoice_no,discount').eq('customer_id', E.customer_id).eq('status', 'approved').eq('biz_date', invDay()));
      if (ts.length) { const ls = await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', ts.map(t => t.id)).eq('active', true));
        const dup = ts.find(t => Math.abs(linesTotal(ls.filter(l => l.invoice_id === t.id)) - Number(t.discount || 0) - net) < 0.5);
        W.unshift(dup ? `<b>ممكن تكون مكررة:</b> فيه فاتورة رقم ${dup.invoice_no || dup.id} لنفس العميل ${invDay() === today() ? 'النهارده' : 'يوم ' + invDay()} بنفس المبلغ` : `العميل ده ليه ${ts.length} فاتورة معتمدة ${invDay() === today() ? 'النهارده' : 'يوم ' + invDay()} قبل كده`); } } catch { }
    return W;
  }
  // ضغطة واحدة بس: الزرارين (وF8/F9) بيتقفلوا من أول ضغطة لحد ما الاعتماد يخلص أو يتلغي
  let approving = false;
  const approve = async (printIt, btn) => {
    if (approving) return;
    approving = true;
    const bs = ['#eok', '#eok2'].map(s => $(s)).filter(Boolean), old = bs.map(b => b.innerHTML);
    bs.forEach(b => { b.disabled = true; }); btn.innerHTML = 'جاري الاعتماد…';
    try { await approveOnce(printIt, btn); }
    finally { approving = false; bs.forEach((b, i) => { if (b.isConnected) { b.disabled = false; b.innerHTML = old[i]; } }); }
  };
  const approveOnce = async (printIt, btn) => {
    if (!E.customer_id) { $('#ec').focus(); return toast('اختار العميل', 'err'); }
    if (!$('#ea').value) { $('#ea').focus(); return toast(accts.length ? 'اختار اسم المحاسب الشغال من القايمة' : 'مفيش محاسبين متسجلين: المدير يضيفهم من البيانات الأساسية ← السواقين والمناديب والمحاسبين (النوع: محاسب)', 'err'); }
    if (!E.lines.length && E.held.length) return toast('كل الأصناف اتفككت والفاتورة فاضية: رجّع صنف للفاتورة أو رجّعها لأمين المخزن', 'err');
    if (!E.lines.length || E.lines.some(l => !(l.qty > 0))) return toast('راجع الكميات', 'err');
    if (needDrv()) return;
    if (E.held.length && !E.driver_id) { $('#ed').focus(); return toast('فيه أصناف متفككة: اختار المندوب اللي هتفضل معاه', 'err'); }
    if (E.paid < 0) return toast('المدفوع مينفعش يبقى بالسالب', 'err');
    // اليوم المقفول (تقفيل اليوم أو يوم المندوب) لازم يتفتح الأول قبل ما تدخل فيه فاتورة
    try { const d = invDay(); const [dc, drc] = await Promise.all([q(sb.from('day_closes').select('id').eq('biz_date', d).eq('status', 'closed').limit(1)),
        E.driver_id ? q(sb.from('driver_closes').select('id').eq('biz_date', d).eq('driver_id', E.driver_id).eq('status', 'closed').limit(1)) : []]);
      if (dc.length) return toast(`يوم ${d} اتقفل من «تقفيل اليوم». افتحه الأول من تحميل المناديب ← تقفيل اليوم، وبعدين اعتمد الفاتورة`, 'err');
      if (drc.length) return toast(`يوم ${d} للمندوب ${pname(E.driver_id)} اتقفل. افتحه الأول وبعدين اعتمد الفاتورة`, 'err'); } catch { }
    const low = E.price_mode ? [] : E.lines.filter(l => l.price < Number(prod(l.product_id)?.sale_price || 0));
    const miss = E.price_mode ? E.lines.filter(l => { const a = !isBird(l) && SPA?.get(l.product_id); return a?.miss && l.price === a.price && (E.price_mode !== 'qebli' || (l.print ?? a.print) === a.print); }) : [];
    if (miss.length && !(await ask('أصناف ناقصها سعر', `${miss.map(l => esc(prod(l.product_id)?.name) + ' (ناقص ' + esc(SPA.get(l.product_id).miss) + ')').join('، ')}<br>محسوبة بسعر البيع العادي، وتقدر تكتب السعر بإيدك. تكمل كده؟`, { ok: 'كمل' }))) return;
    const net = linesTotal(E.lines) - E.discount;
    const W = await smartWarnings(net);
    if (!(await ask(W.length ? 'راجع قبل الاعتماد' : 'اعتماد الفاتورة', `العميل: <b>${esc(icname(E))}</b><br>${E.lines.length} صنف · الصافي <b class="num">${money(net)}</b> جنيه${E.paid ? `<br>المدفوع <b class="num">${money(E.paid)}</b> (في ${esc(accName(E.pay_account))}) · المتبقي <b class="num">${money(net - E.paid)}</b>` : ''}${low.length ? `<br><span class="text-danger">في ${low.length} صنف سعره أقل من سعر البيع العادي.</span>` : ''}${E.held.length ? `<br>✂ ${E.held.length} صنف متفكك هيتسجل إنه مع المندوب <b>${esc(pname(E.driver_id))}</b> (مش هيتحسب على العميل ولا ينقص من المخزون)` : ''}${W.length ? `<div class="alert alert-warn" style="margin:10px 0 0"><b>⚠ خد بالك:</b><ul style="margin:4px 0 0;padding-inline-start:18px">${W.map(w => `<li>${w}</li>`).join('')}</ul></div>` : ''}${invDay() !== today() ? `<div class="alert alert-warn" style="margin:10px 0 0">📅 الفاتورة هتتسجل بتاريخ <b class="num">${invDay()}</b> (مش النهارده): هتدخل في ورقة المندوب وحسابات وتقارير اليوم ده.</div>` : ''}<br>بعد الاعتماد المخزون والمديونية هيتحدثوا.`, { ok: W.length ? (printIt ? 'راجعت، اعتمد واطبع' : 'راجعت، اعتمد') : (printIt ? 'اعتماد وطباعة' : 'اعتماد') }))) return;
    await busy(btn, async () => {
      const prev = await balanceOf(E.customer_id);
      const P = { ...E, lines: linesOut(), approver_name: $('#ea').value, offline_day: invDay(), offline_at: new Date().toISOString() };
      const q1 = await submitOrQueue({ type: 'rpc', name: 'approve_invoice2', args: { p: P } }, `اعتماد فاتورة ${icname(E)} · ${money(net)} ج${E.paid ? ` · مدفوع ${money(E.paid)}` : ''}`);
      if (q1.queued) {
        // المخزون كان محجوز لفواتير المخزن؛ الفاتورة الجديدة بتنقص المتاح
        localEffect({ stock: E.lines.filter(l => !l._src).map(l => [l.product_id, l.qty]), customer: E.customer_id, delta: net - Number(E.paid || 0) });
        S.dirty = false; localStorage.removeItem(DK);
        if (printIt) toast('الطباعة ورقم الفاتورة هيبقوا متاحين أول ما تترفع', 'warn');
        return SCREENS.approve(el);
      }
      const r = q1.data;
      toast(`اتعتمدت فاتورة رقم ${r.invoice_no}`); S.dirty = false; localStorage.removeItem(DK);
      // امسح الفاتورة من الشاشة فورًا عشان محدش يعتمدها تاني وهي لسه ظاهرة
      el.innerHTML = `<div class="loading">✓ اتعتمدت فاتورة رقم ${r.invoice_no}… جاري تجهيز فاتورة جديدة</div>`;
      await loadRefs();
      if (printIt) { const [x] = await fetchInvoices([r.id]); x.prevBalance = prev; printInvoices([x]); }
      SCREENS.approve(el); indicators();
    });
  };
  $('#esv').onclick = async e => { const bt = e.currentTarget;
    if (!E.customer_id) { $('#ec').focus(); return toast('اختار العميل', 'err'); }
    if (E.held.length) return toast('التفكيك بيتسجل مع الاعتماد بس: اعتمد الفاتورة، أو رجّع الأصناف المتفككة للفاتورة الأول', 'err');
    if (!E.lines.length || E.lines.some(l => !(l.qty > 0))) return toast('راجع الكميات', 'err');
    if (needDrv()) return;
    await busy(bt, async () => {
      const r = await q(sb.rpc('save_pending_invoice2', { p: { ...E, lines: linesOut() } }));
      toast(`اتحفظت فاتورة #${r.id} وفاضلة مستنية اعتماد`); S.dirty = false; localStorage.removeItem(DK);
      SCREENS.approve(el); indicators();
    });
  };
  $('#edt').onchange = () => { const v = $('#edt').value; E.inv_date = v && v >= addDays(today(), -7) && v <= today() ? v : today(); if (v && E.inv_date !== v) toast('التاريخ لازم يكون من آخر 7 أيام ومش بعد النهارده', 'err'); showDay(); S.dirty = true; };
  $('#eok').onclick = e => approve(true, e.currentTarget);
  $('#eok2').onclick = e => approve(false, e.currentTarget);
  S.keys = { F2: () => $('#ep').focus(), F3: () => $('#ec').focus(), F6: () => $('#edi').select(), F7: () => $('#esv').click(), F8: () => $('#eok2').click(), F9: () => $('#eok').click() };
  const dr = JSON.parse(localStorage[DK] || 'null');
  if (dr && dr.lines?.length && !E.lines.length) {
    const c = byId(S.customers, dr.customer_id);
    $('#walert').insertAdjacentHTML('beforebegin', `<div class="alert alert-warn" id="edraft" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">فيه فاتورة مكتوبة ومتحفظتش (${dr.lines.length} صنف${c ? ' · ' + esc(c.name) : ''} · ${dt(new Date(dr.at).toISOString())}) <span style="flex:1"></span><button class="btn btn-primary btn-sm" id="edr1">كمّلها</button><button class="btn btn-ghost btn-sm" id="edr2">امسحها</button></div>`);
    $('#edr1').onclick = () => { delete dr.at; Object.assign(E, dr); $('#edraft').remove(); const cc = byId(S.customers, E.customer_id); $('#ec').value = cc ? custLabel(cc) : ''; $('#ed').value = E.driver_id || ''; $('#en').value = E.notes || ''; $('#edi').value = E.discount || 0; if (!E.inv_date || E.inv_date < addDays(today(), -7) || E.inv_date > today()) E.inv_date = today(); showDay(); S.dirty = true; drawE(); loadBal(); loadLast(); };
    $('#edr2').onclick = () => { localStorage.removeItem(DK); $('#edraft').remove(); };
  }
  drawE(); loadSeen().catch(() => {});
  if (E.price_mode) setModeA(E.price_mode);
};

// ---------- فاتورة شراء ----------
const purShots = { key: '', files: [] };   // صور المسودة: بتفضل طول ما البرنامج مفتوح (مش بتتحفظ مع المسودة على الجهاز)
SCREENS.purchase = async (el) => {
  const soon = addDays(today(), 90);
  el.innerHTML = `<div class="page-header purchase-head"><h2>${ico('cart')} فاتورة شراء</h2><span class="sp"></span><a class="btn btn-ghost btn-sm" href="#balances">أرصدة الموردين</a></div>
    <div class="page-section"><div class="row">
    <div class="form-group" style="flex:2"><label class="req">المورد</label><select id="su" data-search><option value="">— اختار المورد —</option><optgroup label="مورد">${S.suppliers.filter(s => s.active).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</optgroup><optgroup label="عميل · الشراء ينزل من حسابه">${S.customers.filter(c => c.active && !c.supplier_id).map(c => `<option value="c${c.id}">${esc(c.name)}</option>`).join('')}</optgroup></select></div>
    <div class="form-group"><label>رقم فاتورة المورد</label><input id="sn"></div><div class="form-group"><label>التاريخ</label><input type="date" id="sd" value="${today()}"></div></div>
    <div class="scan-box" id="pscan" tabindex="0"><label class="btn btn-primary">📷 اقرا من صورة<input type="file" accept="image/*" multiple hidden></label><span class="muted">صوّر الفاتورة أو اختار صورتها، أو اسحبها هنا من الواتساب. الأصناف تتملي وإنت تراجع. <small>(الصورة بتتبعت لجوجل عشان تتقري)</small></span></div><div id="pscanr"></div>
    <div id="pdraft"></div><div class="muted" style="margin:4px 0 6px;font-size:12px">اكتب جزء من اسم الصنف واختار بـ Enter. Enter بيمشي للخانة اللي بعدها، والأسهم بتتحرك بين الخانات زي الإكسل، وآخر سطر بيزوّد سطر جديد لوحده.</div>
    ${table('<th>م</th><th>الصنف</th><th>الكمية</th><th>سعر الجملة</th><th>الصلاحية <small>(اختياري)</small></th><th>التشغيلة</th><th class="n">الإجمالي</th>', '', { max: false })}
    <button class="btn btn-ghost btn-sm" id="padd" style="margin-top:8px">${ico('plus')} سطر</button>
    <div class="form-group" style="margin-top:12px"><label>ملحوظات <small class="muted">(اختياري)</small></label><textarea id="pnotes" rows="2" placeholder="أي ملحوظة على الفاتورة دي، أو الصق هنا صورة الشاشة (PrtScr وبعدها Ctrl+V)"></textarea><div class="att-prev" id="pshots"></div></div>
    <div class="cols-2" style="margin-top:12px"><div class="alert alert-info" style="align-self:start">لو سعر الجملة اختلف عن المسجل، هيروح طلب للمدير يعتمده قبل ما يتغير. تاريخ الصلاحية اختياري، والفاتورة بتتحفظ من غيره.</div>
      <div class="summary" style="margin:0"><div class="r"><span class="muted">إجمالي الأصناف</span><b class="num" id="psub">0</b></div><div class="r"><span class="muted">خصم المورد</span><input id="pdisc" type="number" min="0" value="0"></div><div class="r net"><span>الصافي</span><b id="pt">0</b></div>
      <div class="r"><span class="muted">المدفوع (دفع)</span><span style="display:flex;gap:6px"><select id="ppm" class="acc-sel" style="width:170px" title="اتدفع من">${accountOptions()}</select><input id="ppd" type="number" min="0" value="0" style="width:120px"></span></div>
      <div class="r"><span class="muted">المتبقي علينا</span><b class="num" id="prem">0</b></div></div></div>
    <button class="btn btn-warning btn-lg btn-block" id="psave" style="margin-top:12px">حفظ فاتورة الشراء</button></div>
    <div class="page-section"><div class="section-title">فواتير الشراء اللي فاتت (دوس على أي فاتورة تفتحها وتعدّلها)</div>
      <div class="row" style="align-items:flex-end"><div class="form-group"><label>المورد</label><select id="plsu"><option value="">الكل</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>من</label><input type="date" id="pl1" value="${addDays(today(), -30)}"></div><div class="form-group"><label>إلى</label><input type="date" id="pl2" value="${today()}"></div><label style="display:flex;gap:6px;align-items:center;flex:0 0 auto;padding-bottom:12px"><input type="checkbox" id="plx"> الملغي كمان</label></div><div id="plst"></div></div>`;
  const plist = async () => { let qq = sb.from('purchases').select('*').in('status', $('#plx').checked ? ['posted', 'cancelled'] : ['posted']).gte('purchase_date', $('#pl1').value).lte('purchase_date', $('#pl2').value).order('id', { ascending: false }).limit(300);
    if ($('#plsu').value) qq = qq.eq('supplier_id', +$('#plsu').value); const ps = await q(qq);
    const ls = ps.length ? await q(sb.from('purchase_lines').select('purchase_id,qty,cost').in('purchase_id', ps.map(p => p.id))) : [];
    const ac = await attCounts('purchase', ps.map(p => p.id));
    $('#plst').innerHTML = ps.length ? table('<th>التاريخ</th><th>المورد</th><th>رقم فاتورة المورد</th><th class="n">الصافي</th><th>ملحوظات</th><th>سجّلها</th><th></th>', ps.map(p => `<tr class="click ${p.status === 'cancelled' ? 'dim' : ''}" data-pid="${p.id}"><td class="num">${p.purchase_date}</td><td>${esc(byId(S.suppliers, p.supplier_id)?.name || '')}</td><td class="num">${esc(p.supplier_invoice_no || '#' + p.id)}</td><td class="n">${money(pSign(p) * ls.filter(l => l.purchase_id === p.id).reduce((a, l) => a + l.qty * l.cost, 0) - Number(p.discount || 0))}${p.is_return ? ' ' + badge('cancelled', 'مرتجع') : ''}</td><td class="muted" style="max-width:220px;white-space:normal">${esc(p.notes || '')}${ac.get('purchase:' + p.id) ? ' ' + attBtn('purchase', p.id, ac.get('purchase:' + p.id)) : ''}</td><td>${esc(uname(p.created_by))}</td><td style="white-space:nowrap">${p.status === 'cancelled' ? badge('cancelled', 'ملغية') + (p.cancel_reason ? `<div class="muted" style="font-size:12px;white-space:normal;max-width:170px">${esc(p.cancel_reason)}</div>` : '') : `<button type="button" class="btn btn-ghost btn-sm text-danger" data-pcan="${p.id}">إلغاء</button>`}</td></tr>`).join(''), { max: false }) : empty('مفيش فواتير شراء في الفترة دي'); };
  ['#plsu', '#pl1', '#pl2', '#plx'].forEach(x => $(x).onchange = plist); plist();
  $('#plst').onclick = e => { const c = e.target.closest('[data-pcan]'); if (c) return busy(c, () => cancelPurchase(+c.dataset.pcan, plist)); const r = e.target.closest('[data-pid]'); if (r) showPurchase(+r.dataset.pid, plist); };
  const body = $('tbody', el); body.closest('table').classList.add('pur-tbl');
  const add = () => { body.insertAdjacentHTML('beforeend', `<tr><td class="idx"></td><td><input class="pp" autocomplete="off" placeholder="اكتب جزء من الاسم"><small class="pl muted"></small><div class="ps"></div></td><td style="width:100px"><input type="number" min="0" class="pq"></td>
    <td style="width:120px"><input type="number" min="0" class="pc"></td><td style="width:170px"><input type="month" class="pe"><small class="pw"></small></td><td style="width:110px"><input class="pb"></td><td class="n pv"></td></tr>`); num(); };
  const num = () => $$('tr', body).forEach((r, i) => $('.idx', r).textContent = i + 1);
  const PK = 'purDraft_' + S.me.id;
  const attach = tr => { const inp = $('.pp', tr); if (inp._pk) return; inp._pk = 1;
    picker(inp, { items: () => S.products.filter(p => p.active), text: p => p.name + ' ' + (p.company || ''), label: p => p.name, sub: p => `جملة ${money(p.wholesale_price)} · متاح ${S.stock.get(p.id)?.available ?? 0}`,
      onPick: p => { if ($$('.pp', body).some(x => x !== inp && x.value.trim() === p.name)) toast(`${p.name} موجود في سطر تاني`, 'warn'); inp.value = p.name; $('.pc', tr).value = ''; body.oninput({ target: inp }); $('.pq', tr).focus(); } }); };
  const add0 = add;
  const addR = () => { add0(); attach(body.lastElementChild); };
  for (let i = 0; i < 5; i++) addR();
  $('#padd').onclick = addR;
  gridNav(body, { onNewRow: addR });
  const kept = purShots.key === PK ? [...purShots.files] : [];
  const shots = bindNotesPaste($('#pnotes'), $('#pshots'), fs => { S.dirty = fs.length > 0; if (!$('#pdr1')) Object.assign(purShots, { key: PK, files: [...fs] }); });
  const saveDraft = e => { if (e?.target?.closest?.('#plsu,#pl1,#pl2,#plx') || $('#pdr1')) return; const rs = $$('tr', body).map(r => [$('.pp', r).value, $('.pq', r).value, $('.pc', r).value, $('.pe', r).value, $('.pb', r).value]).filter(r => r.some(Boolean));
    if (rs.length) localStorage[PK] = JSON.stringify({ su: $('#su').value, sn: $('#sn').value, sd: $('#sd').value, disc: $('#pdisc').value, nt: $('#pnotes').value, rs, at: Date.now() }); else localStorage.removeItem(PK); };
  el.addEventListener('input', saveDraft); el.addEventListener('change', saveDraft);
  const dr = JSON.parse(localStorage[PK] || 'null');
  if (dr?.rs?.length) { $('#pdraft').innerHTML = `<div class="alert alert-warn" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">فيه فاتورة شراء مكتوبة ومتحفظتش (${dr.rs.length} صنف · ${dt(new Date(dr.at).toISOString())}) <span style="flex:1"></span><button class="btn btn-primary btn-sm" id="pdr1">كمّلها</button><button class="btn btn-ghost btn-sm" id="pdr2">امسحها</button></div>`;
    $('#pdr1').onclick = () => { $('#su').value = dr.su || ''; $('#sn').value = dr.sn || ''; $('#sd').value = dr.sd || today(); $('#pdisc').value = dr.disc || 0; $('#pnotes').value = dr.nt || '';
      while ($$('tr', body).length < dr.rs.length) addR();
      dr.rs.forEach((r, i) => { const tr = $$('tr', body)[i]; ['.pp', '.pq', '.pc', '.pe', '.pb'].forEach((c, j) => $(c, tr).value = r[j] || ''); body.oninput({ target: $('.pp', tr) }); });
      $('#pdraft').innerHTML = ''; shots.add(kept); };
    $('#pdr2').onclick = () => { localStorage.removeItem(PK); $('#pdraft').innerHTML = ''; shots.add([]); }; }
  else purShots.files = [];
  const rows = () => $$('tr', body).map(r => ({ r, p: S.products.find(x => x.name.trim() === $('.pp', r).value.trim()), qty: Number($('.pq', r).value), cost: Number($('.pc', r).value), expiry: $('.pe', r).value, batch: $('.pb', r).value }));
  body.oninput = e => {
    const tr = e.target.closest('tr');
    if (tr._scan && e.target.classList.contains('pp')) scanMark(tr);
    if (e.target.classList.contains('pp')) { const p = S.products.find(x => x.name.trim() === e.target.value.trim()); if (p && !$('.pc', tr).value) $('.pc', tr).value = p.wholesale_price;
      $('.pl', tr).textContent = p ? `آخر سعر جملة ${money(p.wholesale_price)}` : ''; }
    if (e.target.classList.contains('pe') || e.target.classList.contains('pp')) {
      const ex = $('.pe', tr).value, w = $('.pw', tr);
      w.className = 'pw ' + (ex && ex + '-28' < today() ? 'text-danger' : ex && ex + '-01' < soon ? 'text-warning' : '');
      w.textContent = ex && ex + '-28' < today() ? 'منتهي!' : ex && ex + '-01' < soon ? 'قرب ينتهي' : '';
    }
    const pc = $('.pc', tr), p = S.products.find(x => x.name.trim() === $('.pp', tr).value.trim());
    pc.parentElement.classList.toggle('changed', !!p && pc.value !== '' && Number(pc.value) !== Number(p.wholesale_price));
    let t = 0; rows().forEach(x => { const v = (x.qty || 0) * (x.cost || 0); t += v; $('.pv', x.r).textContent = v ? money(v) : ''; });
    $('#psub').textContent = money(t); $('#pt').textContent = money(t - (Number($('#pdisc').value) || 0));
    $('#prem').textContent = money(t - (Number($('#pdisc').value) || 0) - (Number($('#ppd').value) || 0));
  };
  $('#pdisc').oninput = $('#ppd').oninput = () => body.oninput({ target: $('.pp', body) });
  // ---- قراية الفاتورة من صورة: بتملا الشاشة بس، والحفظ بإيد المستخدم ----
  let scanTotal = null;
  const AK = 'scanAlias', alias = () => { try { return JSON.parse(localStorage[AK] || '{}'); } catch { return {}; } }, aKey = t => words(t).join(' ');
  // الاسم اللي اتصلّح بالإيد بيتحفظ على الجهاز، فالمرة الجاية بيتعرف لوحده
  const scanLearn = rs => { const a = alias(); rs.forEach(x => { if (x.r._scan) { const k = aKey(x.r._scan.name); delete a[k]; a[k] = x.p.id; } }); try { localStorage[AK] = JSON.stringify(Object.fromEntries(Object.entries(a).slice(-1500))); } catch {} };
  const cnt = st => $$('tr', body).filter(r => r._scan?.st === st).length;
  const scanCount = () => { const b = $('#pscanr .scan-n'); if (b) b.innerHTML = `<span class="scan-ok">${cnt('ok')} مظبوط</span>${cnt('chk') ? `<span class="scan-chk">${cnt('chk')} راجعه</span>` : ''}${cnt('no') ? `<span class="scan-no">${cnt('no')} مش لاقيه</span>` : ''}`; };
  const scanMark = tr => { const s = tr._scan, p = S.products.find(x => x.active && x.name.trim() === $('.pp', tr).value.trim());
    if (p?.id !== s.pid) { s.st = p ? 'ok' : 'no'; s.pid = p?.id; if (p) s.alt = []; }
    tr.classList.remove('scan-ok', 'scan-chk', 'scan-no'); tr.classList.add('scan-' + s.st);
    $('.ps', tr).innerHTML = `<small>في الصورة: <b>${esc(s.name)}</b></small>${s.st === 'chk' ? ' <button type="button" class="chip" data-ok>✓ صح</button>' : ''}${s.st !== 'ok' && s.alt.length ? `<div class="scan-alt"><small>${s.st === 'no' ? 'تقصد' : 'ولا'}:</small> ${s.alt.map(x => `<button type="button" class="chip" data-alt="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}${s.st === 'no' ? '<small class="text-danger">مش لاقي الصنف ده، اختاره بإيدك</small>' : ''}${s.notes.map(n => `<small class="text-danger">⚠ ${esc(n)}</small>`).join('')}`; scanCount(); };
  body.addEventListener('click', e => { const tr = e.target.closest('tr'), a = e.target.closest('[data-alt]'); if (!tr?._scan) return;
    if (e.target.closest('[data-ok]')) { tr._scan.st = 'ok'; scanMark(tr); }
    else if (a) { $('.pp', tr).value = S.products.find(p => p.id === +a.dataset.alt).name; body.oninput({ target: $('.pp', tr) }); saveDraft(); } });
  const scanFill = async (d, files) => {
    const M = makeMatcher(S.products.filter(p => p.active)), al = alias();
    const blank = () => $$('tr', body).find(r => !['.pp', '.pq', '.pc', '.pe', '.pb'].some(c => $(c, r).value));
    for (const l of d.lines) {
      let tr = blank(); if (!tr) { addR(); tr = body.lastElementChild; }
      const v = readLine(l), known = S.products.find(p => p.active && p.id === al[aKey(l.name)]), m = known ? { st: 'ok', p: known, alt: [] } : pickMatch(M(l.name, v.cost));
      tr._scan = { name: l.name, st: m.st === 'ok' && v.notes.length ? 'chk' : m.st, pid: m.p?.id, alt: m.alt, notes: v.notes };
      $('.pp', tr).value = m.p?.name || l.name; $('.pq', tr).value = v.qty ?? ''; $('.pc', tr).value = v.cost ?? ''; $('.pe', tr).value = isoMonth(l.expiry); $('.pb', tr).value = latin(l.batch || '');
      // سعر مش مقري: يفضل فاضي عشان يتكتب، مش سعر الجملة القديم
      body.oninput({ target: $('.pp', tr) }); if (v.cost == null) { $('.pc', tr).value = ''; body.oninput({ target: $('.pc', tr) }); }
    }
    if (d.invoice_no) $('#sn').value = latin(d.invoice_no);
    const day = isoDate(d.date); const oldDay = day && day < addDays(today(), -15); if (day && day <= today() && !oldDay) $('#sd').value = day;
    if (Number(d.discount) > 0) $('#pdisc').value = Number(d.discount);
    $('#pdisc').oninput(); shots.add(files);
    // المورد
    const su = S.suppliers.filter(s => s.active), k = normAr(d.supplier_name), ph = latin(d.supplier_phone).replace(/\D/g, '').slice(-10);
    let sup = k && su.find(s => normAr(s.name) === k) || ph.length === 10 && su.find(s => (s.phone || '').replace(/\D/g, '').endsWith(ph));
    const guess = sup ? null : k && makeMatcher(su.map(s => ({ ...s, wholesale_price: 0 })))(d.supplier_name)[0];
    const near = guess?.s >= .6 ? guess.p : null;
    if (sup) $('#su').value = sup.id;
    scanTotal = Number(d.total) > 0 ? Number(d.total) : null;
    const mine = d.lines.reduce((a, l) => { const v = readLine(l); return a + (v.qty || 0) * (v.cost || 0); }, 0) - (Number(d.discount) || 0), okT = scanTotal != null && Math.abs(mine - scanTotal) <= 1;
    const dup = d.invoice_no && (sup ? (await qSoft(sb.from('purchases').select('id,purchase_date').eq('status', 'posted').eq('supplier_id', sup.id).eq('supplier_invoice_no', latin(d.invoice_no)).limit(1)))?.[0] : null);
    $('#pscanr').innerHTML = `<div class="alert ${okT && !cnt('no') && !cnt('chk') && sup && !dup ? 'alert-success' : 'alert-warn'} scan-sum"><b>اتقرت ${d.lines.length} صنف. راجعها قبل الحفظ</b>
      <div class="scan-n"></div>
      <div>${scanTotal == null ? '⚠ إجمالي الفاتورة مش مقري' : okT ? `✓ المجموع ${money(mine)} زي المكتوب في الفاتورة` : `⚠ مجموع السطور ${money(mine)} والمكتوب في الفاتورة <b>${money(scanTotal)}</b>`}${Number(d.extra) > 0 ? ` · فيها إضافة ${money(d.extra)}` : ''}</div>
      ${oldDay ? `<div class="text-danger"><b>⚠ التاريخ اتقرا ${day} وده قديم، فسبنا اللي مكتوب فوق (${$('#sd').value}).</b> <button type="button" class="chip" id="useday">لا، ${day} صح</button></div>` : !day || day > today() ? '<div class="text-danger">⚠ تاريخ الفاتورة مش مقري، راجعه فوق</div>' : `<div class="muted">تاريخ الفاتورة: ${day}</div>`}
      ${dup ? `<div class="text-danger"><b>⚠ الفاتورة رقم ${esc(latin(d.invoice_no))} متسجلة قبل كده للمورد ده بتاريخ ${dup.purchase_date}</b></div>` : ''}
      ${sup ? '' : d.supplier_name ? `<div>⚠ المورد «<b>${esc(d.supplier_name)}</b>» مش مسجل. ${near ? `<button type="button" class="chip" data-sup="${near.id}">هو ${esc(near.name)}</button> ` : ''}<button type="button" class="chip" id="supnew">ضيفه مورد جديد</button> أو اختاره من فوق</div>` : '<div>⚠ اسم المورد مش مقري، اختاره من فوق</div>'}
      ${d.customer_name ? `<div class="muted">الفاتورة مكتوبة باسم: ${esc(d.customer_name)}</div>` : ''}</div>`;
    const setSup = v => { $('#su').value = v; $('#su').dispatchEvent(new Event('change', { bubbles: true })); };
    if (sup) setSup(sup.id);
    if ($('[data-sup]', $('#pscanr'))) $('[data-sup]', $('#pscanr')).onclick = e => { setSup(near.id); e.target.closest('div').remove(); };
    if ($('#useday')) $('#useday').onclick = e => { $('#sd').value = day; e.target.closest('div').remove(); saveDraft(); };
    if ($('#supnew')) $('#supnew').onclick = async e => { const box = e.target.closest('div'), nm = d.supplier_name.trim();
      if (!(await ask('مورد جديد', `تضيف «${esc(nm)}»${d.supplier_phone ? ` (${esc(latin(d.supplier_phone))})` : ''} كمورد جديد؟`, { ok: 'ضيفه' }))) return;
      const s = (await q(sb.from('suppliers').insert({ name: nm, phone: latin(d.supplier_phone) || null }).select('*')))[0]; S.suppliers.push(s);
      $('#su optgroup').insertAdjacentHTML('beforeend', `<option value="${s.id}">${esc(s.name)}</option>`); setSup(s.id); box.remove(); toast('اتضاف المورد'); };
    $$('tr', body).forEach(r => { if (r._scan) scanMark(r); }); saveDraft();
  };
  let scanning = false;
  const scan = async list => {
    const files = [...list].filter(f => /^image\//.test(f.type)); if (!files.length) return toast('اختار صورة', 'warn');
    if (scanning) return; if (files.length > 4) return toast('أقصى حاجة 4 صور لنفس الفاتورة', 'warn');
    if (!navigator.onLine) return toast('القراية محتاجة نت. اكتبها بإيدك أو استنى النت', 'warn');
    if ($('#pdr1')) return toast('فيه فاتورة مكتوبة ومتحفظتش: كمّلها أو امسحها الأول', 'warn');
    if (rows().some(x => $('.pp', x.r).value.trim()) && !(await ask('الجدول فيه أصناف', 'أصناف الصورة هتتضاف تحت الموجود. تكمل؟', { ok: 'كمل' }))) return;
    scanning = true; $('#pscan').classList.add('busy'); $('#pscanr').innerHTML = '<div class="loading">بقرا الفاتورة... ممكن تاخد لحد نص دقيقة</div>';
    try {
      const images = []; for (const f of files) { const u = await new Promise(async (ok, no) => { try { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(await shrinkImage(f, 2200, .85)); } catch (e) { no(e); } }); images.push(u.split(',')[1]); }
      const { data, error } = await sb.functions.invoke('read-invoice', { body: { images } });
      if (!body.isConnected) return;
      let msg = data?.error; if (error) { try { msg = (await error.context.json()).error; } catch {} msg ||= 'مقدرتش أوصل لخدمة القراية. جرّب تاني'; }
      const d = data?.data; if (d) d.lines = (d.lines || []).filter(l => l?.name?.trim());
      if (!msg && (!d.is_invoice || !d.lines.length)) msg = 'الصورة دي مش باينة إنها فاتورة. صوّرها تاني من فوق وبإضاءة كويسة';
      if (msg) { $('#pscanr').innerHTML = `<div class="alert alert-danger">${esc(msg)}</div>`; return; }
      await scanFill(d, files);
    } catch (e) { if (body.isConnected) $('#pscanr').innerHTML = `<div class="alert alert-danger">${esc(e.message || 'حصلت مشكلة في قراية الصورة')}</div>`; }
    finally { scanning = false; $('#pscan')?.classList.remove('busy'); }
  };
  const sbx = $('#pscan');
  $('input', sbx).onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) scan(f); };
  sbx.ondragover = e => { e.preventDefault(); sbx.classList.add('on'); }; sbx.ondragleave = () => sbx.classList.remove('on');
  sbx.ondrop = e => { e.preventDefault(); sbx.classList.remove('on'); scan(e.dataTransfer.files); };
  sbx.addEventListener('paste', e => { const f = [...(e.clipboardData?.items || [])].filter(x => x.kind === 'file').map(x => x.getAsFile()).filter(Boolean); if (f.length) { e.preventDefault(); scan(f); } });
  $('#psave').onclick = async e => {
    const bt = e.currentTarget;   // لازم قبل أي await: بعد رسالة التأكيد currentTarget بيبقى فاضي والحفظ مبيحصلش
    if (!$('#su').value) return toast('اختار المورد', 'err');
    const rs = rows().filter(x => $('.pp', x.r).value.trim());
    if (!rs.length) return toast('الفاتورة فاضية', 'err');
    const bad = rs.find(x => !x.p || !(x.qty > 0) || !(x.cost >= 0));
    if (bad) return toast(bad.p ? `راجع الكمية والسعر في سطر ${bad.p.name}` : `الصنف «${$('.pp', bad.r).value}» مش موجود، ضيفه من البيانات الأساسية`, 'err');
    const expd = rs.filter(x => x.expiry && x.expiry + '-28' < today());
    if (expd.length && !(await ask('صلاحية منتهية', `في ${expd.length} صنف صلاحيته منتهية. تكمل برضه؟`, { ok: 'كمل', danger: true }))) return;
    const sd = $('#sd').value; if (!sd || sd > today()) return toast('راجع تاريخ الفاتورة', 'err');
    if (sd < addDays(today(), -30) && !(await ask('تاريخ قديم', `تاريخ الفاتورة <b>${sd}</b>، من أكتر من شهر. متأكد؟`, { ok: 'أيوه، صح' }))) return;
    const chk = rs.filter(x => x.r._scan?.st === 'chk'), net = rs.reduce((a, x) => a + x.qty * x.cost, 0) - (Number($('#pdisc').value) || 0);
    const off = scanTotal != null && rs.some(x => x.r._scan) && Math.abs(net - scanTotal) > 1;
    if ((chk.length || off) && !(await ask('راجع قبل الحفظ', `${chk.length ? `${chk.length} صنف لسه أصفر ومحتاج تأكيد: ${chk.map(x => esc(x.p.name)).join('، ')}<br>` : ''}${off ? `الصافي ${money(net)} والمكتوب في صورة الفاتورة ${money(scanTotal)}<br>` : ''}تحفظ كده؟`, { ok: 'احفظ' }))) return;
    await busy(bt, async () => {
      // شراء من عميل: بيتربط بمورد بنفس الاسم (أو يتعمل)، والشراء ينزل من اللي عليه
      const sv = $('#su').value, suId = sv.startsWith('c') ? (await asSupplier(byId(S.customers, +sv.slice(1)))).id : +sv;
      const id = await q(sb.rpc('post_purchase', { p: { supplier_id: suId, supplier_invoice_no: $('#sn').value, purchase_date: sd, notes: $('#pnotes').value.trim() || null, discount: Number($('#pdisc').value) || 0, paid: Number($('#ppd').value) || 0, pay_account: +$('#ppm').value || null,
        lines: rs.map(x => ({ product_id: x.p.id, qty: x.qty, cost: x.cost, expiry: x.expiry, batch: x.batch })) } }));
      scanLearn(rs);
      toast(`اتحفظت فاتورة الشراء #${id} بتاريخ ${sd}`); localStorage.removeItem(PK); purShots.files = []; S.dirty = false; await uploadAttachments('purchase', id, shots.files); await loadRefs(); SCREENS.purchase(el);
    });
  };
};

// ---------- أسعار البيع اليومية ----------
// ---------- الجرد الافتتاحي ----------
SCREENS.opening = async (el) => {
  await loadRefs();
  const op = new Map(((await sb.from('v_opening_stock').select('*')).data || []).map(r => [r.product_id, Number(r.qty)]));
  const items = S.products.filter(p => p.active && p.kind !== 'طيور').sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const edits = new Map(); let term = '';
  el.innerHTML = `<div class="page-section"><div class="section-title">الجرد الافتتاحي <small>اكتب الكمية الموجودة فعلًا من كل صنف، ودوس حفظ</small></div>
    <div class="row" style="align-items:center"><div class="search-box" style="flex:2">${ico('search')}<input id="oq" placeholder="بحث بالصنف أو الشركة" style="padding-inline-start:40px"></div>
    <span class="muted" id="oc" style="flex:0 0 auto"></span><button class="btn btn-primary" id="osv" style="flex:0 0 auto">حفظ الجرد</button></div><div id="ot" style="margin-top:12px"></div>
    <p class="muted" style="font-size:12.5px">مفيش مسح: لو غيرت رقم بعد الحفظ بيتسجل الفرق كحركة «رصيد أول»، وبيظهر في سجل التعديلات.</p></div>`;
  const draw = () => {
    const t = term.toLowerCase(), rows = items.filter(p => !t || p.name.toLowerCase().includes(t) || (p.company || '').toLowerCase().includes(t));
    $('#ot').innerHTML = rows.length ? table('<th>م</th><th>الصنف</th><th>الشركة</th><th>التصنيف</th><th class="n">الرصيد الافتتاحي</th><th class="n">الرصيد دلوقتي</th>', rows.slice(0, 400).map((p, i) =>
      `<tr><td class="idx">${i + 1}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.company || '')}</td><td>${esc(p.kind)}</td>
      <td class="n"><input type="number" min="0" class="oi ${edits.has(p.id) ? 'changed' : ''}" data-p="${p.id}" value="${edits.has(p.id) ? edits.get(p.id) : (op.get(p.id) ?? '')}" placeholder="0" style="width:100px;height:32px;text-align:center"></td>
      <td class="n">${fmt(S.stock.get(p.id)?.on_hand ?? 0)}</td></tr>`).join('')) : empty('مفيش أصناف', 'الأصناف بتيجي من شيت قائمة الأسعار أو من «الأصناف»');
    $('#oc').textContent = `${items.length} صنف · ${op.size} اتجرد · ${edits.size} متغير`;
  };
  el.addEventListener('input', e => { const i = e.target.closest('.oi'); if (!i) return;
    const v = i.value === '' ? null : Number(i.value), pid = +i.dataset.p;
    if (v === null || v === (op.get(pid) ?? null)) edits.delete(pid); else edits.set(pid, v);
    i.classList.toggle('changed', edits.has(pid)); $('#oc').textContent = `${items.length} صنف · ${op.size} اتجرد · ${edits.size} متغير`; });
  $('#oq').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#osv').onclick = e => busy(e.currentTarget, async () => {
    if (!edits.size) return toast('مفيش تغيير', 'warn');
    if ([...edits.values()].some(v => !(v >= 0))) return toast('في رقم غلط', 'err');
    const n = await q(sb.rpc('set_opening_stock', { p_items: [...edits].map(([product_id, qty]) => ({ product_id, qty })) }));
    toast(`اتحفظ جرد ${n} صنف`); SCREENS.opening(el);
  });
  draw();
};

// ---------- استيراد ليستة البيع من تاب Public (مرة أخيرة) ثم وقف الشيت (031) ----------
const PUBLIC_CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRY3wL5muxfGtXfB4cG1wgpeC8CQqFJigzCGpEeKiRgpf-DfpFlfX0P5EcDUX512WyExUJ24yg0_2gD/pub?gid=836546166&single=true&output=csv';
function parseCSV(t) {
  const rows = []; let r = [], f = '', qd = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (qd) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else qd = false; } else f += c; }
    else if (c === '"') qd = true; else if (c === ',') { r.push(f); f = ''; } else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (c !== '\r') f += c; }
  if (f !== '' || r.length) { r.push(f); rows.push(r); }
  return rows;
}
// ---------- سعر قبلي من برنامج أمان نفسه (2/1/2027، كان من شيت جوجل) ----------
// بيقرا ليستة البيع العامة لبرنامج أمان (الاسم وسعر البيع بس)، وعنوان قاعدته بييجي من ملف إعداداته العام
const AMAN_CFG = 'https://abdelftahmagdy174185-design.github.io/aman-erp/js/config.js';
// أصناف اسمها عند أمان مختلف (اتراجعت مع عبدالفتاح 2/1/2027): رقم الصنف عندنا ← اسمه عندهم
const AMAN_NAMES = {7: 'امينوماكس', 34: 'اكوا بليكس 100 سم', 35: 'اينروكس 100 مل', 51: 'اينروكس 100مل', 60: 'سوبر اوليجو', 61: 'كولي تريكس', 65: 'ا د 3 ه ماكس 120 مل', 66: 'ماكس مينرال 120 مل', 67: 'أي ماكس 120 مل', 68: 'الترا جروث 120 مل', 69: 'فيتا ماكس 120 مل', 70: 'هيت فري 120 مل', 71: 'ماكسونار 120 مل', 72: 'ال ك بيور', 73: 'مينيرا ماكس 120 مل', 74: 'جارلي منت 120 مل', 75: 'ماكس فينت 120 مل', 76: 'ماكس زول 120 مل', 77: 'ماكس كوكسي فيت', 78: 'ريسيتوفي 120 مل', 79: 'إي ماكس 1 لتر', 80: 'إكسترا سيل 1ك', 81: 'كونفيرت 1ك', 86: 'دايري لاكت 5ك', 87: 'امبرول 20%', 90: 'بايوفنت 1لتر', 106: 'دراي فود قطط ك OMNI GUARD', 109: 'دراي فود كلاب 1 ك', 110: 'دراي فود بايتس 1 ك', 111: 'دراي فود كلاب 10ك', 112: 'دراي فود 10 ك قطط', 114: 'كريمي هايبنس مكافات قطط', 117: 'رمل اوزي 5 لتر', 119: 'رمل اوزي بريميم', 129: 'خناقة جنزير ثقيل طول متر ونصف', 132: 'طوق بوليس مستورد عرض', 137: 'كمامه جلد مستورد', 140: 'اكاله قطط 2 عين', 148: 'لعبه ادوار مميز', 150: 'لعبه قطه ستاره', 151: 'كات نيب', 152: 'ريشه ضاغط بمكيس', 164: 'بورو-بيت قطط علبة 5 امبول', 168: 'مسدس بيل جن', 169: 'ورم اكس قطط 12 قرص', 170: 'ورم اكس كلاب 12 قرص', 171: 'بخاخ اومنى جارد 125 مل', 172: 'بخاخ اومنى جارد 30 مل', 242: 'ماستا كير', 334: 'الهندسيه علافه فراشه 4 ك لوك', 350: 'قفص الوادي بيور 100 كتكوت', 351: 'طبق تحضين عاده', 352: 'طبق تحضين بيور', 355: 'بزازه رضاعة تركى 1 لتر', 396: 'درج سبله 60*60 متين', 404: 'لفة سلك تحضين ضيق 1*20م س', 405: 'لفة سلك تسمين واسع 1*30م س', 439: 'ميزان 40 ك البركة ضد الكسر', 440: 'ميزان 60 ك', 441: 'ميزان 100 ك يفتح ل 200', 442: 'ميزان 400 ك', 458: 'سلاح مشرط', 467: 'ماسك شريان 20 سم', 604: 'علافه فراشه 8 ك ابيض بيور', 669: 'سقايه لتر مخروطي بيور', 670: 'علافه بلاستيك 1 متر'};
async function amanPrices() {
  const c = await fetch(AMAN_CFG, { cache: 'no-store' }); if (!c.ok) throw new Error(c.status); const t = await c.text();
  const g = k => (t.match(new RegExp(k + "\\s*:\\s*['\"]([^'\"]+)")) || [])[1], u = g('SUPABASE_URL'), a = g('SUPABASE_ANON_KEY');
  if (!u || !a) throw new Error('إعدادات برنامج أمان مش مقروءة');
  const r = await fetch(u + '/rest/v1/rpc/public_price_list', { method: 'POST', headers: { apikey: a, Authorization: 'Bearer ' + a, 'content-type': 'application/json' }, body: '{}', cache: 'no-store' });
  if (!r.ok) throw new Error(r.status); return r.json();
}
async function syncQebli(after) {
  let list;
  try { list = (await amanPrices()).map(x => ({ name: String(x.name || '').trim(), price: Number(x.price) })).filter(x => x.name && x.price > 0); }
  catch (e) { return toast('مقدرتش أقرا الأسعار من برنامج أمان' + (isNetErr(e) ? ' (مفيش نت)' : ': ' + e.message), 'err'); }
  if (list.length < 5) return toast('برنامج أمان رجّع ليستة فاضية، مفيش حاجة اتغيرت', 'err');
  const idx = new Map(); // الاسم بالظبط الأول (عندهم «اينروكس 100 مل» و«اينروكس 100مل» صنفين مختلفين)، وبعده من غير مسافات وعلامات
  const find = n => idx.get('=' + normAr(n)) || idx.get(qKey(n));
  list.forEach(it => ['=' + normAr(it.name), qKey(it.name)].forEach(k => { if (!idx.has(k)) idx.set(k, it); }));
  const used = new Set(), set = [], miss = [], diff = [];
  S.products.filter(p => p.active && !isBird(p)).forEach(p => { const it = find(AMAN_NAMES[p.id] || p.name) || find(p.name);
    if (!it) return miss.push(p.name); used.add(it); set.push({ id: p.id, price: it.price }); if (Number(p.sale_price || 0) !== it.price) diff.push([p, it.price]); });
  const chg = set.filter(x => Number(prod(x.id)?.qebli_price || 0) !== x.price).length, left = list.filter(it => !used.has(it)).map(it => it.name);
  const L = (arr, tt) => arr.length ? `<details style="margin-top:8px"><summary>${tt} (${arr.length})</summary><div style="margin-top:6px">${arr.map(esc).join('، ')}</div></details>` : '';
  modal({ title: 'سعر قبلي من برنامج أمان', wide: true,
    body: `<p>في برنامج أمان <b>${list.length}</b> صنف بسعر. اتطابق منهم <b>${set.length}</b> صنف مع برنامجنا${chg ? `، و<b>${chg}</b> سعر قبلي هيتحدّث` : '، وكلهم متحدّثين'}.</p>
      ${diff.length ? `<div class="alert alert-warn">⚠ ${diff.length} صنف سعر بيعهم عند أمان غير عندنا:</div>` + table('<th>الصنف</th><th class="n">بيعنا</th><th class="n">بيع أمان</th>', diff.map(([p, v]) => `<tr><td>${esc(p.name)}</td><td class="n">${money(p.sale_price)}</td><td class="n"><b>${money(v)}</b></td></tr>`).join('')) : '<div class="alert alert-success">سعر البيع واحد عندنا وعند أمان في كل الأصناف المتطابقة.</div>'}
      <p class="muted" style="margin-top:8px">فاتورة عميل الصعيد بتتطبع بسعر الليستة عندنا. «سعر قبلي» للمقارنة بس.</p>
      ${L(left, 'عند أمان ومش لاقيله صنف عندنا')}${L(miss, 'عندنا ومش في ليستة أمان')}`,
    foot: `<button class="btn btn-secondary" data-x>رجوع</button>${chg ? '<button class="btn btn-success" id="qbgo">حفظ الأسعار</button>' : ''}` }, (m, close) => {
    if (chg) $('#qbgo', m).onclick = e => busy(e.currentTarget, async () => { const n = await q(sb.rpc('set_qebli_prices', { p: set })); toast(`اتحدّث ${n} سعر قبلي`); close(); after?.(); });
  });
}
async function importPublicList(after) {
  let txt;
  try { const res = await fetch(PUBLIC_CSV + '&_=' + Date.now(), { cache: 'no-store' }); if (!res.ok) throw new Error(res.status); txt = await res.text(); }
  catch (e) { return toast('مقدرتش أقرا تاب Public من الشيت: ' + e.message, 'err'); }
  const seen = new Set(), list = [];
  parseCSV(txt).slice(1).forEach(r => {
    const name = String(r[2] || '').replace(/\s+/g, ' ').trim(); if (!r[0]?.trim() || !name) return;
    const k = normAr(name); if (seen.has(k)) return; seen.add(k);
    const v = parseFloat(String(r[4] || '').replace(/,/g, ''));
    list.push({ main: r[0].trim(), sub: (r[1] || '').trim(), name, desc: (r[3] || '').trim(), price: isNaN(v) ? null : v, sort: list.length + 1 });
  });
  if (list.length < 5) return toast('تاب Public راجع فاضي، مفيش حاجة اتغيرت', 'err');
  const byName = new Map(S.products.map(p => [normAr(p.name), p]));
  const match = [], add = [], off = [], chg = [];
  list.forEach(it => { const p = byName.get(normAr(it.name));
    if (!p) add.push(it); else if (!p.active) off.push(it.name);
    else { match.push({ ...it, id: p.id }); if (p.kind !== 'طيور' && it.price > 0 && Number(it.price) !== Number(p.sale_price)) chg.push({ name: p.name, old: p.sale_price, new: it.price }); } });
  const L = (arr, t) => arr.length ? `<details style="margin-top:8px"><summary>${t} (${arr.length})</summary><div style="margin-top:6px">${arr.map(esc).join('، ')}</div></details>` : '';
  modal({ title: 'استيراد ليستة البيع من الشيت', wide: true,
    body: `<p>في تاب Public <b>${list.length}</b> صنف: <b>${match.length}</b> موجودين في السيستم، و<b>${add.length}</b> هيتضافوا أصناف جديدة.</p>
      <p class="muted">بعد الاستيراد: الأصناف دي بس هي اللي تظهر في ليستة البيع، ومزامنة شيت Master هتقف، والأسعار هتتحدد من السيستم بس.</p>
      ${chg.length ? `<details open><summary>أسعار هتتغير عشان تبقى زي الليستة (${chg.length})</summary>${table('<th>الصنف</th><th class="n">في السيستم</th><th class="n">في الليستة</th>', chg.map(c => `<tr><td>${esc(c.name)}</td><td class="n">${money(c.old)}</td><td class="n">${money(c.new)}</td></tr>`).join(''))}</details>` : '<p>✓ كل الأسعار زي السيستم.</p>'}
      ${L(add.map(a => a.name), 'أصناف جديدة هتتضاف')}${L(off, 'موقوفة في السيستم (مش هتظهر)')}`,
    foot: `<button class="btn btn-secondary" data-x>رجوع</button><button class="btn btn-success" id="impgo">استورد ووقف الشيت</button>` }, (m, close) => {
    $('#impgo', m).onclick = e => busy(e.currentTarget, async () => {
      if (add.length) {
        const ins = await q(sb.from('products').insert(add.map(a => ({ name: a.name, company: a.sub || null, kind: /مستلزم/.test(a.main) ? 'مستلزمات' : 'دواء', sale_price: a.price > 0 ? a.price : 0 }))).select('id,name'));
        ins.forEach(p => { const a = add.find(x => normAr(x.name) === normAr(p.name)); if (a) match.push({ ...a, id: p.id }); });
      }
      const r = await q(sb.rpc('import_public_list', { p_items: match }));
      await q(sb.from('app_settings').upsert({ key: 'sheet_price_sync', value: false }));
      toast(`اتستورد ${r.shown} صنف في الليستة · ${r.price_changed} سعر اتعدّل · الشيت وقف`); close(); await loadRefs(); after?.();
    });
  });
}

SCREENS.prices = async (el) => {
  let kind = sessionStorage.priceKind || 'طيور', term = '';
  const kinds = ['الكل', ...new Set(S.products.map(p => p.kind))];
  const logs = await q(sb.from('audit_log').select('row_id,at,user_name,old_data,new_data').eq('table_name', 'products').order('id', { ascending: false }).limit(1000)).catch(() => []);
  const lastChange = id => logs.find(l => l.row_id === String(id) && l.old_data && Number(l.old_data.sale_price) !== Number(l.new_data.sale_price));
  // آخر تحديث تلقائي من شيت قائمة الأسعار (013)
  const sy = ((await sb.from('price_sync_log').select('*').order('id', { ascending: false }).limit(1)).data || [])[0];
  const syncOn = ((await sb.from('app_settings').select('value').eq('key', 'sheet_price_sync')).data || [])[0]?.value !== false;
  const srcBox = `<div class="page-section"><div class="section-title">${ico('tag')} مصدر أسعار البيع</div>
    ${syncOn ? `<div class="alert alert-warn">أسعار الأدوية والمستلزمات لسه بتتحدث من شيت «قائمة الأسعار» كل 5 دقايق.</div>` : `<div class="alert alert-info">✓ السيستم هو المرجع: أسعار البيع بتتحدد من هنا بس، وشيت Master مبقاش بيغيّر حاجة. ليستة البيع على الموقع بتاخد من هنا.</div>`}
    ${isMgr() ? `<div class="row" style="gap:8px">${syncOn ? `<button class="btn btn-primary" id="pimp" style="flex:0 0 auto">${ico('download')} استيراد ليستة البيع من الشيت (آخر مرة) ووقف الشيت</button>` : `<button class="btn btn-secondary btn-sm" id="pimp" style="flex:0 0 auto">استيراد الليستة من الشيت تاني</button><button class="btn btn-ghost btn-sm" id="pson" style="flex:0 0 auto">رجّع مزامنة الشيت</button>`}</div>` : `<p class="muted" style="margin:0">سعر بيع الأدوية والمستلزمات بيحدده المدير. الطيور والكتاكيت بتتحط هنا كل يوم.</p>`}</div>`;
  const L = (arr, t) => arr?.length ? `<details style="margin-top:8px"><summary>${t} (${arr.length})</summary><div style="margin-top:6px">${arr.map(esc).join('، ')}</div></details>` : '';
  const syncBox = sy ? `<div class="page-section"><div class="section-title">${ico('clock')} الأصناف وأسعار البيع من شيت قائمة الأسعار <small>آخر تحديث: ${dt(sy.at)}</small></div>
    <div class="muted">في الشيت ${sy.total} صنف · اتضاف ${sy.added || 0} صنف جديد · اتغير سعر ${sy.updated}${sy.dups?.length ? ` · <span class="text-warning">${sy.dups.length} اسم متكرر في الشيت</span>` : ''}${sy.inactive?.length ? ` · <span class="text-warning">${sy.inactive.length} موقوف في البرنامج</span>` : ''}</div>
    ${sy.changes.length ? `<details style="margin-top:8px"><summary>الأسعار اللي اتغيرت (${sy.changes.length})</summary>${table('<th>الصنف</th><th class="n">كان</th><th class="n">بقى</th>', sy.changes.map(c => `<tr><td>${esc(c.name)}</td><td class="n">${money(c.old)}</td><td class="n">${money(c.new)}</td></tr>`).join(''))}</details>` : ''}
    ${L(sy.created, 'أصناف اتضافت من الشيت')}${L(sy.dups, 'أسماء متكررة في الشيت (اتاخد أول واحد)')}${L(sy.inactive, 'أصناف في الشيت بس موقوفة في البرنامج')}</div>` : '';
  el.innerHTML = srcBox + (syncOn ? syncBox : '') + `<div class="page-section"><div class="row" style="align-items:center"><div class="search-box" style="flex:2">${ico('search')}<input id="pq" placeholder="بحث بالصنف" style="padding-inline-start:40px"></div></div>
    <div class="chips">${kinds.map(k => `<button class="chip" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div><div id="pt"></div>
    <div class="row" style="margin-top:12px;align-items:center"><span class="muted" id="pchg"></span><button class="btn btn-primary" id="sv" style="flex:0 0 auto">حفظ الأسعار المتغيرة</button></div></div>`;
  const draw = () => {
    $$('.chip', el).forEach(c => c.classList.toggle('on', c.dataset.k === kind));
    const ps = S.products.filter(p => p.active && (kind === 'الكل' || p.kind === kind) && p.name.includes(term));
    $('#pt').innerHTML = ps.length ? table(`<th>الصنف</th>${canMoney() ? '<th class="n">سعر الجملة</th>' : ''}<th class="n">السعر الحالي</th><th>السعر الجديد</th><th class="n">المكسب</th><th>آخر تعديل</th>`, ps.map(p => {
      const lc = lastChange(p.id);
      return `<tr><td><b>${esc(p.name)}</b></td>${canMoney() ? `<td class="n">${money(p.wholesale_price)}</td>` : ''}<td class="n">${money(p.sale_price)}</td>
        <td style="width:140px"><input type="number" data-id="${p.id}" value="${p.sale_price}" ${p.kind !== 'طيور' && !isMgr() ? 'disabled title="المدير بس"' : ''}></td><td class="n" data-m="${p.id}">${money(p.sale_price - p.wholesale_price)}</td>
        <td class="muted" style="font-size:12.5px">${lc ? `${esc(lc.user_name || '')} · ${dt(lc.at)}<br>كان ${money(lc.old_data.sale_price)}` : '—'}</td></tr>`; }).join('')) : empty('مفيش أصناف');
    chg();
  };
  const chg = () => {
    const ch = $$('input[data-id]', el).filter(i => { const d = Number(i.value) !== Number(prod(+i.dataset.id).sale_price); i.parentElement.classList.toggle('changed', d); return d; });
    $('#pchg').textContent = ch.length ? `${ch.length} سعر اتغير ومستني الحفظ` : 'مفيش تغييرات';
    S.dirty = ch.length > 0; return ch;
  };
  el.querySelector('.chips').onclick = e => { if (e.target.dataset.k) { kind = sessionStorage.priceKind = e.target.dataset.k; draw(); } };
  $('#pq').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#pt').oninput = e => { const id = e.target.dataset.id; if (!id) return; const p = prod(+id); $(`[data-m="${id}"]`).textContent = money(Number(e.target.value) - p.wholesale_price); chg(); };
  $('#pimp') && ($('#pimp').onclick = () => importPublicList(() => SCREENS.prices(el)));
  $('#pson') && ($('#pson').onclick = async () => {
    if (!await ask('رجّع مزامنة الشيت', 'أسعار الأدوية والمستلزمات هترجع تتغير من شيت Master كل 5 دقايق، وأي سعر حطيته هنا ممكن يتغير. متأكد؟', { ok: 'رجّعها', danger: true })) return;
    await q(sb.from('app_settings').upsert({ key: 'sheet_price_sync', value: true })); toast('المزامنة رجعت'); SCREENS.prices(el); });
  $('#sv').onclick = async e => { const bt = e.currentTarget;
    const ch = chg(); if (!ch.length) return toast('مفيش أسعار اتغيرت', 'warn');
    await busy(bt, async () => {
      for (const i of ch) await q(sb.from('products').update({ sale_price: Number(i.value) }).eq('id', +i.dataset.id));
      toast(`اتحفظ ${ch.length} سعر`); S.dirty = false; await loadRefs(); SCREENS.prices(el);
    });
  };
  draw();
};

// مبلغ على العميل (070): بيع حاجة مش في الأصناف ببيان ومبلغ بس. بيزود المديونية من غير مخزون ولا خزنة (kind = charge بالسالب)
function chargeCustomer(id, after) {
  const c0 = id ? byId(S.customers, id) : null;
  modal({ title: 'مبلغ على العميل (من غير مخزون)', body: `<div class="form-group"><label class="req">العميل</label><input id="gc" list="gcl" placeholder="اسم العميل أو التليفون" value="${esc(c0 ? custLabel(c0) : '')}"><datalist id="gcl">${customerOptions()}</datalist></div>
      <div class="form-group"><label class="req">البيان (بيظهر في كشف الحساب)</label><input id="gn" placeholder="مثلًا: شوية ورق"></div>
      <div class="row"><div class="form-group"><label class="req">المبلغ</label><input id="ga" type="number" min="0" step="0.01" inputmode="decimal"></div><div class="form-group"><label>التاريخ</label><input type="date" id="gd" value="${today()}"></div></div>
      ${attachZone('attg')}<div class="summary" id="gbal" hidden></div>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">بيزود اللي على العميل وبيتحسب مبيعات في تقرير الربح والتصفية الشهرية. المخزون والخزنة مش بيتأثروا.</p>`,
    foot: `<button class="btn btn-primary" id="gsv">حفظ</button>` },
  (m, close) => {
    let cur = null; const getAtt = bindAttach(m, 'attg');
    const show = () => { const a = Number($('#ga', m).value) || 0; $('#gbal', m).hidden = cur == null; if (cur != null) $('#gbal', m).innerHTML = `<div class="r"><span class="muted">الرصيد قبل</span><b class="num">${money(cur)}</b></div><div class="r net"><span>الرصيد بعد</span><b>${money(cur + a)}</b></div>`; };
    const load = async () => { const c = findCustomer($('#gc', m).value); cur = c ? await balanceOf(c.id) : null; show(); };
    $('#gc', m).onchange = load; $('#ga', m).oninput = show; load(); setTimeout(() => $(c0 ? '#gn' : '#gc', m)?.focus(), 50);
    $('#gsv', m).onclick = e => {
      const c = findCustomer($('#gc', m).value), a = Number($('#ga', m).value), n = $('#gn', m).value.trim(), d = $('#gd', m).value;
      if (!c) return toast('اختار العميل', 'err'); if (!n) { $('#gn', m).focus(); return toast('اكتب البيان', 'err'); }
      if (!(a > 0)) return toast('اكتب المبلغ', 'err'); if (!d) return toast('اكتب التاريخ', 'err');
      busy(e.currentTarget, async () => {
        const r = await submitOrQueue({ type: 'insert', table: 'customer_payments', row: { customer_id: c.id, amount: -a, kind: 'charge', pay_date: d, notes: n, account_id: null } }, `مبلغ ${money(a)} ج على ${c.name}`);
        if (r.queued) localEffect({ customer: c.id, delta: a });
        else { await uploadAttachments('customer', r.data?.[0]?.id, getAtt()); toast(`اتسجل ${money(a)} على ${c.name}`); }
        close(); after?.(); }); };
  });
}

// ---------- التحصيلات والخصومات ----------
SCREENS.payments = async (el) => {
  const [cp, spay] = await Promise.all([
    qSoft(sb.from('customer_payments').select('*').order('id', { ascending: false }).limit(50)),
    qSoft(sb.from('supplier_payments').select('*').order('id', { ascending: false }).limit(30)),
  ]);
  const collectors = S.people.filter(p => ['driver', 'rep'].includes(p.kind) && p.active);
  el.innerHTML = `<div class="cols-2"><div class="page-section"><div class="section-title">${ico('cash')} تحصيل من عميل / خصم<span class="sp"></span><button class="btn btn-warning btn-sm" id="chg">${ico('plus')} مبلغ على العميل</button></div>
      <div class="form-group"><label class="req">العميل</label><input id="pc" list="pcl" placeholder="اسم العميل أو التليفون"><datalist id="pcl">${customerOptions()}</datalist></div>
      <div class="row"><div class="form-group"><label>النوع</label><select id="pk"><option value="payment">تحصيل</option><option value="discount">خصم مسموح به (بيتسجل مصروف)</option></select></div>
        <div class="form-group"><label class="req">المبلغ</label><input id="pa" type="number" min="0"></div></div>
      <div class="row"><div class="form-group"><label>اتحصل مع</label><select data-search id="pco"><option value="">—</option>${collectors.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>التاريخ</label><input type="date" id="pd" value="${today()}"></div></div>
      <div class="row"><div class="form-group"><label>استلمت في</label><select id="pm">${partyAccOptions()}</select></div><div class="form-group" style="flex:2"><label>ملاحظات</label><input id="pn"></div></div>${attachZone('attp')}
      <div class="summary" id="pbal" hidden></div>
      <button class="btn btn-primary btn-block" id="psv">حفظ</button></div>
    <div class="page-section"><div class="section-title">${ico('truck')} سداد لمورد</div>
      <div class="form-group"><label class="req">المورد</label><select data-search id="ss2"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
      <div class="row"><div class="form-group"><label class="req">المبلغ</label><input id="sa" type="number" min="0"></div><div class="form-group"><label>التاريخ</label><input type="date" id="sdd" value="${today()}"></div></div>
      <div class="row"><div class="form-group"><label>اتدفع من</label><select id="sm2">${partyAccOptions()}</select></div><div class="form-group" style="flex:2"><label>ملاحظات</label><input id="sn2"></div></div>${attachZone('atts')}<button class="btn btn-primary btn-block" id="ssv">حفظ</button></div></div>
    <div class="cols-2"><div class="page-section"><div class="section-title">آخر التحصيلات والخصومات</div>
      ${cp.length ? table('<th>العميل</th><th class="n">المبلغ</th><th>النوع</th><th>استلمت في</th><th>مع</th><th>التاريخ</th><th></th>', cp.map(x => `<tr class="${x.status === 'cancelled' ? 'dim' : ''}"><td>${esc(icname(x))}${x.kind === 'charge' ? `<br><small class="muted">${esc(x.notes)}</small>` : ''}</td><td class="n">${money(x.kind === 'charge' ? -x.amount : x.amount)}</td>
        <td>${x.status === 'cancelled' ? badge('cancelled', 'ملغي') : x.kind === 'charge' ? badge('pending', 'مبلغ عليه') : x.kind === 'discount' ? badge('info', 'خصم') : badge('approved', 'تحصيل')}</td><td>${x.kind !== 'payment' ? '—' : esc(accName(x.account_id) || METHOD[x.method] || '')}</td><td>${esc(pname(x.collector_id))}</td><td class="num">${x.pay_date}</td>
        <td>${x.status === 'posted' ? `${x.kind === 'payment' ? `<button class="icon-btn" title="طباعة إشعار استلام" data-pv="customer:${x.id}">${ico('print')}</button>` : ''}<button class="btn btn-ghost btn-sm" data-cx="customer:${x.id}">إلغاء</button>` : ''}</td></tr>`).join('')) : empty('لسه مفيش')}</div>
    <div class="page-section"><div class="section-title">آخر السداد للموردين</div>
      ${spay.length ? table('<th>المورد</th><th class="n">المبلغ</th><th>الدفع</th><th>التاريخ</th><th></th>', spay.map(x => `<tr class="${x.status === 'cancelled' ? 'dim' : ''}"><td>${esc(byId(S.suppliers, x.supplier_id)?.name)}</td><td class="n">${money(x.amount)}</td><td>${esc(accName(x.account_id) || METHOD[x.method] || '')}</td><td class="num">${x.pay_date}</td>
        <td>${x.status === 'posted' ? `<button class="icon-btn" title="طباعة إشعار صرف" data-pv="supplier:${x.id}">${ico('print')}</button><button class="btn btn-ghost btn-sm" data-cx="supplier:${x.id}">إلغاء</button>` : badge('cancelled', 'ملغي')}</td></tr>`).join('')) : empty('لسه مفيش')}</div></div>`;
  $('#chg').onclick = () => chargeCustomer(findCustomer($('#pc').value)?.id, () => SCREENS.payments(el));
  let cur = null;
  const showBal = () => {
    const a = Number($('#pa').value) || 0;
    $('#pbal').hidden = cur == null;
    if (cur != null) $('#pbal').innerHTML = `<div class="r"><span class="muted">الرصيد قبل</span><b class="num">${money(cur)}</b></div><div class="r net"><span>الرصيد بعد</span><b>${money(cur - a)}</b></div>`;
  };
  $('#pc').onchange = async e => { const c = findCustomer(e.target.value); cur = c ? await balanceOf(c.id) : null; showBal(); };
  $('#pa').oninput = showBal;
  const getAttP = bindAttach(el, 'attp'), getAttS = bindAttach(el, 'atts');
  $('#psv').onclick = async e => { const bt = e.currentTarget;
    const c = findCustomer($('#pc').value); const a = Number($('#pa').value);
    if (!c || !(a > 0)) return toast('اختار العميل واكتب المبلغ', 'err');
    await busy(bt, async () => {
      const pq = $('#pk').value === 'payment' && partyOf($('#pm').value);
      if (pq) { const x = await q(sb.rpc('post_party_transfer', { p: { cr: { t: 'customer', id: c.id }, dr: pq, amount: a, date: $('#pd').value, notes: $('#pn').value } })); await uploadAttachments('customer', x.cr_row, getAttP()); toast('اتسجل التحويل'); return SCREENS.payments(el); }
      const r = await submitOrQueue({ type: 'insert', table: 'customer_payments', row: { customer_id: c.id, amount: a, kind: $('#pk').value, collector_id: $('#pco').value || null, pay_date: $('#pd').value, notes: $('#pn').value, account_id: $('#pk').value === 'payment' ? +$('#pm').value || null : null } }, `${$('#pk').value === 'discount' ? 'خصم' : 'تحصيل'} ${money(a)} ج من ${c.name}`);
      if (r.queued) { localEffect({ customer: c.id, delta: -a }); return SCREENS.payments(el); }
      await uploadAttachments('customer', r.data?.[0]?.id, getAttP()); toast('اتسجل'); SCREENS.payments(el);
    });
  };
  $('#ssv').onclick = async e => { const bt = e.currentTarget;
    const a = Number($('#sa').value); if (!$('#ss2').value || !(a > 0)) return toast('اختار المورد واكتب المبلغ', 'err');
    await busy(bt, async () => { const pq = partyOf($('#sm2').value);
      if (pq) { const x = await q(sb.rpc('post_party_transfer', { p: { cr: pq, dr: { t: 'supplier', id: +$('#ss2').value }, amount: a, date: $('#sdd').value, notes: $('#sn2').value } })); await uploadAttachments('supplier', x.dr_row, getAttS()); toast('اتسجل التحويل'); return SCREENS.payments(el); }
      const [sp] = await q(sb.from('supplier_payments').insert({ supplier_id: +$('#ss2').value, amount: a, pay_date: $('#sdd').value, notes: $('#sn2').value, account_id: +$('#sm2').value || null }).select()); await uploadAttachments('supplier', sp?.id, getAttS()); toast('اتسجل'); SCREENS.payments(el); });
  };
  el.addEventListener('click', async e => {
    const pv = e.target.closest('[data-pv]')?.dataset.pv;
    if (pv) { const [t, id] = pv.split(':'); const x = (t === 'customer' ? cp : spay).find(r => r.id === +id);
      return printVoucher(t === 'customer' ? { kind: 'in', no: 'ق-' + x.id, date: x.pay_date, party: icname(x), amount: x.amount, statement: x.invoice_id ? 'دفع مع فاتورة' : 'سداد من الحساب', method: x.method, notes: x.notes }
        : { kind: 'out', no: 'ص-' + x.id, date: x.pay_date, party: byId(S.suppliers, x.supplier_id)?.name, amount: x.amount, statement: 'سداد لمورد', method: x.method, notes: x.notes }); }
    const v = e.target.closest('[data-cx]')?.dataset.cx; if (!v) return; const [t, id] = v.split(':');
    const r = await ask('إلغاء الحركة', 'الحركة هتتلغي والرصيد هيرجع. اكتب السبب:', { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!r) return;
    await q(sb.rpc('cancel_payment', { p_table: t, p_id: +id, p_reason: r })); toast('اتلغت'); SCREENS.payments(el);
  });
};

// ---------- الأرصدة وكشف الحساب ----------
SCREENS.balances = async (el) => {
  const [cb0, sbal, cpl, spl] = await Promise.all([qCached('bal_c', sb.from('v_customer_balance').select('*')), qCached('bal_s', sb.from('v_supplier_balance').select('*')),
    qCached('bal_cp', sb.from('customer_payments').select('customer_id,pay_date').eq('status', 'posted').order('pay_date', { ascending: false })),
    qCached('bal_inv', sb.from('invoices').select('customer_id,biz_date').eq('status', 'approved').order('biz_date', { ascending: false }))]);
  // من غير نت: آخر نسخة + أثر العمليات اللي على الجهاز
  const off = !navigator.onLine, cb = off && S.balances ? cb0.map(x => x.customer_id in S.balances ? { ...x, balance: S.balances[x.customer_id] } : x) : cb0;
  const lastMove = id => [cpl.find(x => x.customer_id === id)?.pay_date, spl.find(x => x.customer_id === id)?.biz_date].filter(Boolean).sort().pop();
  const sum = a => a.reduce((t, x) => t + Number(x.balance), 0);
  let tab = 'c', term = '', hideZero = true, sortK = 'balance', dir = -1, shown = [];
  // التعليم: بيفضل محفوظ وإنت بتبحث أو بتنقل بين العملاء والموردين. المفتاح c:رقم / s:رقم
  const SEL = new Map();
  const NP = netParties(cb, sbal);
  el.innerHTML = (off ? `<div class="alert alert-warn">📴 مفيش نت: الأرصدة دي من آخر نسخة على الجهاز (آخر تحديث ${dt(new Date(S.refsAt || Date.now()).toISOString())}) ومعاها العمليات اللي اتعملت من غير نت.</div>` : '') + `<div class="stats"><div class="stat-card accent click" data-tab="c"><span class="lb">كل اللي لينا</span><span class="v">${money(sum(NP.owed))}</span><span class="d">${NP.owed.length} طرف عليهم فلوس (بعد المقاصة)</span></div>
    <div class="stat-card click" data-tab="s"><span class="lb">كل اللي علينا</span><span class="v text-danger">${money(sum(NP.weOwe))}</span><span class="d">${NP.weOwe.length} طرف</span></div></div>
    <div class="page-section"><div class="row" style="align-items:center"><div class="chips" style="margin:0;flex:0 0 auto"><button class="chip" data-tab="c">العملاء</button><button class="chip" data-tab="s">الموردين</button></div>
      <div class="search-box" style="flex:2">${ico('search')}<input id="bq" placeholder="بحث بالاسم" style="padding-inline-start:40px"></div>
      <label style="flex:0 0 auto;display:flex;gap:6px;align-items:center"><input type="checkbox" id="bz" checked> إخفاء الصفر</label>
      ${canMoney() ? `<button class="btn btn-warning btn-sm" id="chg" style="flex:0 0 auto">${ico('plus')} مبلغ على العميل</button>` : ''}<button class="btn btn-primary btn-sm" id="allc" style="flex:0 0 auto">${ico('print')} كل اللي لينا</button><button class="btn btn-danger btn-sm" id="alls" style="flex:0 0 auto">${ico('print')} كل اللي علينا</button>${isMgr() ? `<button class="btn btn-secondary btn-sm" id="blink" style="flex:0 0 auto">${ico('phone')} لينك الأرصدة للسواقين</button>` : ''}</div><div id="bsel" class="bsel" hidden></div><div id="bt" style="margin-top:12px"></div></div>`;
  // لينك أرصدة العملاء (لايف، قراءة بس) للسواقين/المناديب — 038
  if (isMgr()) $('#blink').onclick = async () => {
    const cur = (await qSoft(sb.from('public_links').select('token').eq('kind', 'balances')))[0]?.token;
    const url = t => new URL('f/b.html?t=' + t, location.origin + location.pathname.replace(/[^/]*$/, '')).href;
    const live = cur && !cur.startsWith('revoked-');
    modal({ title: 'لينك أرصدة العملاء للسواقين', body: `<div class="alert alert-info">لينك واحد للكل، بيفتح من الموبايل من غير باسورد، وبيوري اسم العميل والخط والرصيد وآخر فاتورة وآخر دفعة بس (لايف، بيتحدث لوحده كل دقيقة). أي حد معاه اللينك يقدر يشوفه، فلو اتسرب اعمل لينك جديد والقديم يقف فورًا.</div>
      <div id="blu">${live ? `<input readonly dir="ltr" value="${esc(url(cur))}" style="width:100%">` : '<div class="muted">مفيش لينك شغال دلوقتي.</div>'}</div>`,
      foot: `${live ? `<button class="btn btn-primary" id="blc">نسخ</button><a class="btn btn-success" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('أرصدة العملاء (لايف): ' + url(cur))}">واتساب</a><button class="btn btn-danger" id="blx">إلغاء اللينك</button>` : ''}<button class="btn btn-secondary" id="bln">${live ? 'لينك جديد (القديم يقف)' : 'اعمل لينك'}</button>` },
    (m, close) => {
      $('#blc', m) && ($('#blc', m).onclick = () => { navigator.clipboard?.writeText(url(cur)); toast('اتنسخ'); });
      $('#bln', m).onclick = async e => { const bt = e.currentTarget; if (live && !await ask('لينك جديد', 'اللينك القديم هيقف عند كل اللي معاهم. تكمل؟', { ok: 'أيوه' })) return; await busy(bt, async () => { await q(sb.rpc('renew_balances_link')); close(); toast('اتعمل لينك جديد'); $('#blink').click(); }); };
      $('#blx', m) && ($('#blx', m).onclick = async e => { const bt = e.currentTarget; if (!await ask('إلغاء اللينك', 'اللينك هيقف عند كل اللي معاهم. تكمل؟', { ok: 'إلغاء', danger: true })) return; await busy(bt, async () => { await q(sb.rpc('revoke_balances_link')); close(); toast('اللينك اتلغى'); }); });
    });
  };
  const allList = (rows, nameKey, title, who) => { const r = [...rows].sort((a, b) => b.balance - a.balance);
    printReport(title, `${r.length} ${who} · الإجمالي ${money(sum(r))} ج`, `<table class="sumt"><thead><tr><th>م</th><th>الاسم</th><th>التليفون</th><th>المبلغ</th></tr></thead><tbody>
      ${r.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)}${x.kind === 's' ? ' (مورد)' : ''}</td><td dir="ltr">${esc(x.phone || '')}</td><td>${money(x.balance)}</td></tr>`).join('')}
      <tr><td></td><td><b>الإجمالي</b></td><td></td><td><b>${money(sum(r))}</b></td></tr></tbody></table>`); };
  if ($('#chg')) $('#chg').onclick = () => chargeCustomer(null, () => SCREENS.balances(el));
  $('#allc').onclick = () => allList(NP.owed, 'c', 'كل اللي لينا', 'طرف');
  $('#alls').onclick = () => allList(NP.weOwe, 's', 'كل اللي علينا', 'طرف');
  // اللي متعلّم: عدد وإجمالي ونسخ جاهز للواتساب
  const selText = () => [['c', 'أرصدة العملاء (عليهم)', ' (له)'], ['s', 'أرصدة الموردين (علينا)', ' (لينا عنده)']].map(([k, title, neg]) => { const xs = [...SEL.values()].filter(x => x.k === k); if (!xs.length) return '';
    return `*${title}* - ${today().split('-').reverse().join('/')}\n` + xs.map((x, i) => `${i + 1}. ${x.name}: ${money(Math.abs(x.balance))}${x.balance < -0.001 ? neg : ''}`).join('\n') + (xs.length > 1 ? `\n*الإجمالي: ${money(Math.abs(sum(xs)))}${sum(xs) < -0.001 ? neg : ''}* (${xs.length})` : ''); }).filter(Boolean).join('\n\n');
  const drawSel = () => { const b = $('#bsel'); if (!b) return; const by = k => [...SEL.values()].filter(x => x.k === k), c = by('c'), v = by('s');
    const a = $('#ba'), n = shown.filter(x => SEL.has(tab + ':' + x.id)).length; if (a) { a.checked = n > 0 && n === shown.length; a.indeterminate = n > 0 && n < shown.length; }
    b.hidden = !SEL.size; if (!SEL.size) return;
    b.innerHTML = `<b><span class="num">${SEL.size}</span> متعلّم</b>${c.length ? `<span>العملاء (${c.length}): <b class="num">${money(sum(c))}</b></span>` : ''}${v.length ? `<span>الموردين (${v.length}): <b class="num">${money(sum(v))}</b></span>` : ''}<span class="sp"></span>
      <button class="btn btn-success btn-sm" id="bcp">نسخ الأرصدة</button><button class="btn btn-secondary btn-sm" id="bpr">${ico('print')} طباعة</button><button class="btn btn-ghost btn-sm" id="bcl">إلغاء التعليم</button>`;
    $('#bcp').onclick = async () => { const tx = selText(); try { await navigator.clipboard.writeText(tx); toast(`اتنسخ ${SEL.size} رصيد، الصقهم في الواتساب`); } catch { modal({ title: 'انسخ الأرصدة', body: `<textarea rows="12" style="width:100%" readonly>${esc(tx)}</textarea>`, foot: '' }, m => $('textarea', m).select()); } };
    $('#bpr').onclick = () => printReport('أرصدة مختارة', `${SEL.size} حساب`, [['العملاء (عليهم)', c], ['الموردين (علينا)', v]].filter(x => x[1].length).map(([t, xs]) => `<h3>${t}</h3><table class="sumt"><thead><tr><th>م</th><th>الاسم</th><th>المبلغ</th></tr></thead><tbody>${xs.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td>${money(x.balance)}</td></tr>`).join('')}<tr><td></td><td><b>الإجمالي</b></td><td><b>${money(sum(xs))}</b></td></tr></tbody></table>`).join(''));
    $('#bcl').onclick = () => { SEL.clear(); draw(); }; };
  const pick = (x, on) => { const k = tab + ':' + x.id; on ? SEL.set(k, { k: tab, name: x.name, balance: x.balance }) : SEL.delete(k); };
  const draw = () => {
    $$('.chip', el).forEach(c => c.classList.toggle('on', c.dataset.tab === tab));
    // الطرف اللي بيبيع ويشتري: رصيد واحد (عليه لينا − علينا له)
    const sB = id => Number(sbal.find(z => z.supplier_id === id)?.balance || 0), cB = id => Number(cb.find(z => z.customer_id === id)?.balance || 0);
    let rows = (tab === 'c' ? cb.map(x => { const c = byId(S.customers, x.customer_id); return { id: x.customer_id, name: x.name, balance: Number(x.balance) - (c?.supplier_id ? sB(c.supplier_id) : 0), linked: !!c?.supplier_id, last: lastMove(x.customer_id) }; })
      : sbal.filter(x => !NP.linkedS.has(x.supplier_id)).map(x => ({ id: x.supplier_id, name: x.name, balance: Number(x.balance), linked: false })))
      .filter(x => x.name.includes(term) && (!hideZero || Math.abs(x.balance) > 0.001));
    rows.sort((a, b) => (sortK === 'name' ? a.name.localeCompare(b.name, 'ar') : (a[sortK] || '') > (b[sortK] || '') ? 1 : -1) * dir);
    const th = (k, t, n) => `<th class="sortable ${n ? 'n' : ''}" data-s="${k}">${t}${sortK === k ? (dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    shown = rows;
    $('#bt').innerHTML = rows.length ? table(`<th style="width:36px"><input type="checkbox" id="ba" title="علّم كل اللي ظاهر"></th><th>م</th>${th('name', 'الاسم')}${th('balance', tab === 'c' ? 'الرصيد (عليه)' : 'الرصيد (علينا)', 1)}${tab === 'c' ? th('last', 'آخر حركة') : ''}<th></th>`,
      rows.map((x, i) => `<tr class="click ${SEL.has(tab + ':' + x.id) ? 'picked' : ''}" data-id="${x.id}"><td class="bck"><input type="checkbox" data-pk="${x.id}" ${SEL.has(tab + ':' + x.id) ? 'checked' : ''} aria-label="${esc(x.name)}"></td><td class="idx">${i + 1}</td><td><b>${esc(x.name)}</b>${x.linked ? ' ' + badge('info', 'عميل ومورد') : ''}</td><td class="n ${x.balance < 0 ? 'text-success' : ''}">${money(x.balance)}</td>${tab === 'c' ? `<td class="num">${x.last || '—'}</td>` : ''}<td style="white-space:nowrap"><span class="btn btn-ghost btn-sm">كشف حساب</span>${tab === 'c' && canMoney() ? ` <button type="button" class="btn btn-success btn-sm" data-cl="${x.id}">📱 لينك العميل</button>` : ''}</td></tr>`).join(''),
      { foot: `<div class="tbl-foot"><span>${rows.length}</span><span>الإجمالي: <b class="num">${money(rows.reduce((a, x) => a + x.balance, 0))}</b></span></div>` }) : empty('مفيش أرصدة');
    drawSel();
  };
  el.onclick = e => {
    if (e.target.id === 'ba') { const on = e.target.checked; shown.forEach(x => pick(x, on)); draw(); return; }
    const pk = e.target.closest('.bck'); if (pk) { const i = $('input', pk); if (e.target !== i) i.checked = !i.checked; pick(shown.find(x => x.id === +i.dataset.pk), i.checked); pk.parentElement.classList.toggle('picked', i.checked); drawSel(); return; }
    const t = e.target.closest('[data-tab]')?.dataset.tab; if (t) { tab = t; draw(); return; }
    const s = e.target.closest('[data-s]')?.dataset.s; if (s) { dir = sortK === s ? -dir : (s === 'name' ? 1 : -1); sortK = s; draw(); return; }
    const cl = e.target.closest('[data-cl]'); if (cl) return busy(cl, () => customerLink(+cl.dataset.cl));
    const tr = e.target.closest('tr[data-id]'); if (tr) statement(tab, +tr.dataset.id);
  };
  $('#bq').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#bz').onchange = e => { hideZero = e.target.checked; draw(); };
  draw();
};

// حركات العميل (موجب = عليه لينا) وحركات المورد (موجب = علينا له)
async function custMoves(id) {
  const c = byId(S.customers, id);
  const invs = await q(sb.from('invoices').select('*').eq('customer_id', id).eq('status', 'approved'));
  const tot = invs.length ? await q(sb.from('v_invoice_totals').select('*').in('id', invs.map(i => i.id))) : [];
  const pays = await q(sb.from('customer_payments').select('*').eq('customer_id', id).eq('status', 'posted'));
  const il = []; for (let k = 0; k < invs.length; k += 300) il.push(...await q(sb.from('invoice_lines').select('invoice_id,product_id,qty,price').in('invoice_id', invs.slice(k, k + 300).map(i => i.id)).eq('active', true).order('id')));
  const itemsOf = i => [...il.filter(l => l.invoice_id === i.id).map(l => ({ name: prod(l.product_id)?.name || '#' + l.product_id, qty: +l.qty, price: +l.price })), ...(Number(i.discount) ? [{ name: 'خصم على الفاتورة', qty: null, price: null, v: -Number(i.discount) }] : [])];
  return { open: Number(c.opening_balance), rows: [...invs.map(i => ({ d: i.biz_date, k: 'فاتورة بيع' + (i.sale_type === 'قطاعي' ? ' (قطاعي)' : ''), no: i.invoice_no, dr: Number(byId(tot, i.id)?.total || 0), cr: 0, n: i.notes, inv: i.id, items: itemsOf(i), u: i.approver_name || uname(i.created_by), at: i.approved_at || i.created_at })),
    ...pays.map(p => ({ d: p.pay_date, k: p.party_xfer_id ? esc((p.notes || 'تحويل').split(' · ')[0]) : p.kind === 'charge' ? esc(p.notes) : p.kind === 'discount' ? 'خصم مسموح به' : (p.invoice_id ? 'دفع مع فاتورة' : 'تحصيل') + ' (' + (accName(p.account_id) || METHOD[p.method] || '') + ')', no: p.party_xfer_id ? 'ت.ط-' + p.party_xfer_id : p.kind === 'payment' ? 'ق-' + p.id : p.kind === 'charge' ? 'م.ع-' + p.id : '', dr: Math.max(0, -Number(p.amount)), cr: Math.max(0, Number(p.amount)), n: p.party_xfer_id ? (p.notes || '').split(' · ').slice(1).join(' · ') : p.kind === 'charge' ? '' : p.notes , u: uname(p.created_by), at: p.created_at,
      pay: p.kind === 'charge' ? { ref: 'customer', id: p.id, kind: 'charge', no: 'م.ع-' + p.id, date: p.pay_date, party: c.name, amount: -p.amount, notes: p.notes, pid: p.customer_id, edit: true } : p.kind === 'payment' ? { ref: 'customer', id: p.id, kind: +p.amount < 0 ? 'out' : 'in', no: p.party_xfer_id ? 'ت.ط-' + p.party_xfer_id : 'ق-' + p.id, date: p.pay_date, party: c.name, amount: Math.abs(+p.amount), statement: p.party_xfer_id ? (p.notes || '') : (p.invoice_id ? 'دفع مع فاتورة' : 'سداد من الحساب') + (accName(p.account_id) ? ' · في ' + accName(p.account_id) : ''), method: p.method, notes: p.notes, acc: p.account_id, pid: p.customer_id, edit: !p.party_xfer_id && !p.invoice_id } : null }))] };
}
async function suppMoves(id) {
  const s = byId(S.suppliers, id);
  const ps = await q(sb.from('purchases').select('*').eq('supplier_id', id).eq('status', 'posted'));
  const ls = ps.length ? await q(sb.from('purchase_lines').select('purchase_id,product_id,qty,cost').in('purchase_id', ps.map(p => p.id)).order('id')) : [];
  const pays = await q(sb.from('supplier_payments').select('*').eq('supplier_id', id).eq('status', 'posted'));
  const exps = await q(sb.from('expenses').select('*,expense_items(name),vehicles(name)').eq('supplier_id', id).eq('status', 'posted'));
  const fuel = (await sb.from('fuel_logs').select('*,vehicles(name),expense_items(name)').eq('supplier_id', id).eq('status', 'open')).data || [];   // جاز على الحساب (047)
  const R = { open: Number(s.opening_balance), rows: [...fuel.map(f => ({ d: f.log_date, k: (f.expense_items?.name || 'جاز') + ' على الحساب' + (f.vehicles?.name ? ' · ' + f.vehicles.name : '') + (isOilName(f.expense_items?.name) ? '' : ` · ${fmt(f.liters)} لتر × ${money(f.price)}`), no: 'ج-' + f.id, dr: Number(f.amount), cr: 0, n: f.notes, u: uname(f.created_by), at: f.created_at })), ...exps.map(e => ({ d: e.exp_date, k: 'مصروف آجل: ' + (e.expense_items?.name || 'بند') + (e.vehicles?.name ? ' · ' + e.vehicles.name : ''), no: e.supplier_invoice_no || 'م-' + e.id, dr: Number(e.amount), cr: 0, n: e.notes, u: uname(e.created_by), at: e.created_at })), ...ps.map(p => ({ d: p.purchase_date, k: p.is_return ? 'مرتجع للمورد' : 'فاتورة شراء', no: p.supplier_invoice_no || '#' + p.id, pur: p.id, u: uname(p.created_by), at: p.created_at, dr: ls.filter(l => l.purchase_id === p.id).reduce((a, l) => a + l.qty * l.cost, 0) - Number(p.discount || 0), cr: 0, n: p.notes })),
    ...pays.map(p => ({ d: p.pay_date, k: p.party_xfer_id ? esc((p.notes || 'تحويل').split(' · ')[0]) : (p.purchase_id ? 'دفع مع فاتورة شراء' : 'سداد') + ' (' + (accName(p.account_id) || METHOD[p.method] || '') + ')', no: p.party_xfer_id ? 'ت.ط-' + p.party_xfer_id : 'ص-' + p.id, dr: Math.max(0, -Number(p.amount)), cr: Math.max(0, Number(p.amount)), n: p.party_xfer_id ? (p.notes || '').split(' · ').slice(1).join(' · ') : p.notes, u: uname(p.created_by), at: p.created_at,
      pay: { ref: 'supplier', id: p.id, kind: +p.amount < 0 ? 'in' : 'out', no: p.party_xfer_id ? 'ت.ط-' + p.party_xfer_id : 'ص-' + p.id, date: p.pay_date, party: s.name, amount: Math.abs(+p.amount), statement: p.party_xfer_id ? (p.notes || '') : (p.purchase_id ? 'دفع مع فاتورة شراء' : 'سداد لمورد') + (accName(p.account_id) ? ' · من ' + accName(p.account_id) : ''), method: p.method, notes: p.notes, acc: p.account_id, pid: p.supplier_id, edit: !p.party_xfer_id && !p.purchase_id } }))] };
  R.rows.forEach(x => { const pu = x.pur && ps.find(p => p.id === x.pur); if (!pu) return;
    x.items = [...ls.filter(l => l.purchase_id === pu.id).map(l => ({ name: prod(l.product_id)?.name || '#' + l.product_id, qty: +l.qty, price: +l.cost })), ...(Number(pu.discount) ? [{ name: 'خصم المورد', qty: null, price: null, v: -Number(pu.discount) }] : [])];
    if (pu.is_return) { x.cr = x.dr; x.dr = 0; } });
  return R;
}
const pSign = p => p?.is_return ? -1 : 1;
// كل اللي لينا وعلينا بعد المقاصة: العميل اللي هو نفسه مورد بيتحسب مرة واحدة بالصافي
function netParties(cb, sbal) {
  const owed = [], weOwe = [], linkedS = new Set();
  cb.forEach(x => { const c = byId(S.customers, x.customer_id); let v = Number(x.balance);
    if (c?.supplier_id) { linkedS.add(c.supplier_id); v -= Number(sbal.find(z => z.supplier_id === c.supplier_id)?.balance || 0); }
    const o = { kind: 'c', id: x.customer_id, name: x.name, phone: c?.phone, linked: !!c?.supplier_id };
    if (v > 0.004) owed.push({ ...o, balance: v }); else if (v < -0.004) weOwe.push({ ...o, balance: -v }); });
  sbal.forEach(x => { if (linkedS.has(x.supplier_id)) return; const v = Number(x.balance), o = { kind: 's', id: x.supplier_id, name: x.name, phone: byId(S.suppliers || [], x.supplier_id)?.phone };
    if (v > 0.004) weOwe.push({ ...o, balance: v }); else if (v < -0.004) owed.push({ ...o, balance: -v }); });
  return { owed, weOwe, linkedS };
}
const flip = m => ({ open: -m.open, rows: m.rows.map(r => ({ ...r, dr: r.cr, cr: r.dr })) });
function printReport(title, sub, html, { landscape = false } = {}) {
  let st = $('#page-size'); if (!st) { st = document.createElement('style'); st.id = 'page-size'; document.head.append(st); }
  st.textContent = '@page{size:A4' + (landscape ? ' landscape' : '') + ';margin:0;@top-left{content:""}@top-center{content:""}@top-right{content:""}@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}';
  const pa = $('#print-area'); pa.className = landscape ? 'a4 land' : 'a4';
  pa.innerHTML = `<div class="inv rep"><div class="inv-h"><div class="co"><img src="img/logo.jpg"><div><b>${esc(C.COMPANY)}</b>أمانة · ضمان · جودة</div></div><div class="no"><b>${esc(title)}</b>${sub}<br>طُبع: ${dt(new Date())}</div></div>${html}</div>`;
  setTimeout(() => window.print(), 80);
}
// كشف حساب زي الإكسل: التاريخ، البيان، رقم المستند، مدين، دائن، الرصيد، المحاسب، ملاحظات
// لينك حساب العميل (081): صفحة لايف بالبلدي فيها اللي عليه وفواتيره ودفعاته. لينك ثابت لكل عميل، وبيتوقف في ثانية
async function customerLink(id) {
  const c = byId(S.customers, id), t = await q(sb.rpc('customer_link', { p_customer: id })); if (!t) return;
  const mk = k => new URL('f/c.html?t=' + k, location.origin + location.pathname.replace(/[^/]*$/, '')).href, url = mk(t), ph = waPhone(c.phone);
  const msg = `السلام عليكم ${c.name}\nده لينك حسابك عندنا في ${C.COMPANY}.\nافتحه في أي وقت تشوف اللي عليك، وكل فاتورة خدتها، وكل مبلغ دفعته:\n${url}`;
  modal({ title: 'لينك حساب: ' + esc(c.name), body: `<p style="margin-top:0">ابعت اللينك ده للعميل <b>مرة واحدة</b>. كل ما يفتحه هيلاقي حسابه وفواتيره لحد اللحظة دي، من غير باسورد.</p>
      <input readonly dir="ltr" id="clu" value="${esc(url)}" style="width:100%">
      ${ph ? '' : '<div class="alert alert-warn" style="margin-top:10px">العميل ده مالوش رقم موبايل مظبوط، فالواتساب هيفتح وتختار إنت الاسم.</div>'}
      <p class="muted" style="margin-bottom:0">أي حد معاه اللينك هيشوف حساب العميل ده بس. لو راح لحد غلط، دوس «وقّف اللينك» وابعت غيره.</p>`,
    foot: `<a class="btn btn-success" target="_blank" rel="noopener" href="https://wa.me/${ph || ''}?text=${encodeURIComponent(msg)}">ابعته واتساب</a><button class="btn btn-primary" id="clc">نسخ</button><a class="btn btn-secondary" target="_blank" rel="noopener" href="${esc(url)}">افتحه وشوفه</a><button class="btn btn-danger" id="clx">وقّف اللينك</button>` },
  (m, close) => {
    $('#clc', m).onclick = async () => { try { await navigator.clipboard.writeText(url); toast('اتنسخ'); } catch { $('#clu', m).select(); toast('حدّدته لك، انسخه', 'warn'); } };
    $('#clx', m).onclick = async e => { const bt = e.currentTarget; if (!await ask('وقف اللينك', `لينك «${esc(c.name)}» هيقف فورًا عند أي حد معاه. ولما تفتح «لينك العميل» تاني هيتعمل لينك جديد. تكمل؟`, { ok: 'وقّفه', danger: true })) return;
      await busy(bt, async () => { await q(sb.rpc('revoke_customer_link', { p_customer: id })); toast('اللينك وقف'); close(); }); };
  });
}
async function statement(t, id) {
  let m, name, linked = '';
  if (t === 'c') {
    const c = byId(S.customers, id); name = c.name; m = await custMoves(id);
    if (c.supplier_id && S.suppliers) { const sm = flip(await suppMoves(c.supplier_id)); m = { open: m.open + sm.open, rows: [...m.rows, ...sm.rows] }; linked = 'مربوط بالمورد: ' + esc(byId(S.suppliers, c.supplier_id)?.name || ''); }
  } else {
    const s = byId(S.suppliers, id); name = s.name; m = await suppMoves(id);
    const c = S.customers.find(x => x.supplier_id === id);
    if (c) { const cm = flip(await custMoves(c.id)); m = { open: m.open + cm.open, rows: [...m.rows, ...cm.rows] }; linked = 'مربوط بالعميل: ' + esc(c.name); }
  }
  m.rows.sort((a, b) => (a.d || '').localeCompare(b.d || '') || String(a.at || '').localeCompare(String(b.at || '')));
  m.rows = m.rows.filter(r => r.d);
  const first = m.rows[0]?.d || today();
  const side = t === 'c' ? ['عليه', 'له'] : ['علينا له', 'لينا عنده'];
  const can = t === 'c' && canMoney();
  stmtModal(name, m, side, { linked, xlName: `statement-${t}${id}`, head: can ? `<div class="chips" style="margin-bottom:8px"><button class="chip" data-chg>+ مبلغ على العميل (من غير مخزون)</button><button class="chip" data-clk>📱 لينك العميل</button></div>` : '',
    onMd: can ? (md, close) => { $('[data-clk]', md).onclick = e => busy(e.currentTarget, () => customerLink(id)); $('[data-chg]', md).onclick = () => chargeCustomer(id, () => { close(); route(); statement(t, id); }); } : undefined });
}
// كشف حساب بشكل الإكسل؛ «تفصيلي» (الافتراضي) بيعرض كل فاتورة صنف صنف: التاريخ، الصنف، الكمية، السعر، القيمة، وبعدين إجمالي الفاتورة والرصيد
function stmtModal(name, m, side, { linked = '', xlName = 'statement', head = '', onMd } = {}) {
  m.rows = m.rows.filter(r => r.d);
  m.rows.sort((a, b) => (a.d || '').localeCompare(b.d || '') || String(a.at || '').localeCompare(String(b.at || '')));
  const first = m.rows[0]?.d || today(), hasItems = m.rows.some(r => r.items?.length);
  let det = hasItems && localStorage.stmtDet !== '0';
  modal({ wide: true, title: `كشف حساب: ${esc(name)}`,
    body: `${head}<div class="row" style="align-items:flex-end"><div class="form-group"><label>من</label><input type="date" id="s1" value="${first < addDays(today(), -30) ? addDays(today(), -30) : first}"></div><div class="form-group"><label>إلى</label><input type="date" id="s2" value="${today()}"></div>
      <div class="form-group" style="flex:0 0 auto"><div class="chips"><button class="chip" data-rg="m">الشهر ده</button><button class="chip" data-rg="all">من الأول</button>${hasItems ? `<button class="chip" id="sdet">تفصيلي بالأصناف</button>` : ''}</div></div>
      ${linked ? `<div class="form-group" style="flex:2"><div class="alert alert-info" style="margin:0">${linked} · الرصيد واحد للطرفين</div></div>` : ''}</div><div id="st"></div>`,
    foot: `<button class="btn btn-secondary" id="sx">${ico('download')} Excel</button><button class="btn btn-info" id="sp">${ico('print')} طباعة / PDF</button>` },
  (md, close) => {
    let html = '', xl = [];
    const bl = v => `${money(Math.abs(v))} <small class="faint">${Math.abs(v) < 0.005 ? '' : v > 0 ? side[0] : side[1]}</small>`;
    const draw = () => {
      $('#sdet', md)?.classList.toggle('on', det);
      const a = $('#s1', md).value, b = $('#s2', md).value;
      let bal = m.open + m.rows.filter(r => r.d < a).reduce((x, r) => x + r.dr - r.cr, 0);
      const rs = m.rows.filter(r => r.d >= a && r.d <= b); let tdr = 0, tcr = 0;
      const IC = det ? 4 : 0, blank = n => '<td></td>'.repeat(n);
      const H = det ? ['التاريخ', 'البيان', 'رقم المستند', 'الصنف', 'الكمية', 'السعر', 'القيمة', 'مدين', 'دائن', 'الرصيد'] : ['التاريخ', 'البيان', 'رقم المستند', 'مدين', 'دائن', 'الرصيد', 'المحاسب', 'ملاحظات'];
      xl = [H, [a, 'رصيد سابق', ...Array(det ? 5 : 3).fill(''), ...(det ? ['', ''] : []), bal, ...(det ? [] : ['', ''])].slice(0, H.length)];
      xl[1] = H.map((h, k) => k === 0 ? a : k === 1 ? 'رصيد سابق' : h === 'الرصيد' ? bal : '');
      const click = r => r.inv ? `class="click" data-inv="${r.inv}" title="دوس تفتح الفاتورة"` : r.pur ? `class="click" data-pur="${r.pur}" title="دوس تفتح فاتورة الشراء"` : r.pay ? (PAYV.set(r.pay.ref + ':' + r.pay.id, r.pay), `class="click" data-payv="${r.pay.ref}:${r.pay.id}" title="دوس تفتح الإشعار والورق المرفق"`) : '';
      let body = `<tr class="tot"><td class="num">${a}</td><td><b>رصيد سابق</b></td>${blank(1 + IC)}<td></td><td></td><td class="n"><b>${bl(bal)}</b></td>${det ? '' : '<td></td><td></td>'}</tr>`;
      for (const r of rs) {
        bal += r.dr - r.cr; tdr += r.dr; tcr += r.cr;
        const k = String(r.k).replace(/<[^>]+>/g, '');
        if (det && r.items?.length) {
          r.items.forEach((it, j) => { const v = it.v ?? it.qty * it.price;
            body += `<tr class="it" ${click(r)}><td class="num">${j ? '' : r.d}</td><td>${j ? '' : r.k}</td><td class="num">${j ? '' : esc(r.no ?? '')}</td><td>${esc(it.name)}</td><td class="n">${it.qty == null ? '' : fmt(it.qty)}</td><td class="n">${it.price == null ? '' : money(it.price)}</td><td class="n">${money(v)}</td><td></td><td></td><td></td></tr>`;
            xl.push([r.d, k, r.no ?? '', it.name, it.qty ?? '', it.price ?? '', v, '', '', '']); });
          body += `<tr class="sub" ${click(r)}><td></td><td colspan="6"><b>إجمالي ${esc(k)} ${esc(r.no ?? '')}</b></td><td class="n"><b>${r.dr ? money(r.dr) : ''}</b></td><td class="n"><b>${r.cr ? money(r.cr) : ''}</b></td><td class="n"><b>${bl(bal)}</b></td></tr>`;
          xl.push(['', 'إجمالي ' + k + ' ' + (r.no ?? ''), '', '', '', '', '', r.dr || '', r.cr || '', bal]);
        } else {
          body += `<tr ${click(r)}><td class="num">${r.d}</td><td>${r.k}</td><td class="num">${esc(r.no ?? '')}</td>${det ? blank(4) : ''}<td class="n">${r.dr ? money(r.dr) : ''}</td><td class="n">${r.cr ? money(r.cr) : ''}</td><td class="n"><b>${bl(bal)}</b></td>${det ? '' : `<td><small>${esc(r.u || '')}</small></td><td><small>${esc(r.n || '')}</small></td>`}</tr>`;
          xl.push(det ? [r.d, k, r.no ?? '', '', '', '', '', r.dr || '', r.cr || '', bal] : [r.d, k, r.no ?? '', r.dr || '', r.cr || '', bal, r.u || '', r.n || '']);
        }
      }
      body += `<tr class="tot"><td></td><td><b>الإجمالي (${rs.length} حركة)</b></td>${blank(1 + IC)}<td class="n"><b>${money(tdr)}</b></td><td class="n"><b>${money(tcr)}</b></td><td class="n"><b>${bl(bal)}</b></td>${det ? '' : '<td></td><td></td>'}</tr>`;
      xl.push(H.map((h, k) => k === 1 ? 'الإجمالي' : h === 'مدين' ? tdr : h === 'دائن' ? tcr : h === 'الرصيد' ? bal : ''));
      html = table(H.map(h => `<th${['الكمية', 'السعر', 'القيمة', 'مدين', 'دائن', 'الرصيد'].includes(h) ? ' class="n"' : ''}${h === 'التاريخ' ? ' style="width:92px"' : ''}>${h}</th>`).join(''), body, { max: false, cls: 'xl' + (det ? ' det' : '') });
      $('#st', md).innerHTML = html;
    };
    $('#s1', md).onchange = $('#s2', md).onchange = draw; draw();
    md.addEventListener('click', e => { const c = e.target.closest('[data-rg]'); if (c) { $('#s1', md).value = c.dataset.rg === 'all' ? (m.rows[0]?.d || today()) : today().slice(0, 8) + '01'; $('#s2', md).value = today(); return draw(); }
      if (e.target.closest('#sdet')) { det = !det; localStorage.stmtDet = det ? '1' : '0'; return draw(); } });
    $('#st', md).onclick = e => { const r = e.target.closest('[data-inv],[data-pur]'); if (!r) return; r.dataset.inv ? showInvoice(+r.dataset.inv) : showPurchase(+r.dataset.pur); };
    $('#sp', md).onclick = () => printReport('كشف حساب: ' + name, `من ${$('#s1', md).value} إلى ${$('#s2', md).value}`, html, { landscape: true });
    $('#sx', md).onclick = () => exportExcel(`${xlName}-${$('#s2', md).value}`, [{ name: 'كشف حساب', rows: [[name], ...xl] }]);
    onMd?.(md, close);
  });
}

// =====================================================================
// حسابات الأشخاص (موظفين / سواقين / مناديب / شركاء): سلف، رد، مسحوبات، نصيب أرباح، عجز، خصم، صرف، مستحق
// الرصيد = مدين − دائن (موجب = عليه للشركة، سالب = ليه عند الشركة)
// =====================================================================
const PM = {
  advance: ['سلفة', 1, 'out'], repay: ['رد سلفة / سداد منه', -1, 'in'], shortage: ['عجز عليه', 1, ''], deduction: ['خصم من مرتبه', -1, ''],
  pay_out: ['صرف له', 1, 'out'], due: ['مستحق له (مكافأة / مرتب متأخر)', -1, ''], withdrawal: ['مسحوبات (شريك)', 1, 'out'], profit_share: ['نصيب أرباح (شريك)', -1, ''],
};
const pmKinds = pk => Object.keys(PM).filter(k => pk === 'partner' ? ['withdrawal', 'profit_share', 'repay', 'pay_out', 'due'].includes(k) : !['withdrawal', 'profit_share'].includes(k));
async function personMoves(id) {
  const pe = byId(S.people, id);
  const [ms, vs, cu] = await Promise.all([q(sb.from('person_moves').select('*').eq('person_id', id).eq('status', 'posted')),
    sb.from('cash_vouchers').select('*').eq('person_id', id).eq('status', 'posted').then(r => r.data || []),
    sb.from('customers').select('id').eq('person_id', id).then(r => r.data?.[0]?.id)]);
  // اللي اتباع له من اعتماد الفواتير (060) واللي اتدفع على الفواتير دي
  let iv = [], ip = [];
  if (cu) { const [a, b] = await Promise.all([q(sb.from('invoices').select('id,invoice_no,biz_date,approved_at,discount,approver_name').eq('customer_id', cu).eq('status', 'approved')),
      q(sb.from('customer_payments').select('*').eq('customer_id', cu).eq('status', 'posted'))]);
    const ls = a.length ? await q(sb.from('invoice_lines').select('invoice_id,qty,price').in('invoice_id', a.map(i => i.id)).eq('active', true)) : [];
    iv = a.map(i => ({ d: i.biz_date, at: i.approved_at, k: 'فاتورة بيع', no: String(i.invoice_no || '#' + i.id), dr: ls.filter(l => l.invoice_id === i.id).reduce((x, l) => x + l.qty * l.price, 0) - Number(i.discount || 0), cr: 0, u: i.approver_name, inv: i.id }));
    ip = b.map(p => ({ d: p.pay_date, at: p.created_at, k: 'دفع على فاتورة' + (p.account_id ? ` <small class="faint">(${esc(accName(p.account_id))})</small>` : ''), no: 'ق-' + p.id, dr: 0, cr: +p.amount, n: p.notes, u: uname(p.created_by) })); }
  return { open: Number(pe?.opening_balance || 0), rows: [
    ...ms.map(m => { const [lb, sd] = PM[m.kind] || [m.kind, 1]; return { d: m.m_date, at: m.created_at, k: lb + (m.statement ? ' - ' + esc(m.statement) : '') + (m.account_id ? ` <small class="faint">(${esc(accName(m.account_id))})</small>` : ''), no: 'ش-' + m.id, dr: sd > 0 ? +m.amount : 0, cr: sd < 0 ? +m.amount : 0, n: m.notes, u: uname(m.created_by), pm: m.id }; }),
    ...vs.map(v => ({ d: v.v_date, at: v.created_at, k: (v.kind === 'out' ? 'إشعار صرف' : 'إشعار استلام') + (v.statement ? ' - ' + esc(v.statement) : ''), no: (v.kind === 'in' ? 'إ.س-' : 'إ.ص-') + v.id, dr: v.kind === 'out' ? +v.amount : 0, cr: v.kind === 'in' ? +v.amount : 0, n: v.notes, u: uname(v.created_by) })), ...iv, ...ip] };
}
// حركة جديدة على شخص
function personMove(id, kind, after) {
  const pe = byId(S.people, id), ks = pmKinds(pe.kind);
  modal({ title: `حركة على حساب: ${esc(pe.name)}`,
    body: `<div class="row"><div class="form-group"><label class="req">نوع الحركة</label><select id="pmk">${ks.map(k => `<option value="${k}" ${k === kind ? 'selected' : ''}>${PM[k][0]}</option>`).join('')}</select></div>
      <div class="form-group"><label class="req">المبلغ</label><input id="pma" type="number" min="0"></div><div class="form-group"><label>التاريخ</label><input type="date" id="pmd" value="${today()}"></div></div>
      <div class="row"><div class="form-group acc-sel" id="pmaw"><label id="pmal">من حساب</label><select id="pmac">${partyAccOptions()}</select></div><div class="form-group" style="flex:2"><label>البيان</label><input id="pms" placeholder="مثلًا: سلفة على المرتب / عجز يوم 12"></div></div>
      <div class="form-group"><label>ملاحظات</label><input id="pmn"></div>${attachZone()}<div class="alert alert-info" id="pmh" style="margin:0"></div>`,
    foot: `<button class="btn btn-primary" id="pmsv">حفظ</button>` },
  (m, close) => {
    const upd = () => { const k = $('#pmk', m).value, [lb, sd, cash] = PM[k];
      $('#pmaw', m).style.visibility = cash ? '' : 'hidden'; $('#pmal', m).textContent = cash === 'in' ? 'استلمت في' : 'اتدفع من';
      $('#pmh', m).innerHTML = `«${lb}» ${sd > 0 ? '<b>بتزوّد اللي عليه</b>' : '<b>بتقلل اللي عليه</b> (أو بتزوّد اللي ليه)'}${cash === 'out' ? '، والفلوس بتخرج من الحساب اللي اخترته' : cash === 'in' ? '، والفلوس بتدخل الحساب اللي اخترته' : '، ومن غير ما تأثر على الخزنة'}.`; };
    const getAtt = bindAttach(m); $('#pmk', m).onchange = upd; upd(); setTimeout(() => $('#pma', m).focus(), 50);
    $('#pmsv', m).onclick = e => { const a = Number($('#pma', m).value); if (!(a > 0)) return toast('اكتب المبلغ', 'err');
      const pq = partyOf($('#pmac', m).value), k = $('#pmk', m).value, cash = PM[k][2];
      if (pq && cash) return busy(e.currentTarget, async () => {   // سلفة/رد من حساب عميل/مورد/شخص تاني: قيد على الطرفين
        const x = await q(sb.rpc('post_party_transfer', { p: cash === 'out' ? { cr: pq, dr: { t: 'person', id }, dr_kind: k, amount: a, date: $('#pmd', m).value, notes: $('#pms', m).value } : { cr: { t: 'person', id }, cr_kind: k, dr: pq, amount: a, date: $('#pmd', m).value, notes: $('#pms', m).value } }));
        await uploadAttachments('person', cash === 'out' ? x.dr_row : x.cr_row, getAtt()); toast('اتسجلت الحركة'); close(); after?.(); });
      busy(e.currentTarget, async () => { const nid = await q(sb.rpc('add_person_move', { p: { person_id: id, kind: $('#pmk', m).value, amount: a, m_date: $('#pmd', m).value, account_id: +$('#pmac', m).value || null, statement: $('#pms', m).value, notes: $('#pmn', m).value } }));
        await uploadAttachments('person', nid, getAtt()); toast('اتسجلت الحركة'); close(); after?.(); }); };
  });
}
// كشف حساب شخص بنفس شكل الإكسل + أزرار الحركات
async function personStatement(id, after) {
  const pe = byId(S.people, id); if (!pe) return;
  const m = await personMoves(id);
  m.rows.sort((a, b) => (a.d || '').localeCompare(b.d || '') || String(a.at || '').localeCompare(String(b.at || '')));
  const first = m.rows[0]?.d || today();
  const PAC = await attCounts('person', m.rows.filter(r => r.pm).map(r => r.pm));
  const bl = v => `${money(Math.abs(v))} <small class="faint">${Math.abs(v) < 0.005 ? '' : v > 0 ? 'عليه' : 'له'}</small>`;
  modal({ wide: true, title: `حساب: ${esc(pe.name)} <small style="opacity:.8">(${KIND_AR[pe.kind] || ''})</small>`,
    body: `<div class="chips" style="margin-bottom:8px">${pmKinds(pe.kind).map(k => `<button class="chip" data-pmk="${k}">+ ${PM[k][0]}</button>`).join('')}</div>
      <div class="row" style="align-items:flex-end"><div class="form-group"><label>من</label><input type="date" id="s1" value="${first}"></div><div class="form-group"><label>إلى</label><input type="date" id="s2" value="${today()}"></div>
      <div class="form-group" style="flex:0 0 auto"><div class="chips"><button class="chip" data-rg="m">الشهر ده</button><button class="chip" data-rg="all">من الأول</button></div></div></div><div id="st"></div>`,
    foot: `<button class="btn btn-secondary" id="sx">${ico('download')} Excel</button><button class="btn btn-info" id="sp">${ico('print')} طباعة</button>` },
  (md, close) => {
    let html = '', xl = [];
    const draw = () => {
      const a = $('#s1', md).value, b = $('#s2', md).value;
      let bal = m.open + m.rows.filter(r => r.d < a).reduce((x, r) => x + r.dr - r.cr, 0);
      const rs = m.rows.filter(r => r.d >= a && r.d <= b); let tdr = 0, tcr = 0;
      xl = [['التاريخ', 'البيان', 'رقم المستند', 'مدين (عليه)', 'دائن (له)', 'الرصيد', 'المحاسب', 'ملاحظات'], [a, 'رصيد سابق', '', '', '', bal, '', '']];
      html = table('<th style="width:92px">التاريخ</th><th>البيان</th><th>رقم المستند</th><th class="n">مدين (عليه)</th><th class="n">دائن (له)</th><th class="n">الرصيد</th><th>المحاسب</th><th>ملاحظات</th><th class="no-print"></th>',
        `<tr class="tot"><td class="num">${a}</td><td><b>رصيد سابق</b></td><td></td><td></td><td></td><td class="n"><b>${bl(bal)}</b></td><td></td><td></td><td class="no-print"></td></tr>` + rs.map(r => { bal += r.dr - r.cr; tdr += r.dr; tcr += r.cr;
          xl.push([r.d, String(r.k).replace(/<[^>]+>/g, ''), r.no, r.dr || '', r.cr || '', bal, r.u || '', r.n || '']);
          return `<tr ${r.inv ? `class="click" data-inv="${r.inv}" title="دوس تفتح الفاتورة"` : ''}><td class="num">${r.d}</td><td>${r.k}</td><td class="num">${esc(r.no)}</td><td class="n">${r.dr ? money(r.dr) : ''}</td><td class="n">${r.cr ? money(r.cr) : ''}</td><td class="n"><b>${bl(bal)}</b></td><td><small>${esc(r.u || '')}</small></td><td><small>${esc(r.n || '')}</small></td><td class="no-print" style="white-space:nowrap">${r.pm ? attBtn('person', r.pm, PAC.get('person:' + r.pm)) : ''}${r.pm ? `<button class="btn btn-ghost btn-sm" data-pmx="${r.pm}" title="إلغاء الحركة">✕</button>` : ''}</td></tr>`; }).join('')
        + `<tr class="tot"><td></td><td><b>الإجمالي (${rs.length} حركة)</b></td><td></td><td class="n"><b>${money(tdr)}</b></td><td class="n"><b>${money(tcr)}</b></td><td class="n"><b>${bl(bal)}</b></td><td></td><td></td><td class="no-print"></td></tr>`, { max: false, cls: 'xl' });
      xl.push(['', 'الإجمالي', '', tdr, tcr, bal, '', '']);
      $('#st', md).innerHTML = html;
    };
    $('#s1', md).onchange = $('#s2', md).onchange = draw; draw();
    const again = () => { close(); after?.(); personStatement(id, after); };
    md.addEventListener('click', async e => {
      const iv = e.target.closest('[data-inv]'); if (iv) return showInvoice(+iv.dataset.inv);
      const c = e.target.closest('[data-rg]'); if (c) { $('#s1', md).value = c.dataset.rg === 'all' ? (m.rows[0]?.d || today()) : today().slice(0, 8) + '01'; $('#s2', md).value = today(); return draw(); }
      const k = e.target.closest('[data-pmk]'); if (k) return personMove(id, k.dataset.pmk, again);
      const x = e.target.closest('[data-pmx]'); if (x) { const rsn = await ask('إلغاء حركة', 'الحركة هتتلغي (مش هتتمسح) وأثرها على الحساب والخزنة هيرجع. اكتب السبب:', { ok: 'إلغاء الحركة', danger: true, input: 'السبب' });
        if (rsn) { await q(sb.rpc('cancel_person_move', { p_id: +x.dataset.pmx, p_reason: rsn })); toast('اتلغت'); again(); } }
    });
    $('#sp', md).onclick = () => printReport('كشف حساب: ' + pe.name, `من ${$('#s1', md).value} إلى ${$('#s2', md).value}`, html, { landscape: true });
    $('#sx', md).onclick = () => exportExcel(`person-${id}-${$('#s2', md).value}`, [{ name: 'كشف حساب', rows: [[pe.name], ...xl] }]);
  });
}
SCREENS.persons = async (el) => {
  await loadRefs();
  const bal = await q(sb.from('v_person_balance').select('*'));
  const B = id => Number(bal.find(b => b.person_id === id)?.balance || 0), L = id => bal.find(b => b.person_id === id)?.last_move || '';
  const tabs = [['all', 'الكل'], ['employee', 'الموظفين والمحاسبين'], ['driver', 'السواقين والمناديب'], ...(isMgr() ? [['partner', 'الشركاء']] : []), ['other', 'أخرى']];
  let tab = sessionStorage.perTab || 'all', term = '', hideZero = false;
  const inTab = p => tab === 'all' ? (p.kind !== 'partner' || isMgr()) : tab === 'employee' ? ['employee', 'accountant'].includes(p.kind) : tab === 'driver' ? ['driver', 'rep'].includes(p.kind) : p.kind === tab;
  const ppl = () => S.people.filter(p => (p.active || Math.abs(B(p.id)) > 0.004) && inTab(p) && matchAr(p.name, term) && (!hideZero || Math.abs(B(p.id)) > 0.004));
  const sum = xs => xs.reduce((a, p) => a + B(p.id), 0);
  const vis = S.people.filter(p => p.kind !== 'partner' || isMgr()), on = vis.filter(p => B(p.id) > 0.004), off = vis.filter(p => B(p.id) < -0.004);
  el.innerHTML = `<div class="stats"><div class="stat-card s-warn"><span class="lb">فلوس لينا عند الأشخاص (سلف وعجز ومسحوبات)</span><span class="v">${money(sum(on))}</span><span class="d">${on.length} شخص</span></div>
      <div class="stat-card s-info"><span class="lb">فلوس ليهم عندنا</span><span class="v">${money(-sum(off))}</span><span class="d">${off.length} شخص</span></div></div>
    <div class="page-section"><div class="chips" style="margin:0 0 8px;flex-wrap:wrap">${tabs.map(([k, v]) => `<button class="chip" data-tab="${k}">${v}</button>`).join('')}</div><div class="row" style="align-items:center">
      <div class="search-box" style="flex:2">${ico('search')}<input id="pq" placeholder="بحث بالاسم" style="padding-inline-start:40px"></div>
      <label style="flex:0 0 auto;display:flex;gap:6px;align-items:center"><input type="checkbox" id="pz"> إخفاء الصفر</label>
      ${isMgr() ? `<a class="btn btn-secondary btn-sm" href="#master/people" style="flex:0 0 auto">${ico('plus')} إضافة شخص</a>` : ''}</div><div id="pt" style="margin-top:10px"></div>
      <p class="muted" style="font-size:12.5px;margin-bottom:0">دوس على أي اسم تفتح كشف حسابه وتعمل عليه أي حركة (سلفة، رد، عجز، خصم، صرف، مسحوبات، نصيب أرباح). السلف مش مصروف: بتفضل فلوس للشركة عند الشخص لحد ما يردها.</p></div>`;
  const draw = () => { sessionStorage.perTab = tab; $$('[data-tab]', el).forEach(c => c.classList.toggle('on', c.dataset.tab === tab));
    const xs = ppl().sort((a, b) => B(b.id) - B(a.id));
    $('#pt').innerHTML = xs.length ? table('<th>م</th><th>الاسم</th><th>النوع</th><th class="n">الرصيد</th><th>آخر حركة</th><th></th>', xs.map((p, i) => { const v = B(p.id);
      return `<tr class="click" data-pid="${p.id}"><td class="idx">${i + 1}</td><td><b>${esc(p.name)}</b>${p.active ? '' : ' ' + badge('cancelled', 'متوقف')}</td><td>${KIND_AR[p.kind] || ''}</td><td class="n ${v < 0 ? 'text-success' : v > 0 ? 'text-danger' : ''}">${money(Math.abs(v))} <small class="faint">${Math.abs(v) < 0.005 ? '' : v > 0 ? 'عليه' : 'له'}</small></td><td class="num">${L(p.id)}</td>
        <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-q="${p.id}">${ico('plus')} حركة</button></td></tr>`; }).join(''),
      { foot: `<div class="tbl-foot"><span>${xs.length}</span><span>صافي: <b class="num">${money(sum(xs))}</b></span></div>` }) : empty('مفيش أشخاص هنا');
  };
  el.onclick = e => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (t) { tab = t; return draw(); }
    const qb = e.target.closest('[data-q]'); if (qb) return personMove(+qb.dataset.q, null, () => route());
    const tr = e.target.closest('tr[data-pid]'); if (tr) personStatement(+tr.dataset.pid, () => route()); };
  $('#pq').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#pz').onchange = e => { hideZero = e.target.checked; draw(); };
  draw();
};

// سداد سريع لمورد
function supplierPay(id, after) {
  const s = byId(S.suppliers || [], id); if (!s) return;
  modal({ title: `سداد للمورد: ${esc(s.name)}`, body: `<div class="row"><div class="form-group"><label class="req">المبلغ</label><input id="spa" type="number" min="0"></div><div class="form-group"><label>التاريخ</label><input type="date" id="spd" value="${today()}"></div><div class="form-group acc-sel"><label>اتدفع من</label><select id="spm">${partyAccOptions()}</select></div></div><div class="form-group"><label>ملاحظات</label><input id="spn"></div>${attachZone()}`,
    foot: `<button class="btn btn-primary" id="spsv">حفظ</button>` },
  (m, close) => { const getAtt = bindAttach(m); setTimeout(() => $('#spa', m).focus(), 50); $('#spsv', m).onclick = e => { const a = Number($('#spa', m).value); if (!(a > 0)) return toast('اكتب المبلغ', 'err');
    busy(e.currentTarget, async () => { const pq = partyOf($('#spm', m).value);
      if (pq) { const x = await q(sb.rpc('post_party_transfer', { p: { cr: pq, dr: { t: 'supplier', id }, amount: a, date: $('#spd', m).value, notes: $('#spn', m).value } })); await uploadAttachments('supplier', x.dr_row, getAtt()); toast('اتسجل التحويل'); close(); after?.(); return; }
      const [sp] = await q(sb.from('supplier_payments').insert({ supplier_id: id, amount: a, pay_date: $('#spd', m).value, notes: $('#spn', m).value || null, account_id: +$('#spm', m).value || null }).select()); await uploadAttachments('supplier', sp?.id, getAtt()); toast('اتسجل السداد'); close(); after?.(); }); }; });
}

// بحث الحسابات (F10 أو زرار «الحسابات» فوق): أي جزء من الاسم أو التليفون ← حساب الشخص وحركاته
function accountSearch() {
  if (!canMoney() || $('.modal-bg')) return;
  const all = [...S.customers.filter(c => !c.person_id).map(c => ({ t: 'c', id: c.id, name: c.name, phone: c.phone, lb: 'عميل' })), ...(S.suppliers || []).map(x => ({ t: 's', id: x.id, name: x.name, phone: x.phone, lb: 'مورد' })),
    ...S.people.filter(p => p.kind !== 'partner' || isMgr()).map(p => ({ t: 'p', id: p.id, name: p.name, phone: p.phone, lb: KIND_AR[p.kind] || 'شخص', off: !p.active }))];
  modal({ wide: true, title: 'افتح حساب أي حد', body: `<div class="search-box">${ico('search')}<input class="search-lg" id="asq" placeholder="اكتب أي جزء من الاسم أو التليفون: عميل، مورد، موظف، سواق، شريك" autocomplete="off" style="padding-inline-start:40px"></div><div id="asr" style="margin-top:10px"></div>` },
  (m, close) => {
    let hits = [], sel = 0;
    const draw = () => { const v = $('#asq', m).value.trim();
      hits = v ? all.filter(x => matchAr(x.name, v) || (x.phone && String(x.phone).includes(v))).slice(0, 30) : [];
      sel = Math.min(sel, Math.max(0, hits.length - 1));
      $('#asr', m).innerHTML = hits.length ? hits.map((x, i) => `<div class="list-row click ${i === sel ? 'on' : ''}" data-i="${i}"><div class="grow"><b>${esc(x.name)}</b> <small class="faint" dir="ltr">${esc(x.phone || '')}</small></div>${badge(x.t === 'c' ? 'info' : x.t === 's' ? 'low' : 'approved', x.lb)}${x.off ? ' ' + badge('cancelled', 'متوقف') : ''}
        <span style="display:flex;gap:6px">${x.t === 'c' ? `<button class="btn btn-success btn-sm" data-a="pay" data-i="${i}">تحصيل</button>` : x.t === 's' ? `<button class="btn btn-success btn-sm" data-a="pay" data-i="${i}">سداد</button>` : `<button class="btn btn-success btn-sm" data-a="pay" data-i="${i}">حركة</button>`}<button class="btn btn-info btn-sm" data-a="st" data-i="${i}">الحساب</button></span></div>`).join('')
        : v ? empty('مفيش حد بالاسم ده') : '<p class="muted">اكتب عشان تدوّر. ↑↓ للتنقل، Enter يفتح الحساب.</p>'; };
    const open = (x, a) => { close(); if (a === 'pay') return x.t === 'c' ? quickPay(x.id) : x.t === 's' ? supplierPay(x.id) : personMove(x.id, null); x.t === 'p' ? personStatement(x.id) : statement(x.t, x.id); };
    $('#asq', m).oninput = () => { sel = 0; draw(); };
    $('#asq', m).onkeydown = e => { if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); } else if (e.key === 'Enter' && hits[sel]) { e.preventDefault(); open(hits[sel], 'st'); } };
    $('#asr', m).onclick = e => { const b = e.target.closest('[data-i]'); if (b) open(hits[+b.dataset.i], e.target.closest('[data-a]')?.dataset.a || 'st'); };
    setTimeout(() => $('#asq', m).focus(), 50); draw();
  });
}

// مرتجع للمورد من فاتورة شراء
function purchaseReturn(pu, ls, after) {
  const L = ls.map(l => ({ product_id: l.product_id, max: +l.qty, qty: 0, cost: +l.cost }));
  modal({ wide: true, title: `مرتجع للمورد: ${esc(byId(S.suppliers || [], pu.supplier_id)?.name || '')}`,
    body: `<div class="alert alert-info">اكتب الكمية اللي راجعة من كل صنف. الكميات هتخرج من المخزن، والمبلغ هيقل من اللي علينا للمورد.</div><div id="prl"></div>
      <div class="row" style="align-items:flex-end"><div class="form-group"><label>التاريخ</label><input type="date" id="prd" value="${today()}"></div><div class="form-group" style="flex:3"><label class="req">سبب المرتجع</label><input id="prn" placeholder="مثلًا: تالف / قرب ينتهي / غلط في الطلبية"></div></div><div class="summary" id="prs"></div>`,
    foot: `<button class="btn btn-danger" id="prsv">تسجيل المرتجع</button>` },
  (m, close) => {
    const sum = () => $('#prs', m).innerHTML = `<div class="r net"><span>قيمة المرتجع</span><b>${money(L.reduce((a, l) => a + l.qty * l.cost, 0))}</b></div>`;
    $('#prl', m).innerHTML = table('<th>الصنف</th><th class="n">في الفاتورة</th><th>الكمية الراجعة</th><th class="n">سعر الجملة</th>', L.map((l, i) => `<tr><td>${esc(prod(l.product_id)?.name)}</td><td class="n">${fmt(l.max)}</td><td><input type="number" min="0" max="${l.max}" data-i="${i}" value="" style="width:100px"></td><td class="n">${money(l.cost)}</td></tr>`).join(''), { max: false });
    m.addEventListener('input', e => { const i = e.target.dataset.i; if (i != null) { L[i].qty = Math.min(Number(e.target.value) || 0, L[i].max); sum(); } }); sum(); gridNav($('#prl', m), {});
    $('#prsv', m).onclick = e => { const lines = L.filter(l => l.qty > 0), n = $('#prn', m).value.trim();
      if (!lines.length) return toast('اكتب كمية راجعة', 'err'); if (!n) { $('#prn', m).focus(); return toast('اكتب سبب المرتجع', 'err'); }
      busy(e.currentTarget, async () => { await q(sb.rpc('post_purchase_return', { p: { supplier_id: pu.supplier_id, purchase_date: $('#prd', m).value, supplier_invoice_no: 'مرتجع ' + (pu.supplier_invoice_no || '#' + pu.id), notes: n, lines } }));
        toast('اتسجل المرتجع للمورد'); close(); await loadRefs(); after?.(); }); };
  });
}

// ---------- البيانات الأساسية ----------
const MASTER = {
  products: { t: 'الأصناف', cols: [['name', 'الاسم'], ['company', 'الشركة'], ['kind', 'النوع', ['دواء', 'مستلزمات', 'طيور', 'أخرى']], ['unit', 'الوحدة'], ['sale_price', 'سعر البيع', 'n', 'mgr'], ['retail_price', 'سعر القطاعي', 'n'], ['wholesale_price', 'سعر الجملة', 'n', 'mgr'], ['qebli_price', 'سعر قبلي', 'n', 'mgr'], ['min_qty', 'حد الطلب', 'n'], ['on_sheet', 'في ورقة التوزيع', 'bool'], ['pub_show', 'في ليستة البيع', 'bool', 'mgr'], ['pub_main', 'قسم الليستة', null, 'mgr'], ['pub_sub', 'القسم الفرعي', null, 'mgr'], ['pub_desc', 'وصف في الليستة', null, 'mgr']] },
  customers: { t: 'العملاء', cols: [['name', 'الاسم'], ['phone', 'التليفون'], ['address', 'العنوان'], ['line', 'الخط', ['', 'بحري', 'قبلي']], ['rep_id', 'المندوب', 'rep'], ['supplier_id', 'نفس الشخص كمورد', 'supp'], ['price_mode', 'نوع السعر', ['', 'k75', 'cost', 'qebli'], 'mgr'], ['opening_balance', 'رصيد افتتاحي', 'n', 'mgr']] },
  suppliers: { t: 'الموردين', cols: [['name', 'الاسم'], ['phone', 'التليفون'], ['is_expense', 'مورد مصروفات (زيت/جاز/بنزين)', 'bool'], ['opening_balance', 'رصيد افتتاحي', 'n', 'mgr']] },
  people: { t: 'السواقين والمناديب والموظفين والشركاء', mgr: true, cols: [['kind', 'النوع', ['driver', 'rep', 'accountant', 'employee', 'partner', 'other']], ['name', 'الاسم'], ['phone', 'التليفون'], ['opening_balance', 'رصيد افتتاحي (موجب = عليه)', 'n', 'mgr']] },
  vehicles: { t: 'العربيات', mgr: true, cols: [['name', 'الاسم'], ['plate', 'رقم اللوحة']] },
  expense_items: { t: 'بنود المصروفات', mgr: true, cols: [['name', 'البند'], ['needs_vehicle', 'لازم عربية', 'bool']] },
};
// تصنيفات ليستة البيع: توحيد الكتابة (مسافات زيادة، أ/ا، ة/ه، ى/ي، ڤ/ف) عشان ميتكررش نفس القسم
const catNorm = v => (v ?? '').replace(/\s+/g, ' ').trim();
const catKey = v => catNorm(v).replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ڤ/g, 'ف').toLowerCase();
const CAT_K = ['pub_main', 'pub_sub'], CAT_AR = { pub_main: 'قسم الليستة', pub_sub: 'القسم الفرعي' };
const KIND_AR = { driver: 'سواق', rep: 'مندوب', accountant: 'محاسب', employee: 'موظف', partner: 'شريك', other: 'أخرى', k75: 'سعر خاص (شراء + 75%)', cost: 'بسعر الشراء', qebli: 'الصعيد (قائمة قبلي)' };
SCREENS.master = async (el, arg) => {
  const tab = MASTER[arg] ? arg : 'products', M = MASTER[tab];
  const rows = (await q(sb.from(tab).select('*').order('id'))).filter(r => !(tab === 'customers' && r.person_id));
  const canEdit = !M.mgr || isMgr();
  let term = '', showOff = false, fMain = '', fSub = '';
  // #master/products/رقم: صنف واحد بس (جاي من اعتماد أسعار الجملة)
  const one = tab === 'products' && location.hash.startsWith('#master/') ? rows.find(r => r.id === +location.hash.split('/')[2]) : null;
  const oneCard = () => { const w = Number(one.wholesale_price || 0), p = Number(one.sale_price || 0), d = p - w, inL = one.active && one.pub_show && p > 0;
    const why = !one.active ? 'الصنف متوقف' : !one.pub_show ? 'علامة «في ليستة البيع» مش متعلّمة' : 'مالوش سعر بيع';
    const bx = (t, v, c = '') => `<div><small class="muted">${t}</small><b class="num ${c}">${v}</b></div>`;
    return `<div class="page-section one-p"><div class="section-title">${esc(one.name)}<span style="flex:1"></span><a class="btn btn-ghost btn-sm" href="#master/products">كل الأصناف</a><a class="btn btn-ghost btn-sm" href="#pricereq">رجوع لاعتماد الأسعار</a></div>
      <div class="one-g">${isMgr() ? bx('سعر الجملة', w ? money(w) : '⚠ صفر', w ? '' : 'text-danger') : ''}${bx('سعر البيع', p ? money(p) : '⚠ مفيش', p ? '' : 'text-danger')}${isMgr() && p && w ? bx('المكسب', `${money(d)} (${(d / p * 100).toFixed(1)}%)`, d > 0 ? 'text-success' : 'text-danger') : ''}${isMgr() ? bx('سعر قبلي', Number(one.qebli_price) ? money(one.qebli_price) : 'مفيش', Number(one.qebli_price) ? '' : 'muted') : ''}${bx('ليستة البيع', inL ? '✓ موجود' : '✗ مش موجود', inL ? 'text-success' : 'text-danger')}</div>
      ${inL ? (one.pub_main ? `<div class="muted">القسم: ${esc([one.pub_main, one.pub_sub].filter(catNorm).join(' ← '))}</div>` : '') : `<div class="text-danger">مش ظاهر في الليستة: ${why}</div>`}</div>
      ${canMoney() ? '<div class="page-section"><div class="section-title">فواتير الشراء <small>دوس على الفاتورة تفتحها</small></div><div id="onebuy"><div class="loading">جاري التحميل...</div></div></div>' : ''}`; };
  // كل مرات شراء الصنف، الأحدث فوق، والفرق عن المرة اللي قبلها
  const oneBuys = async () => { const box = $('#onebuy', el); if (!box) return;
    try {
      const ls = await q(sb.from('purchase_lines').select('id,purchase_id,qty,cost').eq('product_id', one.id));
      const pus = ls.length ? await q(sb.from('purchases').select('*').in('id', [...new Set(ls.map(l => l.purchase_id))])) : [];
      const L = ls.map(l => ({ ...l, pu: pus.find(p => p.id === l.purchase_id) })).filter(l => l.pu?.status === 'posted').sort((a, b) => b.pu.purchase_date.localeCompare(a.pu.purchase_date) || b.pu.id - a.pu.id || b.id - a.id);
      const buys = L.filter(l => !l.pu.is_return), cs = buys.map(l => +l.cost);
      const diff = l => { if (l.pu.is_return) return badge('cancelled', 'مرتجع'); const o = buys[buys.indexOf(l) + 1]; if (!o) return '<span class="muted">أول مرة</span>'; const d = +l.cost - +o.cost; return !d ? '<span class="muted">نفسه</span>' : `<b class="${d > 0 ? 'text-danger' : 'text-success'}">${d > 0 ? '▲ زاد' : '▼ نقص'} ${money(Math.abs(d))}</b>`; };
      box.innerHTML = L.length ? `${buys.length ? `<div class="muted" style="margin-bottom:8px">اتشرى <b>${buys.length}</b> مرة · الكمية <b class="num">${fmt(buys.reduce((a, l) => a + +l.qty, 0))}</b> · أقل سعر <b class="num">${money(Math.min(...cs))}</b> · أعلى سعر <b class="num">${money(Math.max(...cs))}</b></div>` : ''}
        ${table('<th>التاريخ</th><th>المورد</th><th>رقم الفاتورة</th><th class="n">الكمية</th><th class="n">السعر</th><th>عن المرة اللي قبلها</th><th class="n">الإجمالي</th>', L.map(l => `<tr class="click" data-buy="${l.pu.id}"><td class="num">${l.pu.purchase_date}</td><td>${esc(byId(S.suppliers, l.pu.supplier_id)?.name || '')}</td><td class="num">${esc(l.pu.supplier_invoice_no || '#' + l.pu.id)}</td><td class="n">${fmt(l.qty)}</td><td class="n"><b>${money(l.cost)}</b></td><td style="white-space:nowrap">${diff(l)}</td><td class="n">${money(l.qty * l.cost)}</td></tr>`).join(''))}` : empty('مفيش فواتير شراء للصنف ده', 'البرنامج بيعرض الفواتير المتسجلة عليه بس');
      box.onclick = e => { const t = e.target.closest('[data-buy]'); if (t) showPurchase(+t.dataset.buy, oneBuys); };
    } catch (e) { box.innerHTML = empty('مقدرتش أجيب فواتير الشراء', isNetErr(e) ? 'مفيش نت دلوقتي' : '', 'alert'); } };
  const isP = tab === 'products', extra = { pub_main: new Set(), pub_sub: new Set() };
  // كل التصنيفات الموجودة (مكتوبة مرة واحدة بعد التنظيف)؛ للفرعي: اللي تحت القسم المختار الأول
  const memo = new Map();
  const cats = (k, main) => { const mk = k + '|' + catKey(main); if (memo.has(mk)) return memo.get(mk); const m = new Map();
    const add = (v, own) => { const n = catNorm(v); if (n && !m.has(catKey(n))) m.set(catKey(n), { v: n, own }); };
    if (k === 'pub_sub' && main) rows.forEach(r => catKey(r.pub_main) === catKey(main) && add(r.pub_sub, 1));
    rows.forEach(r => add(r[k], k === 'pub_sub' && main ? 0 : 1)); extra[k].forEach(v => add(v, 1));
    const out = [...m.values()].sort((a, b) => b.own - a.own || a.v.localeCompare(b.v, 'ar')); memo.set(mk, out); return out; };
  const catOpts = (k, v, main) => { const L = cats(k, main), cur = catKey(v), own = L.filter(x => x.own), oth = L.filter(x => !x.own);
    const o = x => `<option value="${esc(x.v)}" ${catKey(x.v) === cur ? 'selected' : ''}>${esc(x.v)}</option>`;
    return `<option value="">—</option>${own.map(o).join('')}${oth.length ? `<optgroup label="أقسام فرعية تحت أقسام تانية">${oth.map(o).join('')}</optgroup>` : ''}<option value="__new">➕ تصنيف جديد…</option>`; };
  const input = (c, v, main) => {
    const [k, , type, perm] = c; const dis = (perm === 'mgr' && !isMgr()) || !canEdit ? 'disabled' : '';
    if (isP && CAT_K.includes(k)) return `<select data-k="${k}" data-cat style="width:160px" ${dis}>${catOpts(k, v, main)}</select>`;
    if (Array.isArray(type)) return `<select data-k="${k}" ${dis}>${type.map(o => `<option value="${o}" ${o === (v ?? '') ? 'selected' : ''}>${KIND_AR[o] || o || '—'}</option>`).join('')}</select>`;
    if (type === 'rep') return `<select data-k="${k}" ${dis}>${peopleOptions('rep', v)}</select>`;
    if (type === 'supp') return `<select data-k="${k}" ${dis}><option value="">—</option>${(S.suppliers || []).map(x => `<option value="${x.id}" ${x.id === v ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
    if (type === 'bool') return `<input type="checkbox" data-k="${k}" ${v ? 'checked' : ''} ${dis}>`;
    const w = { name: 260, company: 150, unit: 70, pub_main: 150, pub_sub: 150, pub_desc: 200, phone: 130, address: 180 }[k];
    return `<input data-k="${k}" ${type === 'n' ? 'type="number" style="width:95px"' : w ? `style="width:${w}px"` : ''} ${k === 'name' ? `title="${esc(v ?? '')}"` : ''} value="${esc(v ?? '')}" ${dis}>`;
  };
  el.innerHTML = `<div class="page-header"><h2>${M.t}</h2><span class="muted">(${rows.filter(r => r.active).length} شغال)</span><span class="sp"></span>
      <div class="search-box" style="width:260px">${ico('search')}<input id="mf" placeholder="بحث" style="padding-inline-start:40px"></div>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="moff"> المتوقف كمان</label>${isMgr() && IO[tab] ? `<a class="btn btn-secondary btn-sm" href="#io/${tab}">${ico('file')} استيراد/تصدير Excel</a>` : ''}</div>
    ${one ? oneCard() : ''}
    ${isP ? `<div class="page-section" ${one ? 'hidden' : ''}><div class="row" style="align-items:flex-end"><div class="form-group"><label>فلتر: قسم الليستة</label><select id="fmain"></select></div>
      <div class="form-group"><label>فلتر: القسم الفرعي</label><select id="fsub"></select></div><span style="flex:1"></span>
      ${isMgr() ? `<button class="btn btn-secondary" id="catmerge" style="flex:0 0 auto;white-space:nowrap">توحيد التصنيفات المتكررة</button><button class="btn btn-secondary" id="qbsync" style="flex:0 0 auto;white-space:nowrap" title="بيقرا أسعار قائمة قبلي من الشيت ويحطها في عمود «سعر قبلي»">تحديث أسعار قبلي</button>` : ''}</div></div>` : ''}
    ${canEdit ? `<div class="page-section" ${one ? 'hidden' : ''}><div class="section-title">${ico('plus')} إضافة جديد</div><div class="row" id="newr" style="align-items:flex-end">${M.cols.map(c => `<div class="form-group"><label>${c[1]}</label>${input(c, c[2] === 'n' ? 0 : null)}</div>`).join('')}
      <div class="form-group" style="flex:0"><button class="btn btn-primary" data-add>إضافة</button></div></div></div>` : ''}
    <div class="page-section"><div id="mt" class="mtbl"></div><p class="muted" style="font-size:12.5px;margin-bottom:0">مفيش مسح: لو حاجة مبقتش شغالة شيل علامة «شغال». سعر الجملة والأرصدة الافتتاحية للمدير بس.</p></div>`;
  const draw = () => {
    const fOk = (k, f, r) => !f || (f === '__none' ? !catNorm(r[k]) : catKey(r[k]) === catKey(f));
    const rs = one && !term ? [one] : rows.filter(r => (showOff || r.active) && Object.values(r).join(' ').includes(term) && (!isP || (fOk('pub_main', fMain, r) && fOk('pub_sub', fSub, r))));
    $('#mt').innerHTML = rs.length ? table(`<th>م</th>${M.cols.map(c => `<th>${c[1]}</th>`).join('')}<th>شغال</th><th></th>`,
      rs.map((r, i) => `<tr data-id="${r.id}" class="${r.active ? '' : 'dim'}"><td class="idx">${isP && !one ? `<a href="#master/products/${r.id}" title="تفاصيل الصنف وفواتير شراه">${i + 1} 🔍</a>` : i + 1}</td>${M.cols.map(c => `<td>${input(c, r[c[0]], r.pub_main)}</td>`).join('')}
      <td><input type="checkbox" data-k="active" ${r.active ? 'checked' : ''} ${canEdit ? '' : 'disabled'}></td><td>${canEdit ? '<button class="btn btn-secondary btn-sm" data-save hidden>حفظ</button>' : ''}</td></tr>`).join(''),
      { foot: `<div class="tbl-foot"><span>${rs.length} سطر</span></div>` }) : empty('مفيش بيانات', canEdit ? 'ضيف من الفورم اللي فوق' : '');
  };
  const val = box => { const o = {}; $$('[data-k]', box).forEach(i => { if (i.disabled) return; let v = i.type === 'checkbox' ? i.checked : i.value; if (i.type === 'number') v = Number(v); if (v === '' && i.tagName === 'SELECT') v = null; if (['rep_id', 'supplier_id'].includes(i.dataset.k)) v = v ? +v : null; o[i.dataset.k] = v; }); return o; };
  const fill = () => { if (!isP) return; const act = rows.filter(r => showOff || r.active);
    const cnt = (k, v, base) => base.filter(r => catKey(r[k]) === catKey(v)).length;
    const mk = (k, base, cur, main) => { const none = base.filter(r => !catNorm(r[k])).length;
      return `<option value="">الكل (${base.length})</option>${cats(k, main).filter(x => cnt(k, x.v, base)).map(x => `<option value="${esc(x.v)}" ${catKey(x.v) === catKey(cur) ? 'selected' : ''}>${esc(x.v)} (${cnt(k, x.v, base)})</option>`).join('')}${none ? `<option value="__none" ${cur === '__none' ? 'selected' : ''}>من غير قسم (${none})</option>` : ''}`; };
    $('#fmain').innerHTML = mk('pub_main', act, fMain);
    const inMain = act.filter(r => !fMain || (fMain === '__none' ? !catNorm(r.pub_main) : catKey(r.pub_main) === catKey(fMain)));
    $('#fsub').innerHTML = mk('pub_sub', inMain, fSub, fMain === '__none' ? '' : fMain); };
  if (isP) {
    $('#fmain').onchange = e => { fMain = e.target.value; fSub = ''; fill(); draw(); };
    $('#fsub').onchange = e => { fSub = e.target.value; draw(); };
    // اختيار «تصنيف جديد»: لو الاسم موجود بكتابة تانية ياخد الموجود
    if (el._catCh) { el.removeEventListener('change', el._catCh); el.removeEventListener('focusin', el._catFo); }
    el._catFo = e => { const s = e.target.closest?.('select[data-cat]'); if (s) s.dataset.prev = s.value; };
    el._catCh = async e => { const s = e.target.closest('select[data-cat]'); if (!s) return; const box = s.closest('tr, #newr'), k = s.dataset.k;
      if (s.value === '__new') { const n = catNorm(await ask(`${CAT_AR[k]} جديد`, 'اكتب اسم التصنيف:', { ok: 'إضافة', input: 'الاسم' }) || '');
        const hit = n && cats(k).find(x => catKey(x.v) === catKey(n));
        if (hit) toast(`«${hit.v}» موجود بالفعل، اخترناه`); else if (n) { extra[k].add(n); memo.clear(); }
        const main = $('[data-k="pub_main"]', box)?.value; s.innerHTML = catOpts(k, hit ? hit.v : (n || s.dataset.prev || ''), k === 'pub_sub' ? main : undefined); s.dataset.prev = s.value; }
      if (k === 'pub_main') { const sub = $('[data-k="pub_sub"]', box); if (sub && !sub.disabled) sub.innerHTML = catOpts('pub_sub', sub.value, s.value); } };
    el.addEventListener('change', el._catCh); el.addEventListener('focusin', el._catFo);
    $('#catmerge') && ($('#catmerge').onclick = () => mergeCats(rows, () => { loadRefs(); SCREENS.master(el, tab); }));
    $('#qbsync') && ($('#qbsync').onclick = () => syncQebli(() => { loadRefs(); SCREENS.master(el, tab); }));
  }
  $('#mf').oninput = e => { term = e.target.value.trim(); draw(); };
  $('#moff').onchange = e => { showOff = e.target.checked; fill(); draw(); };
  el.addEventListener('input', e => { const tr = e.target.closest('tr[data-id]'); if (tr) { const b = $('[data-save]', tr); if (b) b.hidden = false; } });
  el.addEventListener('change', e => { const tr = e.target.closest('tr[data-id]'); if (tr) { const b = $('[data-save]', tr); if (b) b.hidden = false; } });
  el.onclick = async e => {
    if (e.target.closest('[data-add]')) { const o = val($('#newr')); if (!o.name) return toast('اكتب الاسم', 'err'); await busy(e.target.closest('button'), async () => { await q(sb.from(tab).insert(o)); toast('اتضاف'); }); }
    else if (e.target.closest('[data-save]')) { const tr = e.target.closest('tr'), nv = val(tr); if ('name' in nv && !String(nv.name || '').trim()) return toast('الاسم مينفعش يبقى فاضي. لو عاوز توقفه، سيب الاسم زي ما هو ووقّفه', 'err');
      await busy(e.target.closest('button'), async () => { await q(sb.from(tab).update(val(tr)).eq('id', +tr.dataset.id)); toast('اتحفظ'); }); }
    else return;
    await loadRefs(); SCREENS.master(el, tab);
  };
  fill(); draw(); if (one) oneBuys();
};

// توحيد التصنيفات: يقترح الأسماء المتشابهة، ويعرض الأصناف اللي هتتغير قبل التأكيد
function mergeCats(rows, after) {
  const groups = k => { const m = new Map(); rows.forEach(r => { const v = r[k] ?? ''; if (!catNorm(v) && v === '') return; const g = m.get(catKey(v)) || new Map(); g.set(v, (g.get(v) || 0) + 1); m.set(catKey(v), g); });
    return [...m.values()].filter(g => g.size > 1 || [...g.keys()].some(v => v !== catNorm(v))); };
  const show = v => v === '' ? '(فاضي)' : `«${esc(v)}»${v !== catNorm(v) ? ' <small class="text-danger">(فيه مسافة زيادة)</small>' : ''}`;
  const sugg = CAT_K.flatMap(k => groups(k).map(g => { const vs = [...g].sort((a, b) => b[1] - a[1]); const to = catNorm(vs[0][0]);
    return { k, from: vs.map(x => x[0]).filter(v => v !== to), to, txt: vs.map(([v, n]) => `${show(v)} (${n})`).join(' + ') }; }))
    .filter(s => s.from.length && s.to !== '');
  const blanks = CAT_K.map(k => [k, rows.filter(r => r[k] === '')]).filter(x => x[1].length);
  const vals = k => { const m = new Map(); rows.forEach(r => { const v = r[k]; if (v != null && v !== '') m.set(v, (m.get(v) || 0) + 1); }); return [...m].sort((a, b) => a[0].localeCompare(b[0], 'ar')); };
  modal({ wide: true, title: 'توحيد التصنيفات المتكررة',
    body: `<div class="section-title">مقترحات (نفس الاسم بكتابة مختلفة)</div>
      ${sugg.length ? table('<th>الخانة</th><th>المكتوب حاليًا</th><th>هيبقى</th><th></th>', sugg.map((s, i) => `<tr><td>${CAT_AR[s.k]}</td><td>${s.txt}</td><td><b>${esc(s.to)}</b></td><td><button class="btn btn-secondary btn-sm" data-sg="${i}">شوف الأصناف</button></td></tr>`).join(''), { max: false }) : '<p class="muted">مفيش أسماء متكررة بكتابة مختلفة.</p>'}
      ${blanks.filter(([k]) => k === 'pub_main').map(([k, rs]) => `<div class="alert alert-warn">${rs.length} صنف بيظهروا في ليستة البيع في قسم من غير اسم (${rs.map(r => esc(r.name)).join('، ')}). اختارلهم قسم: من فلتر «قسم الليستة» اختار «من غير قسم».</div>`).join('')}
      <div class="section-title" style="margin-top:14px">دمج يدوي</div>
      <div class="row" style="align-items:flex-end"><div class="form-group"><label>الخانة</label><select id="mk">${CAT_K.map(k => `<option value="${k}">${CAT_AR[k]}</option>`).join('')}</select></div>
        <div class="form-group" style="flex:2"><label>غيّر من</label><select id="mfr"></select></div>
        <div class="form-group" style="flex:2"><label>إلى</label><input id="mto" list="mtol" placeholder="اختار أو اكتب اسم"><datalist id="mtol"></datalist></div>
        <div class="form-group" style="flex:0"><button class="btn btn-secondary" id="mpv">شوف الأصناف</button></div></div>
      <div id="mprev"></div>`,
    foot: `<button class="btn btn-primary" id="mgo" disabled>تأكيد التغيير</button>` },
  (m, close) => {
    let plan = null;
    const fillK = () => { const k = $('#mk', m).value, vs = vals(k);
      $('#mfr', m).innerHTML = vs.map(([v, n]) => `<option value="${esc(v)}">${show(v)} (${n})</option>`).join('');
      $('#mtol', m).innerHTML = [...new Set(vs.map(([v]) => catNorm(v)))].map(v => `<option value="${esc(v)}">`).join(''); };
    const preview = (k, from, to) => { to = catNorm(to); const hit = rows.filter(r => from.includes(r[k]));
      if (!to) { plan = null; $('#mgo', m).disabled = true; return toast('اختار الاسم الجديد', 'err'); }
      plan = { k, to, ids: hit.filter(r => r[k] !== to).map(r => r.id) };
      $('#mprev', m).innerHTML = `<div class="alert alert-info">هيتغير ${CAT_AR[k]} لـ <b>${esc(to)}</b> في ${plan.ids.length} صنف:</div>` + table('<th>الصنف</th><th>قسم الليستة</th><th>القسم الفرعي</th>',
        hit.filter(r => plan.ids.includes(r.id)).map(r => `<tr class="${r.active ? '' : 'dim'}"><td>${esc(r.name)}</td><td>${show(r.pub_main ?? '')}</td><td>${show(r.pub_sub ?? '')}</td></tr>`).join(''), { max: false });
      $('#mgo', m).disabled = !plan.ids.length; };
    $('#mk', m).onchange = fillK; fillK();
    $('#mpv', m).onclick = () => preview($('#mk', m).value, [$('#mfr', m).value], $('#mto', m).value);
    m.addEventListener('click', e => { const i = e.target.closest('[data-sg]')?.dataset.sg; if (i != null) { const s = sugg[+i]; preview(s.k, s.from, s.to); } });
    $('#mgo', m).onclick = e => { if (!plan?.ids.length) return;
      busy(e.currentTarget, async () => { await q(sb.from('products').update({ [plan.k]: plan.to }).in('id', plan.ids)); toast(`اتوحّد في ${plan.ids.length} صنف`); close(); after(); }); };
  });
}

// ---------- استيراد وتصدير Excel للبيانات الأساسية (المدير بس) ----------
// نموذج فاضي بأعمدة عربية ← المستخدم يملاه ← يرفعه ← معاينة وأخطاء لكل صف ← حفظ. وتصدير البيانات الحالية بنفس الأعمدة (ينفع يترفع تاني للتحديث).
const XLSX_SRC = 'js/xlsx-0.20.3.mini.min.js?v=1';
const loadXLSX = () => window.XLSX ? Promise.resolve(window.XLSX) : (loadXLSX.p ||= new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = XLSX_SRC; s.onload = () => res(window.XLSX); s.onerror = () => { loadXLSX.p = null; rej(new Error('مقدرتش أحمّل مكتبة الإكسل، اتأكد من النت')); }; document.head.append(s); }));
const YES = ['نعم', 'ايوه', 'أيوه', 'اه', 'آه', 'صح', 'yes', 'y', 'true', '1', 'x', '✓', '✔'], NO = ['لا', 'لأ', 'no', 'n', 'false', '0', ''];
const PKIND = { 'سواق': 'driver', 'سائق': 'driver', 'مندوب': 'rep', 'محاسب': 'accountant', 'موظف': 'employee', 'شريك': 'partner', 'أخرى': 'other', 'اخرى': 'other', 'اخري': 'other' };
// [المفتاح، العنوان في الإكسل، النوع، شرح/قيم]
const IO = {
  customers: { t: 'العملاء', table: 'customers', uniq: 'cust', cols: [
    ['name', 'الاسم', 'req', 'اسم الدكتور / العميل'], ['phone', 'الموبايل', 'phone', 'مثال 01012345678'], ['address', 'العنوان', 'text'],
    ['line', 'الخط', ['بحري', 'قبلي'], 'بحري أو قبلي أو فاضي'], ['rep_id', 'المندوب', 'rep', 'اسم المندوب زي ما هو مكتوب في «السواقين والمناديب»'],
    ['opening_balance', 'رصيد افتتاحي', 'num', 'موجب = عليه لينا، سالب = ليه عندنا. فاضي = صفر'], ['notes', 'ملاحظات', 'text'], ['_bal', 'الرصيد الحالي', 'ro']],
    ex: [['د. أحمد محمود', '01012345678', 'المنصورة - طلخا', 'بحري', '', 1500, ''], ['مزرعة الأمل', '01198765432', 'ميت غمر', 'قبلي', '', 0, 'عميل جديد']] },
  suppliers: { t: 'الموردين', table: 'suppliers', uniq: 'name', cols: [
    ['name', 'الاسم', 'req', 'اسم المورد أو الشركة'], ['phone', 'الموبايل', 'phone'], ['is_expense', 'مورد مصروفات', 'bool', 'نعم لو مورد زيت/جاز/بنزين، غير كده سيبها فاضية'],
    ['opening_balance', 'رصيد افتتاحي', 'num', 'موجب = علينا ليه، سالب = لينا عنده. فاضي = صفر'], ['notes', 'ملاحظات', 'text'], ['_bal', 'الرصيد الحالي', 'ro']],
    ex: [['شركة الإسكندرية للأدوية', '0341234567', '', 25000, ''], ['بنزينة الصفا', '01055555555', 'نعم', 0, 'جاز العربيات']] },
  products: { t: 'الأصناف', table: 'products', uniq: 'name', cols: [
    ['name', 'اسم الصنف', 'req', 'لازم يكون مش متكرر'], ['company', 'الشركة', 'text'], ['kind', 'النوع', ['دواء', 'مستلزمات', 'طيور', 'أخرى'], 'دواء أو مستلزمات أو طيور أو أخرى (فاضي = دواء)'],
    ['unit', 'الوحدة', 'text', 'عبوة، كرتونة، لتر... (فاضي = عبوة)'], ['sale_price', 'سعر البيع', 'num'], ['retail_price', 'سعر القطاعي', 'num'], ['wholesale_price', 'سعر الجملة', 'num'],
    ['min_qty', 'حد الطلب', 'num', 'لما المخزون يوصله يظهر في النواقص'], ['pub_show', 'في ليستة البيع', 'bool', 'نعم أو لا'], ['pub_main', 'قسم الليستة', 'text'], ['pub_sub', 'القسم الفرعي', 'text'],
    ['pub_desc', 'وصف في الليستة', 'text'], ['_open', 'كمية الجرد الافتتاحي', 'num', 'اختياري: الكمية اللي في المخزن دلوقتي (بتتسجل جرد افتتاحي)'],
    ['_stk', 'الرصيد دلوقتي', 'ro'], ['_val', 'قيمة الرصيد بالجملة', 'ro']],
    ex: [['أموكسيسيلين 20% 100 جم', 'فاركو', 'دواء', 'عبوة', 120, 130, 95, 10, 'نعم', 'أدوية بيطرية', 'مضادات حيوية', '', 50], ['سرنجة 5 مل', '', 'مستلزمات', 'كرتونة', 300, '', 250, 2, 'لا', '', '', '', '']] },
  people: { t: 'السواقين والمناديب والموظفين', table: 'people', uniq: 'person', cols: [
    ['kind', 'النوع', Object.keys(KIND_AR).map(k => KIND_AR[k]), 'سواق أو مندوب أو محاسب أو موظف أو شريك أو أخرى'], ['name', 'الاسم', 'req'], ['phone', 'الموبايل', 'phone'],
    ['opening_balance', 'رصيد افتتاحي', 'num', 'موجب = عليه، سالب = ليه. فاضي = صفر']],
    ex: [['سواق', 'محمد علي', '01011111111', 0], ['مندوب', 'محمود حسن', '01022222222', 0]] },
  vehicles: { t: 'العربيات', table: 'vehicles', uniq: 'name', cols: [['name', 'اسم العربية', 'req'], ['plate', 'رقم اللوحة', 'text']], ex: [['دبابة 1', 'ن ط ص 1234']] },
  expense_items: { t: 'بنود المصروفات', table: 'expense_items', uniq: 'name', cols: [['name', 'البند', 'req'], ['needs_vehicle', 'لازم عربية', 'bool', 'نعم لو المصروف لازم يتسجل على عربية']], ex: [['جاز', 'نعم'], ['أدوات مكتبية', 'لا']] },
};
const ioHead = c => c[1] + (c[2] === 'req' ? ' *' : '');
const ioKey = t => normAr(String(t || '').replace(/[*()]/g, ''));
const ioNum = v => { if (v === '' || v == null) return null; if (typeof v === 'number') return v;
  const s = String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫]/g, '.').replace(/[,،\s]/g, ''); const n = Number(s); return isFinite(n) && s !== '' ? n : NaN; };
const ioPhone = v => String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '').replace(/^(1[0125]\d{8})$/, '0$1');
const ioFile = (wb, name) => window.XLSX.writeFile(wb, name, { compression: true });
function ioSheet(aoa, widths) { const ws = window.XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = widths.map(w => ({ wch: w })); return ws; }
function ioBook() { const wb = window.XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; return wb; }
const ioWidths = M => M.cols.map(c => Math.max(12, c[1].length + 6, ['name', 'address', 'pub_desc', 'notes'].includes(c[0]) ? 28 : 0));
async function ioTemplate(k) {
  await loadXLSX(); const M = IO[k], cols = M.cols.filter(c => c[2] !== 'ro'), wb = ioBook();
  window.XLSX.utils.book_append_sheet(wb, ioSheet([cols.map(ioHead)], ioWidths({ cols })), 'البيانات');
  const vals = c => Array.isArray(c[2]) ? c[2].join(' / ') : c[2] === 'bool' ? 'نعم / لا' : c[2] === 'num' ? 'رقم' : c[2] === 'rep' ? 'اسم مندوب موجود' : '';
  window.XLSX.utils.book_append_sheet(wb, ioSheet([['العمود', 'إجباري؟', 'القيم المسموحة', 'شرح'], ...cols.map(c => [c[1], c[2] === 'req' ? 'أيوه' : 'لا', vals(c), c[3] || '']),
    [], ['اكتب البيانات في شيت «البيانات» من الصف التاني. متغيرش أسماء الأعمدة. الأعمدة اللي عليها * لازم تتملى.'],
    ['مفيش مسح: الصف المكرر (موجود قبل كده) بيتخطى أو بيتحدث حسب اختيارك وقت الرفع.']], [22, 10, 34, 60]), 'تعليمات');
  window.XLSX.utils.book_append_sheet(wb, ioSheet([cols.map(c => c[1]), ...M.ex], ioWidths({ cols })), 'مثال');
  ioFile(wb, `نموذج ${M.t}.xlsx`);
}
async function ioExport(k) {
  await loadXLSX(); const M = IO[k];
  const [rows, bal, st] = await Promise.all([q(sb.from(M.table).select('*').order('id')),
    k === 'customers' ? qSoft(sb.from('v_customer_balance').select('customer_id,balance')) : k === 'suppliers' ? qSoft(sb.from('v_supplier_balance').select('supplier_id,balance')) : null,
    k === 'products' ? q(sb.from('v_stock').select('product_id,on_hand')) : null]);
  const sm = new Map(); (st || []).forEach(x => sm.set(x.product_id, (sm.get(x.product_id) || 0) + Number(x.on_hand)));
  const bm = new Map((bal || []).map(b => [b.customer_id ?? b.supplier_id, Number(b.balance)]));
  const cell = (c, r) => { const v = r[c[0]];
    if (c[0] === '_bal') return bm.get(r.id) ?? '';
    if (['_stk', '_val'].includes(c[0]) && !sm.has(r.id)) return ''; if (c[0] === '_stk') return sm.get(r.id); if (c[0] === '_val') return Math.round(sm.get(r.id) * Number(r.wholesale_price || 0) * 100) / 100;
    if (c[2] === 'bool') return v ? 'نعم' : 'لا'; if (c[2] === 'rep') return v ? pname(v) : ''; if (c[0] === 'kind' && k === 'people') return KIND_AR[v] || v;
    if (c[2] === 'num') return v == null ? '' : Number(v); return v ?? ''; };
  // الجرد الافتتاحي مبينزلش في التصدير: رقم قديم، والرصيد الحقيقي في «الرصيد دلوقتي»
  const cols = [...M.cols.filter(c => c[0] !== '_open'), ['active', 'شغال', 'bool']], wb = ioBook();
  window.XLSX.utils.book_append_sheet(wb, ioSheet([cols.map(c => c[1]), ...rows.map(r => cols.map(c => cell(c, r)))], ioWidths({ cols })), 'البيانات');
  ioFile(wb, `${M.t} ${today()}.xlsx`); toast(`اتصدّر ${rows.length} سطر`);
}
// قراءة الملف وتجهيز كل صف: جديد / موجود / خطأ
async function ioParse(k, file) {
  const X = await loadXLSX(), M = IO[k];
  const wb = X.read(await file.arrayBuffer(), { type: 'array' });
  const sn = wb.SheetNames.find(n => ioKey(n) === ioKey('البيانات')) || wb.SheetNames[0];
  const aoa = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true, blankrows: false });
  const hi = aoa.findIndex(r => r.some(v => ioKey(v) === ioKey(M.cols.find(c => c[2] === 'req')[1])));
  if (hi < 0) throw new Error(`مش لاقي عمود «${M.cols.find(c => c[2] === 'req')[1]}» في الملف. نزّل النموذج من السيستم واملاه.`);
  const hdr = aoa[hi].map(ioKey), at = {}; M.cols.forEach(c => { const i = hdr.indexOf(ioKey(c[1])); if (i >= 0) at[c[0]] = i; });
  const [rows, ops] = await Promise.all([q(sb.from(M.table).select('*').order('id')), k === 'products' ? qSoft(sb.from('v_opening_stock').select('*')) : null]);
  const reps = S.people.filter(p => p.kind === 'rep'), seenF = new Map();
  const key = (o) => M.uniq === 'person' ? o.kind + '|' + normAr(o.name) : normAr(o.name);
  const byKey = new Map(rows.map(r => [key(r), r])), byPhone = new Map(rows.filter(r => r.phone).map(r => [ioPhone(r.phone), r]));
  const out = [];
  aoa.slice(hi + 1).forEach((r, i) => {
    const raw = M.cols.filter(c => c[2] !== 'ro').map(c => at[c[0]] != null ? r[at[c[0]]] : '');
    if (raw.every(v => String(v).trim() === '')) return;
    const o = {}, err = [], warn = [];
    M.cols.forEach(c => { if (c[2] === 'ro' || at[c[0]] == null) return; let v = r[at[c[0]]]; const s = String(v ?? '').replace(/\s+/g, ' ').trim(), t = c[2];
      if (t === 'req' || t === 'text') { if (s) o[c[0]] = s; if (t === 'req' && !s) err.push(`«${c[1]}» فاضي`); }
      else if (t === 'phone') { if (s) { const p = ioPhone(s); if (p.replace('+', '').length < 7) err.push(`الموبايل «${s}» مش مظبوط`); else o.phone = p; } }
      else if (t === 'num') { const n = ioNum(v); if (Number.isNaN(n)) err.push(`«${c[1]}» لازم يكون رقم`); else if (n != null) { if (n < 0 && !['opening_balance'].includes(c[0])) err.push(`«${c[1]}» مينفعش يبقى سالب`); else o[c[0]] = n; } }
      else if (t === 'bool') { const b = normAr(s); if (YES.map(normAr).includes(b)) o[c[0]] = true; else if (NO.map(normAr).includes(b)) { if (s) o[c[0]] = false; } else err.push(`«${c[1]}»: اكتب نعم أو لا`); }
      else if (t === 'rep') { if (s) { const p = reps.find(x => normAr(x.name) === normAr(s)); if (p) o.rep_id = p.id; else err.push(`المندوب «${s}» مش موجود في السيستم`); } }
      else if (Array.isArray(t)) { if (!s) return; const hit = t.find(x => normAr(x) === normAr(s));
        if (k === 'people') { const kv = PKIND[Object.keys(PKIND).find(x => normAr(x) === normAr(s))] || (KIND_AR[s.toLowerCase()] ? s.toLowerCase() : null); if (kv) o.kind = kv; else err.push(`النوع «${s}» مش معروف`); }
        else if (hit) o[c[0]] = hit; else err.push(`«${c[1]}»: «${s}» مش من القيم المسموحة (${t.join(' / ')})`); } });
    if (k === 'people' && !o.kind && !err.length) err.push('«النوع» فاضي');
    let ex = null;
    if (o.name && (k !== 'people' || o.kind)) {
      const kk = key(o);
      if (M.uniq === 'cust') { ex = (o.phone && byPhone.get(o.phone)) || null; const sameName = byKey.get(kk);
        if (!ex && sameName) { if (!o.phone || !sameName.phone) ex = sameName; else warn.push(`فيه عميل بنفس الاسم بموبايل تاني (${sameName.phone})`); }
        // جوه الملف: نفس الموبايل = مكرر، ومن غير موبايل: نفس الاسم = مكرر
        const dup = o.phone ? (seenF.get('p:' + o.phone) || seenF.get('n0:' + kk)) : seenF.get('n:' + kk);
        if (dup) err.push(`متكرر في الملف (صف ${dup})`);
        else { const n = i + hi + 2; if (o.phone) seenF.set('p:' + o.phone, n); else seenF.set('n0:' + kk, n); if (!seenF.has('n:' + kk)) seenF.set('n:' + kk, n); } }
      else { ex = byKey.get(kk) || null; if (seenF.has(kk)) err.push(`متكرر في الملف (صف ${seenF.get(kk)})`); else seenF.set(kk, i + hi + 2); }
    }
    if (ex && k === 'products' && o._open != null) { const cur = (ops || []).find(x => x.product_id === ex.id); if (cur && Number(cur.qty) !== o._open) warn.push(`الجرد الافتتاحي هيتغير من ${fmt(cur.qty)} لـ ${fmt(o._open)}`); }
    out.push({ n: i + hi + 2, raw, o, err, warn, ex });
  });
  return out;
}
const ioRowObj = (k, o, isNew) => { const x = { ...o }; delete x._open;
  if (isNew) { if (k === 'products') { x.kind ||= 'دواء'; x.unit ||= 'عبوة'; } } return x; };
async function ioSave(k, list, mode) {
  const M = IO[k], ins = list.filter(r => !r.err.length && !r.ex), upd = mode === 'update' ? list.filter(r => !r.err.length && r.ex) : [];
  let added = [], updated = 0; const fails = [];
  for (let i = 0; i < ins.length; i += 200) { const part = ins.slice(i, i + 200);
    const { data, error } = await sb.from(M.table).insert(part.map(r => ioRowObj(k, r.o, true))).select('id,name');
    if (error) { // لو الدفعة وقعت نجرب صف صف عشان نعرف أنهي صف بالظبط
      for (const r of part) { const x = await sb.from(M.table).insert(ioRowObj(k, r.o, true)).select('id,name');
        if (x.error) fails.push(`صف ${r.n}: ${arMsg(x.error.message)}`); else { r.id = x.data[0].id; added.push(r); } } }
    else { part.forEach((r, j) => { r.id = data[j].id; }); added = added.concat(part); } }
  for (let i = 0; i < upd.length; i += 10) await Promise.all(upd.slice(i, i + 10).map(async r => { r.id = r.ex.id; const o = ioRowObj(k, r.o, false); delete o.name; if (k === 'people') delete o.kind;
    if (!Object.keys(o).length) return; const { error } = await sb.from(M.table).update(o).eq('id', r.ex.id); if (error) fails.push(`صف ${r.n}: ${arMsg(error.message)}`); else updated++; }));
  if (k === 'products') { const items = [...added, ...upd].filter(r => r.id && r.o._open != null).map(r => ({ product_id: r.id, qty: r.o._open }));
    if (items.length) try { await q(sb.rpc('set_opening_stock', { p_items: items })); } catch { fails.push('الأصناف اتحفظت بس الجرد الافتتاحي ما اتسجلش، سجّله من «الجرد الافتتاحي»'); } }
  return { added: added.length, updated, fails };
}
SCREENS.io = async (el, arg) => {
  if (!isMgr()) { el.innerHTML = empty('الصفحة دي للمدير بس'); return; }
  let k = IO[arg] ? arg : 'customers', list = null, mode = 'skip', fname = '';
  el.innerHTML = `<div class="page-header"><h2>استيراد وتصدير Excel</h2></div>
    <div class="page-section"><div class="row" style="align-items:flex-end;flex-wrap:wrap;gap:10px">
      <div class="form-group" style="flex:0 0 240px"><label>نوع البيانات</label><select id="iok">${Object.entries(IO).map(([x, M]) => `<option value="${x}" ${x === k ? 'selected' : ''}>${M.t}</option>`).join('')}</select></div>
      <button class="btn btn-secondary" id="iot" style="flex:0 0 auto">${ico('download')} تحميل نموذج Excel فاضي</button>
      <button class="btn btn-secondary" id="ioe" style="flex:0 0 auto">${ico('file')} تصدير البيانات الحالية</button></div>
      <ol class="muted" style="line-height:1.9;margin:12px 0 0;font-size:13.5px"><li>نزّل النموذج، واملا شيت «البيانات» (فيه شيت «تعليمات» وشيت «مثال»).</li>
        <li>ارفع الملف هنا، وراجع المعاينة: الصفوف اللي فيها أخطاء مش هتتحفظ لحد ما تصلحها.</li><li>دوس «حفظ». ملف التصدير نفسه ينفع تعدل فيه وترفعه تاني عشان تحدّث البيانات.</li></ol></div>
    <div class="page-section"><div class="section-title">${ico('plus')} رفع ملف</div>
      <div class="row" style="align-items:flex-end;flex-wrap:wrap;gap:10px"><div class="form-group" style="flex:1 1 280px"><label>ملف Excel (.xlsx) أو CSV</label><input type="file" id="iof" accept=".xlsx,.xls,.csv"></div>
      <div class="form-group" style="flex:0 0 280px"><label>لو الصف موجود قبل كده</label><select id="iom"><option value="skip">سيبه زي ما هو (تخطي)</option><option value="update">حدّث بياناته من الملف</option></select></div></div>
      <div id="iop"></div></div>`;
  const draw = () => { const P = $('#iop'); if (!list) { P.innerHTML = ''; return; }
    const bad = list.filter(r => r.err.length), nw = list.filter(r => !r.err.length && !r.ex), ex = list.filter(r => !r.err.length && r.ex);
    const st = r => r.err.length ? `<span class="text-danger">❌ ${r.err.map(esc).join('، ')}</span>` : r.ex ? (mode === 'update' ? '🔄 موجود: هيتحدث' : '⏭ موجود: هيتخطى') + ` <small class="muted">(${esc(r.ex.name)})</small>` : '✅ جديد';
    const cols = IO[k].cols.filter(c => c[2] !== 'ro'), go = nw.length + (mode === 'update' ? ex.length : 0);
    P.innerHTML = `<div class="alert ${bad.length ? 'alert-warn' : 'alert-info'}" style="margin-top:12px">ملف «${esc(fname)}»: ${list.length} صف · <b>${nw.length}</b> جديد · <b>${ex.length}</b> موجود قبل كده · <b>${bad.length}</b> فيهم أخطاء${bad.length ? ' (مش هيتحفظوا)' : ''}.</div>
      ${table(`<th>صف</th><th>الحالة</th>${cols.map(c => `<th>${esc(c[1])}</th>`).join('')}`, list.map(r => `<tr class="${r.err.length ? 'dim' : ''}"><td class="idx">${r.n}</td><td style="min-width:200px">${st(r)}${r.warn.length ? `<div style="color:#8A4B06;font-size:12.5px">⚠ ${r.warn.map(esc).join('، ')}</div>` : ''}</td>${r.raw.map(v => `<td>${esc(String(v ?? ''))}</td>`).join('')}</tr>`).join(''))}
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn btn-primary" id="ios" style="flex:0 0 auto" ${go ? '' : 'disabled'}>حفظ ${go} صف</button>
        ${bad.length ? `<button class="btn btn-secondary" id="ioer" style="flex:0 0 auto">${ico('download')} تنزيل الصفوف اللي فيها أخطاء</button>` : ''}</div>`; };
  const pick = async f => { if (!f) return; fname = f.name; $('#iop').innerHTML = '<div class="loading">جاري قراية الملف...</div>';
    try { list = await ioParse(k, f); if (!list.length) { list = null; $('#iop').innerHTML = `<div class="alert alert-warn" style="margin-top:12px">الملف مفيهوش صفوف بيانات تحت العناوين.</div>`; return; } draw(); }
    catch (e) { list = null; $('#iop').innerHTML = `<div class="alert alert-warn" style="margin-top:12px">${esc(e.message || 'الملف ده مش مقروء')}</div>`; } };
  $('#iok').onchange = e => { k = e.target.value; list = null; $('#iof').value = ''; draw(); history.replaceState(null, '', '#io/' + k); };
  $('#iom').onchange = e => { mode = e.target.value; draw(); };
  $('#iof').onchange = e => pick(e.target.files[0]);
  $('#iot').onclick = e => busy(e.currentTarget, () => ioTemplate(k).catch(x => toast(x.message, 'err')));
  $('#ioe').onclick = e => busy(e.currentTarget, () => ioExport(k).catch(x => toast(x.message || 'حصل خطأ', 'err')));
  el.addEventListener('click', e => {
    if (e.target.closest('#ioer')) { const cols = IO[k].cols.filter(c => c[2] !== 'ro'), wb = ioBook(), bad = list.filter(r => r.err.length);
      window.XLSX.utils.book_append_sheet(wb, ioSheet([[...cols.map(ioHead), 'الخطأ'], ...bad.map(r => [...r.raw, r.err.join('، ')])], [...ioWidths({ cols }), 50]), 'البيانات');
      ioFile(wb, `أخطاء ${IO[k].t}.xlsx`); }
    const b = e.target.closest('#ios'); if (!b) return;
    busy(b, async () => { const r = await ioSave(k, list, mode);
      toast(`اتضاف ${r.added}${r.updated ? ` · اتحدث ${r.updated}` : ''}`, r.fails.length ? 'warn' : 'ok');
      if (r.fails.length) modal({ title: 'صفوف ما اتحفظتش', body: `<ul>${r.fails.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` });
      await loadRefs(); list = null; $('#iof').value = ''; draw(); });
  });
};

// ---------- المصروفات (على العربيات) ----------
// جاز/بنزين/سولار: بيتسجل على حساب البنزينة (fuel_logs، 046) لحد التحويل الشهري
const isFuelName = n => /جاز|بنزين|سولار|سولر/.test(n || '');
const fuelSup = () => +localStorage.fuelSup || (S.suppliers || []).find(x => /شرنقاش/.test(x.name))?.id || 0;
// زيت العربيات: نفس النظام على حساب «غيار زيت» (058)
const isOilName = n => /زيت/.test(n || '');
const oilSup = () => +localStorage.oilSup || (S.suppliers || []).find(x => /غيار\s*زيت/.test(x.name))?.id || 0;
const onAccName = n => isFuelName(n) || isOilName(n);
// جدول إدخال المصروفات (فكرته من شيت «مصروفات الشهر»): المبلغ | البند | الإيضاح | بيد أو سيارة من؟ | اتدفع من (لكل سطر)
// - «خصم» على عميل = خصم مسموح به على حساب العميل (مش فلوس خارجة من الخزنة)، زي صفحة التحصيل بالظبط
// - جاز/زيت: على حساب المورد (fuel_logs) أو كاش، زي النموذج المفصّل
// - اللي لسه متحفظش بيفضل على الجهاز (xgrid) لحد ما يتحفظ
const isDiscItem = n => /^خصم/.test((n || '').trim());
const numAr = t => Number(String(t ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '').replace(/(ج\.?م\.?|EGP)/gi, ''));
async function expenseGrid(box, { items, vehicles, onSaved }) {
  const DK = 'xgrid:' + S.me.id, act = items.filter(i => i.active), vs = vehicles.filter(v => v.active);
  const staff = S.people.filter(p => p.active && ['driver', 'employee', 'rep', 'accountant', 'other'].includes(p.kind));
  const item = r => act.find(i => i.id === +r.i), iname = r => item(r)?.name || '', vname = id => vehicles.find(v => v.id === +id)?.name?.trim() || '';
  const accOk = id => (S.accounts || []).some(a => a.active && a.id === +id);
  let lastM = String(defAccount() || '');   // السطر الجديد بياخد آخر حساب اتختار
  const blank = () => ({ u: newUid(), a: '', i: '', n: '', w: '', v: '', c: null, acc: true, l: '', pr: '', m: lastM });
  const used = r => !!(r.a || r.i || (r.n || '').trim() || r.w || r.l);
  let rows = [], date = today(), saved = [], usual = new Map(), tabKey = false, seq = 0;
  try { const d = JSON.parse(localStorage[DK] || 'null'); if (d?.rows?.length) { rows = d.rows.map(r => ({ ...blank(), ...r, m: accOk(r.m) ? String(r.m) : lastM, e: '' })); lastM = rows[rows.length - 1].m; date = d.date || date; } } catch { /* مسودة تالفة */ }
  const pad = () => { while (rows.length < 10 || used(rows[rows.length - 1])) rows.push(blank()); };
  const persist = () => { const u = rows.filter(used); try { if (u.length) localStorage[DK] = JSON.stringify({ date, rows: u }); else localStorage.removeItem(DK); } catch { /* المساحة خلصت */ } };
  pad();
  const isDisc = r => isDiscItem(iname(r)), isFuel = r => isFuelName(iname(r)), onAcc = r => onAccName(iname(r)) && r.acc, byLiter = r => onAcc(r) && isFuel(r);
  const needV = r => !!item(r)?.needs_vehicle || onAcc(r);
  const amt = r => byLiter(r) ? Math.round(numAr(r.l) * numAr(r.pr) * 100) / 100 || 0 : numAr(r.a) || 0;
  const person = r => /^p:/.test(r.w) ? +r.w.slice(2) : null, veh = r => /^v:/.test(r.w) ? +r.w.slice(2) : needV(r) && r.v ? +r.v : null;
  const supOf = r => isFuel(r) ? fuelSup() : oilSup();

  const itemOpts = `<option value=""></option>` + act.map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
  const whoOpts = `<option value=""></option><optgroup label="بيد">${staff.map(p => `<option value="p:${p.id}">${esc(p.name)}</option>`).join('')}</optgroup><optgroup label="سيارة">${vs.map(v => `<option value="v:${v.id}">🚚 ${esc(v.name.trim())}</option>`).join('')}</optgroup>`;
  const vehOpts = `<option value="">اختار العربية</option>` + vs.map(v => `<option value="${v.id}">${esc(v.name.trim())}</option>`).join('');
  const accOpts = accountOptions(0);
  box.innerHTML = `<div class="page-section xg-card"><div class="xg-top"><div class="xg-ttl"><b>تسجيل المصروفات</b><small id="xginfo"></small></div>
      <input type="date" id="xgd" value="${date}" aria-label="تاريخ المصروفات"><div class="xg-sum"><span>إجمالي اليوم</span><b class="num" id="xgt">0</b></div></div>
    <table class="xg"><thead><tr><th class="xg-i">#</th><th class="xg-a">المبلغ</th><th class="xg-b">البند الرئيسي</th><th class="xg-n">إيضاح المصروف</th><th class="xg-w">بيد أو سيارة من؟</th><th class="xg-m">اتدفع من</th><th class="xg-t"></th></tr></thead><tbody id="xgs"></tbody><tbody id="xgb"></tbody></table>
    <div class="xg-foot"><button class="btn btn-primary" id="xgsave">${ico('check')} حفظ المصروفات</button><button class="btn btn-ghost" id="xgadd">${ico('plus')} سطور زيادة</button></div></div>`;
  const body = $('#xgb', box);

  // ---- السطر ----
  const subs = (r, tr) => {   // الخانات الإضافية اللي بتظهر حسب البند
    const f = onAccName(iname(r)), d = isDisc(r), nv = needV(r) && !/^v:/.test(r.w) && (r.w || onAccName(iname(r)) || used(r) && r.i);
    $('.xg-a input', tr).readOnly = byLiter(r); if (byLiter(r)) $('.xg-a input', tr).value = amt(r) || '';
    const x = $('.xg-sub', tr); x.hidden = !(f || d);
    const key = f ? 'f' + (r.acc ? 1 : 0) + (isFuel(r) ? 'l' : '') : d ? 'd' : '';
    if (x.dataset.k !== key) { x.dataset.k = key;
      x.innerHTML = f ? `<select data-f="acc"><option value="1">آجل</option><option value="">كاش</option></select>${byLiter(r) ? `<input data-f="l" type="number" min="0" step="0.01" inputmode="decimal" placeholder="كام" aria-label="عدد اللترات"><span>لتر ×</span><input data-f="pr" type="number" min="0" step="0.01" inputmode="decimal" placeholder="السعر" aria-label="سعر اللتر"><span>ج</span>` : ''}` : d ? '<span></span>' : '';
      if (f) { $('[data-f=acc]', x).value = r.acc ? '1' : ''; if (byLiter(r)) { $('[data-f=l]', x).value = r.l; $('[data-f=pr]', x).value = r.pr; } } }
    if (d) $('span', x).innerHTML = r.c ? `<b class="text-success">✓ هينزل من حساب ${esc(cname(r.c))}</b>` : r.e ? '' : r.n ? '<b class="text-danger">اختار العميل من القايمة</b>' : '<span class="muted">اكتب اسم العميل واختاره</span>';
    const pay = !(d || onAcc(r)); $('.xg-pay', tr).hidden = !pay; const np = $('.xg-nop', tr); np.hidden = pay; np.textContent = d ? 'خصم، من غير فلوس' : 'على ' + (isFuel(r) ? 'حساب البنزينة' : 'حساب غيار الزيت');
    const vx = $('.xg-veh', tr); vx.hidden = !nv; $('select', vx).value = r.v || '';
    $('.xg-err', tr).textContent = r.e || ''; tr.classList.toggle('bad', !!r.e);
  };
  const mk = r => {
    const tr = document.createElement('tr'); tr._r = r;
    tr.innerHTML = `<td class="xg-i"></td><td class="xg-a"><input data-f="a" type="number" min="0" step="0.01" inputmode="decimal" placeholder="المبلغ" aria-label="المبلغ"></td><td class="xg-b"><select data-search data-f="i" aria-label="البند الرئيسي">${itemOpts}</select></td>
      <td class="xg-n"><input data-f="n" autocomplete="off" placeholder="إيضاح المصروف" aria-label="إيضاح المصروف"><div class="xg-sub" hidden></div><div class="xg-err"></div></td>
      <td class="xg-w"><select data-search data-f="w" aria-label="بيد أو سيارة من">${whoOpts}</select><div class="xg-veh" hidden><select data-f="v" aria-label="العربية">${vehOpts}</select></div></td><td class="xg-m"><div class="xg-pay"><select data-search data-f="m" aria-label="اتدفع من">${accOpts}</select></div><div class="xg-nop" hidden></div></td><td class="xg-t"><button class="icon-btn" data-rm title="امسح السطر" tabindex="-1">×</button></td>`;
    $('[data-f=a]', tr).value = r.a; $('[data-f=i]', tr).value = r.i; $('[data-f=n]', tr).value = r.n; $('[data-f=w]', tr).value = r.w; $('[data-f=m]', tr).value = r.m;
    picker($('[data-f=n]', tr), { items: () => isDisc(r) ? S.customers.filter(c => c.active && !c.person_id) : [], text: c => c.name + ' ' + (c.phone || ''), label: c => c.name, sub: c => esc(c.phone || ''),
      onPick: c => { r.c = c.id; r.n = c.name; r.e = ''; $('[data-f=n]', tr).value = c.name; subs(r, tr); after(); step($('[data-f=n]', tr), 1); } });
    [['i', 'البند الرئيسي'], ['w', 'بيد أو سيارة من؟'], ['m', 'اتدفع من']].forEach(([f, t]) => { const x = $(`[data-f=${f}]`, tr); enhanceSelect(x); inOf(x).placeholder = t; });
    subs(r, tr); return tr;
  };
  const draw = () => { body.replaceChildren(...rows.map(mk)); number(); };
  const number = () => { [...body.children].forEach((tr, i) => $('.xg-i', tr).textContent = i + 1); };
  const total = () => { const n = rows.filter(used), t = saved.reduce((s, x) => s + x.a, 0) + n.reduce((s, r) => s + amt(r), 0);
    $('#xgt', box).textContent = fmt(t); $('#xginfo', box).textContent = [saved.length && `${saved.length} محفوظ`, n.length && `${n.length} لسه متحفظش`].filter(Boolean).join(' · ') || 'مفيش مصروفات في اليوم ده لسه'; };
  const after = () => { const n0 = rows.length; pad(); if (rows.length > n0) { body.append(...rows.slice(n0).map(mk)); number(); } persist(); total(); };

  // ---- التنقل: Enter للخانة اللي بعدها، وآخر السطر ينزل ----
  const cells = tr => $$('input,select', tr).filter(x => !x.readOnly && !x.disabled && !x.classList.contains('ss-hidden') && !x.closest('.xg-pay') && x.offsetParent);   // «اتدفع من» متعبية لوحدها، فـ Enter بيعديها
  const step = (x, d) => { const all = [...body.children].flatMap(cells), i = all.indexOf(x), t = all[i + d]; if (i >= 0 && t) { t.focus(); t.select?.(); } };
  const nextRow = x => $('[data-f=a]', x.closest('tr').nextElementSibling || x.closest('tr'))?.focus();
  const inOf = sel => sel._ss ? $('.ss-in', sel.parentElement) : sel;
  body.addEventListener('keydown', e => { tabKey = e.key === 'Tab';
    if (e.key !== 'Enter' || !e.target.matches('.xg-w .ss-in') || e.target.value.trim()) return;   // الخانة دي اختيارية: Enter وهي فاضية ينزل على طول
    const r = e.target.closest('tr')._r; if (r.w) return; e.preventDefault(); e.stopPropagation(); step(e.target, 1); }, true);
  body.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey) return; const t = e.target;
    if (e.key === 'Enter') { e.preventDefault(); return t.closest('.xg-pay') ? nextRow(t) : step(t, 1); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && t.matches('input:not(.ss-in)')) { e.preventDefault(); const trs = [...body.children], n = trs[trs.indexOf(t.closest('tr')) + (e.key === 'ArrowDown' ? 1 : -1)], o = n && $(`[data-f=${t.dataset.f}]`, n); o?.focus(); o?.select?.(); }
  });
  body.addEventListener('input', e => { const f = e.target.dataset.f, tr = e.target.closest('tr'), r = tr?._r; if (!r || !f || e.target.tagName === 'SELECT') return;
    r[f] = e.target.value; r.e = '';
    if (f === 'n' && r.c && !normAr(r.n).startsWith(normAr(cname(r.c)))) r.c = null;   // الاسم اتغير: لازم يختار العميل تاني
    subs(r, tr); after(); });
  body.addEventListener('change', e => { const f = e.target.dataset.f, tr = e.target.closest('tr'), r = tr?._r; if (!r || e.target.tagName !== 'SELECT') return;
    const v = e.target.value; r.e = '';
    if (f === 'acc') r.acc = !!v; else r[f] = v;
    if (f === 'i') { if (!isDisc(r)) r.c = null; else matchCust(r); if (isFuel(r) && !r.pr) r.pr = localStorage.fuelPrice || ''; if (!r.v && person(r)) r.v = usual.get(person(r)) || ''; }
    if (f === 'w' && person(r)) r.v = usual.get(person(r)) || '';
    if (f === 'm') { lastM = v; rows.slice(rows.indexOf(r) + 1).filter(x => !used(x)).forEach(x => { x.m = v; const t2 = [...body.children].find(t => t._r === x); if (t2) $('[data-f=m]', t2).value = v; }); }
    subs(r, tr); after(); if (f === 'm' && !tabKey) nextRow(e.target);
    if (!tabKey && (f === 'i' || f === 'w')) step(inOf(e.target), f === 'w' && r.v && !$('.xg-veh', tr).hidden ? 2 : 1); });   // العربية المعتادة اتحطت: انزل على طول
  body.addEventListener('click', e => { if (!e.target.closest('[data-rm]')) return; const tr = e.target.closest('tr'); rows.splice(rows.indexOf(tr._r), 1); tr.remove(); after(); number(); });

  // ---- لصق من الشيت أو الإكسل بنفس ترتيب الأعمدة ----
  const matchCust = r => { const t = (r.n || '').trim(); if (!t || r.c) return; const c = findCustomer(t) || (() => { const k = normAr(t), A = S.customers.filter(x => x.active && !x.person_id), m = A.filter(x => normAr(x.name) === k); if (m.length) return m.length === 1 ? m[0] : null;
    const st = A.filter(x => normAr(x.name).includes(' ') && k.startsWith(normAr(x.name) + ' ')).sort((x, y) => y.name.length - x.name.length); return st[0] && (!st[1] || normAr(st[1].name) !== normAr(st[0].name)) ? st[0] : null; })(); if (c) r.c = c.id; };
  const findOne = (arr, t) => { const k = normAr(t); const ex = arr.filter(x => normAr(x.name) === k); if (ex.length) return ex[0]; const m = arr.filter(x => normAr(x.name).startsWith(k)); return m.length === 1 ? m[0] : null; };
  body.addEventListener('paste', e => {
    const txt = e.clipboardData?.getData('text/plain') || ''; if (!/\t|\n./.test(txt.trimEnd())) return;
    e.preventDefault(); const tr = e.target.closest('tr'), col = { 'xg-a': 0, 'xg-b': 1, 'xg-n': 2, 'xg-w': 3 }[e.target.closest('td')?.classList[0]] ?? 0;
    let at = rows.indexOf(tr._r), n = 0;
    for (const line of txt.replace(/\r/g, '').split('\n')) { if (!line.trim() || (/المبلغ/.test(line) && /البند/.test(line))) continue;
      const cs = line.split('\t'), r = rows[at] || (rows[at] = blank()); at++; n++;
      cs.slice(0, 4 - col).forEach((c, j) => { const t = c.trim(), k = col + j; if (!t) return;
        if (k === 0) { const a = numAr(t); if (a > 0) r.a = String(a); else r.e = `المبلغ «${t}» مش رقم`; }
        else if (k === 1) { const i = findOne(act, t); if (i) r.i = String(i.id); else r.e = `البند «${t}» مش موجود في البنود`; }
        else if (k === 2) r.n = t;
        else { const p = findOne(staff, t), v = !p && findOne(vs.map(x => ({ ...x, name: x.name.trim() })), t); if (p) r.w = 'p:' + p.id; else if (v) r.w = 'v:' + v.id; else r.n = (r.n ? r.n + ' ' : '') + 'بيد ' + t; } });
      if (isDisc(r)) matchCust(r); if (byLiter(r) && r.a && !r.l) r.acc = false;   // مبلغ من غير لترات = كاش
      if (person(r) && !r.v) r.v = usual.get(person(r)) || ''; }
    pad(); draw(); persist(); total(); toast(`اتلصق ${n} سطر. راجعهم ودوس حفظ`); });

  // ---- المحفوظ في اليوم ده ----
  const loadDay = async () => {
    const my = ++seq, d = date; saved = []; $('#xgs', box).innerHTML = ''; total();
    const [xs, ds, fs] = await Promise.all([qSoft(sb.from('expenses').select('id,item_id,amount,notes,person_id,vehicle_id,account_id,supplier_id').eq('status', 'posted').eq('exp_date', d).order('id')),
      qSoft(sb.from('customer_payments').select('id,customer_id,amount,notes').eq('status', 'posted').eq('kind', 'discount').eq('pay_date', d).order('id')),
      qSoft(sb.from('fuel_logs').select('id,item_id,amount,notes,person_id,vehicle_id,supplier_id').eq('status', 'open').eq('log_date', d).order('id'))]);
    await ensureCustomers(ds.map(x => x.customer_id)); if (my !== seq || !box.isConnected) return;
    const it = id => items.find(i => i.id === id)?.name || '', who = x => [pname(x.person_id), vname(x.vehicle_id) && '🚚 ' + vname(x.vehicle_id)].filter(Boolean).join(' · ');
    const dn = x => { const c = cname(x.customer_id) || '', t = (x.notes || '').trim(); return t && !normAr(t).startsWith(normAr(c)) ? `${c} (${t})` : t || c; };
    saved = [...xs.map(x => ({ k: 'expense', id: x.id, a: +x.amount, b: it(x.item_id), n: x.notes, w: who(x), m: accName(x.account_id) || (x.supplier_id ? 'آجل على ' + (byId(S.suppliers || [], x.supplier_id)?.name || '') : '') })), ...ds.map(x => ({ k: 'customer', id: x.id, a: +x.amount, b: 'خصم', n: dn(x), w: '', m: 'خصم، من غير فلوس' })),
      ...fs.map(x => ({ k: 'fuel', id: x.id, a: +x.amount, b: it(x.item_id), n: x.notes, w: who(x), m: 'آجل على ' + (byId(S.suppliers || [], x.supplier_id)?.name || '') }))];
    $('#xgs', box).innerHTML = saved.map((x, i) => `<tr class="done"><td class="xg-i" title="محفوظ">✓</td><td class="xg-a">${fmt(x.a)}</td><td class="xg-b">${esc(x.b)}</td><td class="xg-n">${esc(x.n || '')}</td><td class="xg-w">${esc(x.w)}</td><td class="xg-m">${esc(x.m)}</td><td class="xg-t"><button class="icon-btn" data-sx="${i}" title="إلغاء">×</button></td></tr>`).join('');
    number(); total();
  };
  $('#xgs', box).onclick = async e => { const b = e.target.closest('[data-sx]'); if (!b) return; const x = saved[+b.dataset.sx];
    const why = await ask('إلغاء السطر', `${esc(x.b)} ${money(x.a)} ج ${x.n ? '· ' + esc(x.n) : ''}<br>اكتب السبب:`, { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!why) return;
    await q(x.k === 'fuel' ? sb.rpc('cancel_fuel_log', { p_id: x.id, p_reason: why }) : sb.rpc('cancel_payment', { p_table: x.k, p_id: x.id, p_reason: why })); toast('اتلغى'); loadDay(); onSaved(); };
  $('#xgd', box).onchange = e => { date = e.target.value || today(); e.target.value = date; persist(); loadDay(); };
  $('#xgadd', box).onclick = () => { const more = Array.from({ length: 10 }, blank); rows.push(...more); body.append(...more.map(mk)); number(); };

  // ---- الحفظ ----
  const check = r => {
    if (!r.i) return r.e?.startsWith('البند') ? r.e : 'اختار البند';
    if (byLiter(r) && !(numAr(r.l) > 0 && numAr(r.pr) > 0)) return 'اكتب عدد اللترات وسعر اللتر، أو خليها «كاش»';
    if (!(amt(r) > 0)) return 'اكتب المبلغ';
    if (isDisc(r) && !r.c) return 'الخصم لازم يتسجل على عميل: اختار الاسم من القايمة';
    if (!isDisc(r) && !onAcc(r) && !accOk(r.m)) return 'اختار اتدفع من أنهي حساب';
    if (needV(r) && !veh(r)) return 'البند ده لازم يتسجل على عربية';
    if (onAcc(r) && !supOf(r)) return `اختار ${isFuel(r) ? 'البنزينة' : 'مورد الزيت'} مرة واحدة من «مصروف مفصّل» تحت، أو خليها «كاش»`;
    return '';
  };
  // دفعة واحدة لكل جدول (كلها أو ولا سطر)؛ لو النت قطع كل سطر بيتحفظ على الجهاز بنفس رقمه المميز فمبيتسجلش مرتين
  const send = async (table, rs, toRow) => {
    if (!rs.length) return []; const data = rs.map(toRow);
    if (navigator.onLine) { const { error } = await sb.from(table).insert(data).then(x => x, error => ({ error }));
      if (!error) return rs; if (!isNetErr(error)) { toast(error.message || 'حصل خطأ', 'err'); return []; } }
    if (table === 'fuel_logs') { toast('الجاز والزيت على الحساب محتاجين نت: فضلوا في الجدول', 'warn'); return []; }
    for (const [i, row] of data.entries()) await queuePut({ uid: row.client_uid, op: { type: 'insert', table, row }, desc: `${iname(rs[i])} ${money(row.amount)} ج: ${row.notes || ''}`, user: S.me.id, at: new Date().toISOString(), err: null });
    rs.forEach(r => { if (r.c) localEffect({ customer: r.c, delta: -amt(r) }); });
    offBadge(); toast('مفيش نت: اتحفظت على الجهاز، وهتترفع لوحدها أول ما النت يرجع', 'warn'); return rs;
  };
  $('#xgsave', box).onclick = e => busy(e.currentTarget, async () => {
    const rs = rows.filter(used); if (!rs.length) return toast('اكتب المصروفات الأول', 'err');
    rs.forEach(r => { r.e = check(r); }); const bad = rs.filter(r => r.e);
    if (bad.length) { [...body.children].forEach(tr => subs(tr._r, tr)); const tr = [...body.children].find(t => t._r === bad[0]); tr.scrollIntoView({ block: 'center' }); return toast(`${bad.length} سطر ناقص. مفيش حاجة اتحفظت لسه`, 'err'); }
    const d = date, note = r => (r.n || '').trim() || null;
    const disc = rs.filter(isDisc), fuel = rs.filter(onAcc), exp = rs.filter(r => !isDisc(r) && !onAcc(r)); box.inert = true;
    let ok = [];
    try {
      ok = ok.concat(await send('expenses', exp, r => ({ exp_date: d, item_id: +r.i, amount: amt(r), vehicle_id: veh(r), person_id: person(r), account_id: +r.m, notes: note(r), client_uid: r.u })));
      ok = ok.concat(await send('customer_payments', disc, r => ({ customer_id: r.c, amount: amt(r), kind: 'discount', collector_id: person(r), pay_date: d, notes: note(r), account_id: null, client_uid: r.u })));
      ok = ok.concat(await send('fuel_logs', fuel, r => ({ log_date: d, supplier_id: supOf(r), vehicle_id: veh(r), item_id: +r.i, person_id: person(r), liters: isFuel(r) ? numAr(r.l) : 1, price: isFuel(r) ? numAr(r.pr) : amt(r), notes: note(r) })));
    } finally { box.inert = false;
      const lp = ok.filter(byLiter).pop(); if (lp) localStorage.fuelPrice = lp.pr;
      rows = rows.filter(r => !ok.includes(r)); pad(); draw(); persist(); total(); }
    if (ok.length) toast(ok.length === rs.length ? `اتسجل ${ok.length} سطر` : `اتسجل ${ok.length} من ${rs.length}. الباقي فاضل في الجدول`, ok.length === rs.length ? 'ok' : 'warn');
    loadDay(); onSaved();
  });

  draw(); total(); loadDay();
  // العربية المعتادة لكل سواق (الأكتر في آخر حركاته): بتتحط لوحدها وتتغير من الخانة
  qSoft(sb.from('expenses').select('person_id,vehicle_id').eq('status', 'posted').not('person_id', 'is', null).not('vehicle_id', 'is', null).order('id', { ascending: false }).limit(300)).then(xs => {
    const n = new Map(); xs.forEach(x => { const m = n.get(x.person_id) || n.set(x.person_id, new Map()).get(x.person_id); m.set(x.vehicle_id, (m.get(x.vehicle_id) || 0) + 1); });
    n.forEach((m, p) => { const v = [...m].sort((a, b) => b[1] - a[1])[0][0]; if (vs.some(x => x.id === v)) usual.set(p, v); }); }).catch(() => {});
}
SCREENS.expenses = async (el) => {
  const [items, vehicles] = await Promise.all([qCached('expense_items', sb.from('expense_items').select('*').order('name')), qCached('vehicles', sb.from('vehicles').select('*').order('name'))]);
  const act = items.filter(i => i.active), staff = S.people.filter(p => p.active && ['driver', 'employee', 'rep', 'accountant', 'other'].includes(p.kind));
  el.innerHTML = `<div id="xgrid"></div><details class="page-section xg-more"><summary>مصروف مفصّل <small>(بصورة إيصال، أو آجل على مورد، أو مدفوع من حساب عميل/مورد/شخص)</small></summary>
    <div class="row" style="align-items:flex-end"><div class="form-group"><label>التاريخ</label><input type="date" id="xd" value="${today()}"></div>
      <div class="form-group"><label class="req">البند</label><select id="xi"><option value="">—</option>${act.map(i => `<option value="${i.id}">${esc(i.name)}${i.needs_vehicle ? ' 🚚' : ''}</option>`).join('')}</select></div>
      <div class="form-group"><label id="xvl">العربية</label><select id="xv"><option value="">—</option>${vehicles.filter(v => v.active).map(v => `<option value="${v.id}">${esc(v.name)}${v.plate ? ' · ' + esc(v.plate) : ''}</option>`).join('')}</select></div>
      <div class="form-group"><label>السواق / الموظف</label><select data-search id="xp"><option value="">—</option>${staff.map(p => `<option value="${p.id}">${esc(p.name)} (${KIND_AR[p.kind]})</option>`).join('')}</select></div>
      <div class="form-group" id="xaw"><label class="req">المبلغ</label><input id="xa" type="number" min="0"></div>
      <div class="form-group" id="xsuw"><label>على حساب مورد (آجل)</label><select data-search id="xsu"><option value="">— لا، اتدفع كاش —</option>${(S.suppliers || []).filter(x => x.is_expense).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
      <div class="form-group" id="xmw"><label>اتدفع من</label><select id="xm">${partyAccOptions()}</select></div>
      <div class="form-group" id="xsnw" hidden><label>رقم فاتورة المورد</label><input id="xsn"></div>
      <div class="form-group" style="flex:2"><label>ملاحظات</label><input id="xn"></div>
      <div class="form-group" style="flex:0"><button class="btn btn-primary" id="xs">حفظ</button></div></div>
    <div id="xfw" hidden><div class="row" style="align-items:flex-end">
      <label style="display:flex;gap:6px;align-items:center;flex:0 0 auto;margin-bottom:10px"><input type="checkbox" id="xfon" checked> <b id="xfonl">على حساب البنزينة لحد آخر الشهر</b></label>
      <div class="form-group xfo"><label class="req" id="xfsl">البنزينة</label><select data-search id="xfs">${(S.suppliers || []).filter(x => x.active !== false).map(x => `<option value="${x.id}" ${x.id === fuelSup() ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="form-group xfo xfl"><label class="req">عدد اللترات</label><input id="xfl" type="number" min="0" step="0.01"></div>
      <div class="form-group xfo xfl"><label class="req">سعر اللتر</label><input id="xfp" type="number" min="0" step="0.01" value="${esc(localStorage.fuelPrice || '')}"></div>
      <div class="form-group xfo xfl"><label>الإجمالي</label><input id="xft" readonly tabindex="-1"></div></div>
      <p class="muted xfo" style="font-size:12.5px;margin:0 0 8px" id="xfh"></p></div>
    <div id="xatt">${attachZone()}</div>
    ${act.length ? '' : `<div class="alert alert-warn">مفيش بنود مصروفات. المدير يضيفها من البيانات الأساسية ← بنود المصروفات.</div>`}</details>
    <div class="page-section"><div class="row" style="align-items:flex-end"><div class="form-group"><label>من</label><input type="date" id="x1" value="${today().slice(0, 8)}01"></div><div class="form-group"><label>إلى</label><input type="date" id="x2" value="${today()}"></div>
      <div class="form-group"><label>البند</label><select id="xfi"><option value="">الكل</option><option value="disc">خصومات للعملاء</option>${items.map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select></div>
      <div class="form-group"><label>العربية</label><select id="xfv"><option value="">الكل</option>${vehicles.map(v => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}</select></div>
      <div class="form-group" style="flex:0"><button class="btn btn-info" id="xpr">${ico('print')} طباعة</button></div></div><div id="xr"></div></div>`;
  const needV = () => items.find(i => i.id === +$('#xi').value)?.needs_vehicle;
  const curName = () => items.find(i => i.id === +$('#xi').value)?.name;
  const isFuelItem = () => onAccName(curName());   // جاز أو زيت
  const kindTxt = () => isOilName(curName()) && !isFuelName(curName()) ? { sup: 'المورد', acc: 'حساب غيار الزيت', def: oilSup, pk: 'oilPrice', sk: 'oilSup', byAmt: true } : { sup: 'البنزينة', acc: 'حساب البنزينة', def: fuelSup, pk: 'fuelPrice', sk: 'fuelSup' };
  let lastKind = '';
  const fuelOn = () => isFuelItem() && $('#xfon').checked;
  const fuelUi = () => { const fi = isFuelItem(), on = fuelOn(); $('#xfw').hidden = !fi;
    if (fi) { const k = kindTxt(); $('#xfonl').textContent = `على ${k.acc} لحد آخر الشهر`; $('#xfsl').textContent = k.sup;
      $('#xfh').textContent = `بيتسجل على ${k.acc} (مستحق له) وعلى العربية، ومش بيتحسب مصروف لحد ما تحوّل الشهر كله مرة واحدة من «على الحساب» تحت.`;
      if (lastKind !== k.sk) { lastKind = k.sk; const d = k.def(); if (d) $('#xfs').value = d; if (!k.byAmt) { $('#xfp').value = localStorage[k.pk] || ''; fuelTot(); } } } el.querySelectorAll('.xfo').forEach(x => x.hidden = !on);
    const byAmt = on && kindTxt().byAmt; el.querySelectorAll('.xfl').forEach(x => x.hidden = !on || byAmt);   // الزيت بالمبلغ بس
    $('#xaw').hidden = on && !byAmt; $('#xsuw').hidden = on; $('#xatt').hidden = on; $('#xmw').hidden = on || !!$('#xsu').value; $('#xsnw').hidden = on || !$('#xsu').value;
    $('#xvl').className = needV() || on ? 'req' : ''; };
  const fuelTot = () => { const t = Number($('#xfl').value) * Number($('#xfp').value); $('#xft').value = t > 0 ? money(t) : ''; };
  $('#xi').onchange = fuelUi; $('#xfon').onchange = fuelUi; $('#xfl').oninput = fuelTot; $('#xfp').oninput = fuelTot;
  const getAtt = bindAttach(el);
  $('#xsu').onchange = () => { const on = !!$('#xsu').value; $('#xmw').hidden = on; $('#xsnw').hidden = !on; };
  const saveFuel = async btn => {
    const k = kindTxt(), sup = +$('#xfs').value, l = k.byAmt ? 1 : Number($('#xfl').value), pr = k.byAmt ? Number($('#xa').value) : Number($('#xfp').value);
    if (!sup) return toast('اختار ' + k.sup, 'err'); if (!$('#xv').value) { $('#xv').focus(); return toast('اختار العربية', 'err'); }
    if (!(l > 0) || !(pr > 0)) return toast(k.byAmt ? 'اكتب المبلغ' : 'اكتب عدد اللترات وسعر اللتر', 'err');
    await busy(btn, async () => {
      await q(sb.from('fuel_logs').insert({ log_date: $('#xd').value, supplier_id: sup, vehicle_id: +$('#xv').value, item_id: +$('#xi').value, person_id: $('#xp').value ? +$('#xp').value : null, liters: l, price: pr, notes: $('#xn').value || null }));
      if (!k.byAmt) localStorage[k.pk] = pr; localStorage[k.sk] = sup;
      toast(`اتسجل ${k.byAmt ? '' : fmt(l) + ' لتر = '}${money(l * pr)} على حساب ${byId(S.suppliers || [], sup)?.name || k.sup}`); $('#xfl').value = ''; $('#xft').value = ''; $('#xa').value = ''; $('#xn').value = ''; load(); });
  };
  let html = '';
  const load = async () => {
    let qq = sb.from('expenses').select('*').gte('exp_date', $('#x1').value).lte('exp_date', $('#x2').value).order('exp_date', { ascending: false }).order('id', { ascending: false });
    const onlyD = $('#xfi').value === 'disc';
    if ($('#xfi').value && !onlyD) qq = qq.eq('item_id', +$('#xfi').value); if ($('#xfv').value) qq = qq.eq('vehicle_id', +$('#xfv').value);
    const rs = onlyD ? [] : await qSoft(qq), ok = rs.filter(r => r.status === 'posted'); const AC = await attCounts('expense', rs.map(r => r.id));
    const grp = key => { const m = new Map(); ok.forEach(r => m.set(key(r), (m.get(key(r)) || 0) + Number(r.amount))); return [...m].sort((a, b) => b[1] - a[1]); };
    const iname = id => items.find(i => i.id === id)?.name || '', vname = id => vehicles.find(v => v.id === id)?.name || '';
    // خصومات العملاء = خصم مسموح به (من التحصيل) + الخصم اللي على فواتير البيع. مصروف هنا وفي التصفية الشهرية (المبيعات هناك قبل الخصم، فمفيش خصم مرتين)
    const [dp, di] = ($('#xfi').value && !onlyD) || $('#xfv').value ? [[], []] : await Promise.all([
      qSoft(sb.from('customer_payments').select('id,pay_date,customer_id,amount,notes').eq('status', 'posted').eq('kind', 'discount').gte('pay_date', $('#x1').value).lte('pay_date', $('#x2').value).order('pay_date', { ascending: false })),
      qSoft(sb.from('invoices').select('id,invoice_no,biz_date,customer_id,discount').eq('status', 'approved').neq('discount', 0).gte('biz_date', $('#x1').value).lte('biz_date', $('#x2').value).order('biz_date', { ascending: false }))]);
    await ensureCustomers([...dp, ...di].map(r => r.customer_id));
    const ds = [...dp.map(r => ({ ...r, t: 'خصم مسموح به' })), ...di.map(i => ({ pay_date: i.biz_date, customer_id: i.customer_id, amount: i.discount, t: 'خصم على فاتورة ' + (i.invoice_no || '#' + i.id), inv: i.id }))].sort((a, b) => b.pay_date.localeCompare(a.pay_date));
    const dTot = ds.reduce((a, r) => a + Number(r.amount), 0);
    const total = ok.reduce((a, r) => a + Number(r.amount), 0), gTot = total + dTot;
    const byItem = grp(r => iname(r.item_id)); if (dTot) byItem.push(['خصومات للعملاء', dTot]); byItem.sort((a, b) => b[1] - a[1]);
    // الخصومات سطور في نفس الجدول بترتيب التاريخ وداخلة في الإجمالي (من غير خزنة ولا زرار إلغاء: الخصم بيتعدل من الفاتورة أو التحصيل)
    const dRow = r => `<tr><td>—</td><td class="num">${r.pay_date}</td><td>${badge('info', 'خصم')} خصومات للعملاء</td><td>—</td><td><b>${esc(cname(r.customer_id) || '#' + r.customer_id)}</b></td><td class="n">${money(r.amount)}</td><td>${esc(r.t)}</td><td><small>${esc(r.notes || '')}</small></td><td>${r.inv ? `<button class="btn btn-ghost btn-sm" data-dinv="${r.inv}">الفاتورة</button>` : ''}</td></tr>`;
    html = `<div class="cols-2"><div><div class="section-title">حسب البند</div>${table('<th>البند</th><th class="n">المبلغ</th><th class="n">%</th>', byItem.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v)}</td><td class="n">${gTot ? Math.round(v / gTot * 100) : 0}%</td></tr>`).join(''), { max: false, foot: dTot ? `<div class="tbl-foot"><span>المصروفات + الخصومات</span><b class="num">${money(gTot)}</b></div>` : '' })}</div>
      <div><div class="section-title">حسب العربية</div>${table('<th>العربية</th><th class="n">المبلغ</th>', grp(r => vname(r.vehicle_id) || 'من غير عربية').map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v)}</td></tr>`).join(''), { max: false })}</div></div>
      <div class="section-title" style="margin-top:12px">التفاصيل</div>` + (rs.length || ds.length ? table('<th>م-</th><th>التاريخ</th><th>البند</th><th>العربية</th><th>السواق / الموظف / العميل</th><th class="n">المبلغ</th><th>الدفع</th><th>ملاحظات</th><th></th>',
      [...ds.map(r => ({ d: r.pay_date, r, disc: 1 })), ...rs.map(r => ({ d: r.exp_date, r }))].sort((a, b) => b.d.localeCompare(a.d)).map(({ r, disc }) => disc ? dRow(r) : `<tr class="${r.status === 'cancelled' ? 'dim' : ''}"><td class="num">${r.id}</td><td class="num">${r.exp_date}</td><td>${esc(iname(r.item_id))}</td><td>${esc(vname(r.vehicle_id) || '—')}</td><td>${esc(pname(r.person_id) || '—')}</td><td class="n">${money(r.amount)}</td><td>${r.party_xfer_id ? esc((r.notes || '').split(' إلى ')[0].replace('تحويل ', '')) : r.supplier_id ? 'آجل على ' + esc(byId(S.suppliers || [], r.supplier_id)?.name || '') : esc(accName(r.account_id) || METHOD[r.method] || '')}</td><td><small>${esc(r.notes || r.cancel_reason || '')}</small></td>
        <td style="white-space:nowrap">${attBtn('expense', r.id, AC.get('expense:' + r.id))}${r.status === 'posted' ? `<button class="btn btn-ghost btn-sm" data-cx="${r.id}">إلغاء</button>` : badge('cancelled', 'ملغي')}</td></tr>`).join(''), { max: false, foot: `<div class="tbl-foot"><span>${ok.length} مصروف${ds.length ? ` (${money(total)}) + ${ds.length} خصم (${money(dTot)})` : ''}</span><span>الإجمالي: <b class="num">${money(gTot)}</b></span></div>` }) : empty('مفيش مصروفات في الفترة دي'));
    html += await fuelSection();
    $('#xr').innerHTML = html;
  };
  const fuelSection = async () => {
    if ($('#xfi').value && !onAccName(iname0($('#xfi').value))) return '';
    let fq = sb.from('fuel_logs').select('*').neq('status', 'cancelled').gte('log_date', $('#x1').value).lte('log_date', $('#x2').value).order('log_date', { ascending: false }).order('id', { ascending: false });
    if ($('#xfv').value) fq = fq.eq('vehicle_id', +$('#xfv').value); if ($('#xfi').value) fq = fq.eq('item_id', +$('#xfi').value);
    const { data: fs, error } = await fq; if (error || !fs) return '';
    const open = fs.filter(f => f.status === 'open'), sm = (a, k) => a.reduce((t, x) => t + Number(x[k]), 0);
    const vname = id => vehicles.find(v => v.id === id)?.name || '—';
    const oSups = [...new Set(open.map(f => f.supplier_id))], sname = id => byId(S.suppliers || [], id)?.name || '';
    return `<div class="section-title" style="margin-top:16px">⛽ جاز وزيت على الحساب <small>(${open.length} مفتوحة · ${money(sm(open, 'amount'))})</small><span class="sp"></span>${oSups.map(s => `<button class="btn btn-warning btn-sm" data-fpost="${s}">تحويل ${esc(sname(s))} لمصروفات</button>`).join(' ')}</div>
      <div class="alert alert-info">المفتوح محسوب على حساب المورد (البنزينة / غيار زيت) بس، ومش داخل في المصروفات ولا الأرباح. آخر الشهر بعد المطابقة دوس «تحويل لمصروفات»: بيتعمل مصروف واحد لكل عربية ولكل بند.</div>`
      + (fs.length ? table('<th>التاريخ</th><th>البند</th><th>العربية</th><th>المورد</th><th class="n">لتر</th><th class="n">سعر اللتر</th><th class="n">المبلغ</th><th>الحالة</th><th>ملاحظات</th><th></th>',
        fs.map(f => `<tr><td class="num">${f.log_date}</td><td>${esc(iname0(f.item_id) || 'جاز')}</td><td>${esc(vname(f.vehicle_id))}</td><td>${esc(byId(S.suppliers || [], f.supplier_id)?.name || '')}</td>${isOilName(iname0(f.item_id)) ? '<td class="n">—</td><td class="n">—</td>' : `<td class="n">${fmt(f.liters)}</td><td class="n">${money(f.price)}</td>`}<td class="n">${money(f.amount)}</td>
          <td>${f.status === 'open' ? badge('pending', 'على الحساب') : badge('approved', 'اتحولت مصروف م-' + f.expense_id)}</td><td><small>${esc(f.notes || '')}${f.person_id ? ' · ' + esc(pname(f.person_id)) : ''}</small></td><td>${f.status === 'open' ? `<button class="btn btn-ghost btn-sm" data-fcx="${f.id}">إلغاء</button>` : ''}</td></tr>`).join(''),
        { max: false, foot: `<div class="tbl-foot"><span>${fs.length} حركة · ${fmt(sm(fs.filter(f => !isOilName(iname0(f.item_id))), 'liters'))} لتر جاز</span><span>الإجمالي: <b class="num">${money(sm(fs, 'amount'))}</b></span></div>` }) : `<div class="muted">مفيش تفويلات في الفترة دي</div>`);
  };
  const iname0 = id => items.find(i => i.id === +id)?.name || '';
  const fuelPost = (sid) => modal({ title: 'تحويل اللي على الحساب لمصروفات', body: `<p class="muted" style="margin-top:0">كل الحركات المفتوحة للمورد ده في الفترة دي هتتحول مصروف آجل عليه، واحد لكل عربية ولكل بند، في التاريخ اللي تختاره. حساب المورد مش هيتغير (مفيش ازدواج).</p>
      <div class="form-group"><label class="req">المورد</label><select id="fps">${(S.suppliers || []).map(x => `<option value="${x.id}" ${x.id === (sid || fuelSup()) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="row"><div class="form-group"><label>من</label><input type="date" id="fp1" value="${$('#x1').value}"></div><div class="form-group"><label>إلى</label><input type="date" id="fp2" value="${$('#x2').value}"></div><div class="form-group"><label>تاريخ المصروف</label><input type="date" id="fpd" value="${$('#x2').value}"></div></div><div id="fpv"></div>`,
    foot: `<button class="btn btn-warning" id="fpgo">تحويل</button>` },
  (m, close) => {
    const prev = async () => { const { data } = await sb.from('fuel_logs').select('vehicle_id,item_id,liters,amount').eq('status', 'open').eq('supplier_id', +$('#fps', m).value).gte('log_date', $('#fp1', m).value).lte('log_date', $('#fp2', m).value);
      const g = new Map(); (data || []).forEach(f => { const key = f.vehicle_id + ':' + f.item_id, o = g.get(key) || { v: f.vehicle_id, i: f.item_id, l: 0, a: 0, n: 0 }; o.l += +f.liters; o.a += +f.amount; o.n++; g.set(key, o); });
      const tot = [...g.values()].reduce((t, o) => t + o.a, 0);
      $('#fpv', m).innerHTML = g.size ? table('<th>العربية</th><th>البند</th><th class="n">حركات</th><th class="n">لتر</th><th class="n">المبلغ</th>', [...g.values()].map(o => `<tr><td>${esc(vehicles.find(x => x.id === o.v)?.name || '')}</td><td>${esc(iname0(o.i) || 'جاز')}</td><td class="n">${o.n}</td><td class="n">${isOilName(iname0(o.i)) ? '—' : fmt(o.l)}</td><td class="n">${money(o.a)}</td></tr>`).join('') + `<tr class="tot"><td colspan="4"><b>الإجمالي (طابقه مع حساب المورد)</b></td><td class="n"><b>${money(tot)}</b></td></tr>`, { max: false }) : empty('مفيش تفويلات مفتوحة في الفترة دي'); };
    ['#fps', '#fp1', '#fp2'].forEach(k => $(k, m).onchange = prev); prev();
    $('#fpgo', m).onclick = async e => { const bt = e.currentTarget; await busy(bt, async () => { const n = await q(sb.rpc('post_fuel_month', { p_supplier: +$('#fps', m).value, p_from: $('#fp1', m).value, p_to: $('#fp2', m).value, p_date: $('#fpd', m).value })); toast(`اتعمل ${n} مصروف (واحد لكل عربية/بند)`); close(); load(); }); };
  });
  ['#x1', '#x2', '#xfi', '#xfv'].forEach(k => $(k).onchange = load);
  $('#xpr').onclick = () => printReport('المصروفات', `من ${$('#x1').value} إلى ${$('#x2').value}`, html);
  $('#xs').onclick = async e => { const bt = e.currentTarget;
    if (fuelOn()) return saveFuel(e.currentTarget);
    const a = Number($('#xa').value);
    if (!$('#xi').value || !(a > 0)) return toast('اختار البند واكتب المبلغ', 'err');
    if (needV() && !$('#xv').value) { $('#xv').focus(); return toast('المصروف ده لازم يتسجل على عربية', 'err'); }
    await busy(bt, async () => {
      const pq = !$('#xsu').value && partyOf($('#xm').value);
      if (pq) { const x = await q(sb.rpc('post_party_transfer', { p: { cr: pq, dr: { t: 'expense' }, amount: a, date: $('#xd').value, notes: $('#xn').value, expense: { item_id: +$('#xi').value, vehicle_id: $('#xv').value || null, person_id: $('#xp').value || null } } }));
        await uploadAttachments('expense', x.dr_row, getAtt()); toast('اتسجل المصروف'); $('#xa').value = ''; $('#xn').value = ''; return load(); }
      const r = await submitOrQueue({ type: 'insert', table: 'expenses', row: { exp_date: $('#xd').value, item_id: +$('#xi').value, amount: a, vehicle_id: $('#xv').value ? +$('#xv').value : null, person_id: $('#xp').value ? +$('#xp').value : null, account_id: $('#xsu').value ? null : +$('#xm').value || null, ...($('#xsu').value ? { supplier_id: +$('#xsu').value, supplier_invoice_no: $('#xsn').value || null } : {}), notes: $('#xn').value || null } }, `مصروف ${money(a)} ج: ${$('#xi').selectedOptions[0]?.textContent || ''}`);
      if (r.queued) { getAtt(); $('#xa').value = ''; $('#xn').value = ''; return toast('الصورة مبتترفعش من غير نت: ضيفها بعدين من 📎', 'warn'); }
      await uploadAttachments('expense', r.data?.[0]?.id, getAtt()); toast('اتسجل المصروف'); $('#xa').value = ''; $('#xn').value = ''; load();
    });
  };
  $('#xr').onclick = async e => {
    const di = e.target.closest('[data-dinv]'); if (di) return showInvoice(+di.dataset.dinv);
    const fp = e.target.closest('[data-fpost]'); if (fp) return fuelPost(+fp.dataset.fpost);
    const fid = e.target.closest('[data-fcx]')?.dataset.fcx;
    if (fid) { const r = await ask('إلغاء التفويلة', 'اكتب السبب:', { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!r) return; await q(sb.rpc('cancel_fuel_log', { p_id: +fid, p_reason: r })); toast('اتلغت'); return load(); }
    const id = e.target.closest('[data-cx]')?.dataset.cx; if (!id) return;
    const r = await ask('إلغاء المصروف', 'اكتب السبب:', { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!r) return;
    await q(sb.rpc('cancel_payment', { p_table: 'expense', p_id: +id, p_reason: r })); toast('اتلغى'); load();
  };
  load();
  expenseGrid($('#xgrid'), { items, vehicles, onSaved: load });
};

// ---------- الحسابات: الخزن والمحافظ والبنوك ----------
SCREENS.treasury = async (el) => {
  const bal = await q(sb.from('v_account_balance').select('*').order('account_id'));
  await loadRefs();
  const mgr = isMgr(), showOff = sessionStorage.accOff === '1';
  const B = new Map(bal.map(b => [b.account_id, b]));
  const all = (S.accounts || []).filter(a => showOff || (a.active && a.kind !== 'custody'));
  const sum = k => all.filter(a => a.kind === k && a.active).reduce((x, a) => x + Number(B.get(a.id)?.balance || 0), 0);
  el.innerHTML = `<div class="stats">${Object.entries(ACC_KIND).map(([k, v], i) => `<div class="stat-card ${['s-ok', 's-info', ''][i]}"><span class="lb">${({ cash: 'في الخزن', wallet: 'في المحافظ', bank: 'في البنوك' })[k]}</span><span class="v">${money(sum(k))}</span></div>`).join('')}</div>
    <div class="page-section"><div class="row" style="align-items:center"><span class="section-title" style="margin:0">الحسابات</span><span style="flex:1"></span>
      <label style="display:flex;gap:6px;align-items:center;flex:0 0 auto"><input type="checkbox" id="aoff" ${showOff ? 'checked' : ''}> الموقوف كمان</label>
      ${mgr ? `<button class="btn btn-primary" id="anew" style="flex:0 0 auto">${ico('plus')} حساب جديد</button>` : ''}
      <button class="btn btn-secondary" id="atr" style="flex:0 0 auto">${ico('undo')} تحويل بين حسابين</button>
      <button class="btn btn-success" id="tin" style="flex:0 0 auto">إشعار استلام نقدية</button><button class="btn btn-danger" id="tout" style="flex:0 0 auto">إشعار صرف نقدية</button></div>
    ${[...Object.entries(ACC_KIND), ['custody', 'عهد قديمة (اتلغت، للسجل بس)']].map(([k, v]) => { const xs = all.filter(a => a.kind === k); if (!xs.length) return '';
      return `<div class="section-title" style="margin-top:14px">${v}</div>` + table(`<th>الحساب</th>${k === 'custody' ? '<th>السواق</th>' : '<th>الرقم</th>'}<th class="n">الرصيد</th><th>آخر حركة</th><th></th>`,
        xs.map(a => { const b = Number(B.get(a.id)?.balance || 0); return `<tr class="click ${a.active ? '' : 'dim'}" data-acc="${a.id}"><td><b>${esc(a.name)}</b></td><td>${esc(k === 'custody' ? pname(a.holder_id) : a.number || '—')}</td>
          <td class="n ${b < 0 ? 'text-danger' : ''}"><b>${money(b)}</b></td><td class="num">${B.get(a.id)?.last_move || '—'}</td>
          <td style="white-space:nowrap"><span class="btn btn-ghost btn-sm">كشف حساب</span>${mgr && k !== 'custody' ? ` <button class="btn btn-ghost btn-sm" data-edit="${a.id}">تعديل</button>` : ''}</td></tr>`; }).join(''), { max: false }); }).join('')}
    ${all.length ? '' : empty('مفيش حسابات', 'المدير يضيف الخزن والمحافظ من «حساب جديد»')}</div>`;
  const reload = () => SCREENS.treasury(el);
  $('#aoff').onchange = e => { sessionStorage.accOff = e.target.checked ? '1' : ''; reload(); };
  // إضافة / تعديل حساب (المدير)
  const editAcc = a => modal({ title: a ? 'تعديل حساب' : 'حساب جديد', body: `<div class="form-group"><label class="req">اسم الحساب</label><input id="an" value="${esc(a?.name || '')}" placeholder="مثلًا: محفظة فودافون كاش عبدالفتاح"></div>
      <div class="row"><div class="form-group"><label>النوع</label><select id="ak">${Object.entries(ACC_KIND).map(([k, v]) => `<option value="${k}" ${a?.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="form-group"><label>مع مين</label><select id="ah"><option value="">—</option>${S.people.filter(p => p.active).map(p => `<option value="${p.id}" ${p.id === a?.holder_id ? 'selected' : ''}>${esc(p.name)} (${KIND_AR[p.kind]})</option>`).join('')}</select></div></div>
      <div class="row"><div class="form-group"><label>رقم المحفظة / الحساب</label><input id="anum" value="${esc(a?.number || '')}" dir="ltr"></div><div class="form-group"><label>رصيد أول المدة</label><input id="aop" type="number" value="${a?.opening_balance ?? 0}"></div></div>
      <div class="form-group"><label>ملاحظات</label><input id="anote" value="${esc(a?.notes || '')}"></div>
      ${a ? `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="aact" ${a.active ? 'checked' : ''}> شغال</label>` : ''}`,
    foot: `<button class="btn btn-primary" id="asv">حفظ</button>` },
  (m, close) => { $('#asv', m).onclick = async e => { const bt = e.currentTarget;
    const o = { name: $('#an', m).value.trim(), kind: $('#ak', m).value, holder_id: +$('#ah', m).value || null, number: $('#anum', m).value || null, opening_balance: Number($('#aop', m).value) || 0, notes: $('#anote', m).value || null };
    if (!o.name) return toast('اكتب اسم الحساب', 'err'); if (a) o.active = $('#aact', m).checked;
    await busy(bt, async () => { await q(a ? sb.from('accounts').update(o).eq('id', a.id) : sb.from('accounts').insert(o)); toast('اتحفظ'); close(); reload(); }); }; });
  // تحويل بين حسابين
  const transfer = (from, amt) => modal({ title: 'تحويل بين حسابين', body: `<div class="row"><div class="form-group"><label class="req">من</label><select id="tf">${partyAccOptions(from)}</select></div><div class="form-group"><label class="req">إلى</label><select id="tt">${partyAccOptions(from ? defAccount() : null)}</select></div></div>
      <div class="row"><div class="form-group"><label class="req">المبلغ</label><input id="ta" type="number" min="0" value="${amt || ''}"></div><div class="form-group"><label>التاريخ</label><input type="date" id="td" value="${today()}"></div></div><div class="form-group"><label>ملاحظات</label><input id="tn"></div>${attachZone()}`,
    foot: `<button class="btn btn-success" id="tsv">حفظ</button>` },
  (m, close) => { const getAtt = bindAttach(m); $('#tsv', m).onclick = async e => {
    const fv = $('#tf', m).value, tv = $('#tt', m).value, a = Number($('#ta', m).value);
    if (!fv || !tv || fv === tv) return toast('اختار حسابين مختلفين', 'err'); if (!(a > 0)) return toast('اكتب المبلغ', 'err');
    const pf = partyOf(fv), pt = partyOf(tv);
    if (pf || pt) return busy(e.currentTarget, async () => {   // طرف (عميل/مورد/شخص) في ناحية: قيد على الطرفين (042)
      const x = await q(sb.rpc('post_party_transfer', { p: { cr: pf || { t: 'account', id: +fv }, dr: pt || { t: 'account', id: +tv }, amount: a, date: $('#td', m).value, notes: $('#tn', m).value } }));
      await uploadAttachments(pf ? (pf.t === 'person' ? 'person' : pf.t) : (pt.t === 'person' ? 'person' : pt.t), x.cr_row || x.dr_row, getAtt()); toast('اتسجل التحويل'); close(); reload(); });
    const f = +fv, t = +tv;
    await busy(e.currentTarget, async () => { const [tr] = await q(sb.from('account_transfers').insert({ from_id: f, to_id: t, amount: a, t_date: $('#td', m).value, notes: $('#tn', m).value || null }).select()); toast('اتسجل التحويل'); await uploadAttachments('transfer', tr?.id, getAtt()); close(); reload(); }); }; });
  const accById = id => (S.accounts || []).find(a => a.id === id);
  const voucher = kind => modal({ title: kind === 'in' ? 'إشعار استلام نقدية' : 'إشعار صرف نقدية',
    body: `<div class="form-group"><label class="req">${kind === 'in' ? 'استلمنا من' : 'صرفنا إلى'}</label><input id="vp"></div>
      <div class="form-group"><label>يتسجل على حساب (موظف / سواق / شريك)</label><select data-search id="vpp"><option value="">— محدش (بيان بس) —</option>${S.people.filter(x => x.active && (x.kind !== 'partner' || isMgr())).map(x => `<option value="${x.id}">${esc(x.name)} (${KIND_AR[x.kind] || ''})</option>`).join('')}</select></div><div class="form-group"><label>البيان (وذلك عن)</label><input id="vs" placeholder="${kind === 'in' ? 'رأس مال / إيداع' : 'سحب / مسحوبات'}"></div>
      <div class="row"><div class="form-group"><label class="req">المبلغ</label><input type="number" min="0" id="va"></div><div class="form-group"><label>${kind === 'in' ? 'استلمت في' : 'اتدفع من'}</label><select id="vac">${accountOptions()}</select></div><div class="form-group"><label>التاريخ</label><input type="date" id="vd" value="${today()}"></div></div><div class="form-group"><label>ملاحظات</label><input id="vn"></div>${attachZone()}`,
    foot: `<button class="btn ${kind === 'in' ? 'btn-success' : 'btn-danger'}" id="vsv">${ico('print')} حفظ وطباعة</button>` },
  (m, close) => { const getAtt = bindAttach(m); $('#vpp', m).onchange = e => { if (e.target.value && !$('#vp', m).value) $('#vp', m).value = byId(S.people, +e.target.value)?.name || ''; };
    $('#vsv', m).onclick = async e => { const bt = e.currentTarget;
    const a = Number($('#va', m).value), party = $('#vp', m).value.trim(); if (!party || !(a > 0)) return toast('اكتب الاسم والمبلغ', 'err');
    await busy(bt, async () => {
      const [r] = await q(sb.from('cash_vouchers').insert({ kind, party, statement: $('#vs', m).value || null, amount: a, v_date: $('#vd', m).value, notes: $('#vn', m).value || null, account_id: +$('#vac', m).value || null, ...(+$('#vpp', m).value ? { person_id: +$('#vpp', m).value } : {}) }).select());
      await uploadAttachments('voucher', r.id, getAtt()); close(); toast('اتسجل'); reload();
      printVoucher({ kind, no: (kind === 'in' ? 'إ.س-' : 'إ.ص-') + r.id, date: r.v_date, party, amount: a, statement: (r.statement || (kind === 'in' ? 'استلام نقدية' : 'صرف نقدية')) + ' · ' + accName(r.account_id), notes: r.notes });
    }); }; });
  $('#tin').onclick = () => voucher('in'); $('#tout').onclick = () => voucher('out'); $('#atr').onclick = () => transfer();
  if (mgr) $('#anew').onclick = () => editAcc();
  el.onclick = e => {
    const ed = e.target.closest('[data-edit]'); if (ed) { e.stopPropagation(); return editAcc(accById(+ed.dataset.edit)); }
    const tr = e.target.closest('tr[data-acc]'); if (tr) accStatement(+tr.dataset.acc, reload);
  };
};
// كشف حساب لحساب (خزنة/محفظة/عهدة) بمدة
async function accStatement(id, after) {
  const a = (S.accounts || []).find(x => x.id === id);
  const rows = await q(sb.from('v_account_moves').select('*').eq('account_id', id).order('v_date').order('created_at'));
  const AC = await attCounts(['customer', 'supplier', 'expense', 'voucher', 'transfer', 'person'], [...new Set(rows.map(r => r.id))]);
  modal({ wide: true, title: `كشف حساب: ${esc(a.name)}`, body: `<div class="row" style="align-items:flex-end"><div class="form-group"><label>من</label><input type="date" id="k1" value="${addDays(today(), -30)}"></div><div class="form-group"><label>إلى</label><input type="date" id="k2" value="${today()}"></div></div><div id="kt"></div>`,
    foot: `<button class="btn btn-info" id="kp">${ico('print')} طباعة</button>` },
  (m) => {
    let html = '';
    const draw = () => {
      const d1 = $('#k1', m).value, d2 = $('#k2', m).value;
      let bal = Number(a.opening_balance) + rows.filter(r => r.v_date < d1).reduce((x, r) => x + Number(r.amt_in) - Number(r.amt_out), 0);
      const rs = rows.filter(r => r.v_date >= d1 && r.v_date <= d2); let ti = 0, to = 0;
      html = table('<th>رقم الإشعار</th><th>التاريخ</th><th>الطرف</th><th>البيان</th><th class="n">داخل</th><th class="n">خارج</th><th class="n">الرصيد</th><th>المحاسب</th><th></th>',
        `<tr><td></td><td class="num">${d1}</td><td colspan="4"><b>رصيد أول المدة</b></td><td class="n"><b>${money(bal)}</b></td><td></td><td></td></tr>` + rs.map(r => { bal += Number(r.amt_in) - Number(r.amt_out); ti += Number(r.amt_in); to += Number(r.amt_out);
          return `<tr><td class="num">${esc(r.voucher)}</td><td class="num">${r.v_date}</td><td>${esc(r.party)}</td><td>${esc(r.statement)}${r.notes ? `<br><small class="muted">${esc(r.notes)}</small>` : ''}</td><td class="n text-success">${Number(r.amt_in) ? money(r.amt_in) : ''}</td><td class="n text-danger">${Number(r.amt_out) ? money(r.amt_out) : ''}</td><td class="n"><b>${money(bal)}</b></td><td><small>${esc(uname(r.created_by) || '')}</small></td>
          <td style="white-space:nowrap">${attBtn(r.src, r.id, AC.get(r.src + ':' + r.id))}<button class="icon-btn" data-pv="${rs.indexOf(r)}" title="طباعة إشعار">${ico('print')}</button>${['voucher', 'transfer', 'customer', 'supplier', 'expense'].includes(r.src) ? `<button class="btn btn-ghost btn-sm" data-cx="${r.src}:${r.id}">إلغاء</button>` : ''}</td></tr>`; }).join(''),
        { max: false, foot: `<div class="tbl-foot"><span>${rs.length} حركة</span><span>وارد <b class="num text-success">${money(ti)}</b> · منصرف <b class="num text-danger">${money(to)}</b> · الرصيد <b class="num">${money(bal)}</b></span></div>` });
      $('#kt', m).innerHTML = html;
      $('#kt', m).onclick = async e => {
        const pv = e.target.closest('[data-pv]'); if (pv) { const r = rs[+pv.dataset.pv], isIn = Number(r.amt_in) > 0; return printVoucher({ kind: isIn ? 'in' : 'out', no: r.voucher, date: r.v_date, party: r.party, amount: isIn ? r.amt_in : r.amt_out, statement: r.statement + ' · ' + a.name, notes: r.notes }); }
        const cx = e.target.closest('[data-cx]')?.dataset.cx; if (!cx) return; const [t, i] = cx.split(':');
        const why = await ask('إلغاء الحركة', 'الحركة هتتلغي والرصيد هيرجع. اكتب السبب:', { ok: 'إلغاء', danger: true, input: 'السبب' }); if (!why) return;
        await q(sb.rpc('cancel_payment', { p_table: t, p_id: +i, p_reason: why })); toast('اتلغت'); m.closest('.modal-bg')?.remove(); after?.();
      };
    };
    $('#k1', m).onchange = $('#k2', m).onchange = draw; draw();
    $('#kp', m).onclick = () => printReport('كشف حساب: ' + a.name, `من ${$('#k1', m).value} إلى ${$('#k2', m).value}`, html);
  });
}

// ---------- تقارير الفترة (زي قايمة تقارير البرنامج القديم) ----------
SCREENS.reports = async (el) => {
  const tabs = [['sales', 'المبيعات'], ['purch', 'المشتريات'], ['item', 'حركة صنف'], ['cust', 'عميل خلال فترة'], ['top', 'أكثر الأصناف والعملاء'], ['drivers', 'السواقين'], ...(isMgr() ? [['pitem', 'ربح الأصناف'], ['pcust', 'ربح العملاء'], ['profit', 'ربح الفترة']] : [])];
  let tab = sessionStorage.repTab && tabs.some(t => t[0] === sessionStorage.repTab) ? sessionStorage.repTab : 'sales', html = '', title = '';
  el.innerHTML = `<div class="page-section"><div class="chips" id="rt">${tabs.map(([k, v]) => `<button class="chip" data-t="${k}">${v}</button>`).join('')}</div>
    <div class="row" style="align-items:flex-end"><div class="form-group"><label>من</label><input type="date" id="r1" value="${today().slice(0, 8)}01"></div><div class="form-group"><label>إلى</label><input type="date" id="r2" value="${today()}"></div>
      <div class="form-group" style="flex:2" id="rpw"><label>الصنف</label><input id="rp" list="rpl"><datalist id="rpl">${productOptions()}</datalist></div>
      <div class="form-group" style="flex:2" id="rcw"><label>العميل</label><input id="rc" list="rcl"><datalist id="rcl">${customerOptions()}</datalist></div>
      <div class="form-group" style="flex:0"><button class="btn btn-primary" id="rgo">${ico('search')} عرض</button></div><div class="form-group" style="flex:0"><button class="btn btn-info" id="rpr">${ico('print')} طباعة</button></div></div></div><div class="page-section" id="rr"></div>`;
  let pdOpen = null;
  const sales = async (a, b, cid) => {
    let qq = sb.from('invoices').select('*').eq('status', 'approved').gte('biz_date', a).lte('biz_date', b).order('invoice_no'); if (cid) qq = qq.eq('customer_id', cid);
    const invs = await q(qq); const ls = invs.length ? await q(sb.from('invoice_lines').select('*').in('invoice_id', invs.map(i => i.id)).eq('active', true).order('id')) : [];
    const by = Map.groupBy ? Map.groupBy(ls, l => l.invoice_id) : ls.reduce((m, l) => (m.get(l.invoice_id)?.push(l) || m.set(l.invoice_id, [l]), m), new Map());
    return { invs, ls, of: id => by.get(id) || [] };
  };
  const purch = async (a, b) => { const ps = await q(sb.from('purchases').select('*').eq('status', 'posted').gte('purchase_date', a).lte('purchase_date', b).order('id')); const ls = ps.length ? await q(sb.from('purchase_lines').select('*').in('purchase_id', ps.map(p => p.id))) : []; return { ps, ls }; };
  const run = async () => {
    const a = $('#r1').value, b = $('#r2').value; $('#rr').innerHTML = '<div class="loading">جاري التحميل...</div>';
    title = tabs.find(t => t[0] === tab)[1];
    if (tab === 'sales') {
      const { invs, ls, of } = await sales(a, b); const tot = id => linesTotal(of(id));
      const sum = invs.reduce((x, i) => x + tot(i.id) - i.discount, 0);
      html = table('<th>رقم الفاتورة</th><th>التاريخ</th><th>العميل</th><th>النوع</th><th>السواق</th><th class="n">الصافي</th><th>المحاسب</th>', invs.map(i => `<tr class="click" data-inv="${i.id}"><td class="num">${i.invoice_no}</td><td class="num">${i.biz_date}</td><td>${esc(icname(i))}</td><td>${esc(i.sale_type || 'جملة')}</td><td>${esc(pname(i.driver_id))}</td><td class="n">${money(tot(i.id) - i.discount)}</td><td>${esc(i.approver_name || '')}</td></tr>`).join(''),
        { max: false, foot: `<div class="tbl-foot"><span>${invs.length} فاتورة</span><span>الإجمالي <b class="num">${money(sum)}</b></span></div>` });
    } else if (tab === 'purch') {
      const { ps, ls } = await purch(a, b); const tot = p => pSign(p) * ls.filter(l => l.purchase_id === p.id).reduce((x, l) => x + l.qty * l.cost, 0) - Number(p.discount || 0);
      html = table('<th>#</th><th>التاريخ</th><th>المورد</th><th>رقم فاتورة المورد</th><th class="n">الصافي</th>', ps.map(p => `<tr class="click" data-pur="${p.id}"><td class="num">${p.id}</td><td class="num">${p.purchase_date}</td><td>${esc(byId(S.suppliers || [], p.supplier_id)?.name || '')}</td><td>${esc(p.supplier_invoice_no || '')}</td><td class="n">${money(tot(p))}</td></tr>`).join(''),
        { max: false, foot: `<div class="tbl-foot"><span>${ps.length} فاتورة</span><span>الإجمالي <b class="num">${money(ps.reduce((x, p) => x + tot(p), 0))}</b></span></div>` });
    } else if (tab === 'item') {
      const p = S.products.find(x => x.name.trim() === $('#rp').value.trim()); if (!p) { $('#rr').innerHTML = empty('اختار الصنف الأول'); return; }
      title += ': ' + p.name;
      const mv = await q(sb.from('stock_moves').select('*').eq('product_id', p.id).order('move_date').order('id'));
      const RT = { opening: 'رصيد أول', purchase: 'شراء', sale: 'بيع', return: 'مرتجع', adjust: 'تسوية', cancel: 'إلغاء فاتورة', purchase_return: 'مرتجع للمورد' };
      const invNo = new Map((mv.some(m => ['sale', 'cancel'].includes(m.ref_type) && m.ref_id != null) ? await q(sb.from('invoices').select('id,invoice_no,customer_id').in('id', [...new Set(mv.filter(m => ['sale', 'cancel'].includes(m.ref_type) && m.ref_id != null).map(m => m.ref_id))])) : []).map(i => [i.id, i]));
      // الملغي ميتحسبش في الاتجاهين (20/12): فاتورة اتلغت = حركة البيع + حركة إلغائها، وفتح تقفيل مندوب = التسوية القديمة + حركة الفتح
      const hid = new Set(), sq = new Map();
      mv.forEach(m => { if (m.ref_id != null && ['sale', 'cancel'].includes(m.ref_type)) { const g = sq.get(m.ref_id) || { s: 0, c: false, ms: [] }; g.s += Number(m.qty); if (m.ref_type === 'cancel') g.c = true; g.ms.push(m); sq.set(m.ref_id, g); } });
      sq.forEach(g => { if (g.c && Math.abs(g.s) < 1e-9) g.ms.forEach(m => hid.add(m.id)); });
      mv.forEach((m, i) => { const rep = m.ref_type === 'cancel' && m.ref_id == null && (m.note || '').match(/^فتح تقفيل المندوب (.+?):/); if (!rep) return;
        for (let j = i - 1; j >= 0; j--) { const x = mv[j]; if (!hid.has(x.id) && x.ref_type === 'adjust' && Number(x.qty) === -Number(m.qty) && (x.note || '').includes('المندوب ' + rep[1] + ' (تقفيل')) { hid.add(x.id); hid.add(m.id); break; } } });
      // 29/12: رصيد أول اتصفّر كله، وتسوية اتعكست بـ«تصفير تسوية» = كأنهم مش موجودين
      const op = mv.filter(m => m.ref_type === 'opening'); if (op.length > 1 && Math.abs(op.reduce((x, m) => x + Number(m.qty), 0)) < 1e-9) op.forEach(m => hid.add(m.id));
      mv.forEach((m, i) => { if (m.ref_type !== 'adjust' || !(m.note || '').startsWith('تصفير تسوية')) return;
        for (let j = i - 1; j >= 0; j--) { const x = mv[j]; if (!hid.has(x.id) && x.ref_type === 'adjust' && Number(x.qty) === -Number(m.qty)) { hid.add(x.id); hid.add(m.id); break; } } });
      // 21/12: حركة تعديل الفاتورة (بنفس تاريخها) بتتجمع مع سطر الفاتورة الأصلي، فالسطر يبين الكمية بعد التعديل
      const grp = new Map(), vis = [];
      mv.filter(m => !hid.has(m.id)).forEach(m => { const k = ['sale', 'purchase', 'purchase_return'].includes(m.ref_type) && m.ref_id != null ? m.ref_type + ':' + m.ref_id + ':' + m.move_date : null;
        const g = k && grp.get(k); if (g) { g.qty = Number(g.qty) + Number(m.qty); return; } const c = { ...m }; if (k) grp.set(k, c); vis.push(c); });
      const nHid = mv.filter(m => hid.has(m.id) && m.move_date >= a && m.move_date <= b).length;
      let bal = vis.filter(m => m.move_date < a).reduce((x, m) => x + Number(m.qty), 0); const rs = vis.filter(m => m.move_date >= a && m.move_date <= b && Math.abs(Number(m.qty)) > 1e-9);
      let tin = 0, tout = 0;
      // ملخص الصنف خلال الفترة: إجمالي الشراء والبيع وعددهم (15/12)
      const [sl, pl] = await Promise.all([
        q(sb.from('invoice_lines').select('qty,price,invoice_id,invoices!inner(status,biz_date)').eq('product_id', p.id).eq('active', true).eq('invoices.status', 'approved').gte('invoices.biz_date', a).lte('invoices.biz_date', b)),
        canMoney() ? q(sb.from('purchase_lines').select('qty,cost,purchase_id,purchases!inner(status,purchase_date,is_return)').eq('product_id', p.id).eq('purchases.status', 'posted').gte('purchases.purchase_date', a).lte('purchases.purchase_date', b)) : []]);
      const S1 = { q: 0, v: 0, n: new Set(sl.map(l => l.invoice_id)).size }; sl.forEach(l => { S1.q += +l.qty; S1.v += l.qty * l.price; });
      const P1 = { q: 0, v: 0, n: 0, rq: 0, rv: 0 }; const pn = new Set();
      pl.forEach(l => { if (l.purchases.is_return) { P1.rq += +l.qty; P1.rv += l.qty * l.cost; } else { P1.q += +l.qty; P1.v += l.qty * l.cost; pn.add(l.purchase_id); } }); P1.n = pn.size;
      const card = (lb, v, sub, c = '') => `<div class="stat-card ${c}"><span class="lb">${lb}</span><span class="v">${v}</span>${sub ? `<small class="muted">${sub}</small>` : ''}</div>`;
      const sumHtml = `<div class="stats">${canMoney() ? card('إجمالي الشراء', money(P1.v), `${P1.n} فاتورة شراء · كمية ${fmt(P1.q)}${P1.rq ? ` · مرتجع للمورد ${fmt(P1.rq)} (${money(P1.rv)})` : ''}`, 's-info') : ''}
        ${card('إجمالي البيع', money(S1.v), `${S1.n} فاتورة بيع · كمية ${fmt(S1.q)}`, 's-ok')}
        ${card('متوسط سعر البيع', S1.q ? money(S1.v / S1.q) : '—', canMoney() && P1.q ? 'متوسط الشراء ' + money(P1.v / P1.q) : '')}</div>`;
      html = sumHtml + table('<th>التاريخ</th><th>نوع الحركة</th><th>رقم الفاتورة</th><th>العميل</th><th class="n">وارد</th><th class="n">صادر</th><th class="n">الرصيد</th>', `<tr><td class="num">${a}</td><td colspan="5"><b>رصيد أول المدة</b></td><td class="n"><b>${fmt(bal)}</b></td></tr>` +
        rs.map(m => { bal += Number(m.qty); m.qty > 0 ? tin += Number(m.qty) : tout -= Number(m.qty); const iv = invNo.get(m.ref_id);
          const ck = ['sale', 'cancel'].includes(m.ref_type) && m.ref_id != null ? `class="click" data-inv="${m.ref_id}" title="دوس تفتح الفاتورة"` : m.ref_type === 'purchase' && m.ref_id != null ? `class="click" data-pur="${m.ref_id}" title="دوس تفتح فاتورة الشراء"` : '';
          return `<tr ${ck}><td class="num">${m.move_date}</td><td>${RT[m.ref_type] || m.ref_type}</td><td class="num">${['sale', 'cancel'].includes(m.ref_type) && m.ref_id != null ? (iv?.invoice_no || '#' + m.ref_id) : m.ref_type === 'purchase' ? 'ش-' + m.ref_id : esc(m.note || '')}</td><td>${['sale', 'cancel'].includes(m.ref_type) ? esc(cname(iv?.customer_id)) : ''}</td><td class="n">${m.qty > 0 ? fmt(m.qty) : ''}</td><td class="n">${m.qty < 0 ? fmt(-m.qty) : ''}</td><td class="n"><b>${fmt(bal)}</b></td></tr>`; }).join(''),
        { max: false, foot: `<div class="tbl-foot"><span>${rs.length} حركة${nHid ? ` · اتشال ${nHid} حركة ملغية (فواتير ملغية، وفتح تقفيل مندوب، وجرد أو تسوية اتصفّروا) مش محسوبين في الوارد ولا الصادر` : ''}</span><span>وارد <b class="num">${fmt(tin)}</b> · صادر <b class="num">${fmt(tout)}</b> · الرصيد <b class="num">${fmt(bal)}</b></span></div>` });
    } else if (tab === 'cust') {
      const c = findCustomer($('#rc').value); if (!c) { $('#rr').innerHTML = empty('اختار العميل الأول'); return; }
      title += ': ' + c.name;
      const { invs, ls, of } = await sales(a, b, c.id); const byP = new Map();
      ls.forEach(l => { const o = byP.get(l.product_id) || { q: 0, v: 0, n: 0 }; o.q += Number(l.qty); o.v += l.qty * l.price; o.n++; byP.set(l.product_id, o); });
      html = `<div class="section-title">ملخص الأصناف</div>` + table('<th>الصنف</th><th class="n">الكمية</th><th class="n">القيمة</th><th class="n">عدد المرات</th>', [...byP].sort((x, y) => y[1].v - x[1].v).map(([pid, o]) => `<tr><td>${esc(prod(pid)?.name)}</td><td class="n">${fmt(o.q)}</td><td class="n">${money(o.v)}</td><td class="n">${o.n}</td></tr>`).join(''), { max: false })
        + `<div class="section-title" style="margin-top:12px">الفواتير بالتفصيل</div>` + table('<th>رقم الفاتورة</th><th>التاريخ</th><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th>',
          invs.flatMap(i => of(i.id).map(l => `<tr><td class="num">${i.invoice_no}</td><td class="num">${i.biz_date}</td><td>${esc(prod(l.product_id)?.name)}</td><td class="n">${fmt(l.qty)}</td><td class="n">${money(l.price)}</td><td class="n">${money(l.qty * l.price)}</td></tr>`)).join(''),
          { max: false, foot: `<div class="tbl-foot"><span>${invs.length} فاتورة</span><span>الإجمالي <b class="num">${money(invs.reduce((x, i) => x + linesTotal(of(i.id)) - i.discount, 0))}</b></span></div>` });
    } else if (tab === 'top') {
      const { invs, ls, of } = await sales(a, b); const P = new Map(), Cu = new Map();
      ls.forEach(l => { const o = P.get(l.product_id) || { q: 0, v: 0 }; o.q += Number(l.qty); o.v += l.qty * l.price; P.set(l.product_id, o); });
      invs.forEach(i => { const v = linesTotal(of(i.id)) - i.discount; const o = Cu.get(i.customer_id) || { v: 0, n: 0 }; o.v += v; o.n++; Cu.set(i.customer_id, o); });
      html = `<div class="cols-2"><div><div class="section-title">أكثر الأصناف</div>${table('<th>م</th><th>الصنف</th><th class="n">الكمية</th><th class="n">القيمة</th>', [...P].sort((x, y) => y[1].v - x[1].v).slice(0, 30).map(([k, o], i) => `<tr><td class="idx">${i + 1}</td><td>${esc(prod(k)?.name)}</td><td class="n">${fmt(o.q)}</td><td class="n">${money(o.v)}</td></tr>`).join(''), { max: false })}</div>
        <div><div class="section-title">أكثر العملاء</div>${table('<th>م</th><th>العميل</th><th class="n">الفواتير</th><th class="n">القيمة</th>', [...Cu].sort((x, y) => y[1].v - x[1].v).slice(0, 30).map(([k, o], i) => `<tr><td class="idx">${i + 1}</td><td>${esc(cname(k))}</td><td class="n">${o.n}</td><td class="n">${money(o.v)}</td></tr>`).join(''), { max: false })}</div></div>`;
    } else if (tab === 'pitem' || tab === 'pcust') {
      const { invs, ls, of } = await sales(a, b); const M = new Map(), inv = new Map(invs.map(i => [i.id, i]));
      // 20/12: سطر تكلفته صفر = تكلفة مش معروفة (الصنف كان سعر جملته صفر وقت البيع) — مبيعاته بتطلع من حساب المكسب بدل ما تبان ربح 100%
      const ZP = new Map();
      ls.forEach(l => { const k = tab === 'pitem' ? l.product_id : inv.get(l.invoice_id)?.customer_id; const o = M.get(k) || { q: 0, v: 0, c: 0, z: 0, inv: new Set() };
        const lv = l.qty * l.price; o.q += Number(l.qty); o.v += lv; o.c += l.qty * Number(l.cost || 0); if (!(Number(l.cost) > 0) && lv > 0) { o.z += lv; ZP.set(l.product_id, (ZP.get(l.product_id) || 0) + lv); } o.inv.add(l.invoice_id); M.set(k, o); });
      if (tab === 'pcust') invs.forEach(i => { const o = M.get(i.customer_id); if (o) o.v -= Number(i.discount || 0); });
      const PR = o => o.v - o.z - o.c;
      const rows = [...M].sort((x, y) => PR(y[1]) - PR(x[1])); const T = rows.reduce((t, [, o]) => ({ v: t.v + o.v, c: t.c + o.c, z: t.z + o.z }), { v: 0, c: 0, z: 0 });
      const zAlert = ZP.size ? `<div class="alert alert-warn">⚠ فيه مبيعات بـ <b class="num">${money(T.z)}</b> تكلفتها مش معروفة (سعر الجملة كان صفر وقت البيع)، فمش داخلة في المكسب. الأصناف: ${[...ZP].sort((x, y) => y[1] - x[1]).map(([pid, v]) => `${esc(prod(pid)?.name || '#' + pid)} (${money(v)})`).join('، ')}. صحّح سعر الجملة للصنف وبعدين اطلب تحديث تكلفة الفواتير.</div>` : '';
      html = `<div class="alert alert-info">المكسب هنا = سعر البيع − سعر الجملة وقت البيع، لكل ${tab === 'pitem' ? 'صنف' : 'عميل'}.</div>` + zAlert + table(`<th>م</th><th>${tab === 'pitem' ? 'الصنف' : 'العميل'}</th>${tab === 'pitem' ? '<th class="n">الكمية</th>' : '<th class="n">الفواتير</th>'}<th class="n">المبيعات</th><th class="n">التكلفة</th><th class="n">المكسب</th><th class="n">%</th>`,
        rows.map(([k, o], i) => { const pr = PR(o), kv = o.v - o.z, allZ = o.z > 0 && kv <= 0.005; return `<tr><td class="idx">${i + 1}</td><td>${esc(tab === 'pitem' ? prod(k)?.name : cname(k))}</td><td class="n">${tab === 'pitem' ? fmt(o.q) : o.inv.size}</td><td class="n">${money(o.v)}</td><td class="n">${allZ ? '<span class="text-danger">غير معروفة</span>' : money(o.c)}${o.z > 0 && !allZ ? `<br><small class="text-danger">+ ناقص تكلفة ${money(o.z)}</small>` : ''}</td><td class="n ${allZ ? '' : pr < 0 ? 'text-danger' : 'text-success'}"><b>${allZ ? '—' : money(pr)}</b></td><td class="n">${allZ ? '—' : kv ? (pr / kv * 100).toFixed(1) + '%' : '0%'}</td></tr>`; }).join(''),
        { max: false, foot: `<div class="tbl-foot"><span>${rows.length}</span><span>المبيعات <b class="num">${money(T.v)}</b> · التكلفة <b class="num">${money(T.c)}</b> · المكسب <b class="num">${money(T.v - T.z - T.c)}</b>${T.z ? ` · من غير تكلفة <b class="num text-danger">${money(T.z)}</b>` : ''}</span></div>` });
    } else if (tab === 'drivers') {
      const { invs, ls, of } = await sales(a, b);
      const pays = await q(sb.from('customer_payments').select('collector_id,amount').eq('status', 'posted').eq('kind', 'payment').gte('pay_date', a).lte('pay_date', b).not('collector_id', 'is', null));
      const D = new Map();
      invs.forEach(i => { if (!i.driver_id) return; const o = D.get(i.driver_id) || { days: new Set(), cust: new Set(), n: 0, v: 0, birds: 0, coll: 0, byDay: new Map() };
        const il = of(i.id); o.days.add(i.biz_date); o.cust.add(i.customer_id); o.n++; o.v += linesTotal(il) - Number(i.discount || 0);
        o.birds += il.filter(l => prod(l.product_id)?.kind === 'طيور').reduce((x, l) => x + Number(l.qty), 0);
        const dd = o.byDay.get(i.biz_date) || []; dd.push({ c: i.customer_id, items: il.map(l => `${prod(l.product_id)?.name} ${fmt(l.qty)}`).join('، ') }); o.byDay.set(i.biz_date, dd); D.set(i.driver_id, o); });
      pays.forEach(p => { const o = D.get(p.collector_id); if (o) o.coll += Number(p.amount); else D.set(p.collector_id, { days: new Set(), cust: new Set(), n: 0, v: 0, birds: 0, coll: Number(p.amount), byDay: new Map() }); });
      const rows = [...D].sort((x, y) => y[1].v - x[1].v);
      html = `<div class="alert alert-info">دوس على أي سواق تشوف فواتيره. حمّل / نافق / رجّع / الباقي لكل مندوب يوم بيوم في شاشة «تحميل المناديب».</div>` + table('<th>السواق</th><th class="n">أيام الشغل</th><th class="n">المكاتب</th><th class="n">الفواتير</th><th class="n">طيور اتباعت</th><th class="n">قيمة المبيعات</th><th class="n">حصّل</th>',
        rows.map(([k, o]) => `<tr class="click" data-drv="${k}"><td><b>${esc(pname(k))}</b></td><td class="n">${o.days.size}</td><td class="n">${o.cust.size}</td><td class="n">${o.n}</td><td class="n">${fmt(o.birds)}</td><td class="n">${money(o.v)}</td><td class="n">${money(o.coll)}</td></tr>`).join(''), { max: false })
        ;
      $('#rr').innerHTML = html;
      // دوس على السواق: فواتيره في الفترة (كل فاتورة تتفتح بدوسة)
      $('#rr').onclick = e => { const tr = e.target.closest('[data-drv]'); if (!tr) return; const id = +tr.dataset.drv, o = D.get(id);
        const mine = invs.filter(i => i.driver_id === id).sort((x, y) => String(y.biz_date).localeCompare(String(x.biz_date)) || (y.invoice_no || 0) - (x.invoice_no || 0));
        const net = i => linesTotal(of(i.id)) - Number(i.discount || 0), items = i => of(i.id).map(l => `${prod(l.product_id)?.name || ''} ${fmt(l.qty)}`).join('، ');
        modal({ title: `فواتير ${pname(id)} من ${a} لحد ${b}`, wide: true, body: mine.length ? `<p class="muted" style="margin-top:0">${mine.length} فاتورة بـ <b class="num">${money(o.v)}</b>. دوس على أي فاتورة تفتحها.</p>`
            + table('<th>رقم</th><th>اليوم</th><th>العميل</th><th>الأصناف</th><th class="n">الصافي</th>', mine.map(i => `<tr class="click" data-inv="${i.id}"><td class="num">${i.invoice_no || '#' + i.id}</td><td class="num">${i.biz_date}</td><td>${esc(icname(i))}</td><td><small>${esc(items(i))}</small></td><td class="n">${money(net(i))}</td></tr>`).join(''), { max: false })
            : empty('مفيش فواتير باسمه في المدة دي', o.coll ? 'ليه تحصيلات بس' : '', 'list') },
          m => m.addEventListener('click', ev => { const r = ev.target.closest('[data-inv]'); if (r) showInvoice(+r.dataset.inv); })); };
      return;
    } else if (tab === 'profit') {
      const [{ invs, ls, of }, { ps, ls: pl }, ex, adv, chg] = await Promise.all([sales(a, b), purch(a, b), q(sb.from('expenses').select('*,expense_items(name),vehicles(name)').eq('status', 'posted').gte('exp_date', a).lte('exp_date', b)), q(sb.from('expense_items').select('id').eq('name', 'سلف')),
        q(sb.from('customer_payments').select('id,amount,pay_date,customer_id,notes').eq('status', 'posted').eq('kind', 'charge').gte('pay_date', a).lte('pay_date', b))]);
      const extra = chg.reduce((x, c) => x - Number(c.amount), 0), sale = invs.reduce((x, i) => x + linesTotal(of(i.id)) - i.discount, 0) + extra;
      const buy = ps.reduce((x, p) => x + pSign(p) * pl.filter(l => l.purchase_id === p.id).reduce((y, l) => y + l.qty * l.cost, 0) - Number(p.discount || 0), 0);
      const cost = ls.reduce((x, l) => x + l.qty * Number(l.cost || 0), 0), exp = ex.filter(e => !adv.some(v => v.id === e.item_id)).reduce((x, e) => x + Number(e.amount), 0);
      html = `<div class="stats pd-cards"><div class="stat-card s-ok" data-pd="s|" title="دوس تشوف الفواتير"><span class="lb">المبيعات</span><span class="v">${money(sale)}</span></div><div class="stat-card s-warn" data-pd="p|" title="دوس تشوف فواتير الشراء"><span class="lb">المشتريات</span><span class="v">${money(buy)}</span></div>
        <div class="stat-card s-danger" data-pd="e|" title="دوس تشوف المصروفات"><span class="lb">المصروفات</span><span class="v">${money(exp)}</span></div><div class="stat-card s-info"><span class="lb">الربح (بيع − شراء − مصروفات)</span><span class="v">${money(sale - buy - exp)}</span></div></div>
        <div class="alert alert-info">للمقارنة: مكسب البضاعة اللي اتباعت فعلًا (بيع − تكلفتها بسعر الجملة) = <b class="num">${money(sale - extra - cost)}</b>، وبعد المصروفات = <b class="num">${money(sale - extra - cost - exp)}</b>${extra ? `<br>المبيعات فيها <b class="num">${money(extra)}</b> مبالغ على العملاء من غير مخزون (من غير تكلفة مسجلة)` : ''}</div>`;
      // يوم بيوم: نفس حسبة المربعات بالظبط، فمجموع الأيام = المربعات
      const days = new Map(), at = d => { if (!days.has(d)) days.set(d, { s: 0, p: 0, e: 0 }); return days.get(d); };
      invs.forEach(i => at(i.biz_date).s += linesTotal(of(i.id)) - Number(i.discount || 0)); chg.forEach(c => at(c.pay_date).s -= Number(c.amount));
      const pt = new Map(); pl.forEach(l => pt.set(l.purchase_id, (pt.get(l.purchase_id) || 0) + l.qty * l.cost));
      ps.forEach(p => at(p.purchase_date).p += pSign(p) * (pt.get(p.id) || 0) - Number(p.discount || 0));
      ex.filter(e => !adv.some(v => v.id === e.item_id)).forEach(e => at(e.exp_date).e += Number(e.amount));
      const net = n => `<b class="${n < 0 ? 'text-danger' : 'text-success'}">${money(n)}</b>`, z = n => n ? money(n) : '<span class="faint">—</span>';
      const cell = (k, d, n, t) => n ? `<td class="n pd" data-pd="${k}|${d}">${t}</td>` : `<td class="n">${t}</td>`;
      // تفاصيل رقم: من نفس البيانات اللي اتحسب منها، فالإجمالي لازم يساويه
      pdOpen = (k, d) => {
        const on = x => !d || x === d, day = x => d ? '' : `<td class="num">${x}</td>`, dh = d ? '' : '<th>اليوم</th>', foot = (n, t, v) => ({ max: false, foot: `<div class="tbl-foot"><span>${n} ${t}</span><span>الإجمالي <b class="num">${money(v)}</b></span></div>` });
        const byDay = f => (x, y) => String(x[f]).localeCompare(String(y[f]));
        const S1 = () => { const I = invs.filter(i => on(i.biz_date)).sort(byDay('biz_date')), C = chg.filter(c => on(c.pay_date)), n = i => linesTotal(of(i.id)) - Number(i.discount || 0);
          return I.length || C.length ? table(`${dh}<th>رقم</th><th>العميل</th><th>السواق</th><th class="n">الخصم</th><th class="n">الصافي</th>`, I.map(i => `<tr class="click" data-inv="${i.id}">${day(i.biz_date)}<td class="num">${i.invoice_no || '#' + i.id}</td><td>${esc(icname(i))}</td><td>${esc(pname(i.driver_id))}</td><td class="n">${Number(i.discount) ? money(i.discount) : '—'}</td><td class="n"><b>${money(n(i))}</b></td></tr>`).join('')
            + C.map(c => `<tr>${day(c.pay_date)}<td>مبلغ على العميل</td><td>${esc(cname(c.customer_id))}</td><td class="muted">${esc(c.notes || '')}</td><td class="n">—</td><td class="n"><b>${money(-c.amount)}</b></td></tr>`).join(''), foot(I.length, 'فاتورة', I.reduce((x, i) => x + n(i), 0) - C.reduce((x, c) => x + Number(c.amount), 0))) : empty('مفيش مبيعات'); };
        const P1 = () => { const P = ps.filter(p => on(p.purchase_date)).sort(byDay('purchase_date')), n = p => pSign(p) * (pt.get(p.id) || 0) - Number(p.discount || 0);
          return P.length ? table(`${dh}<th>المورد</th><th>رقم الفاتورة</th><th>الأصناف</th><th class="n">الصافي</th>`, P.map(p => { const L = pl.filter(l => l.purchase_id === p.id); return `<tr class="click" data-pur="${p.id}">${day(p.purchase_date)}<td>${esc(byId(S.suppliers, p.supplier_id)?.name || '')}</td><td class="num">${esc(p.supplier_invoice_no || '#' + p.id)}</td><td style="white-space:normal"><small>${L.slice(0, 3).map(l => `${esc(prod(l.product_id)?.name || '')} ${fmt(l.qty)}`).join('، ')}${L.length > 3 ? ` +${L.length - 3}` : ''}</small></td><td class="n"><b>${money(n(p))}</b>${p.is_return ? ' ' + badge('cancelled', 'مرتجع') : ''}</td></tr>`; }).join(''), foot(P.length, 'فاتورة', P.reduce((x, p) => x + n(p), 0))) : empty('مفيش مشتريات'); };
        const E1 = () => { const E = ex.filter(e => on(e.exp_date) && !adv.some(v => v.id === e.item_id)).sort(byDay('exp_date'));
          return E.length ? table(`${dh}<th>البند</th><th>العربية</th><th>البيان</th><th>سجّلها</th><th class="n">المبلغ</th>`, E.map(e => `<tr>${day(e.exp_date)}<td>${esc(e.expense_items?.name || '—')}</td><td>${esc(e.vehicles?.name || '')}</td><td class="muted" style="white-space:normal">${esc(e.notes || '')}</td><td>${esc(uname(e.created_by))}</td><td class="n"><b>${money(e.amount)}</b></td></tr>`).join(''), foot(E.length, 'مصروف', E.reduce((x, e) => x + Number(e.amount), 0))) : empty('مفيش مصروفات'); };
        const N = { s: 'المبيعات', p: 'المشتريات', e: 'المصروفات' }, F = { s: S1, p: P1, e: E1 }, when = d ? `${new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long' })} ${d}` : `من ${a} لحد ${b}`;
        modal({ wide: true, title: `${k === 'a' ? 'تفاصيل يوم' : N[k]} ${when}`, body: k === 'a' ? ['s', 'p', 'e'].map(x => `<div class="section-title" style="margin-top:12px">${N[x]}</div>${F[x]()}`).join('') : F[k]() },
          (m, close) => { const after = () => { close(); run(); };
            m.addEventListener('click', ev => { const t = ev.target.closest('[data-inv],[data-pur]'); if (t) t.dataset.inv ? showInvoice(+t.dataset.inv, after) : showPurchase(+t.dataset.pur, after); }); });
      };
      if (days.size) html += `<div class="section-title" style="margin-top:16px">يوم بيوم <small>المبيعات − المشتريات − المصروفات. دوس على أي رقم تشوف تفاصيله</small></div>` + table('<th>اليوم</th><th class="n">المبيعات</th><th class="n">المشتريات</th><th class="n">المصروفات</th><th class="n">الصافي</th>',
        [...days].sort((x, y) => x[0].localeCompare(y[0])).map(([d, o]) => `<tr><td><b>${new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long' })}</b> <span class="num muted">${d}</span></td>${cell('s', d, o.s, z(o.s))}${cell('p', d, o.p, z(o.p))}${cell('e', d, o.e, z(o.e))}${cell('a', d, 1, net(o.s - o.p - o.e))}</tr>`).join('')
        + `<tr class="tot-row"><td><b>الإجمالي</b></td><td class="n"><b>${money(sale)}</b></td><td class="n"><b>${money(buy)}</b></td><td class="n"><b>${money(exp)}</b></td><td class="n">${net(sale - buy - exp)}</td></tr>`, { max: false });
    }
    $('#rr').innerHTML = html;
  };
  const sync = () => { $$('#rt .chip').forEach(c => c.classList.toggle('on', c.dataset.t === tab)); $('#rpw').hidden = tab !== 'item'; $('#rcw').hidden = tab !== 'cust'; };
  $('#rt').onclick = e => { const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return; tab = sessionStorage.repTab = t; sync(); $('#rr').innerHTML = ''; if (!['item', 'cust'].includes(t)) run(); };
  $('#rgo').onclick = run;
  // دوسة على أي سطر فاتورة في التقارير تفتحها
  $('#rr').addEventListener('click', e => { const c = e.target.closest('[data-pd]'); if (c) return pdOpen?.(...c.dataset.pd.split('|')); const r = e.target.closest('[data-inv],[data-pur]'); if (!r) return; r.dataset.inv ? showInvoice(+r.dataset.inv) : showPurchase(+r.dataset.pur); });
  $('#rpr').onclick = () => html && printReport(title, `من ${$('#r1').value} إلى ${$('#r2').value}`, $('#rr').innerHTML);
  sync(); if (!['item', 'cust'].includes(tab)) run(); else $('#rr').innerHTML = empty(tab === 'item' ? 'اختار الصنف واضغط عرض' : 'اختار العميل واضغط عرض');
};

// =====================================================================
// التصفية الشهرية (المدير): ربح وخسارة الشهر + توزيع الأرباح + قفل الشهر
// =====================================================================
const monthEnd = m => { const d = new Date(m + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const monthName = m => new Date(m + 'T12:00:00Z').toLocaleDateString('ar-EG', { month: 'long', year: 'numeric', timeZone: 'UTC' });
async function computeMonth(m) {
  const a = m, b = monthEnd(m);
  const [invs, ps, ex, disc, rules, chg] = await Promise.all([
    q(sb.from('invoices').select('id,biz_date,discount,customer_id,driver_id').eq('status', 'approved').gte('biz_date', a).lte('biz_date', b)),
    q(sb.from('purchases').select('*').eq('status', 'posted').gte('purchase_date', a).lte('purchase_date', b)),
    q(sb.from('expenses').select('exp_date,item_id,amount,vehicle_id').eq('status', 'posted').gte('exp_date', a).lte('exp_date', b)),
    q(sb.from('customer_payments').select('pay_date,amount').eq('status', 'posted').eq('kind', 'discount').gte('pay_date', a).lte('pay_date', b)),
    q(sb.from('profit_rules').select('*').eq('active', true).order('sort').order('id')),
    q(sb.from('customer_payments').select('pay_date,amount').eq('status', 'posted').eq('kind', 'charge').gte('pay_date', a).lte('pay_date', b))]);
  const chunk = async (t, col, ids, sel) => { const out = []; for (let i = 0; i < ids.length; i += 300) out.push(...await q(sb.from(t).select(sel).in(col, ids.slice(i, i + 300)))); return out; };
  const ls = (await chunk('invoice_lines', 'invoice_id', invs.map(i => i.id), 'invoice_id,product_id,qty,price,cost,active')).filter(l => l.active);
  const pl = await chunk('purchase_lines', 'purchase_id', ps.map(p => p.id), 'purchase_id,qty,cost');
  const items = await q(sb.from('expense_items').select('id,name'));
  const days = new Map(), day = d => days.get(d) || days.set(d, { d, sales: 0, purch: 0, exp: 0 }).get(d);
  const invTot = new Map(); ls.forEach(l => invTot.set(l.invoice_id, (invTot.get(l.invoice_id) || 0) + l.qty * l.price));
  // المبيعات قبل الخصم، وخصم الفواتير بيتحسب مصروف مع «خصومات للعملاء» (الصافي زي ما هو)
  invs.forEach(i => day(i.biz_date).sales += (invTot.get(i.id) || 0));
  const invDisc = invs.reduce((x, i) => x + Number(i.discount || 0), 0);
  const charges = chg.reduce((x, c) => x - Number(c.amount), 0); chg.forEach(c => day(c.pay_date).sales -= Number(c.amount));   // مبالغ على العملاء (070)
  ps.forEach(p => day(p.purchase_date).purch += pSign(p) * pl.filter(l => l.purchase_id === p.id).reduce((x, l) => x + l.qty * l.cost, 0) - Number(p.discount || 0));
  const expBy = new Map(); ex.forEach(e => { const n = items.find(i => i.id === e.item_id)?.name || '—'; if (n === 'سلف') return; day(e.exp_date).exp += Number(e.amount); expBy.set(n, (expBy.get(n) || 0) + Number(e.amount)); });
  [...disc, ...invs.filter(i => Number(i.discount)).map(i => ({ pay_date: i.biz_date, amount: i.discount }))].forEach(d => { day(d.pay_date).exp += Number(d.amount); expBy.set('خصومات للعملاء', (expBy.get('خصومات للعملاء') || 0) + Number(d.amount)); });
  const itemsBy = new Map(); ls.forEach(l => { const o = itemsBy.get(l.product_id) || { name: prod(l.product_id)?.name || '#' + l.product_id, q: 0, v: 0, c: 0 }; o.q += Number(l.qty); o.v += l.qty * l.price; o.c += l.qty * Number(l.cost || 0); itemsBy.set(l.product_id, o); });
  const T = [...days.values()].reduce((t, x) => ({ sales: t.sales + x.sales, purch: t.purch + x.purch, exp: t.exp + x.exp }), { sales: 0, purch: 0, exp: 0 });
  const cost = ls.reduce((x, l) => x + l.qty * Number(l.cost || 0), 0);
  return { month: m, from: a, to: b, computed_at: new Date().toISOString(), invoices: invs.length, purchases: ps.length,
    totals: { ...T, gross: T.sales - T.purch, net: T.sales - T.purch - T.exp, cost, charges, invDisc, goodsProfit: T.sales - invDisc - charges - cost },
    daily: [...days.values()].sort((x, y) => x.d.localeCompare(y.d)), expenses: [...expBy].sort((x, y) => y[1] - x[1]).map(([name, v]) => ({ name, v })),
    items: [...itemsBy.values()].sort((x, y) => y.v - x.v), adjustments: [], rules: rules.map(r => ({ name: r.name, pct: Number(r.pct), rem: r.is_remainder })) };
}
// توزيع الأرباح: كل بند بنسبته من الصافي بعد الإضافات، والباقي بالتساوي على بنود «الباقي»
function distribute(D) {
  const base = D.totals.net + (D.adjustments || []).reduce((x, a) => x + Number(a.v || 0), 0);
  const fixed = D.rules.filter(r => !r.rem).map(r => ({ name: r.name, pct: r.pct, v: base * r.pct / 100 }));
  const rest = base - fixed.reduce((x, r) => x + r.v, 0), rem = D.rules.filter(r => r.rem);
  return { base, rows: [...fixed, ...rem.map(r => ({ name: r.name, pct: null, v: rem.length ? rest / rem.length : 0 }))], rest };
}
function renderMonth(D, { editable = false } = {}) {
  const t = D.totals, dist = distribute(D);
  const k = (lb, v, cls = '') => `<div class="stat-card ${cls}"><span class="lb">${lb}</span><span class="v">${money(v)}</span></div>`;
  return `<div class="stats">${k('المبيعات', t.sales, 's-ok')}${k('المشتريات', t.purch, 's-warn')}${k('مجمل الربح (بيع − شراء)', t.gross, 's-info')}${k('المصروفات', t.exp, 's-danger')}${k('صافي الربح', t.net, t.net < 0 ? 's-danger' : 's-ok')}</div>
    <div class="alert alert-info">للمقارنة: مكسب البضاعة اللي اتباعت فعلًا (بيع − تكلفتها) = <b class="num">${money(t.goodsProfit)}</b> · ${D.invoices} فاتورة بيع · ${D.purchases} فاتورة شراء</div>
    <div class="cols-2"><div class="page-section"><div class="section-title">قائمة الدخل</div>
      ${table('<th>البند</th><th class="n">المبلغ</th>', `<tr><td>المبيعات${t.invDisc ? ' (قبل الخصم)' : ''}${t.charges ? `<br><small class="muted">منها مبالغ على العملاء من غير مخزون: ${money(t.charges)}</small>` : ''}</td><td class="n">${money(t.sales)}</td></tr><tr><td>(−) المشتريات</td><td class="n">${money(t.purch)}</td></tr><tr><td><b>مجمل الربح</b></td><td class="n"><b>${money(t.gross)}</b></td></tr>
        ${D.expenses.map(e => `<tr><td>(−) ${esc(e.name)}</td><td class="n">${money(e.v)}</td></tr>`).join('')}<tr><td><b>صافي الربح</b></td><td class="n"><b>${money(t.net)}</b></td></tr>
        ${(D.adjustments || []).map((a, i) => `<tr><td>(${a.v < 0 ? '−' : '+'}) ${esc(a.name)}${editable ? ` <button class="icon-btn" data-adel="${i}">${ico('x')}</button>` : ''}</td><td class="n">${money(Math.abs(a.v))}</td></tr>`).join('')}
        <tr><td><b>الصافي للتوزيع</b></td><td class="n"><b>${money(dist.base)}</b></td></tr>`, { max: false })}
      ${editable ? `<div class="row" style="margin-top:8px;align-items:flex-end"><div class="form-group" style="flex:2"><label>إضافة يدوية (زي أرباح أمان)</label><input id="adn" placeholder="البيان"></div><div class="form-group"><label>المبلغ (+ أو −)</label><input id="adv" type="number"></div><div class="form-group" style="flex:0"><button class="btn btn-secondary" id="adadd">إضافة</button></div></div>` : ''}</div>
    <div class="page-section"><div class="section-title">توزيع الأرباح</div>
      ${dist.rows.length ? table('<th>البند / الشريك</th><th class="n">النسبة</th><th class="n">المبلغ</th>', dist.rows.map(r => `<tr><td>${esc(r.name)}</td><td class="n">${r.pct == null ? 'من الباقي' : r.pct + '%'}</td><td class="n"><b>${money(r.v)}</b></td></tr>`).join(''), { max: false })
        : empty('مفيش قواعد توزيع', editable ? 'ضيفها من «قواعد التوزيع» تحت' : '')}</div></div>
    <div class="cols-2"><div class="page-section"><div class="section-title">المصروفات بالبنود</div>${table('<th>البند</th><th class="n">المبلغ</th><th class="n">%</th>', D.expenses.map(e => `<tr><td>${esc(e.name)}</td><td class="n">${money(e.v)}</td><td class="n">${t.exp ? (e.v / t.exp * 100).toFixed(1) : 0}%</td></tr>`).join(''), { max: false })}</div>
      <div class="page-section"><div class="section-title">المبيعات بالأصناف</div>${table('<th>الصنف</th><th class="n">الكمية</th><th class="n">المبيعات</th><th class="n">المكسب</th>', D.items.slice(0, 40).map(i => `<tr><td>${esc(i.name)}</td><td class="n">${fmt(i.q)}</td><td class="n">${money(i.v)}</td><td class="n">${money(i.v - i.c)}</td></tr>`).join(''))}</div></div>
    <div class="page-section"><div class="section-title">الحركة اليومية</div>${table('<th>اليوم</th><th class="n">المبيعات</th><th class="n">المشتريات</th><th class="n">المصروفات</th><th class="n">ربح اليوم</th>',
      D.daily.map(x => `<tr><td class="num">${x.d}</td><td class="n">${money(x.sales)}</td><td class="n">${money(x.purch)}</td><td class="n">${money(x.exp)}</td><td class="n ${x.sales - x.purch - x.exp < 0 ? 'text-danger' : ''}">${money(x.sales - x.purch - x.exp)}</td></tr>`).join(''),
      { max: false, foot: `<div class="tbl-foot"><span>${D.daily.length} يوم</span><span>الصافي <b class="num">${money(t.net)}</b></span></div>` })}</div>`;
}
// Excel (ملف بكذا شيت يفتح في Excel)
function exportExcel(name, sheets) {
  const x = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cell = v => typeof v === 'number' ? `<Cell><Data ss:Type="Number">${Math.round(v * 100) / 100}</Data></Cell>` : `<Cell><Data ss:Type="String">${x(v)}</Data></Cell>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    sheets.map(sh => `<Worksheet ss:Name="${x(sh.name).slice(0, 30)}" ss:RightToLeft="1"><Table>${sh.rows.map(r => `<Row>${r.map(cell).join('')}</Row>`).join('')}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><DisplayRightToLeft/></WorksheetOptions></Worksheet>`).join('') + `</Workbook>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xml], { type: 'application/vnd.ms-excel' })); a.download = name + '.xls'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function monthSheets(D) {
  const t = D.totals, dist = distribute(D);
  return [{ name: 'الملخص', rows: [['البند', 'المبلغ'], ['المبيعات', t.sales], ...(t.charges ? [['منها مبالغ على العملاء من غير مخزون', t.charges]] : []), ['المشتريات', t.purch], ['مجمل الربح', t.gross], ...D.expenses.map(e => ['(−) ' + e.name, e.v]), ['صافي الربح', t.net], ...(D.adjustments || []).map(a => [a.name, a.v]), ['الصافي للتوزيع', dist.base]] },
    { name: 'توزيع الأرباح', rows: [['البند', 'النسبة', 'المبلغ'], ...dist.rows.map(r => [r.name, r.pct == null ? 'من الباقي' : r.pct + '%', r.v])] },
    { name: 'يومي', rows: [['اليوم', 'المبيعات', 'المشتريات', 'المصروفات', 'ربح اليوم'], ...D.daily.map(x => [x.d, x.sales, x.purch, x.exp, x.sales - x.purch - x.exp])] },
    { name: 'الأصناف', rows: [['الصنف', 'الكمية', 'المبيعات', 'التكلفة', 'المكسب'], ...D.items.map(i => [i.name, i.q, i.v, i.c, i.v - i.c])] },
    { name: 'المصروفات', rows: [['البند', 'المبلغ'], ...D.expenses.map(e => [e.name, e.v])] }];
}
SCREENS.close = async (el) => {
  const cur = today().slice(0, 8) + '01', prev = addDays(cur, -1).slice(0, 8) + '01';
  let m = sessionStorage.closeMonth || prev;
  const closes = await q(sb.from('month_closes').select('month,status'));
  const rules = await q(sb.from('profit_rules').select('*').order('sort').order('id'));
  const st = closes.find(c => c.month === m)?.status;
  el.innerHTML = `<div class="page-section"><div class="row" style="align-items:flex-end"><div class="form-group" style="flex:0 0 200px"><label>الشهر</label><input type="month" id="cm" value="${m.slice(0, 7)}"></div>
    <div class="form-group" style="flex:2">${st === 'closed' ? `<div class="alert alert-info" style="margin:0">الشهر ده مقفول ومحفوظ في المكتبة. أي تعديل عليه ممنوع لحد ما تفتحه.</div>` : m >= cur ? `<div class="alert alert-warn" style="margin:0">الشهر لسه مخلصش؛ الأرقام لحد النهارده ومينفعش يتقفل.</div>` : ''}</div>
    <span style="flex:1"></span><button class="btn btn-info" id="cpr" style="flex:0 0 auto">${ico('print')} طباعة</button><button class="btn btn-secondary" id="cxl" style="flex:0 0 auto">Excel</button>
    ${st === 'closed' ? `<button class="btn btn-danger" id="creo" style="flex:0 0 auto">إعادة فتح الشهر</button>` : m < cur ? `<button class="btn btn-success" id="cclose" style="flex:0 0 auto">${ico('check')} قفل الشهر وحفظه</button>` : ''}</div></div>
    <div id="cbody"><div class="loading">جاري حساب الشهر...</div></div>
    <div class="page-section"><div class="section-title">قواعد توزيع الأرباح <small>(بتتطبق على أي شهر لسه ماتقفلش)</small></div>
      ${table('<th>البند / الشريك</th><th>النسبة %</th><th>من الباقي بالتساوي</th><th>الترتيب</th><th>شغال</th><th></th>', rules.map(r => `<tr data-rid="${r.id}"><td><input data-k="name" value="${esc(r.name)}"></td><td><input data-k="pct" type="number" value="${r.pct}" style="width:90px"></td><td><input type="checkbox" data-k="is_remainder" ${r.is_remainder ? 'checked' : ''}></td><td><input data-k="sort" type="number" value="${r.sort}" style="width:70px"></td><td><input type="checkbox" data-k="active" ${r.active ? 'checked' : ''}></td><td><button class="btn btn-secondary btn-sm" data-rsv>حفظ</button></td></tr>`).join('')
        + `<tr id="rnew"><td><input data-k="name" placeholder="مثلًا: تطوير"></td><td><input data-k="pct" type="number" value="0" style="width:90px"></td><td><input type="checkbox" data-k="is_remainder"></td><td><input data-k="sort" type="number" value="${rules.length + 1}" style="width:70px"></td><td></td><td><button class="btn btn-primary btn-sm" data-radd>إضافة</button></td></tr>`, { max: false })}
      <p class="muted" style="font-size:12.5px">كل بند بنسبته من «الصافي للتوزيع». البنود اللي عليها علامة «من الباقي» بيتقسم عليها اللي فضل بالتساوي (زي المناصفة بين الشريكين).</p></div>`;
  const D = await computeMonth(m); D.adjustments = JSON.parse(sessionStorage['adj_' + m] || '[]');
  // الرواتب: بتتكتب هنا لكل شخص، وتتجمع وتنزل من قائمة الدخل كبند «الرواتب»
  const saved = await q(sb.from('month_closes').select('data').eq('month', m)).catch(() => []);
  D.salaries = JSON.parse(sessionStorage['sal_' + m] || 'null') || saved[0]?.data?.salaries || [];
  const base = { exp: D.totals.exp, list: D.expenses.filter(e => e.name !== 'الرواتب') };
  const applySal = () => { const t = D.salaries.reduce((a, x) => a + Number(x.v || 0), 0);
    D.expenses = t ? [...base.list, { name: 'الرواتب', v: t }].sort((x, y) => y.v - x.v) : base.list;
    D.totals.salaries = t; D.totals.exp = base.exp + t; D.totals.net = D.totals.sales - D.totals.purch - D.totals.exp; };
  applySal();
  const staff = S.people.filter(p => p.active && ['employee', 'accountant', 'driver', 'rep'].includes(p.kind));
  const salBox = () => { const g = id => D.salaries.find(x => x.id === id)?.v || '';
    return `<div class="page-section"><div class="section-title">الرواتب <small>(اكتب راتب كل واحد عن الشهر، وبتتجمع وتنزل من قائمة الدخل)</small><span class="sp"></span><b class="num">${money(D.totals.salaries)}</b></div>
      ${D.expenses.some(e => e.name === 'مرتبات') ? '<div class="alert alert-warn">فيه كمان مصروف «مرتبات» متسجل في المصروفات الشهر ده. اتأكد إنه مش نفس الرواتب عشان متتحسبش مرتين.</div>' : ''}
      ${table('<th>الاسم</th><th>النوع</th><th>الراتب</th>', staff.map(p => `<tr><td>${esc(p.name)}</td><td>${KIND_AR[p.kind]}</td><td><input type="number" min="0" data-sal="${p.id}" value="${g(p.id)}" style="width:130px" ${st === 'closed' ? 'disabled' : ''}></td></tr>`).join(''), { max: false, cls: 'xl' })}</div>`; };
  const draw = () => { $('#cbody').innerHTML = renderMonth(D, { editable: st !== 'closed' }) + salBox(); };
  draw();
  $('#cm').onchange = e => { sessionStorage.closeMonth = e.target.value + '-01'; SCREENS.close(el); };
  $('#cpr').onclick = () => printReport('التصفية الشهرية: ' + monthName(m), `من ${D.from} إلى ${D.to}`, $('#cbody').innerHTML);
  $('#cxl').onclick = () => exportExcel('تصفية ' + m.slice(0, 7), monthSheets(D));
  if ($('#cclose')) $('#cclose').onclick = async e => { const bt = e.currentTarget;
    if (!(await ask('قفل الشهر', `هيتحفظ ${monthName(m)} في مكتبة الشهور بالأرقام دي، و<b>أي حركة أو إلغاء بتاريخ في الشهر ده هيتمنع</b> لحد ما تفتحه تاني. صافي الربح <b class="num">${money(D.totals.net)}</b>.`, { ok: 'اقفل الشهر' }))) return;
    await busy(bt, async () => { await q(sb.rpc('close_month', { p_month: m, p_data: D, p_notes: null })); sessionStorage.removeItem('adj_' + m); sessionStorage.removeItem('sal_' + m); toast('اتقفل الشهر واتحفظ في المكتبة'); SCREENS.close(el); });
  };
  if ($('#creo')) $('#creo').onclick = async () => { const r = await ask('إعادة فتح الشهر', 'الشهر هيتفتح للتعديل. لما تخلص اقفله تاني عشان النسخة في المكتبة تتحدث. اكتب السبب:', { ok: 'افتح الشهر', danger: true, input: 'السبب' }); if (!r) return;
    await q(sb.rpc('reopen_month', { p_month: m, p_reason: r })); toast('اتفتح الشهر'); SCREENS.close(el); };
  el.addEventListener('change', e => { const i = e.target.dataset.sal; if (i == null) return; const id = +i, v = Number(e.target.value) || 0;
    D.salaries = D.salaries.filter(x => x.id !== id); if (v > 0) D.salaries.push({ id, name: byId(S.people, id)?.name || '', v });
    sessionStorage['sal_' + m] = JSON.stringify(D.salaries); applySal(); draw(); });
  el.addEventListener('click', async e => {
    if (e.target.closest('#adadd')) { const n = $('#adn').value.trim(), v = Number($('#adv').value); if (!n || !v) return toast('اكتب البيان والمبلغ', 'err'); D.adjustments.push({ name: n, v }); sessionStorage['adj_' + m] = JSON.stringify(D.adjustments); draw(); return; }
    const ad = e.target.closest('[data-adel]'); if (ad) { D.adjustments.splice(+ad.dataset.adel, 1); sessionStorage['adj_' + m] = JSON.stringify(D.adjustments); draw(); return; }
    const tr = e.target.closest('tr'); if (!tr || !e.target.closest('[data-rsv],[data-radd]')) return;
    const o = {}; $$('[data-k]', tr).forEach(i => o[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? Number(i.value) : i.value.trim());
    if (!o.name) return toast('اكتب الاسم', 'err');
    await busy(e.target.closest('button'), async () => { await q(tr.id === 'rnew' ? sb.from('profit_rules').insert(o) : sb.from('profit_rules').update(o).eq('id', +tr.dataset.rid)); toast('اتحفظ'); SCREENS.close(el); });
  });
};

// ---------- مكتبة الشهور ----------
SCREENS.library = async (el) => {
  const rows = await q(sb.from('month_closes').select('*').order('month', { ascending: false }));
  el.innerHTML = `<div class="page-section"><div class="section-title">الشهور المقفولة</div>
    ${rows.length ? `<div class="stats">${rows.map(r => `<div class="stat-card click ${r.status === 'closed' ? 's-ok' : 's-warn'}" data-m="${r.month}"><span class="lb">${monthName(r.month)} ${r.status === 'closed' ? '' : '(مفتوح للتعديل)'}</span><span class="v">${money(r.data?.totals?.net)}</span><span class="d">صافي الربح · اتقفل ${dt(r.closed_at)}</span></div>`).join('')}</div>`
      : empty('لسه مفيش شهور مقفولة', 'من «التصفية الشهرية» اختار الشهر واضغط «قفل الشهر وحفظه»', 'list')}</div><div id="lb"></div>`;
  el.onclick = e => { const c = e.target.closest('[data-m]'); if (!c) return; const r = rows.find(x => x.month === c.dataset.m), D = r.data;
    $$('[data-m]', el).forEach(x => x.classList.toggle('on', x === c));
    $('#lb').innerHTML = `<div class="page-header"><h2>${monthName(r.month)}</h2>${r.status === 'closed' ? badge('approved', 'مقفول') : badge('pending', 'اتفتح: ' + (r.reopen_reason || ''))}<span class="sp"></span>
      <button class="btn btn-info" id="lpr">${ico('print')} طباعة</button><button class="btn btn-secondary" id="lxl">Excel</button></div><div id="lbody">${renderMonth(D)}</div>`;
    $('#lpr').onclick = () => printReport('التصفية الشهرية: ' + monthName(r.month), `من ${D.from} إلى ${D.to} · محفوظة ${dt(r.closed_at)}`, $('#lbody').innerHTML);
    $('#lxl').onclick = () => exportExcel('تصفية ' + r.month.slice(0, 7), monthSheets(D)); };
};

// ---------- النسخ الاحتياطي على درايف ----------
SCREENS.backup = async (el) => {
  const { data: at } = await sb.rpc('backup_key_set_at');
  el.innerHTML = `<div class="page-section"><div class="section-title">${ico('db')} النسخ الاحتياطي على جوجل درايف</div>
    <p>كل ليلة الساعة 12 (على سيرفرات جوجل، مش محتاج اللاب يبقى مفتوح) بيتعمل على درايف بتاعك فولدر «برنامج الحسابات»، وجواه فولدر بتاريخ اليوم فيه <b>نسخة احتياطية كاملة</b> و<b>فواتير اليوم PDF</b>. ولو مساحة درايف عدّت 70% بيجيلك إيميل.</p>
    <div class="alert ${at ? 'alert-info' : 'alert-warn'}">${at ? 'مفتاح النسخ الاحتياطي متعمل ' + dt(at) : 'لسه مفيش مفتاح نسخ احتياطي'}</div>
    <button class="btn btn-primary" id="bk">${at ? 'عمل مفتاح جديد (القديم هيبطل)' : 'عمل مفتاح النسخ الاحتياطي'}</button><div id="bkout" style="margin-top:12px"></div></div>`;
  $('#bk').onclick = async e => { const bt = e.currentTarget;
    if (at && !(await ask('مفتاح جديد', 'السكربت اللي على درايف هيقف لحد ما تحط المفتاح الجديد فيه. تكمل؟', { ok: 'كمل', danger: true }))) return;
    await busy(bt, async () => {
      const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, '0')).join('');
      await q(sb.rpc('set_backup_key_hash', { p_hash: hash }));
      $('#bkout').innerHTML = `<div class="alert alert-warn">انسخ المفتاح ده دلوقتي وحطه في سكربت جوجل (خصائص النص البرمجي ← BACKUP_KEY). <b>مش هيظهر تاني</b>، والبرنامج مش بيحفظه.</div>
        <div class="row"><input id="bkv" value="${key}" readonly dir="ltr" style="font-family:monospace"><button class="btn btn-secondary" id="bkc" style="flex:0 0 auto">نسخ</button></div>`;
      $('#bkc').onclick = async () => { try { await navigator.clipboard.writeText(key); toast('اتنسخ'); } catch { $('#bkv').select(); } };
    });
  };
};

// ---------- المدير: اعتماد أسعار الجملة ----------
SCREENS.pricereq = async (el) => {
  const rs = await q(sb.from('price_requests').select('*').order('id', { ascending: false }).limit(100));
  const pend = rs.filter(r => r.status === 'pending'), done = rs.filter(r => r.status !== 'pending');
  // آخر سعر شراء فعلي قبل الفاتورة دي (من سجل المشتريات)
  const pl = pend.length ? await q(sb.from('purchase_lines').select('purchase_id,product_id,cost').in('product_id', [...new Set(pend.map(r => r.product_id))]).order('purchase_id', { ascending: false })) : [];
  const lastBuy = r => pl.find(l => l.product_id === r.product_id && (!r.purchase_id || l.purchase_id < r.purchase_id));
  // الصنف دلوقتي: أحمر لو السعر صفر، أو البيع مش أعلى من الجملة، أو مش ظاهر في ليستة البيع
  const nowTd = p => { if (!p) return '<td class="n">—</td><td class="n">—</td><td>—</td>'; const w = Number(p.wholesale_price || 0), s = Number(p.sale_price || 0), inL = p.active && p.pub_show && s > 0;
    return `<td class="n">${w ? money(w) : '<b class="text-danger">0.00</b>'}</td><td class="n">${!s ? '<b class="text-danger">مفيش</b>' : s <= w ? `<b class="text-danger" title="البيع مش أعلى من الجملة">${money(s)}</b>` : `<b>${money(s)}</b>`}</td><td style="white-space:nowrap">${inL ? '<b class="text-success">✓ فيها</b>' : '<b class="text-danger">✗ لا</b>'}</td>`; };
  const sup = r => { const pu = r.purchase_id; return pu ? `فاتورة شراء #${pu}` : '—'; };
  const val = (lb, v, big, color) => `<div><div class="muted" style="font-size:12px">${lb}</div><div class="num" style="font-size:${big ? 20 : 16}px;${big ? 'font-weight:700;' : ''}${color ? 'color:' + color : ''}">${v}</div></div>`;
  el.innerHTML = `<div class="alert alert-info">فاتورة الشراء بتتسجل والمخزون بيزيد على طول من غير ما تستنى. اللي بيستنى موافقتك بس هو تغيير سعر الجملة في القايمة. الكتاكيت والطيور سعرها بيتحدث لوحده.</div>
    <div class="section-title" style="font-size:17px">مستني موافقتك <small>(${pend.length})</small></div>
    ${pend.length ? `<div class="cols-3">${pend.map(r => { const p = prod(r.product_id), lb = lastBuy(r), ref = lb ? Number(lb.cost) : Number(r.old_price), d = r.new_price - ref, up = d > 0;
      const sp = Number(p?.sale_price || 0), margin = sp ? ((sp - r.new_price) / sp * 100) : null;
      return `<div class="page-section"><div class="section-title"><a href="#master/products/${r.product_id}" title="افتحه في الأصناف">${esc(p?.name)}</a> <small>${esc(p?.kind || '')}</small></div>
        <div class="row" style="text-align:center;margin-bottom:12px">
          ${val('كان مشتريه بـ', lb ? money(lb.cost) + `<br><small class="muted">فاتورة #${lb.purchase_id}</small>` : '<span class="faint" style="font-size:13px">لا يوجد شراء سابق</span>')}
          ${val('سعر الجملة في القايمة', Number(r.old_price) ? money(r.old_price) : '<span class="faint" style="font-size:13px">لا يوجد سعر سابق</span>')}
          ${val('الفاتورة دي بـ', money(r.new_price), true, ref ? (up ? 'var(--danger)' : 'var(--success)') : '')}</div>
        ${ref ? `<div class="alert ${up ? 'alert-danger' : 'alert-info'}" style="text-align:center">${d === 0 ? 'نفس السعر' : (up ? 'زيادة ' : 'نقص ') + `<b class="num">${money(Math.abs(d))}</b> (${Math.abs(d / ref * 100).toFixed(1)}%)`}</div>` : `<div class="alert alert-warn" style="text-align:center">صنف جديد: أول سعر شراء ليه</div>`}
        <div class="muted" style="font-size:12.5px;margin-bottom:8px">سعر البيع الحالي ${sp ? money(sp) : '—'}${margin != null ? ` · المكسب بالسعر الجديد <b class="${margin < 0 ? 'text-danger' : ''}">${margin.toFixed(1)}%</b>` : ''}<br>من ${sup(r)} · سجلها ${esc(uname(r.requested_by) || '—')} · ${dt(r.requested_at)}</div>
        <div class="form-group"><label>سعر الجملة اللي هيتعتمد</label><input type="number" value="${r.new_price}" data-p="${r.id}"></div>
        <div class="btn-row"><button class="btn btn-success" data-ok="${r.id}">${ico('check')} اعتماد</button><button class="btn btn-danger" data-no="${r.id}">رفض</button></div></div>`; }).join('')}</div>`
      : `<div class="page-section">${empty('مفيش طلبات مستنية', 'أي فاتورة شراء بسعر جملة مختلف هتظهر هنا', 'check')}</div>`}
    <div class="page-section"><div class="section-title">اللي اتحسم قبل كده <small>دوس على الصنف تفتحه في الأصناف</small></div>
    ${done.length ? table('<th>الصنف</th><th class="n">كان</th><th class="n">اتطلب</th><th class="n">اتعتمد</th><th class="n">الجملة دلوقتي</th><th class="n">سعر البيع</th><th>ليستة البيع</th><th>الحالة</th><th>إمتى</th>', done.map(r => `<tr class="click" data-go="${r.product_id}" title="افتحه في الأصناف"><td><a href="#master/products/${r.product_id}">${esc(prod(r.product_id)?.name)}</a></td><td class="n">${Number(r.old_price) ? money(r.old_price) : '—'}</td><td class="n">${money(r.new_price)}</td><td class="n">${r.final_price != null ? money(r.final_price) : '—'}</td>${nowTd(prod(r.product_id))}<td>${r.status === 'approved' ? badge('approved', 'اتعتمد') : badge('cancelled', 'اترفض')}</td><td class="num">${dt(r.decided_at)}</td></tr>`).join('')) : empty('لسه مفيش')}</div>`;
  el.onclick = async e => {
    const go = e.target.closest('[data-go]'); if (go && !e.target.closest('a')) { location.hash = '#master/products/' + go.dataset.go; return; }
    const b = e.target.closest('[data-ok],[data-no]'); if (!b) return;
    const ok = b.dataset.ok, id = +(ok || b.dataset.no);
    if (!ok && !(await ask('رفض السعر', 'سعر الجملة هيفضل زي ما هو. متأكد؟', { ok: 'رفض', danger: true }))) return;
    await busy(b, async () => { await q(sb.rpc('decide_price', { p_id: id, p_approve: !!ok, p_price: ok ? Number($(`[data-p="${id}"]`).value) : null }));
      toast(ok ? 'اتعتمد السعر' : 'اترفض'); await loadRefs(); SCREENS.pricereq(el); indicators(); });
  };
};

// ---------- المدير: لوحة التحكم ----------
SCREENS.dash = async (el) => {
  const t = today(), y = addDays(t, -1);
  const [appr, apprY, pend, preq, cb, sbal, audit] = await Promise.all([
    q(sb.from('invoices').select('id').eq('status', 'approved').eq('biz_date', t)),
    q(sb.from('invoices').select('id').eq('status', 'approved').eq('biz_date', y)),
    q(sb.from('invoices').select('*').eq('status', 'pending').order('id')),
    q(sb.from('price_requests').select('*').eq('status', 'pending')),
    q(sb.from('v_customer_balance').select('*')), q(sb.from('v_supplier_balance').select('*')),
    q(sb.from('audit_log').select('at,user_name,table_name,action,new_data').in('table_name', ['invoices', 'purchases', 'customer_payments', 'supplier_payments', 'price_requests']).order('id', { ascending: false }).limit(8)),
  ]);
  const allIds = [...appr, ...apprY].map(i => i.id);
  const tot = allIds.length ? await q(sb.from('v_invoice_totals').select('*').in('id', allIds)) : [];
  const sumT = (ids, k) => tot.filter(x => ids.some(i => i.id === x.id)).reduce((a, x) => a + Number(x[k]), 0);
  const sales = sumT(appr, 'total'), cost = sumT(appr, 'cost_total'), salesY = sumT(apprY, 'total'), profY = salesY - sumT(apprY, 'cost_total');
  const sum = a => a.reduce((s, x) => s + Number(x.balance), 0);
  const trend = (a, b) => b ? `<span class="${a >= b ? 'text-success' : 'text-danger'}">${a >= b ? '▲' : '▼'} ${Math.abs((a - b) / b * 100).toFixed(0)}% عن امبارح</span>` : (apprY.length ? '' : 'مفيش بيانات امبارح للمقارنة');
  let low = 0, out = 0, stale = 0; for (const s of S.stock.values()) { const [st] = stockState(s); if (st === 'low') low++; if (st === 'out' && s.min_qty > 0) out++; if (st === 'stale') stale++; }
  const AR = { invoices: 'فاتورة', purchases: 'فاتورة شراء', customer_payments: 'تحصيل', supplier_payments: 'سداد مورد', price_requests: 'سعر جملة' };
  const act = a => a.action === 'INSERT' ? 'إضافة' : a.new_data?.status ? (STATUS[a.new_data.status] || a.new_data.status) : 'تعديل';
  el.innerHTML = `<div class="page-header"><h2>صباح الخير، ${esc(S.me.full_name)}</h2><span class="muted">${longDate()}</span></div>
    <div class="stats">
      <div class="stat-card accent"><span class="lb">مبيعات النهارده</span><span class="v">${money(sales)}</span><span class="d">${appr.length} فاتورة معتمدة · ${trend(sales, salesY)}</span></div>
      <div class="stat-card s-ok"><span class="lb">مكسب النهارده (بيع − جملة)</span><span class="v text-success">${money(sales - cost)}</span><span class="d">${trend(sales - cost, profY)}</span></div>
      <div class="stat-card click s-warn" onclick="location.hash='approve'"><span class="lb">فواتير مستنية اعتماد</span><span class="v text-warning">${pend.length}</span><span class="d">دوس عشان تفتحها</span></div>
      <div class="stat-card click s-danger" onclick="location.hash='pricereq'"><span class="lb">أسعار جملة مستنية موافقتك</span><span class="v ${preq.length ? 'text-danger' : ''}">${preq.length}</span><span class="d">من فواتير الشراء</span></div>
      <div class="stat-card click s-info" onclick="location.hash='balances'"><span class="lb">كل اللي لينا</span><span class="v">${money(sum(netParties(cb, sbal).owed))}</span><span class="d">إجمالي اللي على العملاء</span></div>
      <div class="stat-card click" onclick="location.hash='balances'"><span class="lb">كل اللي علينا</span><span class="v">${money(sum(netParties(cb, sbal).weOwe))}</span><span class="d">إجمالي المستحق</span></div></div>
    ${preq.length || low || out ? `<div class="alert alert-warn">${[preq.length ? `${preq.length} طلب تغيير سعر جملة مستني موافقتك` : '', out ? `${out} صنف نفد من المخزون` : '', low ? `${low} صنف تحت حد الطلب` : ''].filter(Boolean).join(' · ')}</div>` : ''}
    <div id="dash-wa"></div>
    <div class="cols-3">
      <div class="page-section"><div class="section-title">فواتير مستنية اعتماد<span class="sp"></span><a href="#approve" class="btn btn-ghost btn-sm">الكل</a></div>
        ${pend.length ? pend.slice(0, 6).map(i => `<div class="list-row"><div class="grow"><b>${esc(icname(i))}</b><br><small>#${i.id} · ${esc(uname(i.created_by))} · ${tm(i.created_at)}</small></div>${stBadge('pending')}</div>`).join('') : empty('مفيش', '', 'check')}</div>
      <div class="page-section"><div class="section-title">أكتر العملاء مديونية</div>
        ${cb.filter(x => x.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 6).map(x => `<div class="list-row"><div class="grow">${esc(x.name)}</div><b class="num">${money(x.balance)}</b></div>`).join('') || empty('مفيش مديونيات')}</div>
      <div class="page-section"><div class="section-title">مستحق للموردين</div>
        ${sbal.filter(x => x.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 6).map(x => `<div class="list-row"><div class="grow">${esc(x.name)}</div><b class="num">${money(x.balance)}</b></div>`).join('') || empty('مفيش مستحقات')}</div>
      <div class="page-section"><div class="section-title">حالة المخزون<span class="sp"></span><a href="#stock" class="btn btn-ghost btn-sm">المخزون</a></div>
        <div class="list-row click" onclick="location.hash='stock/low'"><div class="grow">تحت حد الطلب</div>${badge('low', low)}</div>
        <div class="list-row"><div class="grow">نفد (وليه حد طلب)</div>${badge('out', out)}</div>
        <div class="list-row click" onclick="location.hash='stock/stale'"><div class="grow">رواكد (أكتر من 30 يوم)</div>${badge('stale', stale)}</div></div>
      <div class="page-section" style="grid-column:span 2"><div class="section-title">آخر العمليات<span class="sp"></span><a href="#audit" class="btn btn-ghost btn-sm">سجل التعديلات</a></div>
        ${audit.length ? audit.map(a => `<div class="list-row"><div class="avatar" style="width:28px;height:28px;font-size:12px">${esc((a.user_name || '؟')[0])}</div><div class="grow"><b>${esc(a.user_name || 'النظام')}</b> · ${act(a)} ${AR[a.table_name] || ''} ${a.new_data?.id ? '#' + a.new_data.id : ''}</div><small class="num">${dt(a.at)}</small></div>`).join('') : empty('لسه مفيش عمليات')}</div></div>`;
  waWho();
};

// =====================================================================
// لوحة متابعة المدير العام: ملخص كل حاجة، وكل كارت بيفتح التفاصيل (قراءة بس)
// =====================================================================
SCREENS.gm = async (el) => {
  await loadRefs();
  const t = today(), m1 = t.slice(0, 8) + '01';
  const [invM, pend, purM, expM, cb, sbal, cust, preq, edits, canc, drv] = await Promise.all([
    q(sb.from('invoices').select('id,customer_id,driver_id,biz_date,approver_name').eq('status', 'approved').gte('biz_date', m1).lte('biz_date', t)),
    q(sb.from('invoices').select('id,customer_id,created_at,created_by,discount').eq('status', 'pending')),
    q(sb.from('purchases').select('*').eq('status', 'posted').gte('purchase_date', m1).lte('purchase_date', t)),
    q(sb.from('expenses').select('id,item_id,amount,exp_date,vehicle_id').eq('status', 'posted').gte('exp_date', m1).lte('exp_date', t)),
    q(sb.from('v_customer_balance').select('*')), q(sb.from('v_supplier_balance').select('*')),
    sb.from('v_account_balance').select('*').eq('kind', 'custody').then(r => r.data || []),
    S.me.role === 'gm' ? [] : q(sb.from('price_requests').select('*').eq('status', 'pending')),
    sb.from('invoice_edits').select('*').gte('created_at', t + 'T00:00:00+02:00').then(r => r.data || []),
    q(sb.from('invoices').select('id,invoice_no,customer_id,cancel_reason').eq('status', 'cancelled').gte('created_at', addDays(t, -7) + 'T00:00:00+02:00')),
    sb.rpc('driver_day', { d: t }).then(r => r.data || []),
  ]);
  const ids = invM.map(i => i.id), pids = purM.map(p => p.id);
  const [tot, pl, items] = await Promise.all([ids.length ? q(sb.from('v_invoice_totals').select('*').in('id', ids)) : [], pids.length ? q(sb.from('purchase_lines').select('purchase_id,qty,cost').in('purchase_id', pids)) : [],
    q(sb.from('expense_items').select('id,name'))]);
  const totBy = new Map(tot.map(x => [x.id, x])), T = id => totBy.get(id) || { total: 0, cost_total: 0 };
  const invT = invM.filter(i => i.biz_date === t), purT = purM.filter(p => p.purchase_date === t);
  const sumI = xs => xs.reduce((a, i) => a + +T(i.id).total, 0), costI = xs => xs.reduce((a, i) => a + +T(i.id).cost_total, 0);
  const pTot = p => pSign(p) * pl.filter(l => l.purchase_id === p.id).reduce((a, l) => a + l.qty * l.cost, 0) - Number(p.discount || 0), sumP = xs => xs.reduce((a, p) => a + pTot(p), 0);
  const expT = expM.filter(x => x.exp_date === t), sumE = xs => xs.reduce((a, x) => a + (items.find(i => i.id === x.item_id)?.name === 'سلف' ? 0 : +x.amount), 0);
  const NP = netParties(cb, sbal), owed = NP.owed, weOwe = NP.weOwe, cOut = cust.filter(x => Math.abs(+x.balance) >= 0.01);
  let low = []; for (const s of S.stock.values()) { const [st] = stockState(s); if (st === 'low' || (st === 'out' && s.min_qty > 0)) low.push(s); }
  const dRem = [...new Set(drv.map(x => x.driver_id))].map(id => ({ id, l: drv.filter(x => x.driver_id === id).reduce((a, x) => a + +x.loaded, 0), s: drv.filter(x => x.driver_id === id).reduce((a, x) => a + +x.sold, 0), r: drv.filter(x => x.driver_id === id).reduce((a, x) => a + +x.remaining, 0) }));
  const profitM = sumI(invM) - costI(invM) - sumE(expM);
  const iname = id => items.find(i => i.id === id)?.name || '—';
  const group = (xs, key, val) => { const m = new Map(); xs.forEach(x => m.set(key(x), (m.get(key(x)) || 0) + val(x))); return [...m].sort((a, b) => b[1] - a[1]); };
  const list = (head, rows) => table(head, rows.join(''), { max: false });
  const C = [
    ['sales', 'مبيعات النهارده', money(sumI(invT)), `${invT.length} فاتورة · الشهر ${money(sumI(invM))}`, 's-ok'],
    ...(S.me.role === 'gm' ? [] : [['profit', 'مكسب الشهر (تقريبي)', money(profitM), 'بيع − تكلفة الجملة − مصروفات', profitM >= 0 ? 's-ok' : 's-danger']]),
    ['owed', 'لينا عند العملاء', money(owed.reduce((a, x) => a + +x.balance, 0)), `${owed.length} عميل`, 's-info'],
    ['weowe', 'علينا للموردين', money(weOwe.reduce((a, x) => a + +x.balance, 0)), `${weOwe.length} مورد`, 's-warn'],
    ['purch', 'مشتريات النهارده', money(sumP(purT)), `الشهر ${money(sumP(purM))}`, ''],
    ['exp', 'مصروفات الشهر', money(sumE(expM)), `النهارده ${money(sumE(expT))}`, 's-danger'],
    ['pend', 'فواتير مستنية اعتماد', pend.length, 'من المخزن', pend.length ? 's-warn' : ''],
    ['low', 'نواقص المخزن', low.length, 'تحت حد الطلب أو نفدت', low.length ? 's-danger' : ''],
    ['drv', 'المناديب النهارده', dRem.length, `معاهم ${fmt(dRem.reduce((a, x) => a + x.r, 0))} طير لسه`, ''],
    ['alerts', 'تنبيهات', preq.length + edits.length + canc.length, S.me.role === 'gm' ? 'تعديلات وإلغاءات' : 'أسعار وتعديلات وإلغاءات', (preq.length + edits.length + canc.length) ? 's-warn' : ''],
  ];
  const D = {
    sales: () => ['مبيعات النهارده', list('<th>العميل</th><th>المندوب</th><th class="n">الصافي</th>', invT.sort((a, b) => T(b.id).total - T(a.id).total).map(i => `<tr><td>${esc(icname(i))}</td><td>${esc(pname(i.driver_id) || '—')}</td><td class="n">${money(T(i.id).total)}</td></tr>`))
      + '<div class="section-title" style="margin-top:12px">الشهر حسب المندوب</div>' + list('<th>المندوب</th><th class="n">المبيعات</th>', group(invM, i => pname(i.driver_id) || 'من غير مندوب', i => +T(i.id).total).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v)}</td></tr>`))],
    profit: () => ['مكسب الشهر', `<div class="summary"><div class="r"><span>المبيعات</span><b class="num">${money(sumI(invM))}</b></div><div class="r"><span>تكلفة الجملة</span><b class="num">${money(costI(invM))}</b></div><div class="r"><span>مجمل الربح</span><b class="num">${money(sumI(invM) - costI(invM))}</b></div><div class="r"><span>المصروفات</span><b class="num">${money(sumE(expM))}</b></div><div class="r net"><span>الصافي التقريبي</span><b>${money(profitM)}</b></div></div><small class="muted">من أول الشهر لحد النهارده. الرقم النهائي في التصفية الشهرية.</small>`],
    owed: () => ['لينا عند العملاء', list('<th>العميل</th><th class="n">عليه</th>', owed.sort((a, b) => b.balance - a.balance).map(x => `<tr><td>${esc(x.name)}</td><td class="n">${money(x.balance)}</td></tr>`))],
    weowe: () => ['علينا للموردين', list('<th>المورد</th><th class="n">ليه</th>', weOwe.sort((a, b) => b.balance - a.balance).map(x => `<tr><td>${esc(x.name)}</td><td class="n">${money(x.balance)}</td></tr>`))],
    purch: () => ['مشتريات الشهر', list('<th>التاريخ</th><th>المورد</th><th class="n">الصافي</th>', purM.sort((a, b) => b.purchase_date.localeCompare(a.purchase_date)).map(p => `<tr><td class="num">${p.purchase_date}</td><td>${esc(byId(S.suppliers || [], p.supplier_id)?.name || '')}</td><td class="n">${money(pTot(p))}</td></tr>`))],
    exp: () => ['مصروفات الشهر حسب البند', list('<th>البند</th><th class="n">المبلغ</th>', group(expM, x => iname(x.item_id), x => +x.amount).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${money(v)}</td></tr>`))],
    pend: () => ['فواتير مستنية اعتماد', list('<th>#</th><th>العميل</th><th>أمين المخزن</th><th>إمتى</th>', pend.map(i => `<tr><td class="num">${i.id}</td><td>${esc(icname(i))}</td><td>${esc(uname(i.created_by))}</td><td class="num">${dt(i.created_at)}</td></tr>`))],
    low: () => ['نواقص المخزن', list('<th>الصنف</th><th class="n">المتاح</th><th class="n">حد الطلب</th>', low.map(s => `<tr><td>${esc(prod(s.product_id)?.name)}</td><td class="n">${fmt(s.available)}</td><td class="n">${fmt(s.min_qty)}</td></tr>`))],
    drv: () => ['المناديب النهارده', list('<th>المندوب</th><th class="n">حمّل</th><th class="n">باع</th><th class="n">باقي معاه</th>', dRem.map(x => `<tr><td>${esc(pname(x.id))}</td><td class="n">${fmt(x.l)}</td><td class="n">${fmt(x.s)}</td><td class="n"><b>${fmt(x.r)}</b></td></tr>`))],
    alerts: () => ['تنبيهات', (preq.length ? `<div class="section-title">أسعار جملة مستنية اعتماد (${preq.length})</div>` + list('<th>الصنف</th><th class="n">القديم</th><th class="n">الجديد</th>', preq.map(r => `<tr><td>${esc(prod(r.product_id)?.name)}</td><td class="n">${money(r.old_price)}</td><td class="n">${money(r.new_price)}</td></tr>`)) : '')
      + (edits.length ? `<div class="section-title" style="margin-top:12px">فواتير اتعدلت النهارده (${edits.length})</div>` + list('<th>النوع</th><th>مين</th><th>السبب</th><th class="n">قبل</th><th class="n">بعد</th>', edits.map(r => `<tr><td>${r.kind === 'sale' ? 'بيع' : 'شراء'} #${r.doc_id}</td><td>${esc(uname(r.created_by))}</td><td>${esc(r.reason)}${r.old_data?.supplier_id && r.old_data.supplier_id !== r.new_data?.supplier_id ? `<div class="muted">المورد: ${esc(r.old_data.supplier || '')} ← ${esc(r.new_data.supplier || '')}</div>` : ''}</td><td class="n">${money(r.old_total)}</td><td class="n">${money(r.new_total)}</td></tr>`)) : '')
      + (canc.length ? `<div class="section-title" style="margin-top:12px">فواتير اتلغت آخر 7 أيام (${canc.length})</div>` + list('<th>الفاتورة</th><th>العميل</th><th>السبب</th>', canc.map(i => `<tr><td class="num">${i.invoice_no || '#' + i.id}</td><td>${esc(icname(i))}</td><td>${esc(i.cancel_reason || '')}</td></tr>`)) : '')
      || empty('مفيش تنبيهات')],
  };
  el.innerHTML = `<div class="page-header"><h2>لوحة المتابعة</h2><span class="muted">${longDate()}</span><span class="sp"></span><button class="btn btn-secondary btn-sm" id="gmr">${ico('undo')} تحديث</button></div>
    <div class="gm-grid">${C.map(([k, lb, v, d, cls]) => `<div class="stat-card click ${cls}" data-gm="${k}"><span class="lb">${lb}</span><span class="v">${v}</span><span class="d">${d}</span></div>`).join('')}</div>
    <p class="muted" style="font-size:12px;margin-top:10px">دوس على أي كارت عشان تشوف التفاصيل.</p>`;
  $('#gmr').onclick = () => route();
  el.onclick = e => { const c = e.target.closest('[data-gm]'); if (!c) return; const [title, body] = D[c.dataset.gm]();
    modal({ wide: true, title, body, foot: `<button class="btn btn-info" id="gmp">${ico('print')} طباعة</button>` }, m => { $('#gmp', m).onclick = () => printReport(title, longDate(), body); }); };
};


// ---------- المدير: المستخدمين ----------
SCREENS.users = async (el) => {
  const us = await q(sb.from('profiles').select('*').order('created_at'));
  const last = await q(sb.from('audit_log').select('user_id,at').order('id', { ascending: false }).limit(2000)).catch(() => []);
  const lastAt = id => last.find(l => l.user_id === id)?.at;
  el.innerHTML = `<div class="split"><div class="page-section"><div class="section-title">المستخدمين <small>(${us.length})</small></div>
    ${table('<th>الاسم</th><th>اسم الدخول</th><th>الدور</th><th>الحالة</th><th>آخر نشاط</th><th></th>', us.map(u => `<tr><td><b>${esc(u.full_name)}</b></td><td dir="ltr" style="text-align:right">${esc(u.username)}</td><td>${ROLE[u.role]}</td>
      <td>${u.active ? badge('approved', 'شغال') : badge('cancelled', 'متوقف')}</td><td class="num">${dt(lastAt(u.id)) || '—'}</td>
      <td>${u.id !== S.me.id ? `<button class="btn btn-ghost btn-sm" data-tg="${u.id}">${u.active ? 'إيقاف' : 'تشغيل'}</button><button class="btn btn-ghost btn-sm" data-pw="${u.id}">كلمة سر جديدة</button>` : '<span class="faint">انت</span>'}</td></tr>`).join(''))}
    <div class="alert alert-info" style="margin-top:12px">كل دور بيشوف شاشاته بس: أمين المخزن (الفواتير والمخزون)، الحجوزات (فواتير اليوم والسواقين والطباعة)، المحاسب (الاعتماد والمشتريات والتحصيل والأرصدة)، خدمة العملاء (متابعة العملاء من غير مديونيات)، المدير (كل حاجة).</div></div>
    <div class="page-section sticky"><div class="section-title">${ico('plus')} مستخدم جديد</div>
      <div class="form-group"><label class="req">الاسم</label><input id="un"></div><div class="form-group"><label class="req">اسم الدخول (إنجليزي من غير مسافات)</label><input id="uu" dir="ltr"></div>
      <div class="form-group"><label>الدور</label><select id="ur">${Object.entries(ROLE).filter(([k]) => k !== 'reviewer').map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="form-group"><label class="req">كلمة السر (8 حروف على الأقل)</label><input id="up" type="password" autocomplete="new-password"></div>
      <button class="btn btn-primary btn-block" id="uadd">إضافة</button></div></div>`;
  const call = async body => { const { data, error } = await sb.functions.invoke('admin-users', { body }); if (error || data?.error) { toast(data?.error || error.message, 'err'); throw error || data; } return data; };
  $('#uadd').onclick = async e => { const bt = e.currentTarget;
    const u = $('#uu').value.trim().toLowerCase();
    if (!$('#un').value.trim()) return toast('اكتب الاسم', 'err');
    if (!/^[a-z0-9._-]{3,}$/.test(u)) return toast('اسم الدخول لازم يكون إنجليزي (3 حروف على الأقل)', 'err');
    if ($('#up').value.length < 8) return toast('كلمة السر قصيرة', 'err');
    await busy(bt, async () => { await call({ action: 'create', username: u, full_name: $('#un').value.trim(), role: $('#ur').value, password: $('#up').value }); toast('اتعمل المستخدم'); await loadRefs(); SCREENS.users(el); });
  };
  el.onclick = async e => {
    const tg = e.target.closest('[data-tg]')?.dataset.tg, pw = e.target.closest('[data-pw]')?.dataset.pw;
    if (tg) { const u = us.find(x => x.id === tg); if (u.active && !(await ask('إيقاف مستخدم', `${esc(u.full_name)} مش هيقدر يدخل البرنامج تاني لحد ما تشغله.`, { ok: 'إيقاف', danger: true }))) return;
      await q(sb.from('profiles').update({ active: !u.active }).eq('id', tg)); SCREENS.users(el); }
    if (pw) { const p = await ask('كلمة سر جديدة', 'اكتب كلمة السر الجديدة (8 حروف على الأقل):', { ok: 'تغيير', input: 'كلمة السر' }); if (!p) return; if (p.length < 8) return toast('كلمة السر قصيرة', 'err'); await call({ action: 'password', id: pw, password: p }); toast('اتغيرت كلمة السر'); }
  };
};

// ---------- المدير: سجل التعديلات ----------
const TBL_AR = { invoices: 'فواتير', invoice_lines: 'سطور فواتير', products: 'أصناف', customers: 'عملاء', suppliers: 'موردين', purchases: 'مشتريات', purchase_lines: 'سطور مشتريات', stock_moves: 'حركة مخزون', customer_payments: 'تحصيل', supplier_payments: 'سداد موردين', price_requests: 'أسعار جملة', bookings: 'حجوزات', booking_lines: 'سطور حجوزات', people: 'أشخاص', profiles: 'مستخدمين', vehicles: 'عربيات', warehouses: 'مخازن', crm_calls: 'مكالمات العملاء' };
const COL_AR = { status: 'الحالة', sale_price: 'سعر البيع', wholesale_price: 'سعر الجملة', qty: 'الكمية', price: 'السعر', discount: 'الخصم', driver_id: 'السواق', customer_id: 'العميل', name: 'الاسم', phone: 'التليفون', active: 'شغال', notes: 'ملاحظات', amount: 'المبلغ', cancel_reason: 'سبب الإلغاء', invoice_no: 'رقم الفاتورة', approver_name: 'المحاسب', min_qty: 'حد الطلب', opening_balance: 'رصيد افتتاحي' };
SCREENS.audit = async (el) => {
  const rows = await q(sb.from('audit_log').select('*').order('id', { ascending: false }).limit(500));
  let fu = '', ft = '', fd = '';
  const users = [...new Set(rows.map(r => r.user_name).filter(Boolean))];
  const SKIP = ['created_at', 'approved_at', 'approved_by', 'biz_date', 'merged_into', 'delivered_ack_at', 'delivered_ack_by', 'decided_at', 'decided_by', 'requested_at'];
  const diff = r => { if (!r.old_data) return '<span class="text-success">إضافة جديدة</span>';
    return Object.keys(r.new_data).filter(k => !SKIP.includes(k) && JSON.stringify(r.old_data[k]) !== JSON.stringify(r.new_data[k]))
      .map(k => `<b>${COL_AR[k] || k}:</b> <span class="text-danger">${esc(r.old_data[k] ?? '—')}</span> ← <span class="text-success">${esc(r.new_data[k] ?? '—')}</span>`).join('<br>') || '<span class="faint">تعديل داخلي</span>'; };
  el.innerHTML = `<div class="page-section"><div class="row"><div class="form-group"><label>المستخدم</label><select id="fu"><option value="">الكل</option>${users.map(u => `<option>${esc(u)}</option>`).join('')}</select></div>
    <div class="form-group"><label>نوع البيانات</label><select id="ft"><option value="">الكل</option>${Object.entries(TBL_AR).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="form-group"><label>اليوم</label><input type="date" id="fd"></div></div><div id="at"></div></div>`;
  const draw = () => {
    const rs = rows.filter(r => (!fu || r.user_name === fu) && (!ft || r.table_name === ft) && (!fd || new Date(r.at).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) === fd));
    $('#at').innerHTML = rs.length ? table('<th>إمتى</th><th>مين</th><th>العملية</th><th>فين</th><th>رقم</th><th>القديم ← الجديد</th>', rs.map(r => `<tr><td class="num">${dt(r.at)}</td><td>${esc(r.user_name || 'النظام')}</td><td>${r.action === 'INSERT' ? badge('approved', 'إضافة') : badge('info', 'تعديل')}</td><td>${TBL_AR[r.table_name] || r.table_name}</td><td class="num">${esc(r.row_id)}</td><td style="font-size:12.5px">${diff(r)}</td></tr>`).join(''),
      { foot: `<div class="tbl-foot"><span>${rs.length} عملية (آخر 500)</span></div>` }) : empty('مفيش عمليات بالفلتر ده');
  };
  $('#fu').onchange = e => { fu = e.target.value; draw(); }; $('#ft').onchange = e => { ft = e.target.value; draw(); }; $('#fd').onchange = e => { fd = e.target.value; draw(); };
  draw();
};

// ---------- خدمة العملاء (بدون مديونيات) ----------
const CHANNEL = { call: 'مكالمة', whatsapp: 'واتساب', visit: 'زيارة', other: 'أخرى' };
const OUTCOME = { ordered: 'طلب', will_order: 'هيطلب', no_answer: 'مردش', complaint: 'شكوى', not_interested: 'مش مهتم', other: 'أخرى' };
const OUT_BADGE = { ordered: 'approved', will_order: 'info', no_answer: 'stale', complaint: 'cancelled', not_interested: 'pending', other: 'stale' };
SCREENS.crm = async (el) => {
  const [invs, calls] = await Promise.all([
    q(sb.from('invoices').select('id,customer_id,biz_date').eq('status', 'approved').order('biz_date', { ascending: false }).limit(5000)),
    q(sb.from('crm_calls').select('*').order('call_at', { ascending: false }).limit(5000)),
  ]);
  const debt = await debtStatus();
  const last = new Map(), cnt = new Map(), lastCall = new Map(), nextF = new Map();
  invs.forEach(i => { if (!last.has(i.customer_id)) last.set(i.customer_id, i.biz_date); cnt.set(i.customer_id, (cnt.get(i.customer_id) || 0) + 1); });
  calls.forEach(c => { if (!lastCall.has(c.customer_id)) { lastCall.set(c.customer_id, c); if (c.next_follow_up) nextF.set(c.customer_id, c.next_follow_up); } });
  const t = today(), daysAgo = d => d ? Math.round((new Date(t) - new Date(String(d).slice(0, 10))) / 864e5) : null;
  const staff = S.profiles.filter(p => p.active && ['crm', 'manager'].includes(p.role));
  const all = S.customers.filter(c => c.active && !c.person_id).map(c => ({ c, last: last.get(c.id), n: cnt.get(c.id) || 0, gap: daysAgo(last.get(c.id)), call: lastCall.get(c.id), next: nextF.get(c.id), debt: debt.get(c.id) }));
  let mode = sessionStorage.crmMode || 'due', term = '', owner = '';
  const due = x => x.next && x.next <= t;
  const noContact = x => !x.call || daysAgo(x.call.call_at) >= 7;
  el.innerHTML = `<div class="stats">
    <div class="stat-card click s-danger" data-m="due"><span class="lb">متابعات النهارده</span><span class="v text-danger">${all.filter(due).length}</span><span class="d">مواعيد متابعة جت أو فاتت</span></div>
    <div class="stat-card click s-warn" data-m="stopped"><span class="lb">بقالهم 6 أيام أو أكتر مطلبوش</span><span class="v text-warning">${all.filter(x => x.gap >= 6).length}</span></div>
    <div class="stat-card click" data-m="nocontact"><span class="lb">محدش كلمهم من أسبوع</span><span class="v">${all.filter(noContact).length}</span></div>
    <div class="stat-card click s-ok" data-m="active"><span class="lb">طلبوا آخر 6 أيام</span><span class="v text-success">${all.filter(x => x.gap != null && x.gap < 6).length}</span></div></div>
    <div class="page-section"><div class="row" style="align-items:center"><div class="chips" style="margin:0;flex:0 0 auto">${[['due', 'متابعات النهارده'], ['stopped', 'وقفوا'], ['nocontact', 'محدش كلمهم'], ['active', 'الأنشط'], ['never', 'مطلبوش خالص'], ['debt', 'عليهم رصيد'], ['all', 'الكل']].map(([k, v]) => `<button class="chip" data-m="${k}">${v}</button>`).join('')}</div>
      <select id="co" style="flex:0 0 170px"><option value="">كل المسؤولين</option><option value="none">من غير مسؤول</option>${staff.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join('')}</select>
      <div class="search-box" style="flex:2">${ico('search')}<input id="cq" placeholder="بحث بالاسم أو التليفون" style="padding-inline-start:40px"></div></div><div id="ct" style="margin-top:12px"></div></div>`;
  const draw = () => {
    $$('.chip,.stat-card[data-m]', el).forEach(c => c.classList.toggle('on', c.dataset.m === mode));
    let rs = all.filter(x => (x.c.name + (x.c.phone || '')).includes(term) && (!owner || (owner === 'none' ? !x.c.crm_owner : x.c.crm_owner === owner)));
    if (mode === 'due') rs = rs.filter(due).sort((a, b) => a.next.localeCompare(b.next));
    else if (mode === 'stopped') rs = rs.filter(x => x.gap >= 6).sort((a, b) => b.gap - a.gap);
    else if (mode === 'nocontact') rs = rs.filter(noContact).sort((a, b) => (b.gap ?? 999) - (a.gap ?? 999));
    else if (mode === 'active') rs = rs.filter(x => x.gap != null && x.gap < 6).sort((a, b) => b.n - a.n);
    else if (mode === 'never') rs = rs.filter(x => x.gap == null);
    else if (mode === 'debt') rs = rs.filter(x => x.debt === true).sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1));
    else rs.sort((a, b) => (b.gap ?? -1) - (a.gap ?? -1));
    $('#ct').innerHTML = rs.length ? table('<th>م</th><th>العميل</th><th>التليفون</th><th>آخر طلب</th><th class="n">أيام من آخر طلب</th><th class="n">عدد الطلبات</th><th>آخر تواصل</th><th>المتابعة الجاية</th><th>المديونية</th><th>المسؤول</th>',
      rs.map((x, i) => `<tr class="click" data-id="${x.c.id}"><td class="idx">${i + 1}</td><td><b>${esc(x.c.name)}</b></td><td dir="ltr" class="num" style="text-align:right">${esc(x.c.phone || '—')}</td><td class="num">${x.last || '—'}</td>
      <td class="n">${x.gap == null ? '—' : x.gap >= 6 ? badge('pending', x.gap + ' يوم') : x.gap}</td><td class="n">${x.n}</td>
      <td>${x.call ? `${badge(OUT_BADGE[x.call.outcome], OUTCOME[x.call.outcome])} <small class="muted">${dt(x.call.call_at)}</small>` : '<span class="faint">ولا مرة</span>'}</td>
      <td class="num ${due(x) ? 'text-danger' : ''}">${x.next || '—'}</td><td>${debtBadge(x.debt)}</td><td>${esc(uname(x.c.crm_owner) || '—')}</td></tr>`).join(''), { cls: 'cards', foot: `<div class="tbl-foot"><span>${rs.length} عميل</span></div>` })
      : empty(mode === 'due' ? 'مفيش متابعات النهارده' : 'مفيش عملاء هنا', '', 'check');
    $$('#ct tbody tr').forEach(tr => tr.querySelectorAll('td').forEach((td, k) => td.dataset.l = $$('#ct th')[k]?.textContent || ''));
  };
  el.onclick = e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (m) { mode = sessionStorage.crmMode = m; draw(); return; }
    const tr = e.target.closest('tr[data-id]'); if (tr) crmCustomer(+tr.dataset.id, calls, () => SCREENS.crm(el));
  };
  $('#co').onchange = e => { owner = e.target.value; draw(); };
  $('#cq').oninput = e => { term = e.target.value.trim(); draw(); };
  draw();
};

// حالة المديونية بس (من غير مبالغ) لخدمة العملاء
async function debtStatus() {
  const { data, error } = await sb.rpc('crm_debt_status');
  return new Map(error ? [] : (data || []).map(r => [r.customer_id, r.has_debt]));
}
const debtBadge = d => d == null ? '<span class="faint">—</span>' : d ? badge('pending', 'عليه رصيد') : badge('approved', 'خالص');
async function crmCustomer(id, calls, after) {
  const c = byId(S.customers, id);
  const invs = await q(sb.from('invoices').select('id,biz_date').eq('customer_id', id).eq('status', 'approved').order('biz_date', { ascending: false }).limit(300));
  await ensureCustomers(invs.map(i => i.customer_id));
  const lines = invs.length ? await q(sb.from('invoice_lines').select('invoice_id,product_id,qty').in('invoice_id', invs.map(i => i.id)).eq('active', true)) : [];
  const byP = new Map(); lines.forEach(l => { const o = byP.get(l.product_id) || { qty: 0, n: 0 }; o.qty += Number(l.qty); o.n++; byP.set(l.product_id, o); });
  const mine = calls.filter(x => x.customer_id === id);
  const staff = S.profiles.filter(p => p.active && ['crm', 'manager'].includes(p.role));
  const canWrite = ['crm', 'manager'].includes(S.me.role);
  modal({ wide: true, title: `${esc(c.name)}`,
    body: `<div class="cust-card" style="margin:0 0 12px"><span>${ico('phone')} ${c.phone ? `<a href="tel:${esc(c.phone)}" dir="ltr">${esc(c.phone)}</a>` : '—'}</span><span>${esc(c.address || '')}</span><span>المندوب: ${esc(pname(c.rep_id) || '—')}</span><span>${invs.length} طلب · آخر طلب ${invs[0]?.biz_date || '—'}</span><span>المديونية: ${debtBadge((await debtStatus()).get(id))}</span></div>
      <div class="cols-2"><div>
        ${canWrite ? `<div class="section-title">${ico('plus')} تسجيل تواصل جديد</div>
        <div class="row"><div class="form-group"><label>النوع</label><select id="cch">${Object.entries(CHANNEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
          <div class="form-group"><label>النتيجة</label><select id="cout">${Object.entries(OUTCOME).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
        <div class="form-group"><label class="req">قالوا إيه</label><textarea id="csum" rows="3" placeholder="ملخص المكالمة"></textarea></div>
        <div class="row"><div class="form-group"><label>المتابعة الجاية</label><input type="date" id="cnext" value="${addDays(today(), 3)}"></div>
          <div class="form-group"><label>المسؤول عن العميل</label><select id="cown"><option value="">—</option>${staff.map(s => `<option value="${s.id}" ${s.id === c.crm_owner ? 'selected' : ''}>${esc(s.full_name)}</option>`).join('')}</select></div></div>
        <button class="btn btn-primary btn-block" id="csave">حفظ</button>` : ''}
        <div class="section-title" style="margin-top:16px">بياخد إيه</div>
        ${byP.size ? table('<th>الصنف</th><th class="n">إجمالي الكمية</th><th class="n">عدد المرات</th>', [...byP].sort((a, b) => b[1].n - a[1].n).map(([pid, o]) => `<tr><td>${esc(prod(pid)?.name)}</td><td class="n">${fmt(o.qty)}</td><td class="n">${o.n}</td></tr>`).join(''), { max: false }) : empty('لسه مطلبش')}</div>
      <div><div class="section-title">سجل التواصل <small>(${mine.length})</small></div>
        ${mine.length ? mine.map(x => `<div class="list-row" style="align-items:flex-start"><div class="avatar" style="width:30px;height:30px;font-size:12px">${esc((uname(x.user_id) || '؟')[0])}</div>
          <div class="grow"><div>${badge(OUT_BADGE[x.outcome], OUTCOME[x.outcome])} <small>${CHANNEL[x.channel]} · ${esc(uname(x.user_id))} · ${dt(x.call_at)}</small></div><div>${esc(x.summary || '')}</div>${x.next_follow_up ? `<small>المتابعة: ${x.next_follow_up}</small>` : ''}</div></div>`).join('') : empty('لسه محدش كلمه', '', 'phone')}</div></div>` },
  (m, close) => {
    if (!canWrite) return;
    $('#csave', m).onclick = async e => { const bt = e.currentTarget;
      const summary = $('#csum', m).value.trim(); if (!summary) { $('#csum', m).focus(); return toast('اكتب ملخص المكالمة', 'err'); }
      await busy(bt, async () => {
        await q(sb.from('crm_calls').insert({ customer_id: id, channel: $('#cch', m).value, outcome: $('#cout', m).value, summary, next_follow_up: $('#cnext', m).value || null, user_id: S.me.id }));
        const own = $('#cown', m).value || null;
        if (own !== (c.crm_owner || null)) { await q(sb.rpc('set_crm_owner', { p_customer: id, p_user: own })); c.crm_owner = own; }
        toast('اتسجل'); close(); after?.();
      });
    };
  });
}

// عجلة الماوس متغيرش الأرقام وإنت بتنزل في الصفحة (كمية/سعر بيتغير من غير ما تاخد بالك)
document.addEventListener('wheel', e => { const t = e.target; if (t instanceof HTMLInputElement && t.type === 'number' && t === document.activeElement) t.blur(); }, { passive: true });
window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
boot();
