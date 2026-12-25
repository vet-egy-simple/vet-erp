// إدارة اليوزرات: المدير بس يقدر يعمل يوزر أو يغيّر كلمة سر.
// بيستخدم مفتاح الخدمة اللي Supabase بيحطه تلقائي في الـ function (مش موجود في الكود).
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMAIN = 'vet-erp.local';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const b = await req.json();

  // إعداد أول مرة: إنشاء المدير من صفحة البرنامج، ومسموح بس طالما مفيش ولا يوزر
  if (b.action === 'bootstrap') {
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true });
    if ((count ?? 1) > 0) return json({ error: 'البرنامج متجهز قبل كده' }, 403);
    const username = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(username)) return json({ error: 'اسم دخول غلط' }, 400);
    if (String(b.password || '').length < 8) return json({ error: 'كلمة السر قصيرة' }, 400);
    const { data, error } = await admin.auth.admin.createUser({ email: `${username}@${DOMAIN}`, password: b.password, email_confirm: true });
    if (error) return json({ error: error.message }, 400);
    const { error: e2 } = await admin.from('profiles').insert({ id: data.user.id, username, full_name: b.full_name || 'المدير', role: 'manager' });
    if (e2) return json({ error: e2.message }, 400);
    return json({ ok: true });
  }

  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ error: 'لازم تسجل دخول' }, 401);
  const { data: me } = await admin.from('profiles').select('role,active').eq('id', user.id).single();
  if (!me || me.role !== 'manager' || !me.active) return json({ error: 'المدير بس' }, 403);

  if (b.action === 'create') {
    const username = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(username)) return json({ error: 'اسم دخول غلط' }, 400);
    if (!['manager', 'accountant', 'warehouse', 'bookings', 'crm', 'reviewer','gm'].includes(b.role)) return json({ error: 'دور غلط' }, 400);
    if (String(b.password || '').length < 8) return json({ error: 'كلمة السر قصيرة' }, 400);
    const { data, error } = await admin.auth.admin.createUser({ email: `${username}@${DOMAIN}`, password: b.password, email_confirm: true });
    if (error) return json({ error: error.message }, 400);
    const { error: e2 } = await admin.from('profiles').insert({ id: data.user.id, username, full_name: b.full_name || username, role: b.role });
    if (e2) return json({ error: e2.message }, 400);
    return json({ ok: true });
  }
  // التبديل لمستخدم تاني (المدير بس): بيرجع رمز دخول لمرة واحدة، من غير أي كلمة سر، وبيتسجل في سجل التعديلات
  if (b.action === 'impersonate') {
    const { data: t } = await admin.from('profiles').select('id,full_name,active').eq('id', b.id).single();
    if (!t || !t.active) return json({ error: 'اليوزر ده مش موجود أو متوقف' }, 400);
    const { data: tu, error: e1 } = await admin.auth.admin.getUserById(t.id);
    if (e1 || !tu?.user?.email) return json({ error: 'مقدرتش ألاقي اليوزر' }, 400);
    const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: tu.user.email });
    if (error) return json({ error: error.message }, 400);
    const { data: mp } = await admin.from('profiles').select('full_name').eq('id', user.id).single();
    await admin.from('audit_log').insert({ user_id: user.id, user_name: mp?.full_name || 'المدير', table_name: 'profiles', row_id: t.id, action: 'SWITCH', new_data: { switched_to: t.full_name } });
    return json({ token_hash: data.properties.hashed_token });
  }
  if (b.action === 'password') {
    if (String(b.password || '').length < 8) return json({ error: 'كلمة السر قصيرة' }, 400);
    const { error } = await admin.auth.admin.updateUserById(b.id, { password: b.password });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }
  return json({ error: 'عملية مش معروفة' }, 400);
});
