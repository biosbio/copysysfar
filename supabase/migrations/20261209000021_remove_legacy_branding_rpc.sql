-- Remove the older overload that did not enforce the current color contrast rule.
drop function public.update_tenant_branding(uuid,text,text,text,text,text);
