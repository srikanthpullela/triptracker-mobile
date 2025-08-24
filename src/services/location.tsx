"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState, useRef } from "react"
import * as Location from "expo-location"
import { Alert, AppState, type AppStateStatus } from "react-native"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import AsyncStorage from "@react-native-async-storage/async-storage"
import type { LocationUpdate } from "@/types"
import { BackgroundTaskManager } from "./backgroundTasks"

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

const syncLocationToServer = async (location: Location.LocationObject) => {
  try {
    const user = await supabase.auth.getUser()
    const activeGroupId = await AsyncStorage.getItem("active_group_id")

    if (!user.data.user || !activeGroupId) return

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
    }
  } catch (error) {
    console.error("Error in syncLocationToServer:", error)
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
      const { status } = await Location.requestBackgroundPermissionsAsync()

      if (status !== "granted") {
        Alert.alert(
          "Background Location",
          "To continue sharing your location when the app is in the background, please enable 'Always' location access in Settings.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Location.enableNetworkProviderAsync() },
          ],
        )
        return false
      }

      setBackgroundPermission(await Location.getBackgroundPermissionsAsync())
      return true
    } catch (error) {
      console.error("Error requesting background permission:", error)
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

      // Ensure background permission if desired
      if (settings.enableBackground && backgroundPermission?.status !== "granted") {
        const bgGranted = await requestBackgroundPermission()
        if (!bgGranted) {
          console.warn("Background permission not granted; background updates will be disabled")
        }
      }

      if (settings.enableBackground && (backgroundPermission?.status === "granted" || (await Location.getBackgroundPermissionsAsync()).status === "granted")) {
        await Location.startLocationUpdatesAsync(BackgroundTaskManager.BACKGROUND_LOCATION_TASK, {
          accuracy: Location.LocationAccuracy.High,
          timeInterval: 15000, // 15 seconds in background
          distanceInterval: 50, // 50 meters in background
          deferredUpdatesInterval: 60000, // 1 minute
          deferredUpdatesDistance: 100, // 100 meters
          foregroundService: {
            notificationTitle: "TripTracker is sharing your location",
            notificationBody: "Tap to return to the app",
            notificationColor: "#3b82f6",
            killServiceOnDestroy: false,
          },
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
        })
        setIsBackgroundEnabled(true)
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
        await Location.stopLocationUpdatesAsync(BackgroundTaskManager.BACKGROUND_LOCATION_TASK)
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
