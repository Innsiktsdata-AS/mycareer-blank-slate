WITH rpc(signature) AS (VALUES
 ('public.inbound_email_claim_delivery(uuid,uuid,text,text,text,text,integer,integer)'),
 ('public.inbound_email_finalize_delivery(uuid,text,text,text,uuid)'),
 ('public.career_material_register_attachments(uuid,uuid,uuid,text,jsonb)')
)
SELECT signature FROM rpc LEFT JOIN pg_proc p ON p.oid=to_regprocedure(signature)
WHERE p.oid IS NULL OR p.prosecdef OR p.proowner <> (SELECT relowner FROM pg_class WHERE oid='public.email_job_sources'::regclass)
 OR NOT has_function_privilege('service_role',p.oid,'EXECUTE')
 OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec') AND has_function_privilege(oid,p.oid,'EXECUTE'));
