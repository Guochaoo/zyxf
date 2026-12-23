-- 003: Add shadow PDF preview_key column to files for instant Office document preview
ALTER TABLE files ADD COLUMN preview_key TEXT;
