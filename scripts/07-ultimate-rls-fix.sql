-- Ultimate fix for infinite recursion - completely eliminate circular references
-- This approach uses a different strategy to avoid any potential recursion

-- First, let's completely disable RLS temporarily to clear any cached policies
ALTER TABLE group_members DISABLE ROW LEVEL SECURITY;
ALTER TABLE location_updates DISABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages DISABLE ROW LEVEL SECURITY;

-- Drop ALL policies to start completely fresh
DROP POLICY IF EXISTS "Group members can view members" ON group_members;
DROP POLICY IF EXISTS "Users can view group members" ON group_members;
DROP POLICY IF EXISTS "Users can join groups" ON group_members;
DROP POLICY IF EXISTS "Users can leave groups" ON group_members;
DROP POLICY IF EXISTS "Group members can view locations" ON location_updates;
DROP POLICY IF EXISTS "Group members can view messages" ON chat_messages;
DROP POLICY IF EXISTS "Group members can send messages" ON chat_messages;
DROP POLICY IF EXISTS "Users can insert own locations" ON location_updates;

-- Re-enable RLS
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- Create simple, non-recursive policies for group_members
-- Strategy: Use direct user_id checks and avoid subqueries on the same table

-- Users can see their own group memberships
CREATE POLICY "Users can view own memberships" ON group_members FOR SELECT 
USING (user_id = auth.uid());

-- Users can insert their own group memberships
CREATE POLICY "Users can join groups" ON group_members FOR INSERT 
WITH CHECK (user_id = auth.uid());

-- Users can delete their own group memberships
CREATE POLICY "Users can leave groups" ON group_members FOR DELETE 
USING (user_id = auth.uid());

-- For location_updates, use a simple approach
CREATE POLICY "Users can view own locations" ON location_updates FOR SELECT 
USING (user_id = auth.uid());

CREATE POLICY "Users can insert own locations" ON location_updates FOR INSERT 
WITH CHECK (user_id = auth.uid());

-- For chat_messages, use a simple approach
CREATE POLICY "Users can view own messages" ON chat_messages FOR SELECT 
USING (user_id = auth.uid());

CREATE POLICY "Users can send messages" ON chat_messages FOR INSERT 
WITH CHECK (user_id = auth.uid());
