import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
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
  
  const { user } = useAuth();

  useEffect(() => {
    return () => {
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
                // Ignore our own updates; map shows self via currentLocation
                if (locationUpdate.user_id === user.id) return;
                await updateGroupMemberLocation(locationUpdate);
              } catch (e) {
                console.warn('Realtime update handler error:', e);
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
                console.log('➕ New group member joined:', member.email);
              } catch (e) {
                console.warn('Error handling group_members INSERT:', e);
              }
            }
          )
        .subscribe((status) => {
          console.log('📡 Group location subscription status:', status);
          setIsConnected(status === 'SUBSCRIBED');
        });

      console.log(`✅ Subscribed to group ${groupId} location updates`);

      // Start a lightweight polling fallback to ensure freshness in case realtime drops
  if (refreshTimerRef.current) clearInterval(refreshTimerRef.current as any);
      refreshTimerRef.current = setInterval(() => {
        // Only refresh when still subscribed to this group
        if (currentGroupId.current === groupId) {
          fetchGroupMembersLocations(groupId);
        }
      }, 5000);
    } catch (error) {
      console.error('Error subscribing to group locations:', error);
      setIsConnected(false);
    }
  };

  const unsubscribeFromGroup = () => {
    if (subscriptionRef.current) {
      supabase.removeChannel(subscriptionRef.current);
      subscriptionRef.current = null;
      console.log('🔌 Unsubscribed from group location updates');
    }
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current as any);
      refreshTimerRef.current = null;
    }
    
    setGroupMembers([]);
    setIsConnected(false);
    currentGroupId.current = null;
  };

  const fetchGroupMembersLocations = async (groupId: string) => {
    try {
      // Get latest location updates for the group (excluding current user)
      const { data: locationsData, error: locationsError } = await supabase
        .from('location_updates')
        .select('*')
        .eq('group_id', groupId)
        .neq('user_id', user?.id || '')
        .order('timestamp', { ascending: false });

      if (locationsError) {
        console.error('Error fetching group locations:', locationsError);
        return;
      }

      if (!locationsData || locationsData.length === 0) {
        console.log('No group member locations found');
        return;
      }

      // Process locations to get latest for each member
      const latestLocations = new Map<string, LocationUpdate>();
      
      locationsData.forEach(location => {
        const existing = latestLocations.get(location.user_id);
        if (!existing || new Date(location.timestamp) > new Date(existing.timestamp)) {
          latestLocations.set(location.user_id, location);
        }
      });

      // Get user details for each member
      const userIds = Array.from(latestLocations.keys());
      
      const { data: usersData, error: usersError } = await supabase
        .from('users')
        .select('id, email, name')
        .in('id', userIds);

      if (usersError) {
        console.error('Error fetching user data:', usersError);
        return;
      }

      // Create group members array with location data
      const members: GroupMember[] = [];
      
      usersData?.forEach(user => {
        const location = latestLocations.get(user.id);
        if (location) {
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
      console.log(`📍 Loaded ${members.length} group members with locations`);
      
    } catch (error) {
      console.error('Error in fetchGroupMembersLocations:', error);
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

      console.log(`📍 Updated location for ${userData.email}`);
    } catch (error) {
      console.error('Error updating group member location:', error);
    }
  };

  const updateUserLocation = async (location: LocationUpdate) => {
    if (!user || !currentGroupId.current) return;

    try {
      const { error } = await supabase
        .from('location_updates')
        .insert({
          user_id: user.id,
          group_id: currentGroupId.current,
          latitude: location.latitude,
          longitude: location.longitude,
          speed: location.speed || 0,
          heading: location.heading || 0,
          accuracy: location.accuracy || 0,
          timestamp: location.timestamp,
        });

      if (error) {
        console.error('Error updating user location:', error);
      } else {
        console.log('📍 User location updated successfully');
      }
    } catch (error) {
      console.error('Error in updateUserLocation:', error);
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
