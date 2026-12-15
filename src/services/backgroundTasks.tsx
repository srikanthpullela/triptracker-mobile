"use client"

import * as TaskManager from "expo-task-manager"
import type * as Location from "expo-location"
import * as Notifications from "expo-notifications"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { supabase } from "./supabase"
import { calculateDistance } from "@/utils/location"

const BACKGROUND_LOCATION_TASK = "background-location-task"
const PROXIMITY_CHECK_TASK = "proximity-check-task"

// Debug function to check if task manager is available
const checkTaskManagerAvailability = async () => {
  try {
    const isAvailable = await TaskManager.isAvailableAsync()
    console.log("📱 TaskManager available:", isAvailable)
    
    const definedTasks = await TaskManager.getRegisteredTasksAsync()
    console.log("📱 Registered tasks:", definedTasks.map(t => t.taskName))
    
    const isTaskDefined = await TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)
    console.log("📱 Background location task defined:", isTaskDefined)
  } catch (error) {
    console.error("❌ Error checking TaskManager:", error)
  }
}

// Call this on startup
checkTaskManagerAvailability()

interface CachedLocation {
  latitude: number
  longitude: number
  speed: number
  heading: number
  accuracy: number
  timestamp: string
  user_id?: string
  group_id?: string
}

interface ProximityAlert {
  userId: string
  userName: string
  distance: number
  lastAlertTime: number
}

// Background location tracking task
TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.error("🚨 [BG] Background location task error:", error)
    await logError("Background location task error", error)
    return
  }

  if (data) {
    const { locations } = data as { locations: Location.LocationObject[] }
    const location = locations[0]

    if (location) {
      try {
        const timestamp = new Date(location.timestamp).toISOString()
        console.log(
          `🛰️ [BG] Background location update -> lat=${location.coords.latitude.toFixed(6)}, lng=${location.coords.longitude.toFixed(6)}, acc=±${Math.round(
            location.coords.accuracy || 0
          )}m, speed=${Math.round((location.coords.speed || 0) * 3.6)}km/h, ts=${timestamp}`,
        )
        
        // Always process location updates to maintain background activity
        await processBackgroundLocation(location)
      } catch (error) {
        console.error("🚨 [BG] Error processing background location:", error)
        await logError("Error processing background location", error)
      }
    }
  }
})

// Proximity checking task
TaskManager.defineTask(PROXIMITY_CHECK_TASK, async () => {
  try {
    await checkProximityAlerts()
  } catch (error) {
    console.error("Error in proximity check task:", error)
    await logError("Error in proximity check task", error)
  }
})

const processBackgroundLocation = async (location: Location.LocationObject) => {
  try {
    // Get current user and active group
    const [userResult, activeGroupId, isTracking] = await Promise.all([
      supabase.auth.getUser(),
      AsyncStorage.getItem("active_group_id"),
      AsyncStorage.getItem("is_tracking"),
    ])

    if (!userResult.data.user || !activeGroupId || isTracking !== "true") {
      console.log("🚫 [BG] Skipping background update: user, group, or tracking not active")
      return
    }

    const userId = userResult.data.user.id

    // Cache location locally first (always works)
    const cachedLocation: CachedLocation = {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      speed: location.coords.speed || 0,
      heading: location.coords.heading || 0,
      accuracy: location.coords.accuracy || 0,
      timestamp: new Date(location.timestamp).toISOString(),
      user_id: userId,
      group_id: activeGroupId,
    }

    await cacheLocationUpdate(cachedLocation)
    console.log(`✅ [BG] Cached background location for user=${userId.substring(0, 8)}... group=${activeGroupId.substring(0, 8)}...`)

    // Try to sync with server immediately (may fail if offline/connection issues)
    try {
      await syncLocationToServer(cachedLocation)
      console.log("📡 [BG] Successfully synced background location to server")
    } catch (syncError) {
      console.log("⚠️ [BG] Failed to sync location to server (will retry when app is active):", syncError)
      // Don't throw error - we've cached it and will sync later
    }

    // Update last location for proximity checks
    await AsyncStorage.setItem("last_background_location", JSON.stringify(cachedLocation))

    // Check battery optimization settings
    await checkBatteryOptimization()
  } catch (error) {
    console.error("🚨 [BG] Error in processBackgroundLocation:", error)
  }
}

const cacheLocationUpdate = async (location: CachedLocation) => {
  try {
    const cached = await AsyncStorage.getItem("cached_locations")
    const locations: CachedLocation[] = cached ? JSON.parse(cached) : []

    locations.push(location)

    // Keep only last 50 locations to prevent storage bloat
    if (locations.length > 50) {
      locations.splice(0, locations.length - 50)
    }

    await AsyncStorage.setItem("cached_locations", JSON.stringify(locations))
  } catch (error) {
    console.error("Error caching location:", error)
  }
}

const syncLocationToServer = async (location: CachedLocation) => {
  // Use timeout protection for database operations
  const updatePromise = supabase.from("location_updates").insert({
    user_id: location.user_id,
    group_id: location.group_id,
    latitude: location.latitude,
    longitude: location.longitude,
    speed: location.speed,
    heading: location.heading,
    accuracy: location.accuracy,
    timestamp: location.timestamp,
  })

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Background location sync timeout')), 8000)
  })

  const result = await Promise.race([updatePromise, timeoutPromise]) as any

  if (result && result.error) {
    throw new Error(`Failed to sync location: ${result.error.message}`)
  }
}

const checkProximityAlerts = async () => {
  try {
    const [lastLocationStr, activeGroupId, proximitySettingsStr] = await Promise.all([
      AsyncStorage.getItem("last_background_location"),
      AsyncStorage.getItem("active_group_id"),
      AsyncStorage.getItem("proximity_settings"),
    ])

    if (!lastLocationStr || !activeGroupId) return

    const lastLocation: CachedLocation = JSON.parse(lastLocationStr)
    const proximitySettings = proximitySettingsStr
      ? JSON.parse(proximitySettingsStr)
      : { enabled: true, distance: 1000, cooldown: 300000 }

    if (!proximitySettings.enabled) return

    // Get recent locations of other group members
    const { data: memberLocations, error } = await supabase
      .from("location_updates")
      .select(`
        *,
        user:users(name)
      `)
      .eq("group_id", activeGroupId)
      .neq("user_id", lastLocation.user_id)
      .gte("timestamp", new Date(Date.now() - 600000).toISOString()) // Last 10 minutes
      .order("timestamp", { ascending: false })

    if (error || !memberLocations) return

    // Get latest location for each user
    const latestMemberLocations = new Map()
    memberLocations.forEach((loc) => {
      if (!latestMemberLocations.has(loc.user_id)) {
        latestMemberLocations.set(loc.user_id, loc)
      }
    })

    // Check proximity for each member
    const proximityAlerts = await AsyncStorage.getItem("proximity_alerts")
    const lastAlerts: { [key: string]: ProximityAlert } = proximityAlerts ? JSON.parse(proximityAlerts) : {}

    const now = Date.now()

    for (const memberLocation of latestMemberLocations.values()) {
      const distance = calculateDistance(
        lastLocation.latitude,
        lastLocation.longitude,
        memberLocation.latitude,
        memberLocation.longitude,
      )

      const lastAlert = lastAlerts[memberLocation.user_id]
      const timeSinceLastAlert = lastAlert ? now - lastAlert.lastAlertTime : Number.POSITIVE_INFINITY

      // Send alert if within proximity threshold and cooldown period has passed
      if (distance <= proximitySettings.distance && timeSinceLastAlert > proximitySettings.cooldown) {
        await sendProximityNotification(memberLocation.user.name, distance)

        // Update last alert time
        lastAlerts[memberLocation.user_id] = {
          userId: memberLocation.user_id,
          userName: memberLocation.user.name,
          distance,
          lastAlertTime: now,
        }
      }
    }

    // Save updated alert times
    await AsyncStorage.setItem("proximity_alerts", JSON.stringify(lastAlerts))
  } catch (error) {
    console.error("Error checking proximity alerts:", error)
  }
}

const sendProximityNotification = async (userName: string, distance: number) => {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Friend Nearby!",
        body: `${userName} is ${Math.round(distance)}m away from you`,
        data: {
          type: "proximity",
          userName,
          distance,
        },
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: null,
    })
  } catch (error) {
    console.error("Error sending proximity notification:", error)
  }
}

const checkBatteryOptimization = async () => {
  try {
    const lastCheck = await AsyncStorage.getItem("last_battery_check")
    const now = Date.now()

    // Check once per day
    if (lastCheck && now - Number.parseInt(lastCheck) < 86400000) return

    // Show battery optimization reminder
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Battery Optimization",
        body: "For best location sharing, disable battery optimization for TripTracker in your device settings",
        data: { type: "battery_optimization" },
      },
      trigger: null,
    })

    await AsyncStorage.setItem("last_battery_check", now.toString())
  } catch (error) {
    console.error("Error checking battery optimization:", error)
  }
}

const logError = async (message: string, error: any) => {
  try {
    const errorLog = {
      message,
      error: error.toString(),
      timestamp: new Date().toISOString(),
    }

    const logs = await AsyncStorage.getItem("error_logs")
    const errorLogs = logs ? JSON.parse(logs) : []
    errorLogs.push(errorLog)

    // Keep only last 20 errors
    if (errorLogs.length > 20) {
      errorLogs.splice(0, errorLogs.length - 20)
    }

    await AsyncStorage.setItem("error_logs", JSON.stringify(errorLogs))
  } catch (logError) {
    console.error("Error logging error:", logError)
  }
}

// Export setup function for initialization
export const setupBackgroundLocationTask = () => {
  console.log("📋 Background location task setup completed")
  checkTaskManagerAvailability()
}
export const BackgroundTaskManager = {
  BACKGROUND_LOCATION_TASK,
  PROXIMITY_CHECK_TASK,
  processBackgroundLocation,
  checkProximityAlerts,
  cacheLocationUpdate,
  syncLocationToServer,
}
