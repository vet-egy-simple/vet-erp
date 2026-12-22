-- 064: إلغاء مرتجع المورد أو فاتورة الشراء (22/12) — كانوا الحركتين الوحيدتين اللي ملهمش إلغاء.
-- مفيش مسح: الحالة بتبقى «ملغية» والمخزن بيرجع بحركة عكسية بنفس التاريخ والنوع، ورصيد المورد بيتظبط لوحده (v_supplier_balance بيحسب posted بس).
create or replace function public.cancel_purchase(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare pu purchases; rsn text := trim(coalesce(p_reason, '')); lbl text; sp record;
begin
  perform require_role('manager','accountant');
  if rsn = '' then raise exception 'لازم تكتب السبب'; end if;
  select * into pu from purchases where id = p_id for update;
  if pu.id is null or pu.status <> 'posted' then raise exception 'الفاتورة دي مش موجودة أو اتلغت قبل كده'; end if;
  if is_month_closed(pu.purchase_date) then raise exception 'الشهر ده مقفول'; end if;
  if not pu.is_return then
    -- المرتجع متسجل باسم الفاتورة الأصلية (purchaseReturn في app.js)
    lbl := 'مرتجع ' || coalesce(nullif(pu.supplier_invoice_no, ''), '#' || p_id);
    if exists (select 1 from purchases where is_return and status = 'posted' and supplier_id = pu.supplier_id and supplier_invoice_no = lbl) then
      raise exception 'في مرتجع للمورد على الفاتورة دي، الغي المرتجع الأول'; end if;
  end if;
  lbl := case when pu.is_return then 'إلغاء مرتجع للمورد: ' else 'إلغاء فاتورة شراء: ' end || rsn;
  insert into stock_moves(product_id, warehouse_id, qty, ref_type, ref_id, expiry, batch, move_date, note)
  select product_id, warehouse_id, -sum(qty), ref_type, ref_id, expiry, batch, move_date, lbl
    from stock_moves
   where ref_id = p_id and ref_type = case when pu.is_return then 'purchase_return' else 'purchase' end
   group by product_id, warehouse_id, ref_type, ref_id, expiry, batch, move_date
  having sum(qty) <> 0;
  -- السداد المدفوع مع الفاتورة بيتلغي معاها، فالفلوس بترجع للخزنة
  for sp in select id from supplier_payments where purchase_id = p_id and status = 'posted' order by id loop
    if exists (select 1 from supplier_payments where id = sp.id and status = 'posted') then perform cancel_payment('supplier', sp.id, lbl); end if;
  end loop;
  -- طلب تغيير سعر الجملة اللي لسه مستني وجاي من الفاتورة دي ملوش لازمة
  update price_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now() where purchase_id = p_id and status = 'pending';
  update purchases set status = 'cancelled', cancel_reason = rsn where id = p_id;
end $$;
revoke all on function public.cancel_purchase(bigint, text) from public, anon;
grant execute on function public.cancel_purchase(bigint, text) to authenticated;
