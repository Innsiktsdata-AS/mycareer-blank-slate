-- Compare approved catalog metadata only. No application rows.
WITH targets AS (
 SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('job_leads','ai_integrations','career_material_intakes','career_material_attachments','email_connections','email_job_sources','imported_job_emails','inbound_email_deliveries','inbound_email_delivery_attempts')
), items AS (
 SELECT concat_ws('|',relname,relowner::regrole,relrowsecurity,relforcerowsecurity,relacl) v FROM pg_class WHERE oid IN (SELECT oid FROM targets)
 UNION ALL SELECT concat_ws('|',attrelid::regclass,attname,format_type(atttypid,atttypmod),attnotnull,attacl,pg_get_expr(adbin,adrelid))
 FROM pg_attribute LEFT JOIN pg_attrdef ON attrelid=adrelid AND attnum=adnum WHERE attrelid IN (SELECT oid FROM targets) AND attnum>0 AND NOT attisdropped
 UNION ALL SELECT concat_ws('|',conrelid::regclass,pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid IN (SELECT oid FROM targets) OR confrelid IN (SELECT oid FROM targets)
 UNION ALL SELECT pg_get_indexdef(indexrelid) FROM pg_index WHERE indrelid IN (SELECT oid FROM targets)
 UNION ALL SELECT pg_get_triggerdef(oid) FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM targets) AND NOT tgisinternal
 UNION ALL SELECT concat_ws('|',tablename,policyname,permissive,roles,cmd,qual,with_check) FROM pg_policies WHERE schemaname='public' AND tablename IN ('job_leads','ai_integrations','career_material_intakes','career_material_attachments','email_connections','email_job_sources','imported_job_emails','inbound_email_deliveries','inbound_email_delivery_attempts')
 UNION ALL SELECT concat_ws('|',oid::regprocedure,proowner::regrole,proacl,pg_get_functiondef(oid)) FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f' AND (prosrc ~ 'email_job_sources|imported_job_emails|inbound_email_deliver' OR proname LIKE 'inbound_email%')
 UNION ALL SELECT definition FROM pg_views WHERE schemaname='public' AND definition ~ 'email_job_sources|imported_job_emails|inbound_email_deliver'
 UNION ALL SELECT concat_ws('|',p.proowner::regrole,p.proacl,n.nspacl,pg_get_functiondef(p.oid))
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='km_ops' AND p.proname='career_status'
)
SELECT encode(sha256(convert_to(string_agg(v,chr(10) ORDER BY v COLLATE "C"),'UTF8')),'hex') AS fingerprint FROM items;
