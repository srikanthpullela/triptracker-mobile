"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState, useRef } from "react"
import * as Location from "expo-location"
import { Alert, AppState, type AppStateStatus } from "react-native"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import AsyncStorage from "@react-native-async-storage/async-storage"
import type { LocationUpdate } from "@/types"

// Background location task name - must match the one defined in backgroundTasks.tsx
const BACKGROUND_LOCATION_TASK = "background-location-task"

// Movement detection constants for location service
const MINIMUM_MOVEMENT_DISTANCE = 5 // meters
const MINIMUM_TIME_INTERVAL = 10 * 1000 // 10 seconds in milliseconds

// Calculate distance between two coordinates using Haversine formula
const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371e3 // Earth's radius in meters
  const φ1 = lat1 * Math.PI / 180
  const φ2 = lat2 * Math.PI / 180
  const Δφ = (lat2 - lat1) * Math.PI / 180
  const Δλ = (lon2 - lon1) * Math.PI / 180

  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
          Math.cos(φ1) * Math.cos(φ2) *
          Math.sin(Δλ/2) * Math.sin(Δλ/2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))

  return R * c // Distance in meters
}

// Check if location update should be sent based on movement and time
const shouldSyncLocation = (
  newLat: number,
  newLon: number,
  lastLocation: { latitude: number; longitude: number; timestamp: number } | null
): boolean => {
  const now = Date.now()
  
  if (!lastLocation) {
    return true // First location update
  }

  const timeDiff = now - lastLocation.timestamp
  if (timeDiff < MINIMUM_TIME_INTERVAL) {
    console.log(`[Location Service] Skipping sync - time interval too short: ${timeDiff}ms`)
    return false
  }

  const distance = calculateDistance(
    lastLocation.latitude,
    lastLocation.longitude,
    newLat,
    newLon
  )

  if (distance < MINIMUM_MOVEMENT_DISTANCE) {
    console.log(`[Location Service] Skipping sync - movement too small: ${distance.toFixed(2)}m`)
    return false
  }

  console.log(`[Location Service] Syncing location - moved ${distance.toFixed(2)}m in ${timeDiff}ms`)
  return true
}

// Simple UUID v4 generator
const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

const LOCATION_STORAGE_KEY = "cached_locations"

interface LocationContextType {
  currentLocation: Location.LocationObject | null
  isTracking: boolean
  isBackgroundEnabled: boolean
  isStarting: boolean
  isStopping: boolean
  locationPermission: Location.LocationPermissionResponse | null
  backgroundPermission: Location.LocationPermissionResponse | null
  startTracking: (groupId: string) => Promise<boolean>
  stopTracking: () => Promise<void>
  requestPermissions: () => Promise<boolean>
  requestBackgroundPermission: () => Promise<boolean>
  updateLocationSettings: (settings: LocationSettings) => void
  getLastKnownLocations: () => Promise<LocationUpdate[]>
  clearLocationCache: () => Promise<void>
  getCurrentPosition: () => Promise<Location.LocationObject | null>
  checkBackgroundStatus: () => Promise<boolean>
}

interface LocationSettings {
  updateInterval: number
  distanceInterval: number
  accuracy: Location.LocationAccuracy
  enableBackground: boolean
}

const defaultSettings: LocationSettings = {
  updateInterval: 3000, // 3 seconds when moving
  distanceInterval: 10, // 10 meters
  accuracy: Location.LocationAccuracy.High,
  enableBackground: true,
}

const LocationContext = createContext<LocationContextType | undefined>(undefined)


// Helper functions
const cacheLocationUpdate = async (location: Location.LocationObject) => {
  try {
    const cached = await AsyncStorage.getItem(LOCATION_STORAGE_KEY)
    const locations: LocationUpdate[] = cached ? JSON.parse(cached) : []

    const update: LocationUpdate = {
      id: generateUUID(),
      user_id: "", // Will be set when syncing
      group_id: "", // Will be set when syncing
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      speed: location.coords.speed || 0,
      heading: location.coords.heading || 0,
      accuracy: location.coords.accuracy || 0,
      timestamp: new Date(location.timestamp).toISOString(),
    }

    locations.push(update)

    // Keep only last 100 locations to prevent storage bloat
    if (locations.length > 100) {
      locations.splice(0, locations.length - 100)
    }

    await AsyncStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(locations))
  } catch (error) {
    console.error("Error caching location:", error)
  }
}

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [currentLocation, setCurrentLocation] = useState<Location.LocationObject | null>(null)
  const [isTracking, setIsTracking] = useState(false)
  const [isStarting, setIsStarting] = useState(false)
  const [isStopping, setIsStopping] = useState(false)
  const [isBackgroundEnabled, setIsBackgroundEnabled] = useState(false)
  const [locationPermission, setLocationPermission] = useState<Location.LocationPermissionResponse | null>(null)
  const [backgroundPermission, setBackgroundPermission] = useState<Location.LocationPermissionResponse | null>(null)
  const [settings, setSettings] = useState<LocationSettings>(defaultSettings)

  const { user } = useAuth()
  const watchSubscription = useRef<Location.LocationSubscription | null>(null)
  const appState = useRef(AppState.currentState)
  const lastLocationTime = useRef<number>(0)
  
  // Add last synced location tracking for movement detection in location service
  const lastSyncedLocationRef = useRef<{
    latitude: number;
    longitude: number;
    timestamp: number;
  } | null>(null);

  // Sync location to server with movement detection
  const syncLocationToServer = async (location: Location.LocationObject) => {
    try {
      const user = await supabase.auth.getUser()
      const activeGroupId = await AsyncStorage.getItem("active_group_id")

      if (!user.data.user || !activeGroupId) return

      // Check if we should sync based on movement detection
      if (!shouldSyncLocation(
        location.coords.latitude,
        location.coords.longitude,
        lastSyncedLocationRef.current
      )) {
        return // Skip this update
      }

      const { error } = await supabase.from("location_updates").insert({
        user_id: user.data.user.id,
        group_id: activeGroupId,
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        speed: location.coords.speed || 0,
        heading: location.coords.heading || 0,
        accuracy: location.coords.accuracy || 0,
        timestamp: new Date(location.timestamp).toISOString(),
      })

      if (error) {
        console.error("Error syncing location to server:", error)
      } else {
        // Update last synced location on successful sync
        lastSyncedLocationRef.current = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          timestamp: Date.now()
        }
        console.log(`[Location Service] Successfully synced location: ${location.coords.latitude}, ${location.coords.longitude}`)
      }
    } catch (error) {
      console.error("Error in syncLocationToServer:", error)
    }
  }

  // Clear any cached location data with old UUID format on initialization
  useEffect(() => {
    const clearOldCache = async () => {
      try {
        await AsyncStorage.removeItem(LOCATION_STORAGE_KEY)
        console.log('Cleared old location cache')
      } catch (error) {
        console.error('Error clearing location cache:', error)
      }
    }
    clearOldCache()
  }, [])
  const activeGroupId = useRef<string | null>(null)

  useEffect(() => {
    checkPermissions()
    loadSettings()

    const subscription = AppState.addEventListener("change", handleAppStateChange)
    return () => subscription?.remove()
  }, [])

  useEffect(() => {
    if (user) {
      syncCachedLocations()
    }
  }, [user])

  const checkPermissions = async () => {
    const foreground = await Location.getForegroundPermissionsAsync()
    const background = await Location.getBackgroundPermissionsAsync()

    setLocationPermission(foreground)
    setBackgroundPermission(background)
  }

  const loadSettings = async () => {
    try {
      const saved = await AsyncStorage.getItem("location_settings")
      if (saved) {
        setSettings({ ...defaultSettings, ...JSON.parse(saved) })
      }
    } catch (error) {
      console.error("Error loading location settings:", error)
    }
  }

  const handleAppStateChange = (nextAppState: AppStateStatus) => {
    if (appState.current.match(/inactive|background/) && nextAppState === "active") {
      // App came to foreground
      if (isTracking) {
        syncCachedLocations()
      }
    }
    appState.current = nextAppState
  }

  const syncCachedLocations = async () => {
    try {
      const cached = await AsyncStorage.getItem(LOCATION_STORAGE_KEY)
      if (!cached || !user) return

      const locations: LocationUpdate[] = JSON.parse(cached)
      const groupId = await AsyncStorage.getItem("active_group_id")

      if (!groupId) return

      // Sync cached locations to server
      for (const location of locations) {
        if (!location.user_id) {
          const { error } = await supabase.from("location_updates").insert({
            ...location,
            user_id: user.id,
            group_id: groupId,
          })

          if (error) {
            console.error("Error syncing cached location:", error)
          }
        }
      }

      // Clear cache after successful sync
      await AsyncStorage.removeItem(LOCATION_STORAGE_KEY)
    } catch (error) {
      console.error("Error syncing cached locations:", error)
    }
  }

  const requestPermissions = async (): Promise<boolean> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()

      if (status !== "granted") {
        Alert.alert(
          "Location Permission Required",
          "TripTracker needs location access to share your position with group members.",
          [{ text: "OK" }],
        )
        return false
      }

      setLocationPermission(await Location.getForegroundPermissionsAsync())
      return true
    } catch (error) {
      console.error("Error requesting location permissions:", error)
      return false
    }
  }

  const requestBackgroundPermission = async (): Promise<boolean> => {
    try {
      console.log("🔍 Requesting background location permission...")
      
      const current = await Location.getBackgroundPermissionsAsync()
      console.log("📱 Current background permission status:", current.status)
      
      if (current.status === "granted") {
        console.log("✅ Background permission already granted")
        return true
      }

      const { status } = await Location.requestBackgroundPermissionsAsync()
      console.log("📱 Background permission request result:", status)

      if (status !== "granted") {
        console.warn("❌ Background permission denied")
        Alert.alert(
          "Background Location Required",
          "For accurate location tracking when the app is minimized:\n\n1. Go to Settings > Apps > TripTracker > Permissions > Location\n2. Select 'Allow all the time'\n3. Also disable battery optimization:\n   - Settings > Apps > TripTracker > Battery > Unrestricted\n\nThis ensures continuous location tracking for your group.",
          [
            { text: "Cancel", style: "cancel" },
            { 
              text: "Open Settings", 
              onPress: async () => {
                try {
                  const { Linking } = await import("react-native")
                  await Linking.openSettings()
                } catch (error) {
                  console.error("Error opening settings:", error)
                }
              }
            }
          ]
        )
        return false
      }

      setBackgroundPermission(await Location.getBackgroundPermissionsAsync())
      console.log("✅ Background permission granted successfully")
      return true
    } catch (error) {
      console.error("Error requesting background permission:", error)
      
      // Check if this is the iOS Info.plist error
      const errorMessage = error instanceof Error ? error.message : String(error)
      if (errorMessage.includes("NSLocation") || errorMessage.includes("Info.plist")) {
        Alert.alert(
          "iOS Development Limitation",
          "Background location permissions require a development or production build. In Expo Go:\n\n• Foreground location will work normally\n• Background tracking is limited\n• Build a development build or APK for full functionality\n\nDo you want to continue with foreground-only tracking?",
          [
            { text: "Cancel", style: "cancel" },
            { 
              text: "Continue", 
              onPress: () => {
                console.log("📱 Continuing with foreground-only location tracking")
              }
            }
          ]
        )
      }
      
      return false
    }
  }

  const startTracking = async (groupId: string): Promise<boolean> => {
    try {
      if (!user) {
        Alert.alert("Error", "Please sign in to start location sharing")
        return false
      }
      setIsStarting(true)

      // Check permissions
      if (!locationPermission || locationPermission.status !== "granted") {
        const granted = await requestPermissions()
        if (!granted) return false
      }

      // Store active group
      activeGroupId.current = groupId
      await AsyncStorage.setItem("active_group_id", groupId)
      await AsyncStorage.setItem("is_tracking", "true")

      console.log("🚀 Starting location tracking for group:", groupId)

      // Get immediate location and set it
      try {
        const immediateLocation = await Location.getCurrentPositionAsync({
          accuracy: Location.LocationAccuracy.High,
        })
        console.log("📍 Got immediate location for tracking start:", immediateLocation.coords)
        setCurrentLocation(immediateLocation)
        handleLocationUpdate(immediateLocation)
      } catch (locationError) {
        console.warn("⚠️ Could not get immediate location:", locationError)
      }

      // Start foreground tracking
      watchSubscription.current = await Location.watchPositionAsync(
        {
          accuracy: settings.accuracy,
          timeInterval: settings.updateInterval,
          distanceInterval: settings.distanceInterval,
        },
        (location) => {
          setCurrentLocation(location)
          handleLocationUpdate(location)
        },
      )

      console.log("✅ Foreground location tracking started")

      // Ensure background permission if desired
      if (settings.enableBackground && backgroundPermission?.status !== "granted") {
        const bgGranted = await requestBackgroundPermission()
        if (!bgGranted) {
          console.warn("⚠️ Background permission not granted; background updates will be disabled")
        }
      }

  // Detect Expo Go vs development build / standalone
  // In Expo Go background tasks are limited; dev clients or standalone builds are required for full functionality.
  const isRunningInExpoGo = (global as any)?.__expo && !(global as any).__DEVCLIENT__
      
      // Check background permissions again before starting
      const currentBackgroundPerm = await Location.getBackgroundPermissionsAsync()
      console.log("🔍 Final background permission check:", currentBackgroundPerm.status)
      
  if (settings.enableBackground && currentBackgroundPerm.status === "granted") {
        if (isRunningInExpoGo) {
          console.warn("⚠️ Background location not available in Expo Go - build a development client or standalone build to test background tracking")
        } else {
          try {
            console.log("🛰️ Starting background location updates...")
            
            // First check if task is already running and stop it
            const isTaskRegistered = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
            if (isTaskRegistered) {
              console.log("⏹️ Stopping existing background location task...")
              await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
            }
            
            await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
              accuracy: Location.LocationAccuracy.High,
              timeInterval: 30000, // 30 seconds in background
              distanceInterval: 50, // 50 meters in background
              deferredUpdatesInterval: 60000, // 1 minute
              deferredUpdatesDistance: 100, // 100 meters
              foregroundService: {
                notificationTitle: "TripTracker - Location Sharing Active",
                notificationBody: "Sharing location with your group in the background",
                notificationColor: "#3b82f6",
                killServiceOnDestroy: false,
              },
              pausesUpdatesAutomatically: false,
              showsBackgroundLocationIndicator: true,
            })
            
            // Verify background task started successfully
            const isNowRunning = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
            if (isNowRunning) {
              console.log("✅ Background location updates started successfully")
              setIsBackgroundEnabled(true)
            } else {
              console.error("❌ Background location task failed to start")
              // Provide more debugging info
              try {
                const registered = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
                console.log("🔎 Background task reported started:", registered)
                const tasks = await (await import('expo-task-manager')).getRegisteredTasksAsync()
                console.log("🔎 Registered TaskManager tasks:", tasks.map(t => t.taskName))
              } catch (debugErr) {
                console.warn("⚠️ Error while debugging background task status:", debugErr)
              }
            }
          } catch (backgroundError) {
            console.error("🚨 Failed to start background location:", backgroundError)
          }
        }
      } else {
        console.log("❌ Background location not available - permission not granted")
      }

      setIsTracking(true)
      return true
    } catch (error) {
      console.error("Error starting location tracking:", error)
      Alert.alert("Error", "Failed to start location tracking")
      return false
    } finally {
      setIsStarting(false)
    }
  }

  const stopTracking = async () => {
    try {
      setIsStopping(true)
      // Stop foreground tracking
      if (watchSubscription.current) {
        watchSubscription.current.remove()
        watchSubscription.current = null
      }

      if (isBackgroundEnabled) {
        console.log("🛰️ Stopping background location updates...")
        await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
        console.log("✅ Background location updates stopped")
        setIsBackgroundEnabled(false)
      }

      // Clear active group
      activeGroupId.current = null
      await AsyncStorage.removeItem("active_group_id")
      await AsyncStorage.setItem("is_tracking", "false")

      // Sync any remaining cached locations
      await syncCachedLocations()

      setIsTracking(false)
      setCurrentLocation(null)
    } catch (error) {
      console.error("Error stopping location tracking:", error)
    } finally {
      setIsStopping(false)
    }
  }

  const handleLocationUpdate = async (location: Location.LocationObject) => {
    const now = Date.now()

    // Adaptive interval: reduce frequency if not moving much
    const timeSinceLastUpdate = now - lastLocationTime.current
    const speed = location.coords.speed || 0

    // Skip update if too frequent and not moving
    if (timeSinceLastUpdate < 1000 && speed < 1) {
      return
    }

    lastLocationTime.current = now

    // Cache and sync location
    await cacheLocationUpdate(location)
    console.log(
      `🛰️ [FG] Location update -> lat=${location.coords.latitude.toFixed(6)}, lng=${location.coords.longitude.toFixed(6)}, acc=±${Math.round(
        location.coords.accuracy || 0,
      )}m, speed=${Math.round((location.coords.speed || 0) * 3.6)}km/h, ts=${new Date(location.timestamp).toISOString()}`,
    )
    await syncLocationToServer(location)
  }

  const updateLocationSettings = async (newSettings: LocationSettings) => {
    setSettings(newSettings)
    await AsyncStorage.setItem("location_settings", JSON.stringify(newSettings))

    // Restart tracking with new settings if currently tracking
    if (isTracking && activeGroupId.current) {
      await stopTracking()
      await startTracking(activeGroupId.current)
    }
  }

  const getCurrentPosition = async (): Promise<Location.LocationObject | null> => {
    try {
      console.log("📍 Getting current position from hook...")
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.LocationAccuracy.High,
      })
      setCurrentLocation(location)
      return location
    } catch (error) {
      console.error("Error getting current position:", error)
      return null
    }
  }

  const checkBackgroundStatus = async (): Promise<boolean> => {
    try {
      const isRunning = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK)
      console.log("🔍 Background location running:", isRunning)
      return isRunning
    } catch (error) {
      console.error("Error checking background status:", error)
      return false
    }
  }

  const getLastKnownLocations = async (): Promise<LocationUpdate[]> => {
    try {
      const cached = await AsyncStorage.getItem(LOCATION_STORAGE_KEY)
      return cached ? JSON.parse(cached) : []
    } catch (error) {
      console.error("Error getting cached locations:", error)
      return []
    }
  }

  const clearLocationCache = async () => {
    try {
      await AsyncStorage.removeItem(LOCATION_STORAGE_KEY)
    } catch (error) {
      console.error("Error clearing location cache:", error)
    }
  }

  return (
    <LocationContext.Provider
      value={{
        currentLocation,
        isTracking,
        isBackgroundEnabled,
        isStarting,
        isStopping,
        locationPermission,
        backgroundPermission,
        startTracking,
        stopTracking,
        requestPermissions,
        requestBackgroundPermission,
        updateLocationSettings,
        getLastKnownLocations,
        clearLocationCache,
        getCurrentPosition,
  checkBackgroundStatus,
      }}
    >
      {children}
    </LocationContext.Provider>
  )
}

export const useLocation = () => {
  const context = useContext(LocationContext)
  if (!context) {
    throw new Error("useLocation must be used within a LocationProvider")
  }
  return context
}
