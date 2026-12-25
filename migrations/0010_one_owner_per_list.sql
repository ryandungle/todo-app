-- Ownership lives in list.owner_id and in the 'owner' membership row. This allows at most one such row per list.
CREATE UNIQUE INDEX IF NOT EXISTS idx_list_member_one_owner ON list_member (list_id) WHERE role = 'owner';
