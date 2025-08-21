-- TEMPORARY FIX: Disable RLS completely for testing
-- This will allow all operations to work while we figure out the policy issues

ALTER TABLE group_members DISABLE ROW LEVEL SECURITY;
ALTER TABLE groups DISABLE ROW LEVEL SECURITY;
ALTER TABLE location_updates DISABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE trip_history DISABLE ROW LEVEL SECURITY;

-- Note: This removes all security restrictions temporarily
-- Use only for testing, not for production
