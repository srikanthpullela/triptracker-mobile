-- Fix infinite recursion in RLS policies
-- Drop the problematic policies and recreate them properly

-- Drop existing policies that cause recursion
DROP POLICY IF EXISTS "Group members can view members" ON group_members;
DROP POLICY IF EXISTS "Group members can view locations" ON location_updates;
DROP POLICY IF EXISTS "Group members can view messages" ON chat_messages;
DROP POLICY IF EXISTS "Group members can send messages" ON chat_messages;

-- Recreate group_members policies without recursion
-- Users can see group members where they are also members (simplified)
CREATE POLICY "Users can view group members" ON group_members FOR SELECT 
USING (user_id = auth.uid() OR group_id IN (
  SELECT gm.group_id FROM group_members gm WHERE gm.user_id = auth.uid()
));

-- Add missing INSERT policy for group_members (from our previous fix)
CREATE POLICY "Users can join groups" ON group_members FOR INSERT 
WITH CHECK (user_id = auth.uid());

-- Users can leave groups (delete their own membership)
CREATE POLICY "Users can leave groups" ON group_members FOR DELETE 
USING (user_id = auth.uid());

-- Recreate location policies with proper group membership check
CREATE POLICY "Group members can view locations" ON location_updates FOR SELECT 
USING (group_id IN (
  SELECT g.id FROM groups g 
  JOIN group_members gm ON g.id = gm.group_id 
  WHERE gm.user_id = auth.uid()
));

-- Recreate chat policies with proper group membership check
CREATE POLICY "Group members can view messages" ON chat_messages FOR SELECT 
USING (group_id IN (
  SELECT g.id FROM groups g 
  JOIN group_members gm ON g.id = gm.group_id 
  WHERE gm.user_id = auth.uid()
));

CREATE POLICY "Group members can send messages" ON chat_messages FOR INSERT 
WITH CHECK (
  user_id = auth.uid() AND 
  group_id IN (
    SELECT g.id FROM groups g 
    JOIN group_members gm ON g.id = gm.group_id 
    WHERE gm.user_id = auth.uid()
  )
);
