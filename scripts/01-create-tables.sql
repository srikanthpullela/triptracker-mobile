-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Groups table
CREATE TABLE IF NOT EXISTS groups (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_active BOOLEAN DEFAULT true,
  settings JSONB DEFAULT '{
    "proximity_alert_distance": 1000,
    "update_interval": 3000,
    "auto_center_map": true,
    "show_speed": true,
    "show_distance": true
  }'::jsonb
);

-- Group members table
CREATE TABLE IF NOT EXISTS group_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_admin BOOLEAN DEFAULT false,
  last_seen TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(group_id, user_id)
);

-- Location updates table
CREATE TABLE IF NOT EXISTS location_updates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  speed DOUBLE PRECISION DEFAULT 0,
  heading DOUBLE PRECISION DEFAULT 0,
  accuracy DOUBLE PRECISION DEFAULT 0,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Chat messages table
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Trip history table
CREATE TABLE IF NOT EXISTS trip_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_time TIMESTAMP WITH TIME ZONE NOT NULL,
  end_time TIMESTAMP WITH TIME ZONE,
  total_distance DOUBLE PRECISION DEFAULT 0,
  participants JSONB DEFAULT '[]'::jsonb,
  path_data JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_location_updates_group_timestamp ON location_updates(group_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_location_updates_user_timestamp ON location_updates(user_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_group_timestamp ON chat_messages(group_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_group_members_group_id ON group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_groups_code ON groups(code);

-- Enable Row Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_history ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Users can only see and update their own profile
CREATE POLICY "Users can view own profile" ON users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON users FOR UPDATE USING (auth.uid() = id);

-- Group members can see group details
CREATE POLICY "Group members can view groups" ON groups FOR SELECT 
USING (id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));

-- Group owners can update groups
CREATE POLICY "Group owners can update groups" ON groups FOR UPDATE 
USING (owner_id = auth.uid());

-- Group members can see other members
CREATE POLICY "Group members can view members" ON group_members FOR SELECT 
USING (group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));

-- Group members can see location updates
CREATE POLICY "Group members can view locations" ON location_updates FOR SELECT 
USING (group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));

-- Users can insert their own location updates
CREATE POLICY "Users can insert own locations" ON location_updates FOR INSERT 
WITH CHECK (user_id = auth.uid());

-- Group members can see chat messages
CREATE POLICY "Group members can view messages" ON chat_messages FOR SELECT 
USING (group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));

-- Group members can send messages
CREATE POLICY "Group members can send messages" ON chat_messages FOR INSERT 
WITH CHECK (user_id = auth.uid() AND group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));
