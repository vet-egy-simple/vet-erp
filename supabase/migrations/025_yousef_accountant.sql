-- 025: يوسف يرجع محاسب عادي (دور المراجع اتلغى من الاستخدام، والدوال القديمة باقية من غير مسح)
update public.profiles set role = 'accountant' where role = 'reviewer';
-- أي طلبات رجوع قديمة من المراجع مستنية: تتشال عشان الفواتير ترجع عادي في قايمة الاعتماد
update public.invoices set return_requested_at = null, return_requested_by = null
 where status = 'pending' and return_requested_at is not null;
