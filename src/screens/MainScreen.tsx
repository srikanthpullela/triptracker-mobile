"use client"

import { useState, useEffect, useRef } from "react"
import { View, StyleSheet, Dimensions, TouchableOpacity, Text, Alert, Linking, Platform, Modal, ActivityIndicator, AppState, BackHandler, type AppStateStatus } from "react-native"
import MapView, { Marker, type Region } from "react-native-maps"
import { Ionicons } from "@expo/vector-icons"
import { useLocation } from "@/hooks/useLocation"
import { useRealtimeLocation } from "@/services/realtimeLocation"
import { useAuth } from "@/hooks/useAuth"
import { useNotifications } from "@/hooks/useNotifications"
import { useGroups } from "@/hooks/useGroups"
import { supabase } from "@/services/supabase"
import { calculateDistance, formatSpeed, formatDistance, getCenterPoint } from "@/utils/location"
import type { LocationUpdate, GroupMember, User, Group } from "@/types"
import Animated, { useSharedValue, useAnimatedStyle, withSpring, interpolate } from "react-native-reanimated"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Toast } from "@/components/Toast"
import ShareStatusButton from "@/components/ShareStatusButton"
import { ErrorBoundary } from "@/components/ErrorBoundary"
import { DevAlert, safeAsync } from "@/utils/devAlert"

const { width, height } = Dimensions.get("window")

interface MemberLocation extends LocationUpdate {
  user: User
  distance?: number
}

interface MainScreenProps {
  group: Group | null
  onBack?: () => void
}

function MainScreenComponent({ group, onBack }: MainScreenProps) {
  // Add immediate safety checks
  const [initializationError, setInitializationError] = useState<string | null>(null)
  
  // Initialize with safe defaults
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([])
  const [memberLocations, setMemberLocations] = useState<MemberLocation[]>([])
  const [mapRegion, setMapRegion] = useState<Region>({
    latitude: 37.78825,
    longitude: -122.4324,
    latitudeDelta: 0.0922,
    longitudeDelta: 0.0421,
  })
  const [showMemberList, setShowMemberList] = useState(false)
  const [autoCenterEnabled, setAutoCenterEnabled] = useState(true)
  const [mapLoading, setMapLoading] = useState(true)
  const [destination, setDestination] = useState<{ latitude: number; longitude: number; name?: string } | null>(null)
  const [mapError, setMapError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info"; visible: boolean }>({
    message: "",
    type: "info",
    visible: false,
  })
  const [infoModalVisible, setInfoModalVisible] = useState(false)
  const [selectedMember, setSelectedMember] = useState<MemberLocation | null>(null)
  const [centerLoading, setCenterLoading] = useState(false)
  const [myLocationLoading, setMyLocationLoading] = useState(false)
  const [showGroupMenu, setShowGroupMenu] = useState(false)

  // Immediate validation on mount
  useEffect(() => {
    try {
      console.log("🚀 MainScreen IMMEDIATE VALIDATION")
      console.log("Group:", group)
      console.log("OnBack function:", typeof onBack)
      
      if (!group) {
        const error = "CRITICAL: MainScreen rendered without group prop"
        console.error(error)
        setInitializationError(error)
        DevAlert.error(error)
        return
      }
      
      if (!group.id) {
        const error = "CRITICAL: Group missing ID"
        console.error(error)
        setInitializationError(error)
        DevAlert.error(error)
        return
      }
      
      console.log("✅ MainScreen basic validation passed")
    } catch (error) {
      const errorMsg = `CRITICAL: MainScreen initialization failed: ${error}`
      console.error(errorMsg)
      setInitializationError(errorMsg)
      DevAlert.error(errorMsg)
    }
  }, [])

  const { user } = useAuth()
  const { currentLocation, isTracking, startTracking, stopTracking } = useLocation()
  const { updateUserLocation } = useRealtimeLocation()
  const { sendProximityAlert, sendSosPushToGroup } = useNotifications()
  const { setActiveGroup, leaveGroup, subscribeToGroupChanges } = useGroups()

  const mapRef = useRef<MapView>(null)
  const memberListHeight = useSharedValue(0)
  const lastProximityCheck = useRef<{ [key: string]: number }>({})
  const presenceChannelRef = useRef<any>(null)
  const [appStatesByUser, setAppStatesByUser] = useState<Record<string, 'active' | 'background'>>({})

  // Enhanced debug effect with error handling
  useEffect(() => {
    try {
      console.log("🚀 MainScreen mounted")
      console.log("📱 Group:", group)
      console.log("👤 User:", user)
      console.log("🔄 MapLoading initial state:", mapLoading)
      
      if (!group) {
        DevAlert.warning("MainScreen mounted without a group")
      }
      if (!user) {
        DevAlert.warning("MainScreen mounted without a user")
      }
    } catch (error) {
      DevAlert.error("Error in MainScreen mount effect", error)
    }
  }, [])

  // Track mapLoading state changes
  useEffect(() => {
    console.log("🔄 MapLoading state changed:", mapLoading)
  }, [mapLoading])

  useEffect(() => {
    let unsubscribeGroupChanges: (() => void) | null = null
    
    if (group) {
      try {
        console.log("🔄 MainScreen: Initializing group:", group.name)
        // Don't call setActiveGroup here - it's already set by App.tsx
        loadGroupMembers()
        subscribeToLocationUpdates()
        
        // Subscribe to group membership changes
        unsubscribeGroupChanges = subscribeToGroupChanges(group.id, (event, userName) => {
          if (event === 'joined') {
            setToast({
              message: `${userName} joined the group`,
              type: "info",
              visible: true,
            })
          } else if (event === 'left') {
            setToast({
              message: `${userName} left the group`,
              type: "info",  
              visible: true,
            })
          }
        })
        
  // Presence ping only if sharing is active
  if (isTracking && currentLocation) {
          try {
            updateUserLocation({
              latitude: currentLocation.coords.latitude,
              longitude: currentLocation.coords.longitude,
              speed: currentLocation.coords.speed || 0,
              heading: currentLocation.coords.heading || 0,
              accuracy: currentLocation.coords.accuracy || 0,
              timestamp: new Date(currentLocation.timestamp).toISOString(),
            } as any)
          } catch (e) {
            console.warn('Presence ping failed', e)
          }
        }
      } catch (error) {
        console.error("Error initializing group:", error)
        setMapError("Failed to initialize group")
        showToast("Error loading group data", "error")
      }
    }

    return () => {
      try {
        console.log("🧹 MainScreen: Cleaning up subscriptions")
        if (unsubscribeGroupChanges) {
          unsubscribeGroupChanges()
        }
        supabase.removeAllChannels()
      } catch (error) {
        console.error("Error cleaning up channels:", error)
      }
    }
  }, [group])

  // Handle hardware back button
  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      console.log("🔙 Hardware back button pressed in MainScreen")
      if (onBack) {
        onBack()
        return true // Prevent default behavior
      }
      return false // Allow default behavior if no onBack handler
    })

    return () => backHandler.remove()
  }, [onBack])

  // Presence: broadcast our app state (active/background) and track others'
  useEffect(() => {
    if (!group || !user) return

    try {
      const channel = supabase.channel(`presence_${group.id}`, {
        config: { presence: { key: user.id } },
      })

      presenceChannelRef.current = channel

      channel
        .on('presence', { event: 'sync' }, () => {
          try {
            const state = channel.presenceState() as Record<string, Array<any>>
            const map: Record<string, 'active' | 'background'> = {}
            Object.entries(state).forEach(([uid, metas]) => {
              const anyBackground = (metas || []).some((m: any) => m?.app_state === 'background')
              map[uid] = anyBackground ? 'background' : 'active'
            })
            setAppStatesByUser(map)
          } catch (e) {
            console.warn('Error syncing presence state', e)
          }
        })
        .subscribe((status: any) => {
          if (status === 'SUBSCRIBED') {
            // Track initial state on subscribe
            const current = AppState.currentState as AppStateStatus
            const app_state = current === 'active' ? 'active' : 'background'
            try {
              channel.track({
                user_id: user.id,
                group_id: group.id,
                app_state,
                is_tracking: !!isTracking,
                updated_at: new Date().toISOString(),
              })
            } catch (e) {
              console.warn('Initial presence track failed', e)
            }
          }
        })

      return () => {
        try {
          channel.unsubscribe()
          presenceChannelRef.current = null
        } catch (e) {
          console.warn('Error cleaning presence channel', e)
        }
      }
    } catch (e) {
      console.warn('Error setting up presence channel', e)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.id, user?.id])

  // Track AppState changes and update presence metadata
  useEffect(() => {
    const handleAppStateChange = (state: AppStateStatus) => {
      const app_state = state === 'active' ? 'active' : 'background'
      try {
        presenceChannelRef.current?.track?.({
          user_id: user?.id,
          group_id: group?.id,
          app_state,
          is_tracking: !!isTracking,
          updated_at: new Date().toISOString(),
        })
      } catch (e) {
        // Non-fatal
      }
    }

    const sub = AppState.addEventListener('change', handleAppStateChange)
    // push current state once
    handleAppStateChange(AppState.currentState as AppStateStatus)
    return () => {
      sub.remove()
    }
  }, [isTracking, group?.id, user?.id])

  // Update map region when user's location is first available
  useEffect(() => {
    try {
      console.log("🎯 Current location:", currentLocation)
      console.log("🗺️ Current map region:", mapRegion)
      
      if (currentLocation && mapRegion.latitude === 37.78825) {
        // Only update if still on default San Francisco coordinates
        const newRegion = {
          latitude: currentLocation.coords.latitude,
          longitude: currentLocation.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }
        console.log("📍 Updating map region to user location:", newRegion)
        setMapRegion(newRegion)
        setMapError(null) // Clear any previous map errors
      }
    } catch (error) {
      console.error("Error updating map region:", error)
      setMapError("Failed to update map location")
    }
  }, [currentLocation])

  useEffect(() => {
    if (currentLocation && autoCenterEnabled && memberLocations.length > 0) {
      centerMapOnMembers()
    }
  }, [currentLocation, memberLocations, autoCenterEnabled])

  useEffect(() => {
    checkProximityAlerts()
  }, [memberLocations, currentLocation])

  const loadGroupMembers = async () => {
    if (!group) {
      DevAlert.warning("Attempted to load group members without a group")
      return
    }

    const result = await safeAsync(async () => {
      console.log("🔄 Loading group members for group:", group.id)
      const { data, error } = await supabase
        .from("group_members")
        .select(`
          *,
          user:users(*)
        `)
        .eq("group_id", group.id)

      if (error) {
        throw new Error(`Supabase error: ${error.message}`)
      }
      
      if (!data) {
        throw new Error("No data returned from group_members query")
      }

      console.log("✅ Group members loaded:", data.length)
      setGroupMembers(data)
      setMapError(null) // Clear any previous errors
      return data
    }, "Loading group members")

    if (!result) {
      setMapError("Failed to load group data")
      showToast("Failed to load group members", "error")
    }
  }

  const subscribeToLocationUpdates = () => {
    if (!group) return

    try {
      console.log("🔄 Subscribing to location updates for group:", group.id)
      const channel = supabase
        .channel(`location_updates_${group.id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "location_updates",
            filter: `group_id=eq.${group.id}`,
          },
          (payload) => {
            try {
              handleLocationUpdate(payload.new as LocationUpdate)
            } catch (error) {
              console.error("Error handling location update:", error)
            }
          },
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "chat_messages",
            filter: `group_id=eq.${group.id}`,
          },
      (payload) => {
            try {
              const msg = (payload.new as any)?.message as string
              const fromUserId = (payload.new as any)?.user_id as string
        if (fromUserId && user && fromUserId === user.id) return
              if (typeof msg === 'string' && msg.startsWith('[SOS]')) {
                const from = memberLocations.find(m => m.user_id === fromUserId)?.user?.name || 'A member'
                showToast(`${from} sent an SOS alert`, 'error')
              }
            } catch (e) {
              console.warn('Error processing chat message for SOS:', e)
            }
          }
        )
        .subscribe((status) => {
          console.log("📡 Location subscription status:", status)
          if (status === 'SUBSCRIBED') {
            console.log("✅ Successfully subscribed to location updates")
          }
        })

      loadMemberLocations()
    } catch (error) {
      console.error("Error setting up location subscription:", error)
      showToast("Failed to connect to real-time updates", "error")
    }
  }

  const loadMemberLocations = async () => {
    if (!group) return

    try {
      console.log("🔄 Loading member locations for group:", group.id)
      const { data, error } = await supabase
        .from("location_updates")
        .select(`
          *,
          user:users(*)
        `)
        .eq("group_id", group.id)
        .order("timestamp", { ascending: false })

      if (error) {
        console.error("Supabase error loading locations:", error)
        throw error
      }

      const latestLocations: MemberLocation[] = []
      const userLocationMap = new Map<string, MemberLocation>()

      data?.forEach((location) => {
        if (!userLocationMap.has(location.user_id) && location.user) {
          userLocationMap.set(location.user_id, {
            ...location,
            user: location.user,
          })
        }
      })

      userLocationMap.forEach((location) => {
        latestLocations.push(location)
      })

      console.log("✅ Member locations loaded:", latestLocations.length)
      setMemberLocations(latestLocations)
    } catch (error) {
      console.error("Error loading member locations:", error)
      showToast("Failed to load member locations", "error")
    }
  }

  const handleLocationUpdate = (newLocation: LocationUpdate) => {
    setMemberLocations((prev) => {
      const updated = prev.filter((loc) => loc.user_id !== newLocation.user_id)

      const member = groupMembers.find((m) => m.user_id === newLocation.user_id)
      if (member) {
        updated.push({
          ...newLocation,
          user: member.user,
        })
      }

      return updated
    })
  }

  const centerMapOnMembers = () => {
  setCenterLoading(true)
    const allLocations = memberLocations.map((loc) => ({
      latitude: loc.latitude,
      longitude: loc.longitude,
    }))

    if (currentLocation) {
      allLocations.push({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
      })
    }

    if (allLocations.length > 0) {
      const center = getCenterPoint(allLocations)
      const region: Region = {
        ...center,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      }
      mapRef.current?.animateToRegion(region, 1000)
      setMapRegion(region)
      setTimeout(() => setCenterLoading(false), 1000)
      return
    }
    setCenterLoading(false)
  }

  const centerMapOnMember = (memberLocation: MemberLocation) => {
    if (!memberLocation || !memberLocation.latitude || !memberLocation.longitude) return
    
    const region: Region = {
      latitude: memberLocation.latitude,
      longitude: memberLocation.longitude,
      latitudeDelta: 0.005, // Zoom in closer to see the specific member
      longitudeDelta: 0.005,
    }
    
    mapRef.current?.animateToRegion(region, 1000)
    setMapRegion(region)
    
    // Show a toast to indicate which member we're viewing
    showToast(`Viewing ${memberLocation.user.name}'s location`, "info")
  }

  const centerOnMyLocation = () => {
    if (!currentLocation) return
    setMyLocationLoading(true)
    const region: Region = {
      latitude: currentLocation.coords.latitude,
      longitude: currentLocation.coords.longitude,
      latitudeDelta: 0.005,
      longitudeDelta: 0.005,
    }
    mapRef.current?.animateToRegion(region, 1000)
    setMapRegion(region)
    setTimeout(() => setMyLocationLoading(false), 1000)
  }

  const checkProximityAlerts = () => {
    if (!currentLocation || !user) return

    const now = Date.now()
    const proximityThreshold = 1000 // 1km

    memberLocations.forEach((memberLocation) => {
      if (memberLocation.user_id === user.id) return

      const distance = calculateDistance(
        currentLocation.coords.latitude,
        currentLocation.coords.longitude,
        memberLocation.latitude,
        memberLocation.longitude,
      )

      const lastCheck = lastProximityCheck.current[memberLocation.user_id] || 0
      const timeSinceLastCheck = now - lastCheck

      if (distance <= proximityThreshold && timeSinceLastCheck > 300000) {
        sendProximityAlert(memberLocation.user.name, distance)
        lastProximityCheck.current[memberLocation.user_id] = now
      }
    })
  }

  const handleStartTracking = async () => {
    if (!group) {
      DevAlert.warning("Attempted to start tracking without a group")
      showToast("No active group selected", "error")
      return
    }

    const result = await safeAsync(async () => {
      const success = await startTracking(group.id)
      if (!success) {
        throw new Error("Failed to start location tracking")
      }
      showToast("Location sharing started!", "success")
      return success
    }, "Starting location tracking")

    if (!result) {
      showToast("Failed to start location sharing", "error")
    }
  }

  const handleStopTracking = async () => {
    const result = await safeAsync(async () => {
      await stopTracking()
      showToast("Location sharing stopped", "info")
    }, "Stopping location tracking")

    if (!result) {
      showToast("Failed to stop location sharing", "error")
    }
  }

  const handleMarkerPress = (memberLocation: MemberLocation) => {
    // Use the modern modal approach instead of old alert
    handleMemberInfo(memberLocation)
  }

  const handleMemberInfo = (memberLocation: MemberLocation) => {
    setSelectedMember(memberLocation)
    setInfoModalVisible(true)
  }

  const handleMemberNavigate = (memberLocation: MemberLocation) => {
    openDirectionsChoice(memberLocation.latitude, memberLocation.longitude, memberLocation.user.name)
  }

  const handleSendSOS = () => {
    if (!group || !user) return
    Alert.alert(
      'Send SOS',
      'This will alert all group members that you need help.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send',
          style: 'destructive',
          onPress: async () => {
            try {
              const message = `[SOS] ${user.name} needs help!`
              const { error } = await supabase.from('chat_messages').insert({
                group_id: group.id,
                user_id: user.id,
                message,
              })
              if (error) throw error
              // Fire push notifications to other members
              sendSosPushToGroup(group.id, 'SOS Alert', `${user.name} needs help!`)
              showToast('SOS sent', 'success')
            } catch (e) {
              console.error('Error sending SOS:', e)
              showToast('Failed to send SOS', 'error')
            }
          }
        }
      ]
    )
  }

  const openInAppleMaps = (latitude: number, longitude: number, label = 'Destination') => {
    const url = Platform.select({
      ios: `http://maps.apple.com/?ll=${latitude},${longitude}&q=${encodeURIComponent(label)}`,
      android: `geo:${latitude},${longitude}?q=${latitude},${longitude}(${encodeURIComponent(label)})`,
    })
    if (url) Linking.openURL(url)
  }

  const openInGoogleMaps = async (latitude: number, longitude: number, label = 'Destination') => {
    if (Platform.OS === 'ios') {
      const url = `comgooglemaps://?q=${latitude},${longitude}&center=${latitude},${longitude}&q=${encodeURIComponent(label)}&zoom=14`;
      const can = await Linking.canOpenURL('comgooglemaps://')
      if (can) return Linking.openURL(url)
      return openInAppleMaps(latitude, longitude, label)
    } else {
      const url = `google.navigation:q=${latitude},${longitude}`
      return Linking.openURL(url)
    }
  }

  const openDirectionsChoice = (latitude: number, longitude: number, label = 'Destination') => {
    const buttons: any[] = []
    if (Platform.OS === 'ios') {
      buttons.push({ text: 'Apple Maps', onPress: () => openInAppleMaps(latitude, longitude, label) })
      buttons.push({ text: 'Google Maps', onPress: () => openInGoogleMaps(latitude, longitude, label) })
    } else {
      buttons.push({ text: 'Google Maps', onPress: () => openInGoogleMaps(latitude, longitude, label) })
    }
    buttons.push({ text: 'Cancel', style: 'cancel' })
    Alert.alert('Open Directions', 'Choose maps app', buttons)
  }

  const toggleMemberList = () => {
    setShowMemberList(!showMemberList)
    memberListHeight.value = withSpring(showMemberList ? 0 : 200)
  }

  const handleBackToGroups = () => {
    console.log("🔙 Back button pressed - returning to group selection")
    console.log("🔍 onBack prop:", onBack ? "PROVIDED" : "UNDEFINED")
    try {
      if (onBack) {
        onBack()
        console.log("✅ Navigation back completed via onBack prop")
      } else {
        // Fallback to the old method if onBack is not provided
        setActiveGroup(null)
        console.log("✅ Active group cleared successfully (fallback)")
      }
    } catch (error) {
      console.error("❌ Error handling back navigation:", error)
    }
  }

  const handleLeaveGroup = async () => {
    if (!group) return

    Alert.alert(
      "Leave Group",
      `Are you sure you want to leave "${group.name}"? You'll need to join again with the group code.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Leave",
          style: "destructive",
          onPress: async () => {
            try {
              const result = await leaveGroup(group.id)
              if (result.error) {
                setToast({
                  message: result.error,
                  type: "error",
                  visible: true,
                })
              } else {
                setToast({
                  message: "Successfully left the group",
                  type: "success",
                  visible: true,
                })
                // Navigate back to group selection
                if (onBack) {
                  onBack()
                } else {
                  setActiveGroup(null)
                }
              }
            } catch (error) {
              setToast({
                message: "Failed to leave group",
                type: "error",
                visible: true,
              })
            }
            setShowGroupMenu(false)
          },
        },
      ]
    )
  }

  const handleMapReady = () => {
    try {
      console.log("🗺️ Map is ready!")
      console.log("📱 Setting mapLoading to false")
      setMapLoading(false)
      setMapError(null)
      DevAlert.success("Map loaded successfully")
    } catch (error) {
      DevAlert.error("Error on map ready", error)
      setMapError("Map initialization failed")
    }
  }

  const handleRegionChange = (region: Region) => {
    try {
      console.log("📍 Map region changed:", region)
      setMapRegion(region)
    } catch (error) {
      DevAlert.error("Error handling region change", error)
    }
  }

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type, visible: true })
  }

  const handleSetDestination = (coordinate: { latitude: number; longitude: number }) => {
    setDestination({
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      name: "Selected Destination"
    })
    showToast("Destination set! Long press to change or clear.", "success")
  }

  const handleClearDestination = () => {
    setDestination(null)
    showToast("Destination cleared", "info")
  }

  const memberListStyle = useAnimatedStyle(() => ({
    height: memberListHeight.value,
    opacity: interpolate(memberListHeight.value, [0, 200], [0, 1]),
  }))

  // Early return if initialization failed
  if (initializationError) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <View style={{ backgroundColor: '#ef4444', padding: 20, borderRadius: 10, margin: 20 }}>
          <Text style={{ color: '#ffffff', fontSize: 18, fontWeight: 'bold', textAlign: 'center', marginBottom: 10 }}>
            ❌ Initialization Error
          </Text>
          <Text style={{ color: '#ffffff', fontSize: 14, textAlign: 'center', marginBottom: 20 }}>
            {initializationError}
          </Text>
          <TouchableOpacity 
            style={{ backgroundColor: '#ffffff', padding: 10, borderRadius: 5 }}
            onPress={() => onBack?.()}
          >
            <Text style={{ color: '#ef4444', fontWeight: 'bold', textAlign: 'center' }}>
              Go Back
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {/* Debug info to show that location is working */}
      <View style={styles.debugInfo}>
        <Text style={styles.debugText}>
          📍 Location: {currentLocation ? 
            `${currentLocation.coords.latitude.toFixed(6)}, ${currentLocation.coords.longitude.toFixed(6)}` : 
            'Getting location...'}
        </Text>
        <Text style={styles.debugText}>
          🗺️ Map Region: {mapRegion.latitude.toFixed(6)}, {mapRegion.longitude.toFixed(6)}
        </Text>
        <Text style={styles.debugText}>
          👥 Members: {memberLocations.length}
        </Text>
        <Text style={styles.debugText}>
          🔄 Map Loading: {mapLoading ? 'TRUE' : 'FALSE'}
        </Text>
        {mapError && (
          <Text style={[styles.debugText, { color: '#ef4444' }]}>
            ❌ Map Error: {mapError}
          </Text>
        )}
      </View>

      {/* Only render map if we have a valid group */}
      {group && group.id ? (
        <MapView
          ref={mapRef}
          style={styles.map}
          region={mapRegion}
          showsUserLocation={true}
          showsMyLocationButton={false}
          followsUserLocation={false}
          mapType="standard"
          loadingEnabled={true}
          loadingIndicatorColor="#3b82f6"
          loadingBackgroundColor="#1a1a1a"
          onMapReady={() => {
            try {
              console.log("✅ Map ready for group:", group.name)
              setMapLoading(false)
              setMapError(null)
              DevAlert.success("Map loaded successfully")
              // Presence ping on map ready (only when sharing)
              if (isTracking && currentLocation) {
                try {
                  updateUserLocation({
                    latitude: currentLocation.coords.latitude,
                    longitude: currentLocation.coords.longitude,
                    speed: currentLocation.coords.speed || 0,
                    heading: currentLocation.coords.heading || 0,
                    accuracy: currentLocation.coords.accuracy || 0,
                    timestamp: new Date(currentLocation.timestamp).toISOString(),
                  } as any)
                } catch (e) {
                  console.warn('Presence ping on map ready failed', e)
                }
              }
            } catch (error) {
              console.error("Error on map ready:", error)
              setMapError("Map initialization failed")
              DevAlert.error("Map initialization failed", error)
            }
          }}
        onRegionChangeComplete={(region) => {
          try {
            handleRegionChange(region)
          } catch (error) {
            console.error("Error on region change:", error)
          }
        }}
        onLongPress={(event) => {
          try {
            if (destination) {
              Alert.alert(
                "Destination",
                "Do you want to set a new destination or clear the current one?",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Clear", onPress: handleClearDestination },
                  { text: "Set New", onPress: () => handleSetDestination(event.nativeEvent.coordinate) }
                ]
              )
            } else {
              handleSetDestination(event.nativeEvent.coordinate)
            }
          } catch (error) {
            console.error("Error handling map long press:", error)
          }
        }}
      >
        {/* Destination marker */}
        {destination && (
          <Marker
            coordinate={destination}
            title="Destination"
            description="Trip destination"
          >
            <View style={styles.destinationMarker}>
              <Ionicons name="flag" size={24} color="#ffffff" />
            </View>
          </Marker>
        )}

        {/* Member location markers */}
        {memberLocations && memberLocations.length > 0 && memberLocations.map((memberLocation) => {
          if (!memberLocation || !memberLocation.user || !memberLocation.latitude || !memberLocation.longitude) {
            return null
          }
          
          return (
            <Marker
              key={memberLocation.user_id}
              coordinate={{
                latitude: memberLocation.latitude,
                longitude: memberLocation.longitude,
              }}
              title={memberLocation.user.name}
              description={`Speed: ${formatSpeed(memberLocation.speed)}`}
              onPress={() => handleMemberInfo(memberLocation)}
            >
              <View style={styles.markerContainer}>
                <View style={[
                  styles.marker,
                  { backgroundColor: appStatesByUser[memberLocation.user_id] === 'background' ? '#f59e0b' : getMarkerColor(memberLocation.user_id) },
                ]}>
                  <Text style={styles.markerText}>{memberLocation.user.name.charAt(0).toUpperCase()}</Text>
                </View>
                {memberLocation.speed > 1 && (
                  <View style={styles.speedIndicator}>
                    <Ionicons name="speedometer" size={12} color="#ffffff" />
                  </View>
                )}
              </View>
            </Marker>
          )
        })}
      </MapView>
      ) : (
        <View style={[styles.map, { backgroundColor: '#1a1a1a', justifyContent: 'center', alignItems: 'center' }]}>
          <Text style={{ color: '#ffffff', fontSize: 16 }}>Loading map...</Text>
        </View>
      )}

      <View style={styles.groupHeader}>
        <TouchableOpacity style={styles.backButton} onPress={handleBackToGroups}>
          <Ionicons name="chevron-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.groupInfo}>
          <Text style={styles.groupName}>{group?.name}</Text>
          <Text style={styles.groupCode}>Code: {group?.code}</Text>
        </View>
        <TouchableOpacity style={styles.menuButton} onPress={() => setShowGroupMenu(true)}>
          <Ionicons name="ellipsis-vertical" size={24} color="#ffffff" />
        </TouchableOpacity>
      </View>

      <View style={styles.controlPanel}>
        <TouchableOpacity
          style={[styles.controlButton, isTracking && styles.controlButtonActive]}
          onPress={isTracking ? handleStopTracking : handleStartTracking}
        >
          <Ionicons name={isTracking ? "stop" : "play"} size={20} color={isTracking ? "#ffffff" : "#3b82f6"} />
          <Text style={[styles.controlButtonText, isTracking && styles.controlButtonTextActive]}>
            {isTracking ? "Stop Sharing" : "Start Sharing"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.controlButton} onPress={centerOnMyLocation} disabled={myLocationLoading}>
          {myLocationLoading ? (
            <ActivityIndicator size="small" color="#3b82f6" />
          ) : (
            <Ionicons name="locate" size={20} color="#3b82f6" />
          )}
          <Text style={styles.controlButtonText}>My Location</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.controlButton} onPress={centerMapOnMembers} disabled={centerLoading}>
          {centerLoading ? (
            <ActivityIndicator size="small" color="#3b82f6" />
          ) : (
            <Ionicons name="people" size={20} color="#3b82f6" />
          )}
          <Text style={styles.controlButtonText}>Group View</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.controlButton} onPress={toggleMemberList}>
          <Ionicons name="people" size={20} color="#3b82f6" />
          <Text style={styles.controlButtonText}>Members ({memberLocations.length})</Text>
        </TouchableOpacity>

        {user && group && (
          <ShareStatusButton
            group={group}
            groupMembers={groupMembers}
            memberLocations={memberLocations}
            currentUser={user}
          />
        )}
      </View>

      <Animated.View style={[styles.memberList, memberListStyle]}>
        <View style={styles.memberListHeader}>
          <Text style={styles.memberListTitle}>Group Members</Text>
          <TouchableOpacity onPress={toggleMemberList}>
            <Ionicons name="close" size={24} color="#ffffff" />
          </TouchableOpacity>
        </View>

        {memberLocations.map((memberLocation) => {
          const distance = currentLocation
            ? calculateDistance(
                currentLocation.coords.latitude,
                currentLocation.coords.longitude,
                memberLocation.latitude,
                memberLocation.longitude,
              )
            : 0

          return (
            <View key={memberLocation.user_id} style={styles.memberItem}>
              <TouchableOpacity style={styles.memberMainContent} onPress={() => centerMapOnMember(memberLocation)}>
                <View style={[
                  styles.memberAvatar,
                  { backgroundColor: appStatesByUser[memberLocation.user_id] === 'background' ? '#f59e0b' : getMarkerColor(memberLocation.user_id) },
                ]}>
                  <Text style={styles.memberAvatarText}>{memberLocation.user.name.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{memberLocation.user.name}</Text>
                  <Text style={styles.memberDetails}>
                    {formatDistance(distance)} • {formatSpeed(memberLocation.speed)}
                  </Text>
                </View>
              </TouchableOpacity>
              <View style={styles.memberActionsRow}>
                <TouchableOpacity style={styles.memberActionBtn} onPress={() => handleMemberNavigate(memberLocation)}>
                  <Ionicons name="navigate-outline" size={22} color="#10b981" />
                </TouchableOpacity>
              </View>
            </View>
          )
        })}
      </Animated.View>

      <View style={styles.statusBar}>
        <View style={styles.statusItem}>
          <Ionicons name="people" size={16} color="#6b7280" />
          <Text style={styles.statusText}>{memberLocations.length} members</Text>
        </View>
        {currentLocation && (
          <View style={styles.statusItem}>
            <Ionicons name="speedometer" size={16} color="#6b7280" />
            <Text style={styles.statusText}>{formatSpeed(currentLocation.coords.speed || 0)}</Text>
          </View>
        )}
        <View style={[styles.statusItem, styles.trackingStatus]}>
          <View style={[styles.statusDot, { backgroundColor: isTracking ? "#10b981" : "#ef4444" }]} />
          <Text style={styles.statusText}>{isTracking ? "Sharing" : "Not Sharing"}</Text>
        </View>
        <View style={styles.statusItem}>
          <View style={[styles.statusDot, { backgroundColor: '#f59e0b' }]} />
          <Text style={styles.statusText}>Minimized</Text>
        </View>
      </View>

      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.visible}
        onHide={() => setToast({ ...toast, visible: false })}
      />

      {/* SOS Floating Button */}
      {group && (
        <View style={styles.sosContainer}>
          <TouchableOpacity style={styles.sosButton} onPress={handleSendSOS}>
            <Ionicons name="alert-circle" size={24} color="#ffffff" />
            <Text style={styles.sosText}>SOS</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Member Info Modal */}
      <Modal visible={infoModalVisible} transparent animationType="fade" onRequestClose={() => setInfoModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { paddingBottom: 12 }]}>
            <View style={styles.memberInfoHeader}>
              <Text style={styles.memberListTitle}>Member Info</Text>
              <TouchableOpacity onPress={() => setInfoModalVisible(false)}>
                <Ionicons name="close" size={24} color="#ffffff" />
              </TouchableOpacity>
            </View>
            {selectedMember && (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[styles.memberAvatar, { backgroundColor: getMarkerColor(selectedMember.user_id) }]}>
                    <Text style={styles.memberAvatarText}>{selectedMember.user.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>{selectedMember.user.name}</Text>
                    <Text style={styles.memberDetails}>Last update: {new Date(selectedMember.timestamp).toLocaleTimeString()}</Text>
                  </View>
                </View>
                <Text style={styles.memberDetails}>Lat: {selectedMember.latitude.toFixed(6)}</Text>
                <Text style={styles.memberDetails}>Lng: {selectedMember.longitude.toFixed(6)}</Text>
                <Text style={styles.memberDetails}>Speed: {formatSpeed(selectedMember.speed)}</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TouchableOpacity style={[styles.controlButton, { flex: 1 }]} onPress={() => {
                    setInfoModalVisible(false); handleMemberNavigate(selectedMember)
                  }}>
                    <Ionicons name="navigate-outline" size={20} color="#10b981" />
                    <Text style={styles.controlButtonText}>Navigate</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Group Menu Modal */}
      <Modal visible={showGroupMenu} transparent animationType="fade" onRequestClose={() => setShowGroupMenu(false)}>
        <TouchableOpacity style={styles.modalOverlay} onPress={() => setShowGroupMenu(false)}>
          <View style={[styles.modalCard, { paddingBottom: 12, minWidth: 200 }]}>
            <View style={styles.memberInfoHeader}>
              <Text style={styles.memberListTitle}>Group Options</Text>
              <TouchableOpacity onPress={() => setShowGroupMenu(false)}>
                <Ionicons name="close" size={24} color="#ffffff" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={[styles.controlButton, { backgroundColor: "#ef4444" }]} onPress={handleLeaveGroup}>
              <Ionicons name="exit-outline" size={20} color="#ffffff" />
              <Text style={[styles.controlButtonText, { color: "#ffffff" }]}>Leave Group</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  )
}

const getMarkerColor = (userId: string): string => {
  const colors = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"]
  const hash = userId.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return colors[hash % colors.length]
}

// Wrap MainScreen with ErrorBoundary
export default function MainScreen(props: MainScreenProps) {
  return (
    <ErrorBoundary>
      <MainScreenComponent {...props} />
    </ErrorBoundary>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a1a",
  },
  map: {
    flex: 1,
  },
  groupHeader: {
    position: "absolute",
    top: 60,
    left: 16,
    right: 16,
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backButton: {
    padding: 8,
    backgroundColor: "#404040",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 40,
    minHeight: 40,
  },
  menuButton: {
    padding: 8,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 40,
    minHeight: 40,
  },
  groupInfo: {
    flex: 1,
  },
  groupName: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 2,
  },
  groupCode: {
    color: "#3b82f6",
    fontSize: 12,
  },
  markerContainer: {
    alignItems: "center",
  },
  marker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#ffffff",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  markerText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "bold",
  },
  speedIndicator: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: "#10b981",
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  controlPanel: {
    position: "absolute",
    bottom: 100,
    left: 16,
    right: 16,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  controlButton: {
    flex: 1,
    minWidth: "48%",
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  controlButtonActive: {
    backgroundColor: "#ef4444",
  },
  controlButtonText: {
    color: "#3b82f6",
    fontSize: 12,
    fontWeight: "600",
  },
  controlButtonTextActive: {
    color: "#ffffff",
  },
  memberList: {
    position: "absolute",
    bottom: 180,
    left: 16,
    right: 16,
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    overflow: "hidden",
  },
  memberListHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#404040",
  },
  memberListTitle: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  memberItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#404040",
  },
  memberMainContent: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  memberAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  memberAvatarText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "bold",
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 2,
  },
  memberDetails: {
    color: "#6b7280",
    fontSize: 12,
  },
  memberActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  memberActionBtn: {
    padding: 6,
    backgroundColor: '#404040',
    borderRadius: 8,
  },
  statusBar: {
    position: "absolute",
    top: 130,
    left: 16,
    right: 16,
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statusText: {
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "500",
  },
  trackingStatus: {
    backgroundColor: "#404040",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  mapLoadingOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#1a1a1a",
    zIndex: 1000,
  },
  debugInfo: {
    position: "absolute",
    top: 150,
    left: 16,
    right: 16,
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
    zIndex: 100,
  },
  debugText: {
    color: "#ffffff",
    fontSize: 14,
    marginBottom: 8,
    fontFamily: "monospace",
  },
  destinationMarker: {
    backgroundColor: "#ef4444",
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#ffffff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  sosContainer: {
    position: 'absolute',
    right: 16,
    bottom: 48,
  },
  sosButton: {
    backgroundColor: '#ef4444',
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  sosText: {
    color: '#fff',
    fontWeight: '700',
  },
  modalCard: {
    backgroundColor: '#2d2d2d',
    borderRadius: 12,
    width: '90%',
    padding: 16,
  },
  memberInfoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  errorContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#1a1a1a",
    padding: 20,
  },
  errorTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#ef4444",
    marginTop: 16,
    marginBottom: 8,
    textAlign: "center",
  },
  errorMessage: {
    fontSize: 16,
    color: "#6b7280",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 24,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#3b82f6",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  retryButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
})
