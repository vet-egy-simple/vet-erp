// مطابقة سطور فاتورة المورد (المقرية من الصورة) بأصناف البرنامج. حساب بس، من غير شاشة ولا قاعدة بيانات.
const AR = '٠١٢٣٤٥٦٧٨٩';
export const latin = s => String(s ?? '').replace(/[٠-٩]/g, d => AR.indexOf(d)).replace(/٫/g, '.');
const UNIT = { مل: 'سم', ملي: 'سم', مللي: 'سم', ml: 'سم', cc: 'سم', cm: 'سم', سى: 'سم', لتر: 'لتر', ل: 'لتر', l: 'لتر', ك: 'كجم', كيلو: 'كجم', كجم: 'كجم', كج: 'كجم', kg: 'كجم', جم: 'جم', جرام: 'جم', ج: 'جم', g: 'جم', gm: 'جم', وات: 'وات', w: 'وات' };
const SYN = { بطرى: 'بيطري', بطري: 'بيطري', ترموميتر: 'ترمومتر', تيرمومتر: 'ترمومتر', سرنجات: 'سرنجه', نصف: 'نص', '1/2': 'نص' };
export const words = s => latin(s).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ڤ/g, 'ف')
  .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2').replace(/([\d.])([^\d.\s/%])/g, '$1 $2').replace(/([^\d.\s/])(\d)/g, '$1 $2').replace(/[()\[\]{}،,;:*+\-_|"'«»]/g, ' ').replace(/(^|\s)\.|\.(\s|$)/g, ' ')
  .split(/\s+/).filter(Boolean).map(w => UNIT[w] || SYN[w] || w);
const isNum = w => /^[\d./%]+$/.test(w), UN = new Set(Object.values(UNIT));
const grams = w => { const x = ` ${w} `, g = []; for (let i = 0; i < x.length - 1; i++) g.push(x.slice(i, i + 2)); return g; };
const sim = (a, b) => { if (a === b) return 1; if (isNum(a) || isNum(b) || UN.has(a) || UN.has(b)) return 0; const A = grams(a), B = grams(b), n = A.filter(g => B.includes(g)).length, d = 2 * n / (A.length + B.length); return d > .55 ? d : 0; };

export function makeMatcher(products) {
  const P = products.map(p => ({ p, w: [...new Set(words(p.name))] })), df = new Map();
  P.forEach(x => x.w.forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  const wt = w => UN.has(w) ? .4 : isNum(w) ? 1.6 : Math.log((P.length + 1) / ((df.get(w) || 0) + 1)) / Math.log(P.length + 1) + .35;
  return (name, cost) => {
    const q = [...new Set(words(name))]; if (!q.length) return [];
    const qn = q.filter(isNum);
    return P.map(({ p, w }) => {
      const cov = (A, B) => { let s = 0, t = 0; for (const a of A) { const k = wt(a); t += k; s += k * Math.max(0, ...B.map(b => sim(a, b))); } return t ? s / t : 0; };
      if (!q.some(a => !isNum(a) && !UN.has(a) && w.some(b => sim(a, b)))) return null;
      let s = .55 * cov(q, w) + .45 * cov(w, q);
      const wn = w.filter(isNum); if (qn.length && wn.length && !qn.some(n => wn.includes(n))) s *= .6;   // مقاس مختلف = صنف تاني
      // سعر بعيد قوي عن سعر الجملة: غالبًا صنف تاني (سرنجة بلاستيك 4 ج مش سرنجة فايبر 97 ج)
      const k = cost > 0 && p.wholesale_price > 0 ? cost / p.wholesale_price : 1; if (k > 2.5 || k < .4) s *= .7;
      return { p, s };
    }).filter(x => x && x.s > .3).sort((a, b) => b.s - a.s).slice(0, 4);
  };
}
// ok: متأكد · chk: راجعه · no: مش لاقيه
export function pickMatch(c) {
  if (!c.length || c[0].s < .5) return { st: 'no', p: null, alt: c.map(x => x.p) };
  const sure = c[0].s >= .82 && (!c[1] || c[0].s - c[1].s >= .06);
  return { st: sure ? 'ok' : 'chk', p: c[0].p, alt: c.slice(1).filter(x => x.s >= .4).map(x => x.p) };
}
const n = v => { const x = Number(v); return v == null || v === '' || !Number.isFinite(x) || x < 0 ? null : x; };
const r2 = x => Math.round(x * 100) / 100;
// السطر: السعر بعد خصم السطر، وأي حاجة مش راكبة على بعضها بتتكتب ملحوظة
export function readLine(l) {
  const qty = n(l.qty), price = n(l.price), total = n(l.total), bonus = n(l.bonus), notes = []; let cost = price;
  if (l.unsure) notes.push('الخط مش واضح');
  if (!qty) notes.push('الكمية مش مقرية');
  if (price == null && qty && total) { cost = r2(total / qty); notes.push('السعر محسوب من القيمة'); }
  else if (price == null) notes.push('السعر مش مقري');
  else if (qty && total != null && Math.abs(qty * price - total) > Math.max(1, total * .005)) {
    if (l.line_discount && total < qty * price) { cost = r2(total / qty); notes.push(`السعر ${price} وبعد خصم السطر ${cost}`); }
    else notes.push(`${qty} × ${price} مش بتساوي ${total}`);
  }
  if (bonus) notes.push(`فيه بونص ${bonus} مش محسوب في الكمية`);
  return { qty, cost, notes };
}
export const isoDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(latin(s).trim()); return m && !Number.isNaN(Date.parse(m[0])) ? m[0] : ''; };
export const isoMonth = s => (/^(\d{4}-(0[1-9]|1[0-2]))/.exec(latin(s).trim()) || [])[1] || '';
