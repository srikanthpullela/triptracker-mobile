import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { supabase } from './supabase';
import { useAuth } from './auth';
import type { LocationUpdate } from '@/types';

interface GroupMember {
  id: string;
  name: string;
  email: string;
  lat: number;
  lng: number;
  timestamp: string;
  speed?: number;
  heading?: number;
  accuracy?: number;
}

interface RealtimeLocationContextType {
  groupMembers: GroupMember[];
  isConnected: boolean;
  subscribeToGroup: (groupId: string) => void;
  unsubscribeFromGroup: () => void;
  updateUserLocation: (location: LocationUpdate) => Promise<void>;
}

const RealtimeLocationContext = createContext<RealtimeLocationContextType | undefined>(undefined);

export function RealtimeLocationProvider({ children }: { children: React.ReactNode }) {
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const subscriptionRef = useRef<any>(null);
  const currentGroupId = useRef<string | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const userCacheRef = useRef<Map<string, { id: string; email: string; name?: string }>>(new Map());
  const appStateRef = useRef(AppState.currentState);
  const reconnectAttemptRef = useRef<boolean>(false);
  
  // Add last location tracking for movement detection
  const lastLocationRef = useRef<{
    latitude: number;
    longitude: number;
    timestamp: number;
  } | null>(null);
  
  const { user } = useAuth();

  // Minimum distance (in meters) to consider a significant movement
  const MINIMUM_MOVEMENT_DISTANCE = 5; // 5 meters
  const MINIMUM_TIME_INTERVAL = 10000; // 10 seconds minimum between updates

  // Calculate distance between two coordinates using Haversine formula
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371000; // Earth's radius in meters
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  // Check if location update should be sent
  const shouldUpdateLocation = (newLocation: LocationUpdate): boolean => {
    const currentTime = Date.now();
    
    // Always update if this is the first location
    if (!lastLocationRef.current) {
      return true;
    }

    const timeDiff = currentTime - lastLocationRef.current.timestamp;
    
    // Don't update if not enough time has passed (prevents spam)
    if (timeDiff < MINIMUM_TIME_INTERVAL) {
      console.log(`⏰ [RT] Skipping update - only ${(timeDiff/1000).toFixed(1)}s since last update (minimum: ${MINIMUM_TIME_INTERVAL/1000}s)`);
      return false;
    }

    // Calculate distance from last location
    const distance = calculateDistance(
      lastLocationRef.current.latitude,
      lastLocationRef.current.longitude,
      newLocation.latitude,
      newLocation.longitude
    );

    // Update if movement is significant
    if (distance >= MINIMUM_MOVEMENT_DISTANCE) {
      console.log(`📍 [RT] Significant movement detected: ${distance.toFixed(1)}m (minimum: ${MINIMUM_MOVEMENT_DISTANCE}m)`);
      return true;
    }

    console.log(`🚫 [RT] Skipping update - movement too small: ${distance.toFixed(1)}m (minimum: ${MINIMUM_MOVEMENT_DISTANCE}m)`);
    return false;
  };

  // Log when service starts
  useEffect(() => {
    const timestamp = new Date().toISOString();
    console.log(`🚀 [RT] RealtimeLocationProvider initialized at ${timestamp}`);
    
    return () => {
      console.log(`🛑 [RT] RealtimeLocationProvider cleanup at ${new Date().toISOString()}`);
    };
  }, []);

  // Monitor app state changes for reconnection handling
  // NOTE: In Expo Go, background execution is severely limited:
  // - Realtime connections are lost when app is minimized
  // - Polling timers stop executing in background
  // - Location updates don't continue in background
  // This handler attempts to reconnect when app returns to foreground
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      const timestamp = new Date().toISOString();
      console.log(`📱 [RT] App state changed: ${appStateRef.current} → ${nextAppState} at ${timestamp}`);
      
      if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
        console.log(`🔄 [RT] App returned to foreground - checking connection status`);
        
        // If we have an active group and the connection was lost, try to reconnect
        if (currentGroupId.current && !isConnected && !reconnectAttemptRef.current) {
          console.log(`🔄 [RT] Attempting to reconnect to group ${currentGroupId.current.substring(0, 8)}...`);
          reconnectAttemptRef.current = true;
          
          // Small delay to let the app fully resume
          setTimeout(() => {
            subscribeToGroup(currentGroupId.current!);
            reconnectAttemptRef.current = false;
          }, 1000);
        }
      }
      
      appStateRef.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    console.log(`📱 [RT] App state monitoring enabled, current state: ${AppState.currentState}`);

    return () => {
      subscription?.remove();
      console.log(`📱 [RT] App state monitoring disabled`);
    };
  }, [isConnected]);

  useEffect(() => {
    return () => {
      console.log(`🧽 [RT] Component unmounting - cleaning up subscriptions at ${new Date().toISOString()}`);
      unsubscribeFromGroup();
    };
  }, []);

  const subscribeToGroup = async (groupId: string) => {
    if (!user || !groupId) return;

    try {
      // Unsubscribe from previous group if any
      unsubscribeFromGroup();

      currentGroupId.current = groupId;

      // Fetch initial group members' locations
      await fetchGroupMembersLocations(groupId);

      // Subscribe to real-time location updates for this group
      subscriptionRef.current = supabase
        .channel(`group_locations:${groupId}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'location_updates',
              filter: `group_id=eq.${groupId}`,
            },
            async (payload) => {
              try {
                const locationUpdate = payload.new as LocationUpdate;
                console.log(`📨 [RT] Received realtime location update from user ${locationUpdate.user_id.substring(0, 8)}... at lat=${locationUpdate.latitude.toFixed(6)}, lng=${locationUpdate.longitude.toFixed(6)}`);
                
                // Ignore our own updates; map shows self via currentLocation
                if (locationUpdate.user_id === user.id) {
                  console.log(`🚫 [RT] Ignoring own location update`);
                  return;
                }
                await updateGroupMemberLocation(locationUpdate);
              } catch (e) {
                console.warn('❌ [RT] Realtime update handler error:', e);
              }
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'group_members',
              filter: `group_id=eq.${groupId}`,
            },
            async (payload) => {
              // A new user joined the group; try to show them if they are sharing
              try {
                const row: any = payload.new;
                const newUserId: string = row.user_id;
                if (!newUserId || newUserId === user.id) return;

                // Fetch user info
                let userData = userCacheRef.current.get(newUserId) as any;
                if (!userData) {
                  const { data, error: userError } = await supabase
                    .from('users')
                    .select('id, email, name')
                    .eq('id', newUserId)
                    .single();
                  if (userError || !data) return;
                  userData = data;
                  userCacheRef.current.set(newUserId, data);
                }

                // Find the latest location for this user in this group
                const { data: locData } = await supabase
                  .from('location_updates')
                  .select('*')
                  .eq('group_id', groupId)
                  .eq('user_id', newUserId)
                  .order('timestamp', { ascending: false })
                  .limit(1)
                  .maybeSingle();

                if (!locData) return;

                const member: GroupMember = {
                  id: userData.id,
                  name: userData.name || userData.email || '',
                  email: userData.email || '',
                  lat: locData.latitude,
                  lng: locData.longitude,
                  timestamp: locData.timestamp,
                  speed: locData.speed || undefined,
                  heading: locData.heading || undefined,
                  accuracy: locData.accuracy || undefined,
                };

                setGroupMembers(prev => {
                  const filtered = prev.filter(m => m.id !== member.id);
                  return [...filtered, member];
                });
                console.log(`➕ [RT] New group member joined: ${member.email} at lat=${member.lat.toFixed(6)}, lng=${member.lng.toFixed(6)}`);
              } catch (e) {
                console.warn('Error handling group_members INSERT:', e);
              }
            }
          )
        .subscribe((status) => {
          const timestamp = new Date().toISOString();
          console.log(`📡 [RT] Group location subscription status: ${status} at ${timestamp}`);
          setIsConnected(status === 'SUBSCRIBED');
          
          if (status === 'SUBSCRIBED') {
            console.log(`🎯 [RT] Successfully connected to group ${groupId} realtime updates`);
          } else if (status === 'CHANNEL_ERROR') {
            console.warn(`⚠️ [RT] Channel error for group ${groupId} - connection lost (likely due to backgrounding)`);
            console.log(`🔄 [RT] Will continue with polling-only mode until foreground reconnection`);
            setIsConnected(false);
            // Note: In Expo Go, realtime connections don't survive backgrounding
            // The polling mechanism will continue to provide updates when app returns to foreground
          } else if (status === 'CLOSED') {
            console.log(`🔴 [RT] Channel closed for group ${groupId}`);
            setIsConnected(false);
          }
        });

      console.log(`✅ [RT] Subscribed to group ${groupId} location updates`);

      // Start a lightweight polling fallback to ensure freshness in case realtime drops
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current as any);
      refreshTimerRef.current = setInterval(() => {
        // Only refresh when still subscribed to this group
        if (currentGroupId.current === groupId) {
          console.log(`🔄 [RT] Polling group ${groupId.substring(0, 8)}... for member updates (every 5s)`);
          fetchGroupMembersLocations(groupId);
        }
      }, 5000);
    } catch (error) {
      console.error('Error subscribing to group locations:', error);
      setIsConnected(false);
    }
  };

  const unsubscribeFromGroup = () => {
    const timestamp = new Date().toISOString();
    
    if (subscriptionRef.current) {
      supabase.removeChannel(subscriptionRef.current);
      subscriptionRef.current = null;
      console.log(`🔌 [RT] Unsubscribed from group location updates at ${timestamp}`);
    }
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current as any);
      refreshTimerRef.current = null;
      console.log(`⏹️ [RT] Stopped polling timer at ${timestamp}`);
    }
    
    setGroupMembers([]);
    setIsConnected(false);
    currentGroupId.current = null;
    console.log(`🧹 [RT] Cleared all group data at ${timestamp}`);
  };

  const fetchGroupMembersLocations = async (groupId: string) => {
    try {
      const timestamp = new Date().toISOString();
      console.log(`🔍 [RT] Fetching group members for ${groupId.substring(0, 8)}... at ${timestamp}`);
      
      // Get latest location updates for the group (excluding current user)
      const { data: locationsData, error: locationsError } = await supabase
        .from('location_updates')
        .select('*')
        .eq('group_id', groupId)
        .neq('user_id', user?.id || '')
        .order('timestamp', { ascending: false });

      if (locationsError) {
        console.error('❌ [RT] Error fetching group locations:', locationsError);
        return;
      }

      if (!locationsData || locationsData.length === 0) {
        console.log(`📍 [RT] No group member locations found for group ${groupId.substring(0, 8)}...`);
        return;
      }

      console.log(`📊 [RT] Found ${locationsData.length} location records for group ${groupId.substring(0, 8)}...`);

      // Process locations to get latest for each member
      const latestLocations = new Map<string, LocationUpdate>();
      
      locationsData.forEach(location => {
        const existing = latestLocations.get(location.user_id);
        if (!existing || new Date(location.timestamp) > new Date(existing.timestamp)) {
          latestLocations.set(location.user_id, location);
        }
      });

      console.log(`👥 [RT] Processing latest locations for ${latestLocations.size} unique members`);

      // Get user details for each member
      const userIds = Array.from(latestLocations.keys());
      
      const { data: usersData, error: usersError } = await supabase
        .from('users')
        .select('id, email, name')
        .in('id', userIds);

      if (usersError) {
        console.error('❌ [RT] Error fetching user data:', usersError);
        return;
      }

      // Create group members array with location data
      const members: GroupMember[] = [];
      
      usersData?.forEach(user => {
        const location = latestLocations.get(user.id);
        if (location) {
          const timeDiff = Math.round((Date.now() - new Date(location.timestamp).getTime()) / 1000);
          console.log(`📍 [RT] Member ${user.email}: lat=${location.latitude.toFixed(6)}, lng=${location.longitude.toFixed(6)}, ${timeDiff}s ago`);
          
          members.push({
            id: user.id,
            name: user.name || user.email || '',
            email: user.email || '',
            lat: location.latitude,
            lng: location.longitude,
            timestamp: location.timestamp,
            speed: location.speed || undefined,
            heading: location.heading || undefined,
            accuracy: location.accuracy || undefined,
          });
        }
      });

      setGroupMembers(members);
      console.log(`✅ [RT] Loaded ${members.length} group members with locations`);
      
    } catch (error) {
      console.error('❌ [RT] Error in fetchGroupMembersLocations:', error);
    }
  };

  const updateGroupMemberLocation = async (locationUpdate: LocationUpdate) => {
    try {
      // Get user info for this location update
      let userData = userCacheRef.current.get(locationUpdate.user_id) as any;
      if (!userData) {
        const { data, error: userError } = await supabase
          .from('users')
          .select('id, email, name')
          .eq('id', locationUpdate.user_id)
          .single();

        if (userError || !data) {
          console.error('Error fetching user data:', userError);
          return;
        }
        userData = data;
        userCacheRef.current.set(locationUpdate.user_id, data);
      }

      const updatedMember: GroupMember = {
        id: userData.id,
        name: userData.name || userData.email || '',
        email: userData.email || '',
        lat: locationUpdate.latitude,
        lng: locationUpdate.longitude,
        timestamp: locationUpdate.timestamp,
        speed: locationUpdate.speed || undefined,
        heading: locationUpdate.heading || undefined,
        accuracy: locationUpdate.accuracy || undefined,
      };

      setGroupMembers(prev => {
        const filtered = prev.filter(member => member.id !== userData.id);
  return [...filtered, updatedMember];
      });

      console.log(`� [RT] Updated location for ${userData.email}: lat=${locationUpdate.latitude.toFixed(6)}, lng=${locationUpdate.longitude.toFixed(6)}`);
    } catch (error) {
      console.error('Error updating group member location:', error);
    }
  };

  const updateUserLocation = async (location: LocationUpdate) => {
    if (!user || !currentGroupId.current) return;

    // Check if location update is necessary
    if (!shouldUpdateLocation(location)) {
      return; // Skip this update
    }

    try {
      const timestamp = new Date().toISOString();
      const locationData = {
        user_id: user.id,
        group_id: currentGroupId.current,
        latitude: location.latitude,
        longitude: location.longitude,
        speed: location.speed || 0,
        heading: location.heading || 0,
        accuracy: location.accuracy || 0,
        timestamp: location.timestamp,
      };

      console.log(`🌍 [RT] Updating location: lat=${location.latitude.toFixed(6)}, lng=${location.longitude.toFixed(6)}, acc=±${location.accuracy?.toFixed(0) || 0}m, user=${user.email}, group=${currentGroupId.current?.substring(0, 8)}..., ts=${timestamp}`);

      const { error } = await supabase
        .from('location_updates')
        .insert(locationData);

      if (error) {
        console.error('❌ [RT] Error updating user location:', error);
      } else {
        console.log('✅ [RT] User location updated successfully in database');
        
        // Update last location reference after successful update
        lastLocationRef.current = {
          latitude: location.latitude,
          longitude: location.longitude,
          timestamp: Date.now(),
        };
      }
    } catch (error) {
      console.error('❌ [RT] Error in updateUserLocation:', error);
    }
  };

  const value: RealtimeLocationContextType = {
    groupMembers,
    isConnected,
    subscribeToGroup,
    unsubscribeFromGroup,
    updateUserLocation,
  };

  return (
    <RealtimeLocationContext.Provider value={value}>
      {children}
    </RealtimeLocationContext.Provider>
  );
}

export const useRealtimeLocation = () => {
  const context = useContext(RealtimeLocationContext);
  if (context === undefined) {
    throw new Error('useRealtimeLocation must be used within a RealtimeLocationProvider');
  }
  return context;
};
