-- سجل الحركات أخف: التعديل بيسجل اللي اتغير بس (قبل/بعد) + id وstatus وsale_price اللي الشاشات بتقراهم.
-- التعديل اللي مغيرش حاجة مش بيتسجل. الإضافة والإلغاء زي ما هم، والسجل القديم مش بيتلمس.
create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare uname text; o jsonb; n jsonb; o2 jsonb; n2 jsonb;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    if o = n then return new; end if;
    select jsonb_object_agg(k.key, o -> k.key), jsonb_object_agg(k.key, k.value) into o2, n2
      from jsonb_each(n) k
     where (o -> k.key) is distinct from k.value or k.key in ('id', 'status', 'sale_price');
    o := o2; n := n2;
  end if;
  select full_name into uname from public.profiles where id = auth.uid();
  insert into public.audit_log(user_id, user_name, table_name, row_id, action, old_data, new_data)
  values (auth.uid(), uname, tg_table_name,
          coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id', ''),
          tg_op, o, n);
  return new;
end $function$;
