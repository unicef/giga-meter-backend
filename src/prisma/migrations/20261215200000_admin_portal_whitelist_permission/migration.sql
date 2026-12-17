-- Admin portal: let Admins whitelist a country from the Countries page.
-- Whitelisting only ever adds a country; the portal has no way to remove one.
-- Safe to run on a database that already has it.
INSERT INTO public.custom_auth_rolepermission
  (deleted, last_modified_at, created, slug, created_by_id, last_modified_by_id, role_id)
SELECT NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'can_whitelist_country', NULL, NULL, role.id
FROM public.custom_auth_role AS role
WHERE role.name = 'Admin'
  AND role.deleted IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.custom_auth_rolepermission AS existing
    WHERE existing.role_id = role.id
      AND existing.slug = 'can_whitelist_country'
      AND existing.deleted IS NULL
  );
