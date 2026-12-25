-- Better Auth admin plugin fields (role, ban state, impersonation marker) plus a per-user list quota.
-- ban_expires is a ms timestamp, same as the other auth timestamps.
ALTER TABLE user ADD COLUMN role TEXT;
ALTER TABLE user ADD COLUMN banned INTEGER DEFAULT 0;
ALTER TABLE user ADD COLUMN ban_reason TEXT;
ALTER TABLE user ADD COLUMN ban_expires INTEGER;
-- Max lists a user may own. Existing lists over the limit are kept; only new ones are refused.
ALTER TABLE user ADD COLUMN list_quota INTEGER NOT NULL DEFAULT 5;
ALTER TABLE session ADD COLUMN impersonated_by TEXT;
