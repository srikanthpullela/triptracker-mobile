"use client"

import type React from "react"
import { createContext, useContext, useState, useEffect } from "react"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import { useNotifications } from "./notifications"
import { calculateDistance } from "@/utils/location"
import type { Geofence, GeofenceEvent } from "@/types"
import AsyncStorage from "@react-native-async-storage/async-storage"

interface GeofencingContextType {
  geofences: Geofence[]
  geofenceEvents: GeofenceEvent[]
  loading: boolean
  createGeofence: (
    groupId: string,
    name: string,
    latitude: number,
    longitude: number,
    radius: number,
    alertOnEnter: boolean,
    alertOnExit: boolean,
  ) => Promise<{ geofence?: Geofence; error?: string }>
  updateGeofence: (geofenceId: string, updates: Partial<Geofence>) => Promise<{ error?: string }>
  deleteGeofence: (geofenceId: string) => Promise<{ error?: string }>
  loadGeofences: (groupId: string) => Promise<void>
  loadGeofenceEvents: (groupId: string) => Promise<void>
  checkGeofences: (latitude: number, longitude: number, userId: string, groupId: string) => Promise<void>
  toggleGeofence: (geofenceId: string, isActive: boolean) => Promise<{ error?: string }>
}

const GeofencingContext = createContext<GeofencingContextType | undefined>(undefined)

export function GeofencingProvider({ children }: { children: React.ReactNode }) {
  const [geofences, setGeofences] = useState<Geofence[]>([])
  const [geofenceEvents, setGeofenceEvents] = useState<GeofenceEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [userGeofenceStates, setUserGeofenceStates] = useState<{ [key: string]: boolean }>({})

  const { user } = useAuth()
  const { scheduleLocalNotification } = useNotifications()

  useEffect(() => {
    loadUserGeofenceStates()
  }, [])

  const loadUserGeofenceStates = async () => {
    try {
      const states = await AsyncStorage.getItem("user_geofence_states")
      if (states) {
        setUserGeofenceStates(JSON.parse(states))
      }
    } catch (error) {
      console.error("Error loading geofence states:", error)
    }
  }

  const saveUserGeofenceStates = async (states: { [key: string]: boolean }) => {
    try {
      await AsyncStorage.setItem("user_geofence_states", JSON.stringify(states))
      setUserGeofenceStates(states)
    } catch (error) {
      console.error("Error saving geofence states:", error)
    }
  }

  const createGeofence = async (
    groupId: string,
    name: string,
    latitude: number,
    longitude: number,
    radius: number,
    alertOnEnter: boolean,
    alertOnExit: boolean,
  ): Promise<{ geofence?: Geofence; error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    try {
      const { data: geofence, error } = await supabase
        .from("geofences")
        .insert({
          group_id: groupId,
          name,
          latitude,
          longitude,
          radius,
          created_by: user.id,
          alert_on_enter: alertOnEnter,
          alert_on_exit: alertOnExit,
        })
        .select()
        .single()

      if (error) throw error

      setGeofences((prev) => [...prev, geofence])
      return { geofence }
    } catch (error: any) {
      console.error("Error creating geofence:", error)
      return { error: error.message || "Failed to create geofence" }
    }
  }

  const updateGeofence = async (geofenceId: string, updates: Partial<Geofence>): Promise<{ error?: string }> => {
    try {
      const { error } = await supabase.from("geofences").update(updates).eq("id", geofenceId)

      if (error) throw error

      setGeofences((prev) => prev.map((gf) => (gf.id === geofenceId ? { ...gf, ...updates } : gf)))
      return {}
    } catch (error: any) {
      console.error("Error updating geofence:", error)
      return { error: error.message || "Failed to update geofence" }
    }
  }

  const deleteGeofence = async (geofenceId: string): Promise<{ error?: string }> => {
    try {
      const { error } = await supabase.from("geofences").delete().eq("id", geofenceId)

      if (error) throw error

      setGeofences((prev) => prev.filter((gf) => gf.id !== geofenceId))
      return {}
    } catch (error: any) {
      console.error("Error deleting geofence:", error)
      return { error: error.message || "Failed to delete geofence" }
    }
  }

  const loadGeofences = async (groupId: string) => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from("geofences")
        .select("*")
        .eq("group_id", groupId)
        .eq("is_active", true)
        .order("created_at", { ascending: false })

      if (error) throw error
      setGeofences(data || [])
    } catch (error) {
      console.error("Error loading geofences:", error)
    } finally {
      setLoading(false)
    }
  }

  const loadGeofenceEvents = async (groupId: string) => {
    try {
      const { data, error } = await supabase
        .from("geofence_events")
        .select(`
          *,
          user:users(*),
          geofence:geofences(name)
        `)
        .eq("group_id", groupId)
        .order("timestamp", { ascending: false })
        .limit(50)

      if (error) throw error
      setGeofenceEvents(data || [])
    } catch (error) {
      console.error("Error loading geofence events:", error)
    }
  }

  const checkGeofences = async (latitude: number, longitude: number, userId: string, groupId: string) => {
    if (!user || userId !== user.id) return

    try {
      const activeGeofences = geofences.filter((gf) => gf.is_active)

      for (const geofence of activeGeofences) {
        const distance = calculateDistance(latitude, longitude, geofence.latitude, geofence.longitude)
        const isInside = distance <= geofence.radius
        const wasInside = userGeofenceStates[geofence.id] || false

        // Check for enter event
        if (isInside && !wasInside && geofence.alert_on_enter) {
          await createGeofenceEvent(geofence.id, userId, "enter", latitude, longitude)
          await scheduleLocalNotification("Geofence Alert", `You entered ${geofence.name}`, {
            type: "geofence",
            action: "enter",
            geofenceName: geofence.name,
          })
        }

        // Check for exit event
        if (!isInside && wasInside && geofence.alert_on_exit) {
          await createGeofenceEvent(geofence.id, userId, "exit", latitude, longitude)
          await scheduleLocalNotification("Geofence Alert", `You left ${geofence.name}`, {
            type: "geofence",
            action: "exit",
            geofenceName: geofence.name,
          })
        }

        // Update state
        const newStates = { ...userGeofenceStates, [geofence.id]: isInside }
        await saveUserGeofenceStates(newStates)
      }
    } catch (error) {
      console.error("Error checking geofences:", error)
    }
  }

  const createGeofenceEvent = async (
    geofenceId: string,
    userId: string,
    eventType: "enter" | "exit",
    latitude: number,
    longitude: number,
  ) => {
    try {
      const { error } = await supabase.from("geofence_events").insert({
        geofence_id: geofenceId,
        user_id: userId,
        event_type: eventType,
        latitude,
        longitude,
      })

      if (error) throw error
    } catch (error) {
      console.error("Error creating geofence event:", error)
    }
  }

  const toggleGeofence = async (geofenceId: string, isActive: boolean): Promise<{ error?: string }> => {
    return await updateGeofence(geofenceId, { is_active: isActive })
  }

  return (
    <GeofencingContext.Provider
      value={{
        geofences,
        geofenceEvents,
        loading,
        createGeofence,
        updateGeofence,
        deleteGeofence,
        loadGeofences,
        loadGeofenceEvents,
        checkGeofences,
        toggleGeofence,
      }}
    >
      {children}
    </GeofencingContext.Provider>
  )
}

export const useGeofencing = () => {
  const context = useContext(GeofencingContext)
  if (!context) {
    throw new Error("useGeofencing must be used within a GeofencingProvider")
  }
  return context
}
