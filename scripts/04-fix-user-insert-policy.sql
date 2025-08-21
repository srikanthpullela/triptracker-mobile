-- Fix RLS policy for user creation
-- Users should be able to create their own profile during signup

-- Add INSERT policy for users table
CREATE POLICY "Users can create own profile" ON users FOR INSERT 
WITH CHECK (auth.uid() = id);

-- Also add INSERT policy for groups (so users can create groups)
CREATE POLICY "Users can create groups" ON groups FOR INSERT 
WITH CHECK (owner_id = auth.uid());

-- And INSERT policy for group members (so users can join groups)
CREATE POLICY "Users can join groups" ON group_members FOR INSERT 
WITH CHECK (user_id = auth.uid());
