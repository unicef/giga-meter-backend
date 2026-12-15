/**
 * Admin portal: who may sign in and what each role may do.
 *
 * The role and permission rows live in the database (see the
 * 20251202185920_users_roles_migration migration). These names must match them.
 */

export const ADMIN_ROLES = {
  ADMIN: 'Admin',
  READ_ONLY: 'Read Only',
} as const;

export type AdminRoleName = (typeof ADMIN_ROLES)[keyof typeof ADMIN_ROLES];

/** The permissions the portal checks today. More come back with each screen. */
export const ADMIN_PERMISSIONS = {
  CAN_ACCESS_USERS_TAB: 'can_access_users_tab',
  CAN_VIEW_USER: 'can_view_user',
  CAN_UPDATE_USER: 'can_update_user',
  CAN_UPDATE_USER_ROLE: 'can_update_user_role',
  CAN_WHITELIST_COUNTRY: 'can_whitelist_country',
} as const;

export type AdminPermission =
  (typeof ADMIN_PERMISSIONS)[keyof typeof ADMIN_PERMISSIONS];

/** How long a portal sign-in lasts before the person signs in with Slack again. */
export const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;

export const ADMIN_SESSION_ISSUER = 'giga-meter-backend';
export const ADMIN_SESSION_AUDIENCE = 'giga-meter-admin-portal';

/** Short-lived cookie that ties Slack's answer to the browser that asked. */
export const ADMIN_OAUTH_STATE_COOKIE = 'gm_admin_oauth_state';
export const ADMIN_OAUTH_STATE_TTL_SECONDS = 10 * 60;
export const ADMIN_AUTH_PATH = '/api/v1/admin-auth';

export const SLACK_AUTHORIZE_URL = 'https://slack.com/openid/connect/authorize';
export const SLACK_TOKEN_URL = 'https://slack.com/api/openid.connect.token';
export const SLACK_USERINFO_URL =
  'https://slack.com/api/openid.connect.userInfo';
export const SLACK_TEAM_ID_CLAIM = 'https://slack.com/team_id';

/** How long the one-time code that hands a sign-in to the portal stays valid. */
export const ADMIN_SIGN_IN_CODE_TTL_SECONDS = 60;
