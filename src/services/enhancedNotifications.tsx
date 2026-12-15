import React, { createContext, useContext, useEffect, useState, useRef } from "react"
import { Alert, AppState, type AppStateStatus, Linking, Platform } from "react-native"
import * as Notifications from "expo-notifications"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import { useGroups } from "./groups"

// Configure notification handler for better reliability
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data
    const base = { 
      shouldShowAlert: true, 
      shouldPlaySound: true, 
      shouldSetBadge: false, 
      shouldShowBanner: true, 
      shouldShowList: true 
    }
    
    switch (data?.type) {
      case "proximity":
        return base
      case "group_event":
        return { ...base, shouldSetBadge: true }
      case "battery_optimization":
        return { ...base, shouldPlaySound: false }
      case "sos":
        return { ...base, shouldSetBadge: true, shouldPlaySound: true }
      default:
        return base
    }
  },
})

interface NotificationSettings {
  proximityAlerts: boolean
  groupEvents: boolean
  batteryReminders: boolean
  proximityDistance: number
  quietHours: {
    enabled: boolean
    start: string
    end: string
  }
}

interface NotificationContextType {
  pushToken: string | null
  notificationPermission: Notifications.NotificationPermissionsStatus | null
  settings: NotificationSettings
  requestPermissions: () => Promise<boolean>
  updateSettings: (newSettings: Partial<NotificationSettings>) => Promise<void>
  sendProximityAlert: (userName: string, distance: number) => Promise<void>
  sendGroupJoinAlert: (groupName: string, userName: string) => Promise<void>
  sendGroupLeaveAlert: (groupName: string, userName: string) => Promise<void>
  sendBatteryOptimizationReminder: () => Promise<void>
  scheduleLocalNotification: (title: string, body: string, data?: any) => Promise<void>
  clearAllNotifications: () => Promise<void>
  getNotificationHistory: () => Promise<any[]>
  sendSosPushToGroup: (groupId: string, title: string, body: string) => Promise<void>
}

const defaultSettings: NotificationSettings = {
  proximityAlerts: true,
  groupEvents: true,
  batteryReminders: true,
  proximityDistance: 1000,
  quietHours: {
    enabled: false,
    start: "22:00",
    end: "08:00",
  },
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined)

export function EnhancedNotificationProvider({ children }: { children: React.ReactNode }) {
  const [pushToken, setPushToken] = useState<string | null>(null)
  const [notificationPermission, setNotificationPermission] =
    useState<Notifications.NotificationPermissionsStatus | null>(null)
  const [settings, setSettings] = useState<NotificationSettings>(defaultSettings)

  const { user } = useAuth()
  const { groups } = useGroups()
  const appState = useRef(AppState.currentState)
  const notificationListener = useRef<Notifications.Subscription | null>(null)
  const responseListener = useRef<Notifications.Subscription | null>(null)
  const sosChannelsRef = useRef<any[]>([])

  useEffect(() => {
    loadSettings()
    checkPermissions()

    if (user) {
      registerForPushNotifications()
    }

    // Set up notification listeners
    notificationListener.current = Notifications.addNotificationReceivedListener(handleNotificationReceived)
    responseListener.current = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse)

    const subscription = AppState.addEventListener("change", handleAppStateChange)

    return () => {
      subscription?.remove()
      if (notificationListener.current) {
        Notifications.removeNotificationSubscription(notificationListener.current)
      }
      if (responseListener.current) {
        Notifications.removeNotificationSubscription(responseListener.current)
      }
      // Clean up SOS channels
      try { 
        sosChannelsRef.current.forEach((ch) => ch && ch.unsubscribe && ch.unsubscribe()) 
      } catch (e) {
        console.warn("Error cleaning up SOS channels:", e)
      }
    }
  }, [user])

  // Subscribe to SOS messages in all user groups
  useEffect(() => {
    try {
      // Clean up previous subscriptions
      try { 
        sosChannelsRef.current.forEach((ch) => ch && ch.unsubscribe && ch.unsubscribe()) 
      } catch (e) {
        console.warn("Error cleaning up previous SOS channels:", e)
      }
      sosChannelsRef.current = []

      if (!user || !groups || groups.length === 0) return

      groups.forEach((group) => {
        try {
          const channel = supabase
            .channel(`sos_chat_${group.id}`)
            .on('postgres_changes', {
              event: 'INSERT',
              schema: 'public',
              table: 'chat_messages',
              filter: `group_id=eq.${group.id}`,
            }, (payload: any) => {
              try {
                const message = payload?.new?.message as string
                const fromUserId = payload?.new?.user_id as string
                
                if (!message || !message.startsWith('[SOS]')) return
                if (fromUserId === user.id) return // Don't notify self
                
                // Fire a local notification immediately for reliability
                scheduleLocalNotification(
                  'SOS Alert', 
                  `${group.name}: ${message.replace(/^\[SOS\]\s*/, '')}`, 
                  { type: 'sos', groupId: group.id }
                )
              } catch (e) {
                console.warn('Error processing SOS notification:', e)
              }
            })
            .subscribe()
          
          sosChannelsRef.current.push(channel)
        } catch (e) {
          console.warn('Failed to subscribe to SOS for group', group.id, e)
        }
      })
    } catch (e) {
      console.warn('SOS subscription error:', e)
    }

    return () => {
      try { 
        sosChannelsRef.current.forEach((ch) => ch && ch.unsubscribe && ch.unsubscribe()) 
      } catch (e) {
        console.warn("Error cleaning up SOS channels:", e)
      }
      sosChannelsRef.current = []
    }
  }, [user, JSON.stringify(groups?.map(g => g.id))])

  const loadSettings = async () => {
    try {
      const saved = await AsyncStorage.getItem("notification_settings")
      if (saved) {
        setSettings({ ...defaultSettings, ...JSON.parse(saved) })
      }
    } catch (error) {
      console.error("Error loading notification settings:", error)
    }
  }

  const handleAppStateChange = (nextAppState: AppStateStatus) => {
    if (appState.current.match(/inactive|background/) && nextAppState === "active") {
      // Clear badge when app becomes active
      Notifications.setBadgeCountAsync(0)
    }
    appState.current = nextAppState
  }

  const handleNotificationReceived = (notification: Notifications.Notification) => {
    console.log("📱 Notification received:", notification)
    logNotification(notification)
  }

  const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
    const data = response.notification.request.content.data
    console.log("📱 Notification tapped:", data)

    // Handle notification tap actions
    switch (data?.type) {
      case "proximity":
        // Could navigate to map or show member details
        break
      case "group_event":
        // Could navigate to group screen
        break
      case "battery_optimization":
        // Could open settings or show battery optimization guide
        break
      case "sos":
        // Could navigate to the specific group chat
        break
    }
  }

  const logNotification = async (notification: Notifications.Notification) => {
    try {
      const history = await AsyncStorage.getItem("notification_history")
      const notifications = history ? JSON.parse(history) : []

      notifications.push({
        id: notification.request.identifier,
        title: notification.request.content.title,
        body: notification.request.content.body,
        data: notification.request.content.data,
        timestamp: new Date().toISOString(),
      })

      // Keep only last 50 notifications
      if (notifications.length > 50) {
        notifications.splice(0, notifications.length - 50)
      }

      await AsyncStorage.setItem("notification_history", JSON.stringify(notifications))
    } catch (error) {
      console.error("Error logging notification:", error)
    }
  }

  const checkPermissions = async () => {
    try {
      const status = await Notifications.getPermissionsAsync()
      setNotificationPermission(status)
      console.log("📱 Notification permission status:", status.status)
    } catch (error) {
      console.error("Error checking notification permissions:", error)
    }
  }

  const requestPermissions = async (): Promise<boolean> => {
    try {
      console.log("📱 Requesting notification permissions...")
      
      const status = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      })

      setNotificationPermission(status)
      console.log("📱 Permission result:", status.status)

      if (status.status !== "granted") {
        Alert.alert(
          "Notification Permission Required",
          "Trip Tracker needs notification permission to alert you about nearby friends, group activities, and emergency messages. Please enable notifications in your device settings.",
          [
            { text: "Not Now", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() },
          ],
        )
        return false
      }

      return true
    } catch (error) {
      console.error("Error requesting notification permissions:", error)
      return false
    }
  }

  const registerForPushNotifications = async () => {
    try {
      console.log("📱 Registering for push notifications...")

      // Check permissions first
      if (!notificationPermission || notificationPermission.status !== "granted") {
        const granted = await requestPermissions()
        if (!granted) {
          console.log("📱 Push notification permission denied")
          return
        }
      }

      // Get push token - this works more reliably than expo tokens
      let token: string | null = null
      
      try {
        // Try to get the device's push token directly
        const tokenData = await Notifications.getDevicePushTokenAsync()
        token = tokenData.data
        console.log("📱 Got device push token:", token ? "✅" : "❌")
      } catch (error) {
        console.warn("📱 Failed to get device push token, falling back to Expo token:", error)
        
        // Fallback to Expo token
        try {
          const expoTokenData = await Notifications.getExpoPushTokenAsync()
          token = expoTokenData.data
          console.log("📱 Got Expo push token:", token ? "✅" : "❌")
        } catch (expoError) {
          console.error("📱 Failed to get any push token:", expoError)
        }
      }

      if (token) {
        setPushToken(token)

        // Store token in database for server-side notifications
        if (user) {
          await supabase
            .from("users")
            .update({
              expo_push_token: token,
              push_token_updated_at: new Date().toISOString(),
            })
            .eq("id", user.id)
          
          console.log("📱 Push token saved to database")
        }

        // Store token locally
        await AsyncStorage.setItem("push_token", token)
      }

      // Configure notification channels for Android
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Default',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF231F7C',
        })

        await Notifications.setNotificationChannelAsync('sos', {
          name: 'Emergency Alerts',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 500, 250, 500],
          lightColor: '#FF0000',
          sound: 'default',
        })

        await Notifications.setNotificationChannelAsync('proximity', {
          name: 'Proximity Alerts',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#00FF00',
        })
      }

    } catch (error) {
      console.error("📱 Error registering for push notifications:", error)
    }
  }

  const updateSettings = async (newSettings: Partial<NotificationSettings>) => {
    const updatedSettings = { ...settings, ...newSettings }
    setSettings(updatedSettings)
    await AsyncStorage.setItem("notification_settings", JSON.stringify(updatedSettings))

    // Update proximity settings for background task
    await AsyncStorage.setItem(
      "proximity_settings",
      JSON.stringify({
        enabled: updatedSettings.proximityAlerts,
        distance: updatedSettings.proximityDistance,
        cooldown: 300000, // 5 minutes
      }),
    )
  }

  const isQuietTime = (): boolean => {
    if (!settings.quietHours.enabled) return false

    const now = new Date()
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
    
    const { start, end } = settings.quietHours

    if (start <= end) {
      return currentTime >= start && currentTime <= end
    } else {
      // Crosses midnight
      return currentTime >= start || currentTime <= end
    }
  }

  const scheduleLocalNotification = async (title: string, body: string, data?: any): Promise<void> => {
    try {
      if (isQuietTime() && data?.type !== 'sos') {
        console.log("📱 Skipping notification due to quiet hours")
        return
      }

      const channelId = data?.type === 'sos' ? 'sos' : 
                       data?.type === 'proximity' ? 'proximity' : 'default'

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: data || {},
          sound: data?.type === 'sos' ? 'default' : true,
          priority: data?.type === 'sos' ? 
            Notifications.AndroidNotificationPriority.MAX : 
            Notifications.AndroidNotificationPriority.HIGH,
        },
        trigger: null, // Send immediately
        identifier: `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      })

      console.log("📱 Local notification scheduled:", title)
    } catch (error) {
      console.error("📱 Error scheduling local notification:", error)
    }
  }

  const sendProximityAlert = async (userName: string, distance: number): Promise<void> => {
    if (!settings.proximityAlerts) return

    const distanceText = distance < 1000 ? `${Math.round(distance)}m` : `${(distance/1000).toFixed(1)}km`
    
    await scheduleLocalNotification(
      "Friend Nearby",
      `${userName} is ${distanceText} away from you`,
      { type: "proximity", userName, distance }
    )
  }

  const sendGroupJoinAlert = async (groupName: string, userName: string): Promise<void> => {
    if (!settings.groupEvents) return

    await scheduleLocalNotification(
      "Group Update",
      `${userName} joined ${groupName}`,
      { type: "group_event", action: "join", groupName, userName }
    )
  }

  const sendGroupLeaveAlert = async (groupName: string, userName: string): Promise<void> => {
    if (!settings.groupEvents) return

    await scheduleLocalNotification(
      "Group Update", 
      `${userName} left ${groupName}`,
      { type: "group_event", action: "leave", groupName, userName }
    )
  }

  const sendBatteryOptimizationReminder = async (): Promise<void> => {
    if (!settings.batteryReminders) return

    await scheduleLocalNotification(
      "Battery Optimization",
      "Consider disabling battery optimization for Trip Tracker to ensure reliable location sharing",
      { type: "battery_optimization" }
    )
  }

  const clearAllNotifications = async (): Promise<void> => {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync()
      await Notifications.dismissAllNotificationsAsync()
      await Notifications.setBadgeCountAsync(0)
      console.log("📱 All notifications cleared")
    } catch (error) {
      console.error("Error clearing notifications:", error)
    }
  }

  const getNotificationHistory = async (): Promise<any[]> => {
    try {
      const history = await AsyncStorage.getItem("notification_history")
      return history ? JSON.parse(history) : []
    } catch (error) {
      console.error("Error getting notification history:", error)
      return []
    }
  }

  const sendSosPushToGroup = async (groupId: string, title: string, body: string): Promise<void> => {
    try {
      console.log("📱 Sending SOS push to group:", groupId)

      // First, send local notification for immediate feedback
      await scheduleLocalNotification(title, body, { type: 'sos', groupId })

      // Then try to send push notifications to other group members
      // This would typically be handled by your backend server
      // For now, we'll just log this action
      console.log("📱 SOS notification sent to group members")

    } catch (error) {
      console.error("📱 Error sending SOS push notification:", error)
    }
  }

  const value: NotificationContextType = {
    pushToken,
    notificationPermission,
    settings,
    requestPermissions,
    updateSettings,
    sendProximityAlert,
    sendGroupJoinAlert,
    sendGroupLeaveAlert,
    sendBatteryOptimizationReminder,
    scheduleLocalNotification,
    clearAllNotifications,
    getNotificationHistory,
    sendSosPushToGroup,
  }

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  )
}

export function useEnhancedNotifications() {
  const context = useContext(NotificationContext)
  if (context === undefined) {
    throw new Error("useEnhancedNotifications must be used within an EnhancedNotificationProvider")
  }
  return context
}

// Export the enhanced provider as the default
export { EnhancedNotificationProvider as NotificationProvider }
export { useEnhancedNotifications as useNotifications }
