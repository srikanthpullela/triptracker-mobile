-- Add geofences table
CREATE TABLE IF NOT EXISTS geofences (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius DOUBLE PRECISION NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_active BOOLEAN DEFAULT true,
  alert_on_enter BOOLEAN DEFAULT true,
  alert_on_exit BOOLEAN DEFAULT true
);

-- Add geofence events table
CREATE TABLE IF NOT EXISTS geofence_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  geofence_id UUID REFERENCES geofences(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('enter', 'exit')),
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL
);

-- Create indexes for geofencing
CREATE INDEX IF NOT EXISTS idx_geofences_group_id ON geofences(group_id);
CREATE INDEX IF NOT EXISTS idx_geofence_events_geofence_id ON geofence_events(geofence_id);
CREATE INDEX IF NOT EXISTS idx_geofence_events_timestamp ON geofence_events(timestamp DESC);

-- Enable RLS for geofencing tables
ALTER TABLE geofences ENABLE ROW LEVEL SECURITY;
ALTER TABLE geofence_events ENABLE ROW LEVEL SECURITY;

-- RLS policies for geofences
CREATE POLICY "Group members can view geofences" ON geofences FOR SELECT 
USING (group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));

CREATE POLICY "Group members can create geofences" ON geofences FOR INSERT 
WITH CHECK (created_by = auth.uid() AND group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));

CREATE POLICY "Geofence creators can update geofences" ON geofences FOR UPDATE 
USING (created_by = auth.uid());

CREATE POLICY "Geofence creators can delete geofences" ON geofences FOR DELETE 
USING (created_by = auth.uid());

-- RLS policies for geofence events
CREATE POLICY "Group members can view geofence events" ON geofence_events FOR SELECT 
USING (geofence_id IN (SELECT id FROM geofences WHERE group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid())));

CREATE POLICY "Users can create own geofence events" ON geofence_events FOR INSERT 
WITH CHECK (user_id = auth.uid());

-- Add group_id to geofence_events for easier querying
ALTER TABLE geofence_events ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES groups(id) ON DELETE CASCADE;

-- Update the geofence events policy to include group_id
DROP POLICY IF EXISTS "Group members can view geofence events" ON geofence_events;
CREATE POLICY "Group members can view geofence events" ON geofence_events FOR SELECT 
USING (group_id IN (SELECT group_id FROM group_members WHERE user_id = auth.uid()));
