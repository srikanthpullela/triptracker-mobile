"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState, useRef } from "react"
import * as Notifications from "expo-notifications"
import { Alert, AppState, type AppStateStatus, Linking } from "react-native"
import Constants from 'expo-constants'
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import { useGroups } from "./groups"
import AsyncStorage from "@react-native-async-storage/async-storage"

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data
    const base = { shouldShowAlert: true as const, shouldPlaySound: true as const, shouldSetBadge: false as const, shouldShowBanner: true as const, shouldShowList: true as const }
    switch (data?.type) {
      case "proximity":
        return base
      case "group_event":
        return { ...base, shouldSetBadge: true as const }
      case "battery_optimization":
        return { ...base, shouldPlaySound: false as const }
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
  expoPushToken: string | null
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

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null)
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

  notificationListener.current = Notifications.addNotificationReceivedListener(handleNotificationReceived)
  responseListener.current = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse)

    const subscription = AppState.addEventListener("change", handleAppStateChange)

    return () => {
      subscription?.remove()
  if (notificationListener.current) Notifications.removeNotificationSubscription(notificationListener.current)
  if (responseListener.current) Notifications.removeNotificationSubscription(responseListener.current)
      // Clean up SOS channels
      try { sosChannelsRef.current.forEach((ch) => ch && ch.unsubscribe && ch.unsubscribe()); } catch {}
    }
  }, [user])

  // Subscribe to SOS messages in all user groups and raise a local notification when received.
  useEffect(() => {
    try {
      // Clean up previous
      try { sosChannelsRef.current.forEach((ch) => ch && ch.unsubscribe && ch.unsubscribe()); } catch {}
      sosChannelsRef.current = []

      if (!user || !groups || groups.length === 0) return

      groups.forEach((g) => {
        try {
          const channel = supabase
            .channel(`sos_chat_${g.id}`)
            .on('postgres_changes', {
              event: 'INSERT',
              schema: 'public',
              table: 'chat_messages',
              filter: `group_id=eq.${g.id}`,
            }, (payload: any) => {
              try {
                const msg = payload?.new?.message as string
                const fromUserId = payload?.new?.user_id as string
                if (!msg || !msg.startsWith('[SOS]')) return
                if (fromUserId === user.id) return
                // Fire a local notification
                scheduleLocalNotification('SOS Alert', `${g.name}: ${msg.replace(/^\[SOS\]\s*/, '')}`, { type: 'sos', groupId: g.id })
              } catch (e) {
                console.warn('Error processing SOS notification:', e)
              }
            })
            .subscribe()
          sosChannelsRef.current.push(channel)
        } catch (e) {
          console.warn('Failed to subscribe to SOS for group', g.id, e)
        }
      })
    } catch (e) {
      console.warn('SOS subscription error:', e)
    }

    return () => {
      try { sosChannelsRef.current.forEach((ch) => ch && ch.unsubscribe && ch.unsubscribe()); } catch {}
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
    console.log("Notification received:", notification)

    // Log notification for history
    logNotification(notification)
  }

  const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
    const data = response.notification.request.content.data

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
        try {
          const groupId = data?.groupId
          Alert.alert(
            "SOS Alert",
            response.notification.request.content.body || "A group member sent an SOS",
            [
              { text: "Dismiss", style: "cancel" },
              {
                text: "Open Group",
                onPress: async () => {
                  // Attempt to navigate if navigation is available, otherwise open app
                  // If your app exposes a URL scheme, you can deep link to the group screen here.
                  // For now, just bring the app to foreground (handled automatically) and log.
                  console.log("SOS tapped - groupId:", groupId)
                },
              },
            ],
          )
        } catch (e) {
          console.warn('Error handling SOS notification tap', e)
        }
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
    const settings = await Notifications.getPermissionsAsync()
    setNotificationPermission(settings)
  }

  const requestPermissions = async (): Promise<boolean> => {
    try {
  const settings = await Notifications.requestPermissionsAsync()

      setNotificationPermission(settings)

      if (settings.status !== "granted") {
        Alert.alert(
          "Notification Permission",
          "Enable notifications to receive alerts when friends are nearby or join your group. You can change this in Settings later.",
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
      if (!notificationPermission || notificationPermission.status !== "granted") {
        const granted = await requestPermissions()
        if (!granted) return
      }

      // Get Expo Push Token
      const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId || (Constants as any)?.easConfig?.projectId
      const tokenData = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined as any
      )
      const token = tokenData.data
      setExpoPushToken(token)

      // Get FCM Token for direct Firebase messaging
      let fcmToken = null
      try {
        const messagingModule = await import('@react-native-firebase/messaging')
        const messaging = (messagingModule && (messagingModule.default || messagingModule)) as any
        if (messaging && typeof messaging === 'function') {
          const messagingInstance = messaging()
          if (messagingInstance && messagingInstance.getToken) {
            fcmToken = await messagingInstance.getToken()
            console.log('FCM Token:', fcmToken)
          }
        }
      } catch (fcmError) {
        console.log('FCM Token not available (development mode):', fcmError)
      }

      // Store tokens in database for server-side notifications
      if (user && token) {
        await supabase
          .from("users")
          .update({
            expo_push_token: token,
            fcm_token: fcmToken,
          })
          .eq("id", user.id)
      }

      // Store tokens locally
      await AsyncStorage.setItem("expo_push_token", token)
      if (fcmToken) {
        await AsyncStorage.setItem("fcm_token", fcmToken)
      }
    } catch (error) {
      console.error("Error registering for push notifications:", error)
    }
  }

  // Create Android channels for SOS / location notifications (no-op on iOS)
  useEffect(() => {
    try {
      if (Notifications.setNotificationChannelAsync) {
        // sos-alerts channel
        Notifications.setNotificationChannelAsync('sos-alerts', {
          name: 'SOS Alerts',
          importance: Notifications.AndroidImportance.MAX || 5,
          sound: 'default',
        }).catch(() => {})

        // location-sharing channel (foreground service)
        Notifications.setNotificationChannelAsync('location-sharing', {
          name: 'Location Sharing',
          importance: Notifications.AndroidImportance.DEFAULT || 3,
          sound: 'default',
        }).catch(() => {})
      }
    } catch (e) {
      // ignore in Expo Go
    }
  }, [])

  // Optional: Setup Firebase Messaging handlers when available (native builds only)
  useEffect(() => {
    let unsubOnMessage: any = null
    let unsubOnOpenedApp: any = null

    const setupFirebase = async () => {
      try {
        const messagingModule = await import('@react-native-firebase/messaging')
        // The dynamic import returns a module; the default export is the callable function
        const messaging = (messagingModule && (messagingModule.default || messagingModule)) as any
        if (messaging && typeof messaging === 'function') {
          const messagingInstance = messaging()
          if (messagingInstance && messagingInstance.onMessage) {
            unsubOnMessage = messagingInstance.onMessage(async (remoteMessage: any) => {
              console.log('FCM foreground message', remoteMessage)
              // Optionally convert FCM message to local notification
              if (remoteMessage?.notification) {
                await scheduleLocalNotification(remoteMessage.notification.title || 'Notification', remoteMessage.notification.body || '', remoteMessage.data)
              }
            })
          }

          if (messagingInstance && messagingInstance.onNotificationOpenedApp) {
            unsubOnOpenedApp = messagingInstance.onNotificationOpenedApp((remoteMessage: any) => {
              console.log('FCM opened from background', remoteMessage)
              if (remoteMessage?.data?.type === 'sos') {
                // handle sos tap similarly
                Alert.alert('SOS Alert', remoteMessage.notification?.body || 'SOS received')
              }
            })
          }
        }
      } catch (e) {
        // Firebase not available in Expo Go — ignore
      }
    }

    setupFirebase()

    return () => {
      try { if (unsubOnMessage) unsubOnMessage(); } catch {}
      try { if (unsubOnOpenedApp) unsubOnOpenedApp(); } catch {}
    }
  }, [])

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

  // Send Expo push notifications to all members of a group except the current user
  const sendSosPushToGroup = async (groupId: string, title: string, body: string) => {
    try {
      if (!user) {
        console.log("🚨 SOS: No user authenticated")
        return
      }
      
      console.log(`🚨 SOS: Sending to group ${groupId}: ${title} - ${body}`)
      
      // Query group members' expo tokens with timeout
      const queryPromise = supabase
        .from('group_members')
        .select('user_id, user:users(expo_push_token)')
        .eq('group_id', groupId)

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('SOS group members query timeout')), 8000)
      })

      const { data, error } = await Promise.race([queryPromise, timeoutPromise]) as any

      if (error) {
        console.warn('🚨 SOS: Failed to fetch group member tokens:', error)
        return
      }

      const tokens = (data || [])
        .filter((row: any) => row.user_id !== user.id)
        .map((row: any) => row.user?.expo_push_token)
        .filter((t: any) => typeof t === 'string' && t.length > 0)

      console.log(`🚨 SOS: Found ${tokens.length} valid push tokens`)

      if (!tokens.length) {
        console.log("🚨 SOS: No valid push tokens found for group members")
        return
      }

      // Chunk into batches of up to 100 tokens
      const chunks: string[][] = []
      for (let i = 0; i < tokens.length; i += 100) {
        chunks.push(tokens.slice(i, i + 100))
      }

      const sendPromises = chunks.map(async (chunk) => {
        const messages = chunk.map((to) => ({
          to,
          sound: 'default',
          title,
          body,
          data: { type: 'sos', groupId },
          priority: 'high',
          channelId: 'sos-alerts',
        }))

        const pushPromise = fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messages),
        })

        const pushTimeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('SOS push notification timeout')), 10000)
        })

        try {
          await Promise.race([pushPromise, pushTimeoutPromise])
          console.log(`✅ SOS: Successfully sent push notifications to ${chunk.length} devices`)
        } catch (e) {
          console.warn('🚨 SOS: Expo push send failed:', e)
        }
      })

      await Promise.all(sendPromises)
      console.log("✅ SOS: All push notifications sent")
    } catch (e) {
      console.warn('🚨 SOS: sendSosPushToGroup error:', e)
    }
  }

  const isQuietHours = (): boolean => {
    if (!settings.quietHours.enabled) return false

    const now = new Date()
    const currentTime = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`

    return currentTime >= settings.quietHours.start || currentTime <= settings.quietHours.end
  }

  const sendProximityAlert = async (userName: string, distance: number) => {
    if (!settings.proximityAlerts || isQuietHours()) return

    try {
      await scheduleLocalNotification("Friend Nearby!", `${userName} is ${Math.round(distance)}m away from you`, {
        type: "proximity",
        userName,
        distance,
      })
    } catch (error) {
      console.error("Error sending proximity alert:", error)
    }
  }

  const sendGroupJoinAlert = async (groupName: string, userName: string) => {
    if (!settings.groupEvents || isQuietHours()) return

    try {
      await scheduleLocalNotification("New Group Member", `${userName} joined ${groupName}`, {
        type: "group_event",
        action: "join",
        groupName,
        userName,
      })
    } catch (error) {
      console.error("Error sending group join alert:", error)
    }
  }

  const sendGroupLeaveAlert = async (groupName: string, userName: string) => {
    if (!settings.groupEvents || isQuietHours()) return

    try {
      await scheduleLocalNotification("Group Member Left", `${userName} left ${groupName}`, {
        type: "group_event",
        action: "leave",
        groupName,
        userName,
      })
    } catch (error) {
      console.error("Error sending group leave alert:", error)
    }
  }

  const sendBatteryOptimizationReminder = async () => {
    if (!settings.batteryReminders) return

    try {
      await scheduleLocalNotification(
        "Battery Optimization",
        "For best location sharing, disable battery optimization for TripTracker in your device settings",
        {
          type: "battery_optimization",
        },
      )
    } catch (error) {
      console.error("Error sending battery optimization reminder:", error)
    }
  }

  const scheduleLocalNotification = async (title: string, body: string, data?: any) => {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.DEFAULT,
        },
        trigger: null, // Show immediately
      })
    } catch (error) {
      console.error("Error scheduling local notification:", error)
    }
  }

  const clearAllNotifications = async () => {
    try {
      await Notifications.dismissAllNotificationsAsync()
      await Notifications.setBadgeCountAsync(0)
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

  return (
    <NotificationContext.Provider
      value={{
        expoPushToken,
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
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export const useNotifications = () => {
  const context = useContext(NotificationContext)
  if (!context) {
    throw new Error("useNotifications must be used within a NotificationProvider")
  }
  return context
}
