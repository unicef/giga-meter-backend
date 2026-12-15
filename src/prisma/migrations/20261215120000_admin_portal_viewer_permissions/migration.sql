-- Admin portal: let the "Read Only" role see the Users table.
-- Everyone who signs in with Slack starts as "Read Only", so they need these
-- two permissions to open the Users screen. Changing users stays Admin-only.
-- Safe to run on a database that already has them.
INSERT INTO public.custom_auth_rolepermission
  (deleted, last_modified_at, created, slug, created_by_id, last_modified_by_id, role_id)
SELECT NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, perm.slug, NULL, NULL, role.id
FROM public.custom_auth_role AS role
CROSS JOIN (VALUES ('can_access_users_tab'), ('can_view_user')) AS perm(slug)
WHERE role.name = 'Read Only'
  AND role.deleted IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.custom_auth_rolepermission AS existing
    WHERE existing.role_id = role.id
      AND existing.slug = perm.slug
      AND existing.deleted IS NULL
  );
