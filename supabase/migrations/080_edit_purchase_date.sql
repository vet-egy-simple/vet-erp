-- 080: تعديل تاريخ فاتورة الشراء. التاريخ بيتغير في الفاتورة وحركات المخزون بتاعتها والدفعة اللي اتدفعت معاها بنفس تاريخها.
create or replace function public.edit_purchase_date(p_id bigint, p_date date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare pu purchases; t numeric; rsn text := trim(coalesce(p_reason, ''));
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'اكتب سبب التعديل'; end if;
  if p_date is null or p_date > cairo_today() then raise exception 'راجع تاريخ الفاتورة'; end if;
  select * into pu from purchases where id = p_id for update;
  if pu.id is null or pu.status <> 'posted' then raise exception 'فاتورة الشراء دي مش موجودة أو اتلغت'; end if;
  if pu.purchase_date = p_date then return; end if;
  if is_month_closed(pu.purchase_date) or is_month_closed(p_date) then raise exception 'الشهر مقفول، مينفعش تغيّر التاريخ منه أو ليه'; end if;
  update purchases set purchase_date = p_date where id = p_id;
  update stock_moves set move_date = p_date where ref_type = 'purchase' and ref_id = p_id and move_date = pu.purchase_date;
  update supplier_payments set pay_date = p_date where purchase_id = p_id and status = 'posted' and party_xfer_id is null and pay_date = pu.purchase_date;
  select coalesce(sum(qty * cost), 0) - coalesce(pu.discount, 0) into t from purchase_lines where purchase_id = p_id and not removed;
  insert into invoice_edits(kind, doc_id, reason, old_data, new_data, old_total, new_total)
  values ('purchase', p_id, rsn, jsonb_build_object('purchase_date', pu.purchase_date), jsonb_build_object('purchase_date', p_date), t, t);
end $$;
revoke all on function public.edit_purchase_date(bigint, date, text) from public, anon;
grant execute on function public.edit_purchase_date(bigint, date, text) to authenticated;
