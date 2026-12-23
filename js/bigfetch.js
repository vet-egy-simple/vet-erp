// Supabase بيرجّع 1000 سطر بالكتير في الطلب الواحد (حتى لو limit أكبر) ومن غير أي خطأ، فأي إجمالي على أكتر من كده كان بيطلع ناقص (23/12).
// هنا كل قراءة بتوصل للسقف بتتكمّل صفحات لحد آخر سطر، من غير حد أقصى. وقايمة أرقام طويلة (in) بتتقسم عشان طول الرابط.
// ده تحت كل البرنامج (createClient)، فأي شاشة جديدة بتستفيد لوحدها.
const PAGE = 1000, IN_MAX = 100, PARALLEL = 6;
const KEYS = ['id', 'customer_id', 'product_id'];   // عمود ترتيب ثابت بين الصفحات (الـ views مفيهاش id)
const RPC_READ = { crm_debt_status: 'customer_id', special_prices: 'id', invoice_prev_balances: 'id' };   // دوال قراءة بس بترجّع سطور كتير
const keyOf = new Map();

export function makeBigFetch(base = (...a) => fetch(...a)) {
  const jsonRes = (rows, res) => new Response(JSON.stringify(rows), { status: 200, statusText: res.statusText, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  const count = async res => { const m = /^(\d+)-(\d+)\//.exec(res.headers.get('content-range') || ''); if (m) return m[2] - m[1] + 1; const d = await res.clone().json(); return Array.isArray(d) ? d.length : 0; };

  async function paged(url, init, table, rpcKey) {
    const first = await base(url.href, init);
    const cap = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : Infinity;
    if (!first.ok || cap <= PAGE || await count(first) < PAGE) return first;
    const order = url.searchParams.get('order'), has = k => (order || '').split(',').some(o => o.split('.')[0] === k);
    const page = (from, key) => { const u = new URL(url.href); if (key && !has(key)) u.searchParams.set('order', order ? `${order},${key}.asc` : `${key}.asc`);
      u.searchParams.set('offset', from); u.searchParams.set('limit', Math.min(PAGE, cap - from)); return base(u.href, init); };
    // الصفحة الأولى بتتقري تاني بترتيب ثابت، عشان مفيش سطر يتكرر أو يضيع بين الصفحات
    let key, res;
    for (key of rpcKey ? [rpcKey] : keyOf.has(table) ? [keyOf.get(table)] : [...KEYS, null]) {
      res = await page(0, key); if (res.ok) { keyOf.set(table, key); break; }
      if ((await res.clone().json().catch(() => ({}))).code !== '42703') return res;
    }
    if (!res.ok) return res;
    const rows = await res.json();
    for (let from = PAGE, more = rows.length === PAGE; more && from < cap;) {
      const froms = []; for (let i = 0; i < PARALLEL && from < cap; i++, from += PAGE) froms.push(from);
      const rs = await Promise.all(froms.map(f => page(f, key))), bad = rs.find(r => !r.ok); if (bad) return bad;
      for (const r of rs) { const d = await r.json(); for (const x of d) rows.push(x); if (d.length < PAGE) more = false; }
    }
    return jsonRes(rows, first);
  }

  return async (input, init = {}) => {
    const href = typeof input === 'string' ? input : input?.href, method = (init.method || 'GET').toUpperCase();
    const m = href && /\/rest\/v1\/(rpc\/)?([a-z0-9_]+)(\?|$)/i.exec(href), rpcKey = m?.[1] && RPC_READ[m[2]];
    if (!m || (m[1] ? !(rpcKey && method === 'POST') : method !== 'GET')) return base(input, init);
    const url = new URL(href), sp = url.searchParams, H = new Headers(init.headers || {});
    if (/pgrst\.object/.test(H.get('accept') || '') || H.has('range') || sp.has('offset')) return base(input, init);
    // in بقايمة طويلة: دفعات. الترتيب بيترجع بس لو كان بـ id
    const ord = sp.get('order'), idOrd = /^id(\.(asc|desc))?$/.exec(ord || '');
    if (!rpcKey && !sp.has('limit') && (!ord || idOrd)) for (const [col, v] of sp) {
      const inn = /^in\.\(([\w,-]+)\)$/.exec(v), ids = inn ? [...new Set(inn[1].split(','))] : []; if (ids.length <= IN_MAX) continue;
      const parts = []; for (let i = 0; i < ids.length; i += IN_MAX) { const u = new URL(url.href); u.searchParams.set(col, `in.(${ids.slice(i, i + IN_MAX).join(',')})`); parts.push(u); }
      const rows = []; let last;
      for (let i = 0; i < parts.length; i += PARALLEL) {
        const rs = await Promise.all(parts.slice(i, i + PARALLEL).map(u => paged(u, init, m[2]))), bad = rs.find(r => !r.ok); if (bad) return bad;
        for (const r of rs) for (const x of await r.json()) rows.push(x); last = rs[0];
      }
      if (idOrd && rows[0] && 'id' in rows[0]) rows.sort((a, b) => (a.id - b.id) * (idOrd[2] === 'desc' ? -1 : 1));
      return jsonRes(rows, last);
    }
    return paged(url, init, m[2], rpcKey);
  };
}
