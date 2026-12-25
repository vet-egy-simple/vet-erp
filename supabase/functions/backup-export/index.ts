// تصدير للنسخ الاحتياطي على درايف (بيستدعيه سكربت جوجل كل ليلة).
// الحماية: مفتاح نسخ احتياطي بيعمله المدير من البرنامج؛ القاعدة بتحفظ بصمته (SHA-256) بس.
//   ?what=backup                 → كل الجداول JSON
//   ?what=invoices&date=YYYY-MM-DD → فواتير اليوم المعتمدة بكل تفاصيلها (عشان الـ PDF)
//   ?what=ping                   → يحافظ على المشروع صاحي
//   POST ?what=prices  body {items:[{name,price}]} → تحديث أسعار البيع من شيت قائمة الأسعار
import { createClient } from 'npm:@supabase/supabase-js@2';

const TABLES = ['profiles', 'warehouses', 'people', 'vehicles', 'products', 'customers', 'suppliers', 'bookings', 'booking_lines',
  'invoices', 'invoice_lines', 'purchases', 'purchase_lines', 'price_requests', 'stock_moves', 'customer_payments', 'supplier_payments',
  'crm_calls', 'expense_items', 'expenses', 'cash_vouchers', 'accounts', 'account_transfers', 'profit_rules', 'month_closes', 'audit_log',
  'driver_moves', 'driver_closes', 'driver_cash', 'invoice_edits', 'person_moves', 'price_sync_log',
  'day_closes', 'day_carry', 'fuel_logs', 'held_items', 'held_item_events', 'party_transfers', 'attachments', 'app_settings'];
// كل جداول البرنامج ما عدا app_secrets (بصمة المفتاح) وpublic_links (توكن اللينك العام). أي جدول جديد لازم يتضاف هنا.
// الجداول اللي مفيهاش عمود id بتترتب بعمود تاني.
const ORDER: Record<string, string> = { day_carry: 'biz_date', app_settings: 'key' };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-key' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
const sha256 = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map(b => b.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const u = new URL(req.url), what = u.searchParams.get('what') || 'ping';
  const key = req.headers.get('x-backup-key') || '';
  const { data: s } = await db.from('app_secrets').select('value').eq('key', 'backup_key_sha256').maybeSingle();
  if (!s || !key || (await sha256(key)) !== s.value) return json({ error: 'مفتاح النسخ الاحتياطي غلط' }, 401);

  const all = async (t: string, f?: (q: any) => any) => {
    const out: any[] = [];
    for (let from = 0; ; from += 1000) {
      let q = db.from(t).select('*').order(ORDER[t] || 'id').range(from, from + 999);
      if (f) q = f(q);
      const { data, error } = await q;
      if (error) throw new Error(t + ': ' + error.message);
      out.push(...data); if (data.length < 1000) return out;
    }
  };

  try {
    if (what === 'ping') { await db.from('profiles').select('id', { head: true, count: 'exact' }); return json({ ok: true, at: new Date().toISOString() }); }
    if (what === 'backup') {
      const res: Record<string, unknown> = { exported_at: new Date().toISOString() };
      const missing: string[] = [];
      for (const t of TABLES) { try { res[t] = await all(t); } catch (e) { missing.push(t + ': ' + String((e as Error).message || e)); } }
      res.counts = Object.fromEntries(TABLES.filter(t => Array.isArray(res[t])).map(t => [t, (res[t] as unknown[]).length]));
      if (missing.length) res.missing = missing;
      return json(res);
    }
    if (what === 'invoices') {
      const d = u.searchParams.get('date') || new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
      const invs = await all('invoices', q => q.eq('status', 'approved').eq('biz_date', d));
      const ids = invs.map(i => i.id);
      // دفعات + ترقيم صفحات (all): Supabase بيقطع أي رد عند 1000 سطر من غير خطأ، فيوم كبير كان ممكن أصناف تنقص من الـ PDF (23/12)
      const pick = async (t: string, col: string, vals: any[]) => { const out: any[] = [];
        for (let i = 0; i < vals.length; i += 100) out.push(...await all(t, q => q.in(col, vals.slice(i, i + 100)))); return out; };
      const lines = (await pick('invoice_lines', 'invoice_id', ids)).filter((l: any) => l.active);
      const pays = (await pick('customer_payments', 'invoice_id', ids)).filter((p: any) => p.status === 'posted');
      const customers = await pick('customers', 'id', [...new Set(invs.map(i => i.customer_id))]);
      const products = await pick('products', 'id', [...new Set(lines.map((l: any) => l.product_id))]);
      const people = (await all('people')).map((p: any) => ({ id: p.id, kind: p.kind, name: p.name, phone: p.phone }));
      return json({ date: d, invoices: invs, lines, payments: pays, customers, products, people });
    }
    if (what === 'prices' && req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const items = Array.isArray(body?.items) ? body.items.slice(0, 5000) : [];
      if (!items.length) return json({ error: 'مفيش أصناف' }, 400);
      const { data, error } = await db.rpc('sync_sale_prices', { p_items: items });
      if (error) throw new Error(error.message);
      return json(data);
    }
    return json({ error: 'طلب غير معروف' }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});
