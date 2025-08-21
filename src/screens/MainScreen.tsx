"use client"

import { useState, useEffect, useRef } from "react"
import { View, StyleSheet, Dimensions, TouchableOpacity, Text, Alert, Linking, Platform } from "react-native"
import MapView, { Marker, type Region } from "react-native-maps"
import { Ionicons } from "@expo/vector-icons"
import { useLocation } from "@/hooks/useLocation"
import { useAuth } from "@/hooks/useAuth"
import { useNotifications } from "@/hooks/useNotifications"
import { useGroups } from "@/hooks/useGroups"
import { supabase } from "@/services/supabase"
import { calculateDistance, formatSpeed, formatDistance, getCenterPoint } from "@/utils/location"
import type { LocationUpdate, GroupMember, User, Group } from "@/types"
import Animated, { useSharedValue, useAnimatedStyle, withSpring, interpolate } from "react-native-reanimated"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Toast } from "@/components/Toast"

const { width, height } = Dimensions.get("window")

interface MemberLocation extends LocationUpdate {
  user: User
  distance?: number
}

interface MainScreenProps {
  group: Group | null
  onBack?: () => void
}

export default function MainScreen({ group, onBack }: MainScreenProps) {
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
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info"; visible: boolean }>({
    message: "",
    type: "info",
    visible: false,
  })

  const { user } = useAuth()
  const { currentLocation, isTracking, startTracking, stopTracking } = useLocation()
  const { sendProximityAlert } = useNotifications()
  const { setActiveGroup } = useGroups()

  const mapRef = useRef<MapView>(null)
  const memberListHeight = useSharedValue(0)
  const lastProximityCheck = useRef<{ [key: string]: number }>({})

  // Debug effect
  useEffect(() => {
    console.log("🚀 MainScreen mounted")
    console.log("📱 Group:", group)
    console.log("👤 User:", user)
    console.log("🔄 MapLoading initial state:", mapLoading)
  }, [])

  // Track mapLoading state changes
  useEffect(() => {
    console.log("🔄 MapLoading state changed:", mapLoading)
  }, [mapLoading])

  useEffect(() => {
    if (group) {
      setActiveGroup(group)
      loadGroupMembers()
      subscribeToLocationUpdates()
    }

    return () => {
      supabase.removeAllChannels()
    }
  }, [group])

  // Update map region when user's location is first available
  useEffect(() => {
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
    if (!group) return

    try {
      const { data, error } = await supabase
        .from("group_members")
        .select(`
          *,
          user:users(*)
        `)
        .eq("group_id", group.id)

      if (error) throw error
      setGroupMembers(data || [])
    } catch (error) {
      console.error("Error loading group members:", error)
    }
  }

  const subscribeToLocationUpdates = () => {
    if (!group) return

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
          handleLocationUpdate(payload.new as LocationUpdate)
        },
      )
      .subscribe()

    loadMemberLocations()
  }

  const loadMemberLocations = async () => {
    if (!group) return

    try {
      const { data, error } = await supabase
        .from("location_updates")
        .select(`
          *,
          user:users(*)
        `)
        .eq("group_id", group.id)
        .order("timestamp", { ascending: false })

      if (error) throw error

      const latestLocations: MemberLocation[] = []
      const userLocationMap = new Map<string, MemberLocation>()

      data?.forEach((location) => {
        if (!userLocationMap.has(location.user_id)) {
          userLocationMap.set(location.user_id, {
            ...location,
            user: location.user,
          })
        }
      })

      setMemberLocations(Array.from(userLocationMap.values()))
    } catch (error) {
      console.error("Error loading member locations:", error)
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
    }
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
      showToast("No active group selected", "error")
      return
    }

    const success = await startTracking(group.id)
    if (success) {
      showToast("Location sharing started!", "success")
    } else {
      showToast("Failed to start location sharing", "error")
    }
  }

  const handleStopTracking = async () => {
    await stopTracking()
    showToast("Location sharing stopped", "info")
  }

  const handleMarkerPress = (memberLocation: MemberLocation) => {
    if (!currentLocation) return

    const distance = calculateDistance(
      currentLocation.coords.latitude,
      currentLocation.coords.longitude,
      memberLocation.latitude,
      memberLocation.longitude,
    )

    Alert.alert(
      memberLocation.user.name,
      `Distance: ${formatDistance(distance)}\nSpeed: ${formatSpeed(memberLocation.speed)}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Get Directions",
          onPress: () => openDirections(memberLocation.latitude, memberLocation.longitude),
        },
      ],
    )
  }

  const openDirections = (latitude: number, longitude: number) => {
    const scheme = Platform.select({
      ios: "maps:0,0?q=",
      android: "geo:0,0?q=",
    })
    const latLng = `${latitude},${longitude}`
    const label = "Group Member"
    const url = Platform.select({
      ios: `${scheme}${label}@${latLng}`,
      android: `${scheme}${latLng}(${label})`,
    })

    if (url) {
      Linking.openURL(url)
    }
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

  const handleMapReady = () => {
    console.log("🗺️ Map is ready!")
    console.log("📱 Setting mapLoading to false")
    setMapLoading(false)
  }

  const handleRegionChange = (region: Region) => {
    console.log("📍 Map region changed:", region)
    setMapRegion(region)
  }

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type, visible: true })
  }

  const memberListStyle = useAnimatedStyle(() => ({
    height: memberListHeight.value,
    opacity: interpolate(memberListHeight.value, [0, 200], [0, 1]),
  }))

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
      </View>

      <MapView
        ref={mapRef}
        style={styles.map}
        region={mapRegion}
        showsUserLocation={true}
        showsMyLocationButton={false}
        followsUserLocation={false}
        mapType="standard"
        onMapReady={handleMapReady}
        onRegionChangeComplete={handleRegionChange}
        loadingEnabled={true}
        loadingIndicatorColor="#007AFF"
        loadingBackgroundColor="#f0f0f0"
      >
        {memberLocations.map((memberLocation) => (
          <Marker
            key={memberLocation.user_id}
            coordinate={{
              latitude: memberLocation.latitude,
              longitude: memberLocation.longitude,
            }}
            title={memberLocation.user.name}
            description={`Speed: ${formatSpeed(memberLocation.speed)}`}
          >
            <View style={styles.markerContainer}>
              <View style={[styles.marker, { backgroundColor: getMarkerColor(memberLocation.user_id) }]}>
                <Text style={styles.markerText}>{memberLocation.user.name.charAt(0).toUpperCase()}</Text>
              </View>
              {memberLocation.speed > 1 && (
                <View style={styles.speedIndicator}>
                  <Ionicons name="speedometer" size={12} color="#ffffff" />
                </View>
              )}
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={styles.groupHeader}>
        <TouchableOpacity style={styles.backButton} onPress={handleBackToGroups}>
          <Ionicons name="chevron-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.groupInfo}>
          <Text style={styles.groupName}>{group?.name}</Text>
          <Text style={styles.groupCode}>Code: {group?.code}</Text>
        </View>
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

        <TouchableOpacity style={styles.controlButton} onPress={centerMapOnMembers}>
          <Ionicons name="locate" size={20} color="#3b82f6" />
          <Text style={styles.controlButtonText}>Center Map</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.controlButton} onPress={toggleMemberList}>
          <Ionicons name="people" size={20} color="#3b82f6" />
          <Text style={styles.controlButtonText}>Members ({memberLocations.length})</Text>
        </TouchableOpacity>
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
            <TouchableOpacity
              key={memberLocation.user_id}
              style={styles.memberItem}
              onPress={() => handleMarkerPress(memberLocation)}
            >
              <View style={[styles.memberAvatar, { backgroundColor: getMarkerColor(memberLocation.user_id) }]}>
                <Text style={styles.memberAvatarText}>{memberLocation.user.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>{memberLocation.user.name}</Text>
                <Text style={styles.memberDetails}>
                  {formatDistance(distance)} • {formatSpeed(memberLocation.speed)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#6b7280" />
            </TouchableOpacity>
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
      </View>

      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.visible}
        onHide={() => setToast({ ...toast, visible: false })}
      />
    </View>
  )
}

const getMarkerColor = (userId: string): string => {
  const colors = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"]
  const hash = userId.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return colors[hash % colors.length]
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
    justifyContent: "space-between",
    gap: 8,
  },
  controlButton: {
    flex: 1,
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
})
