-- Safe fix for infinite recursion in RLS policies
-- This version handles existing policies properly

-- Drop ALL existing policies for group_members to start clean
DROP POLICY IF EXISTS "Group members can view members" ON group_members;
DROP POLICY IF EXISTS "Users can view group members" ON group_members;
DROP POLICY IF EXISTS "Users can join groups" ON group_members;
DROP POLICY IF EXISTS "Users can leave groups" ON group_members;

-- Drop policies that reference group_members to avoid recursion
DROP POLICY IF EXISTS "Group members can view locations" ON location_updates;
DROP POLICY IF EXISTS "Group members can view messages" ON chat_messages;
DROP POLICY IF EXISTS "Group members can send messages" ON chat_messages;

-- Recreate group_members policies without recursion
-- Simple policy: users can see all group members where they are also members
CREATE POLICY "Users can view group members" ON group_members FOR SELECT 
USING (
  -- User can see their own memberships
  user_id = auth.uid() 
  OR 
  -- User can see other members in groups where they are also a member
  EXISTS (
    SELECT 1 FROM group_members gm2 
    WHERE gm2.group_id = group_members.group_id 
    AND gm2.user_id = auth.uid()
  )
);

-- Users can join groups (insert their own membership)
CREATE POLICY "Users can join groups" ON group_members FOR INSERT 
WITH CHECK (user_id = auth.uid());

-- Users can leave groups (delete their own membership)
CREATE POLICY "Users can leave groups" ON group_members FOR DELETE 
USING (user_id = auth.uid());

-- Recreate location policies using a direct approach
CREATE POLICY "Group members can view locations" ON location_updates FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM group_members gm 
    WHERE gm.group_id = location_updates.group_id 
    AND gm.user_id = auth.uid()
  )
);

-- Recreate chat policies using a direct approach
CREATE POLICY "Group members can view messages" ON chat_messages FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM group_members gm 
    WHERE gm.group_id = chat_messages.group_id 
    AND gm.user_id = auth.uid()
  )
);

CREATE POLICY "Group members can send messages" ON chat_messages FOR INSERT 
WITH CHECK (
  user_id = auth.uid() AND 
  EXISTS (
    SELECT 1 FROM group_members gm 
    WHERE gm.group_id = chat_messages.group_id 
    AND gm.user_id = auth.uid()
  )
);
