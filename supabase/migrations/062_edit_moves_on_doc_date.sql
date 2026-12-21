-- 062: حركة المخزن اللي بتطلع من تعديل فاتورة (بيع أو شراء) تتسجل بتاريخ الفاتورة نفسها
-- مش بتاريخ يوم التعديل، عشان تقرير «حركة صنف» لفترة الفاتورة يبين الكمية الجديدة.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.edit_sale_invoice(bigint,jsonb)'::regprocedure);
  if position('cairo_today(), ''تعديل فاتورة: ''' in d) = 0 then raise exception 'edit_sale_invoice: النص المتوقع مش موجود'; end if;
  execute replace(d, 'cairo_today(), ''تعديل فاتورة: ''', 'inv.biz_date, ''تعديل فاتورة: ''');

  d := pg_get_functiondef('public.edit_purchase(bigint,jsonb)'::regprocedure);
  if position('cairo_today(), ''تعديل فاتورة شراء: ''' in d) = 0 then raise exception 'edit_purchase: النص المتوقع مش موجود'; end if;
  execute replace(d, 'cairo_today(), ''تعديل فاتورة شراء: ''', 'pu.purchase_date, ''تعديل فاتورة شراء: ''');
end $$;

-- تصحيح الحركات القديمة اللي اتسجلت بتاريخ التعديل
update stock_moves m set move_date = i.biz_date
  from invoices i
 where m.ref_type = 'sale' and i.id = m.ref_id and m.note like 'تعديل فاتورة:%' and m.move_date <> i.biz_date;
update stock_moves m set move_date = pu.purchase_date
  from purchases pu
 where m.ref_type = 'purchase' and pu.id = m.ref_id and m.note like 'تعديل فاتورة شراء:%' and m.move_date <> pu.purchase_date;
