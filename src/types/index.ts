export interface User {
  id: string
  email?: string
  name: string
  phone?: string
  avatar_url?: string
  created_at: string
}

export interface Group {
  id: string
  name: string
  code: string
  owner_id: string
  created_at: string
  is_active: boolean
  settings: GroupSettings
}

export interface GroupSettings {
  proximity_alert_distance: number
  update_interval: number
  auto_center_map: boolean
  show_speed: boolean
  show_distance: boolean
}

export interface GroupMember {
  id: string
  group_id: string
  user_id: string
  user: User
  joined_at: string
  is_admin: boolean
  last_seen: string
}

export interface LocationUpdate {
  id: string
  user_id: string
  group_id: string
  latitude: number
  longitude: number
  speed: number
  heading: number
  accuracy: number
  timestamp: string
}

export interface ChatMessage {
  id: string
  group_id: string
  user_id: string
  user: User
  message: string
  timestamp: string
}

export interface TripHistory {
  id: string
  group_id: string
  name: string
  start_time: string
  end_time: string
  total_distance: number
  participants: User[]
  path_data: LocationUpdate[]
}

export interface Geofence {
  id: string
  group_id: string
  name: string
  latitude: number
  longitude: number
  radius: number
  created_by: string
  created_at: string
  is_active: boolean
  alert_on_enter: boolean
  alert_on_exit: boolean
}

export interface GeofenceEvent {
  id: string
  geofence_id: string
  user_id: string
  user: User
  event_type: "enter" | "exit"
  timestamp: string
  latitude: number
  longitude: number
}
