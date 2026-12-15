import React, { useState, useEffect, useRef } from "react"
import { View, Text, StyleSheet, TouchableOpacity, Alert, Dimensions, Linking, Platform, ScrollView, ActivityIndicator, AppState, BackHandler, type AppStateStatus } from "react-native"
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from "@expo/vector-icons"
import { Animated, Easing } from "react-native"
import * as Location from "expo-location"
import type { Group } from "@/types"
import { DevAlert } from "@/utils/devAlert"
import OpenStreetMapView from "@/components/OpenStreetMapView"
import { useRealtimeLocation } from "@/services/realtimeLocation"
import { useLocation } from "@/hooks/useLocation"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Toast } from "@/components/Toast"
import { supabase } from "@/services/supabase"
import { useAuth } from "@/services/auth"

const { width, height } = Dimensions.get("window")

interface MainScreenOSMTestProps {
  group: Group | null
  onBack?: () => void
}

export default function MainScreenOSMTest({ group, onBack }: MainScreenOSMTestProps) {
  const [mapError, setMapError] = useState<string | null>(null)
  const [mapLoading, setMapLoading] = useState(true)
  const [autoCenter, setAutoCenter] = useState(true)
  const [recenterKey, setRecenterKey] = useState(0)
  const [recenterGroupKey, setRecenterGroupKey] = useState(0)
  const [centerOnCoords, setCenterOnCoords] = useState<{ lat: number; lng: number; zoom?: number } | undefined>()
  const [centerCoordsKey, setCenterCoordsKey] = useState(0)
  const [myLocationLoading, setMyLocationLoading] = useState(false)
  const [centerLoading, setCenterLoading] = useState(false)
  const [toast, setToast] = useState<{
    message: string
    type: "success" | "error" | "info"
    visible: boolean
  }>({
    message: "",
    type: "info",
    visible: false,
  })
  const didDefaultGroupFit = useRef(false)
  const lastToastRef = useRef<{ time: number; message: string }>({ time: 0, message: "" })
  const sosChannelRef = useRef<any>(null)
  const animTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { user } = useAuth()
  const hasShownConnectedToastRef = useRef(false)
  const lastMembersToastCountRef = useRef(0)
  const hasShownPermissionToastRef = useRef(false)
  const presenceChannelRef = useRef<any>(null)
  const [appStatesByUser, setAppStatesByUser] = useState<Record<string, 'active' | 'background'>>({})

  // Modern member sheet state
  type MemberView = {
    id: string;
    name: string;
    email: string;
    lat: number;
    lng: number;
    timestamp: string;
    speed?: number;
    heading?: number;
    accuracy?: number;
  } | null
  const [selectedMember, setSelectedMember] = useState<MemberView>(null)
  const sheetAnim = useRef(new Animated.Value(0)).current // 0 hidden -> 1 visible
  // SOS sheet
  const [sosOpen, setSosOpen] = useState(false)
  const sosAnim = useRef(new Animated.Value(0)).current
  // Members sheet
  const [membersOpen, setMembersOpen] = useState(false)
  const membersAnim = useRef(new Animated.Value(0)).current
  const insets = useSafeAreaInsets()
  const sheetBottomPadding = 28 + (insets?.bottom || 0)
  
  const { 
    groupMembers, 
    isConnected, 
  subscribeToGroup, 
  unsubscribeFromGroup,
  updateUserLocation,
  } = useRealtimeLocation()
  
  const { 
    currentLocation, 
    isTracking, 
    isStarting,
    isStopping,
    locationPermission,
    startTracking,
    stopTracking,
    requestPermissions,
    getCurrentPosition: getCurrentLocationFromHook,
  } = useLocation()

  // Unified member count: other members + you (count yourself only when you’re in this screen)
  const totalMembers = (groupMembers?.length || 0) + 1;

  // Immediate validation and setup
  useEffect(() => {
    console.log("🆓 OSM TEST: MainScreenOSMTest mounted")
    if (!group) {
      showToast("No group selected", "error")
      return
    }
    
    showToast(`Joined ${group.name}`, "success")
    subscribeToGroup(group.id)
    
    // Only request permissions, but DON'T auto-start tracking
    forceRequestLocationPermissions()
    
    return () => {
      unsubscribeFromGroup()
      if (sosChannelRef.current) {
        supabase.removeChannel(sosChannelRef.current)
        sosChannelRef.current = null
      }
      if (animTimeoutRef.current) {
        clearTimeout(animTimeoutRef.current)
        animTimeoutRef.current = null
      }
    }
  }, [group])

  // Handle hardware back button
  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      console.log("🔙 Hardware back button pressed in MainScreenOSMTest")
      if (onBack) {
        onBack()
        return true // Prevent default behavior
      }
      return false // Allow default behavior if no onBack handler
    })

    return () => backHandler.remove()
  }, [onBack])

  // Presence: broadcast our app state (foreground/background) and reflect others'
  useEffect(() => {
    if (!group || !user) return
    try {
      const channel = supabase.channel(`presence_${group.id}`, { config: { presence: { key: user.id } } })
      presenceChannelRef.current = channel

      channel
        .on('presence', { event: 'sync' }, () => {
          try {
            const state = channel.presenceState() as Record<string, Array<any>>
            const map: Record<string, 'active' | 'background'> = {}
            Object.entries(state).forEach(([uid, metas]) => {
              const anyBg = (metas || []).some((m: any) => m?.app_state === 'background')
              map[uid] = anyBg ? 'background' : 'active'
            })
            setAppStatesByUser(map)
          } catch {}
        })
        .subscribe((status: any) => {
          if (status === 'SUBSCRIBED') {
            const current = AppState.currentState as AppStateStatus
            const app_state = current === 'active' ? 'active' : 'background'
            try { channel.track({ user_id: user.id, group_id: group.id, app_state, is_tracking: !!isTracking, updated_at: new Date().toISOString() }) } catch {}
          }
        })

      return () => {
        try { channel.unsubscribe(); presenceChannelRef.current = null } catch {}
      }
    } catch {}
  }, [group?.id, user?.id])

  useEffect(() => {
    const handleState = (state: AppStateStatus) => {
      const app_state = state === 'active' ? 'active' : 'background'
      try { presenceChannelRef.current?.track?.({ user_id: user?.id, group_id: group?.id, app_state, is_tracking: !!isTracking, updated_at: new Date().toISOString() }) } catch {}
    }
    const sub = AppState.addEventListener('change', handleState)
    handleState(AppState.currentState as AppStateStatus)
    return () => { sub.remove() }
  }, [isTracking, group?.id, user?.id])

  const forceRequestLocationPermissions = async () => {
    try {
      const hasPermission = await requestPermissions()
      if (hasPermission) {
        if (!hasShownPermissionToastRef.current) {
          showToast("Location permission granted!", "success")
          hasShownPermissionToastRef.current = true
        }
        const fresh = await getCurrentLocationFromHook() // Get initial location
        // Immediately publish a presence ping so others see you as active
        if (fresh) {
          await updateUserLocation({
            latitude: fresh.coords.latitude,
            longitude: fresh.coords.longitude,
            speed: fresh.coords.speed || 0,
            heading: fresh.coords.heading || 0,
            accuracy: fresh.coords.accuracy || 0,
            timestamp: new Date(fresh.timestamp).toISOString(),
          } as any)
        }
        // Auto-tracking removed - users should manually click "Start Sharing"
      } else {
        showToast("Location permission denied. Please enable in settings.", "error")
        Alert.alert(
          "Location Permission Required",
          "This app needs location access to show your position. Please enable location access in Settings.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() }
          ]
        )
      }
    } catch (error) {
      console.error("❌ Error requesting location permissions:", error)
      showToast("Error requesting location permissions", "error")
    }
  }

  const handleStartTracking = async () => {
    if (!group) {
      showToast("No group selected", "error")
      return
    }
    if (!locationPermission || locationPermission.status !== 'granted') {
      await forceRequestLocationPermissions()
      return
    }
    await startTracking(group.id)
    setAutoCenter(true)
  }

  const handleStopTracking = async () => {
    await stopTracking()
    showToast("Live tracking stopped", "info")
  }

  const handleCenterOnUser = async () => {
    console.log('📍 My Location button tapped, currentLocation:', currentLocation);
    if (animTimeoutRef.current) {
      clearTimeout(animTimeoutRef.current)
      animTimeoutRef.current = null
    }
    setMyLocationLoading(true)
    // Always try to get fresh location first for most accurate centering
    const freshLocation = await getCurrentLocationFromHook()
    if (freshLocation) {
      setAutoCenter(true) // Reset auto-center
      // Use explicit coordinates; max zoom (19)
      setCenterOnCoords({ lat: freshLocation.coords.latitude, lng: freshLocation.coords.longitude, zoom: 19 })
      setCenterCoordsKey((k) => k + 1)
      animTimeoutRef.current = setTimeout(() => setMyLocationLoading(false), 1000)
    } else if (currentLocation) {
      setAutoCenter(true)
      setCenterOnCoords({ lat: currentLocation.coords.latitude, lng: currentLocation.coords.longitude, zoom: 19 })
      setCenterCoordsKey((k) => k + 1)
      animTimeoutRef.current = setTimeout(() => setMyLocationLoading(false), 1000)
    } else {
      setMyLocationLoading(false)
      // Keep an error toast for visibility if no location is available
      showToast("Location not available. Please check permissions.", "error")
    }
  }

  const handleCenterOnGroup = () => {
    console.log('📍 Group View button tapped, groupMembers:', groupMembers.length, groupMembers);
    if (animTimeoutRef.current) {
      clearTimeout(animTimeoutRef.current)
      animTimeoutRef.current = null
    }
    if (groupMembers.length > 0) {
      setCenterLoading(true)
      setAutoCenter(false)
      setRecenterGroupKey((k) => k + 1)
      animTimeoutRef.current = setTimeout(() => setCenterLoading(false), 1000)
    } else {
      showToast("No group members with location found", "error")
    }
  }

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    // Throttle/dedupe toasts to reduce noise
    const now = Date.now()
    const windowMs = 4000
    const last = lastToastRef.current
    if (last.message === message && now - last.time < windowMs) {
      return
    }
    lastToastRef.current = { time: now, message }
    setToast({ message, type, visible: true })
  }

  const handleMapReady = () => {
    console.log("🆓 OSM TEST: OpenStreetMap ready callback triggered")
    setMapLoading(false)
    // If we already have a location, immediately publish a presence ping
    if (currentLocation) {
      updateUserLocation({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        speed: currentLocation.coords.speed || 0,
        heading: currentLocation.coords.heading || 0,
        accuracy: currentLocation.coords.accuracy || 0,
        timestamp: new Date(currentLocation.timestamp).toISOString(),
      } as any)
    }
  }

  useEffect(() => {
    if (isConnected && !hasShownConnectedToastRef.current) {
      showToast("Real-time tracking connected", "success")
      hasShownConnectedToastRef.current = true
    }
  }, [isConnected])

  useEffect(() => {
    if (groupMembers.length > 0) {
      console.log('📍 Group members updated:', groupMembers.length, groupMembers)
      // Show the "members sharing" toast only once when transitioning from 0 -> >0
      if (lastMembersToastCountRef.current === 0) {
        showToast(`${groupMembers.length} members sharing location`, "info")
      }
      lastMembersToastCountRef.current = groupMembers.length
    } else {
      console.log('📍 No group members found')
      lastMembersToastCountRef.current = 0
    }
  }, [groupMembers])

  // Default: show Group View once when the map is ready and we have members
  useEffect(() => {
    if (!mapLoading && groupMembers.length > 0 && !didDefaultGroupFit.current) {
      didDefaultGroupFit.current = true
      handleCenterOnGroup()
    }
  }, [mapLoading, groupMembers.length])

  // Subscribe to SOS chat messages for this group
  useEffect(() => {
    if (!group) return

    // Clean existing
    if (sosChannelRef.current) {
      supabase.removeChannel(sosChannelRef.current)
      sosChannelRef.current = null
    }

    const channel = supabase
      .channel(`sos_${group.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `group_id=eq.${group.id}`,
        },
        async (payload) => {
          try {
            const msg: any = payload.new
            if (!msg?.message?.startsWith("[SOS]")) return
            if (msg.user_id === user?.id) return

            let senderName = "A member"
            const { data: sender } = await supabase
              .from("users")
              .select("full_name, email")
              .eq("id", msg.user_id)
              .single()
            if (sender) senderName = sender.full_name || sender.email || senderName

            showToast(`SOS from ${senderName}: ${msg.message.replace("[SOS]", "").trim()}`, "error")
          } catch (e) {
            // best-effort
          }
        },
      )
      .subscribe()

    sosChannelRef.current = channel
    return () => {
      if (sosChannelRef.current) {
        supabase.removeChannel(sosChannelRef.current)
        sosChannelRef.current = null
      }
    }
  }, [group?.id, user?.id])

  const openInAppleMaps = (lat: number, lng: number, label?: string) => {
    const url = `http://maps.apple.com/?daddr=${lat},${lng}${label ? `&q=${encodeURIComponent(label)}` : ""}`
    Linking.openURL(url)
  }

  const openInGoogleMaps = (lat: number, lng: number, label?: string) => {
    const scheme = Platform.select({ ios: "comgooglemaps://", android: "google.navigation:" })
    // Try app first; if unavailable, fallback to web
    const url = Platform.select({
      ios: `${scheme}?daddr=${lat},${lng}&directionsmode=driving`,
      android: `${scheme}q=${lat},${lng}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    }) as string
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`)
    })
  }

  const openDirectionsChoice = (name: string, lat: number, lng: number) => {
    // If a sheet is open, route navigation through it; otherwise show choice inline via sheet
    setSelectedMember({
      id: "_nav_temp_",
      name,
      email: "",
      lat,
      lng,
      timestamp: new Date().toISOString(),
    })
    showMemberSheet()
  }

  const openSosSheet = () => {
    if (selectedMember) hideMemberSheet()
    setSosOpen(true)
    Animated.timing(sosAnim, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
  }
  const closeSosSheet = () => {
    Animated.timing(sosAnim, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }: { finished: boolean }) => {
      if (finished) setSosOpen(false)
    })
  }
  const handleSendSOS = () => {
    if (!group) return
    openSosSheet()
  }
  const confirmSendSOS = async () => {
    if (!group) return
    try {
      const { error } = await supabase.from("chat_messages").insert({
        group_id: group.id,
        user_id: user?.id,
        message: "[SOS] Urgent assistance needed.",
      })
      if (error) throw error
      showToast("SOS sent to group", "success")
      closeSosSheet()
    } catch (e) {
      showToast("Failed to send SOS", "error")
    }
  }

  // Bottom sheet controls
  const showMemberSheet = () => {
    Animated.timing(sheetAnim, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
  }
  const hideMemberSheet = () => {
    Animated.timing(sheetAnim, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }: { finished: boolean }) => {
      if (finished) setSelectedMember(null)
    })
  }

  const handleBack = () => {
    if (onBack) onBack()
  }

  // Members bottom sheet controls
  const openMembersSheet = () => {
    if (selectedMember) hideMemberSheet()
    if (sosOpen) closeSosSheet()
    setMembersOpen(true)
    Animated.timing(membersAnim, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
  }
  const closeMembersSheet = () => {
    Animated.timing(membersAnim, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }: { finished: boolean }) => {
      if (finished) setMembersOpen(false)
    })
  }

  if (!group) {
    return (
      <View style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>❌ No Group Provided</Text>
          <TouchableOpacity style={styles.backButton} onPress={handleBack}>
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {/* OpenStreetMap - Full Screen Background */}
      <OpenStreetMapView
        latitude={currentLocation?.coords.latitude ?? 0}
        longitude={currentLocation?.coords.longitude ?? 0}
        zoom={currentLocation ? 15 : 2}
        style={styles.map}
        onMapReady={handleMapReady}
        groupId={group.id}
        appStatesByUser={appStatesByUser}
        showLiveLocation={isTracking}
        trackGroupMembers={true}
        groupMembers={groupMembers}
        markers={[]}
        centerLat={currentLocation?.coords.latitude}
        centerLng={currentLocation?.coords.longitude}
        recenterKey={recenterKey}
        recenterGroupKey={recenterGroupKey}
        autoCenter={autoCenter}
        centerOnCoords={centerOnCoords}
        centerCoordsKey={centerCoordsKey}
      />

      {/* Group Header - Now at bottom */}
      <View style={styles.groupHeader}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <Ionicons name="arrow-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.groupInfo}>
          <Text style={styles.groupName}>{group.name}</Text>
          <Text style={styles.groupCode}>#{group.code}</Text>
        </View>
        <TouchableOpacity style={styles.sosButton} onPress={handleSendSOS}>
          <Ionicons name="alert" size={18} color="#ffffff" />
          <Text style={styles.sosText}>SOS</Text>
        </TouchableOpacity>
      </View>

      {/* Control Buttons - Bottom Right */}
      <View style={styles.controlPanel}>
        <TouchableOpacity
          style={[styles.controlButton, styles.primaryButton, 
            isTracking && styles.activeButton, (isStarting || isStopping) && { opacity: 0.6 }]}
          onPress={isTracking ? handleStopTracking : handleStartTracking}
          disabled={isStarting || isStopping}
        >
          <Ionicons 
            name={isTracking ? "radio-outline" : "radio"} 
            size={24} 
            color="#ffffff" 
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.controlButton, 
            styles.secondaryButton,
            (!currentLocation || myLocationLoading) && { opacity: 0.85 }
          ]}
          onPress={handleCenterOnUser}
          disabled={myLocationLoading}
          activeOpacity={0.7}
        >
          {myLocationLoading ? (
            <ActivityIndicator size="small" color="#3b82f6" />
          ) : (
            <Ionicons name="locate" size={20} color="#3b82f6" />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.controlButton, 
            styles.secondaryButton,
            (groupMembers.length === 0 || centerLoading) && { opacity: 0.5 }
          ]}
          onPress={handleCenterOnGroup}
          disabled={groupMembers.length === 0 || centerLoading}
          activeOpacity={0.7}
        >
          {centerLoading ? (
            <ActivityIndicator size="small" color="#3b82f6" />
          ) : (
            <Ionicons name="map" size={20} color="#3b82f6" />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.controlButton, styles.secondaryButton, styles.membersButton]}
          onPress={openMembersSheet}
          activeOpacity={0.7}
        >
          <Ionicons name="people" size={18} color="#3b82f6" />
          <Text style={styles.memberCount}>{totalMembers}</Text>
        </TouchableOpacity>
      </View>

      {/* Group Members Panel - Now accessed via button */}

      {/* Member bottom sheet */}
      {selectedMember && (
        <>
          <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={hideMemberSheet} />
          <Animated.View
            style={[
              styles.sheet,
              { paddingBottom: sheetBottomPadding },
              {
                transform: [
                  {
                    translateY: sheetAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [260, 0],
                    }),
                  },
                ],
                opacity: sheetAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeaderRow}>
              <View style={styles.sheetAvatar}>
                <Text style={styles.sheetAvatarText}>{(selectedMember.name || selectedMember.email || '?').charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle}>{selectedMember.name || selectedMember.email || 'Member'}</Text>
                <Text style={styles.sheetSubTitle}>Last update • {new Date(selectedMember.timestamp).toLocaleTimeString()}</Text>
              </View>
              <TouchableOpacity onPress={hideMemberSheet} style={styles.sheetCloseBtn}>
                <Ionicons name="close" size={18} color="#9ca3af" />
              </TouchableOpacity>
            </View>

            <View style={styles.sheetStatsRow}>
              <View style={styles.statPill}><Text style={styles.statPillText}>Lat {selectedMember.lat.toFixed(5)}</Text></View>
              <View style={styles.statPill}><Text style={styles.statPillText}>Lng {selectedMember.lng.toFixed(5)}</Text></View>
              {selectedMember.accuracy != null && (
                <View style={styles.statPill}><Text style={styles.statPillText}>±{Math.round(selectedMember.accuracy)}m</Text></View>
              )}
            </View>

            <View style={styles.sheetActionsRow}>
              <TouchableOpacity
                style={[styles.sheetActionBtn, { backgroundColor: '#1f2937' }]}
                onPress={() => {
                  setCenterOnCoords({ lat: selectedMember.lat, lng: selectedMember.lng, zoom: 19 })
                  setCenterCoordsKey((k) => k + 1)
                  // showToast(`Centered on ${selectedMember.name || 'member'}`, 'info')
                  hideMemberSheet()
                }}
              >
                <Ionicons name="locate" size={18} color="#60a5fa" />
                <Text style={styles.sheetActionText}>Center on map</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.sheetActionBtn, { backgroundColor: '#1f2937' }]}
                onPress={() => {
                  if (Platform.OS === 'ios') {
                    openInAppleMaps(selectedMember.lat, selectedMember.lng, selectedMember.name)
                    showToast('Opening Apple Maps…', 'info')
                  } else {
                    openInGoogleMaps(selectedMember.lat, selectedMember.lng, selectedMember.name)
                    showToast('Opening Google Maps…', 'info')
                  }
                  hideMemberSheet()
                }}
              >
                <Ionicons name="navigate" size={18} color="#34d399" />
                <Text style={styles.sheetActionText}>Navigate</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </>
      )}

      {/* Group members bottom sheet */}
      {membersOpen && (
        <>
          <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={closeMembersSheet} />
          <Animated.View
            style={[
              styles.membersSheet,
              { paddingBottom: sheetBottomPadding },
              {
                transform: [
                  { translateY: membersAnim.interpolate({ inputRange: [0, 1], outputRange: [height * 0.7, 0] }) },
                ],
                opacity: membersAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.membersHeaderRow}>
              <Ionicons name="people" size={18} color="#3b82f6" style={{ marginRight: 8 }} />
              <Text style={styles.membersTitle}>Group Members ({totalMembers})</Text>
              <View style={{ flex: 1 }} />
              <TouchableOpacity onPress={closeMembersSheet} style={styles.sheetCloseBtn}>
                <Ionicons name="close" size={18} color="#9ca3af" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.membersListScroll} contentContainerStyle={{ paddingBottom: 10 }}>
              {/* Current User */}
              <View style={styles.memberItem}>
                <View style={styles.memberInfo}>
                  <View style={[styles.statusDot, { backgroundColor: isTracking ? '#10b981' : '#6b7280' }]} />
                  <View style={styles.memberDetails}>
                    <Text style={styles.memberName}>You</Text>
                    <Text style={styles.memberStatus}>
                      {isTracking ? 'Sharing location' : 'Not sharing'}
                    </Text>
                  </View>
                </View>
                {currentLocation && (
                  <TouchableOpacity
                    style={styles.memberLocationButton}
                    onPress={() => { closeMembersSheet(); handleCenterOnUser(); }}
                  >
                    <Ionicons name="locate" size={14} color="#3b82f6" />
                  </TouchableOpacity>
                )}
              </View>

              {/* Group Members */}
              {groupMembers.map((member) => {
                const STALE_MS = 120000; // 2 minutes
                const isRecent = new Date().getTime() - new Date(member.timestamp).getTime() < STALE_MS;
                const presence = appStatesByUser[member.id]
                const dotColor = presence === 'background' ? '#f59e0b' : (isRecent ? '#10b981' : '#9ca3af')
                const statusLabel = presence === 'background' ? 'Minimized' : (isRecent ? 'Active' : 'Stopped sharing')
                return (
                  <View key={member.id} style={styles.memberItem}>
                    <TouchableOpacity 
                      style={styles.memberInfo}
                      onPress={() => {
                        closeMembersSheet()
                        // Center on member's location immediately
                        setCenterOnCoords({
                          lat: member.lat,
                          lng: member.lng,
                          zoom: 17
                        })
                        setCenterCoordsKey(prev => prev + 1)
                        showToast(`Centered on ${member.name}`, 'info')
                      }}
                    >
                      <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                      <View style={styles.memberDetails}>
                        <Text style={styles.memberName}>{member.name}</Text>
                        <Text style={styles.memberStatus}>{statusLabel} • {new Date(member.timestamp).toLocaleTimeString()}</Text>
                      </View>
                    </TouchableOpacity>
                    <View style={styles.memberActionsRow}>
                      <TouchableOpacity
                        style={[styles.memberActionBtn, !isRecent && { opacity: 0.6 }]}
                        onPress={() => {
                          closeMembersSheet()
                          // Open in maps app
                          if (Platform.OS === 'ios') {
                            openInAppleMaps(member.lat, member.lng, member.name)
                            showToast('Opening Apple Maps…', 'info')
                          } else {
                            openInGoogleMaps(member.lat, member.lng, member.name)
                            showToast('Opening Google Maps…', 'info')
                          }
                        }}
                      >
                        <Ionicons name="navigate" size={16} color="#3b82f6" />
                      </TouchableOpacity>
                    </View>
                  </View>
                )
              })}

              {groupMembers.length === 0 && (
                <View style={styles.emptyMembersContainer}>
                  <Text style={styles.emptyMembersText}>🔍 No other members sharing location yet</Text>
                  <Text style={styles.emptyMembersSubtext}>Other group members will appear here when they start sharing their location</Text>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </>
      )}

      {/* SOS bottom sheet */}
      {sosOpen && (
        <>
          <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={closeSosSheet} />
          <Animated.View
            style={[
              styles.sosSheet,
              { paddingBottom: sheetBottomPadding },
              {
                transform: [
                  {
                    translateY: sosAnim.interpolate({ inputRange: [0, 1], outputRange: [220, 0] }),
                  },
                ],
                opacity: sosAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              },
            ]}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sosHeaderRow}>
              <View style={styles.sosIconWrap}>
                <Ionicons name="alert" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sosTitle}>Send SOS to group?</Text>
                <Text style={styles.sosDescription}>This will alert all members in the group immediately.</Text>
              </View>
              <TouchableOpacity onPress={closeSosSheet} style={styles.sheetCloseBtn}>
                <Ionicons name="close" size={18} color="#9ca3af" />
              </TouchableOpacity>
            </View>

            <View style={styles.sosActionsRow}>
              <TouchableOpacity style={styles.sosSecondaryBtn} onPress={closeSosSheet}>
                <Text style={styles.sosSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.sosPrimaryBtn} onPress={confirmSendSOS}>
                <Text style={styles.sosPrimaryText}>Send SOS</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </>
      )}

      {/* Toast Notifications */}
      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.visible}
        onHide={() => setToast((prev) => ({ ...prev, visible: false }))}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a1a",
    paddingTop: 60,
  },
  map: {
    flex: 1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  groupHeader: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.95)",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 20,
    paddingBottom: 50,
    paddingHorizontal: 20,
    minHeight: 120,
    zIndex: 500,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  backButton: {
    padding: 12,
    backgroundColor: "rgba(59, 130, 246, 0.95)",
    borderRadius: 12,
    marginRight: 16,
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  groupInfo: {
    flex: 1,
    marginLeft: 4,
  },
  groupName: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  groupCode: {
    color: "#a8a8a8",
    fontSize: 13,
    marginTop: 3,
    fontWeight: "500",
  },
  sosButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ef4444",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 999,
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  sosText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  controlPanel: {
    position: "absolute",
    bottom: 120,
    right: 16,
    flexDirection: "column",
    gap: 8,
    zIndex: 1000,
  },
  membersPanel: {
    position: "absolute",
    bottom: 20,
    left: 16,
    right: 80,
    backgroundColor: "rgba(0, 0, 0, 0.9)",
    borderRadius: 12,
    zIndex: 999,
  },
  membersPanelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 20,
  },
  membersHeaderContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  membersPanelTitle: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  statusIndicators: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginLeft: 8,
  },
  statusItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  locationStatus: {
    backgroundColor: '#2d2d2d',
    padding: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  mapContainer: {
    flex: 1,
    margin: 16,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#10b981',
    position: 'relative',
  },
  secondaryControls: {
    flexDirection: 'row',
    gap: 12,
  },
  controlButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  primaryButton: {
    backgroundColor: '#10b981',
  },
  activeButton: {
    backgroundColor: '#ef4444',
  },
  secondaryButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  membersButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberCount: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#3b82f6',
    marginTop: 2,
  },
  controlButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  // debugInfo removed
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 18,
    marginBottom: 20,
  },
  backButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  membersList: {
    backgroundColor: '#1a1a1a',
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#404040',
  },
  memberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  memberDetails: {
    flex: 1,
  },
  memberName: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
  },
  memberStatus: {
    color: '#6b7280',
    fontSize: 12,
    marginTop: 2,
  },
  memberLocationButton: {
    padding: 8,
    backgroundColor: '#404040',
    borderRadius: 6,
  },
  memberActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memberActionBtn: {
    padding: 8,
    backgroundColor: '#404040',
    borderRadius: 6,
  },
  emptyMembersContainer: {
    padding: 20,
    alignItems: 'center',
  },
  emptyMembersText: {
    color: '#6b7280',
    fontSize: 12,
    fontStyle: 'italic',
  },
  emptyMembersSubtext: {
    color: '#6b7280',
    fontSize: 10,
    textAlign: 'center',
    marginTop: 4,
    opacity: 0.7,
  },
  // Bottom sheet styles (continued)
  sheetOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
    zIndex: 1900,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
    paddingBottom: 20,
    paddingHorizontal: 16,
    backgroundColor: '#111827',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#374151',
    marginBottom: 12,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  sheetAvatarText: {
    color: '#ffffff',
    fontWeight: '800',
  },
  sheetTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  sheetSubTitle: {
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 2,
  },
  sheetCloseBtn: {
    padding: 8,
    marginLeft: 6,
  },
  sheetStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  statPill: {
    backgroundColor: '#1f2937',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statPillText: {
    color: '#9ca3af',
    fontSize: 12,
    fontWeight: '600',
  },
  sheetActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  sheetActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  sheetActionText: {
    color: '#e5e7eb',
    fontSize: 14,
    fontWeight: '700',
  },
  // Members sheet styles
  membersSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
    paddingBottom: 20,
    paddingHorizontal: 16,
    backgroundColor: '#111827',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
    zIndex: 2000,
  },
  membersHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  membersTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  membersListScroll: {
    maxHeight: height * 0.6,
    backgroundColor: '#0f172a',
    borderRadius: 12,
  },
  // SOS sheet styles
  sosSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
    paddingBottom: 20,
    paddingHorizontal: 16,
    backgroundColor: '#111827',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
    zIndex: 2000,
  },
  sosHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  sosIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  sosTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  sosDescription: {
    color: '#9ca3af',
    fontSize: 12,
    marginTop: 2,
  },
  sosActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  sosSecondaryBtn: {
    flex: 1,
    backgroundColor: '#1f2937',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  sosSecondaryText: {
    color: '#e5e7eb',
    fontSize: 14,
    fontWeight: '700',
  },
  sosPrimaryBtn: {
    flex: 1,
    backgroundColor: '#ef4444',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  sosPrimaryText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // Removed floating SOS styles
})
