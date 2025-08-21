"use client"

import type React from "react"
import { createContext, useContext, useState } from "react"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import type { TripHistory } from "@/types"
import { calculateDistance } from "@/utils/location"

interface TripHistoryContextType {
  trips: TripHistory[]
  loading: boolean
  startTrip: (groupId: string, name: string) => Promise<{ trip?: TripHistory; error?: string }>
  endTrip: (tripId: string) => Promise<{ error?: string }>
  loadTrips: (groupId: string) => Promise<void>
  getTripDetails: (tripId: string) => Promise<{ trip?: TripHistory; error?: string }>
  deleteTrip: (tripId: string) => Promise<{ error?: string }>
  exportTripData: (tripId: string) => Promise<{ data?: any; error?: string }>
}

const TripHistoryContext = createContext<TripHistoryContextType | undefined>(undefined)

export function TripHistoryProvider({ children }: { children: React.ReactNode }) {
  const [trips, setTrips] = useState<TripHistory[]>([])
  const [loading, setLoading] = useState(false)

  const { user } = useAuth()

  const startTrip = async (groupId: string, name: string): Promise<{ trip?: TripHistory; error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    try {
      // Get current group members
      const { data: members, error: membersError } = await supabase
        .from("group_members")
        .select(`
          user:users(*)
        `)
        .eq("group_id", groupId)

      if (membersError) throw membersError

      const participants = members?.map((m) => m.user) || []

      const { data: trip, error } = await supabase
        .from("trip_history")
        .insert({
          group_id: groupId,
          name,
          start_time: new Date().toISOString(),
          participants,
        })
        .select()
        .single()

      if (error) throw error
      return { trip }
    } catch (error: any) {
      console.error("Error starting trip:", error)
      return { error: error.message || "Failed to start trip" }
    }
  }

  const endTrip = async (tripId: string): Promise<{ error?: string }> => {
    try {
      // Get all location updates for this trip
      const { data: locations, error: locationsError } = await supabase
        .from("location_updates")
        .select("*")
        .eq("group_id", tripId) // This would need to be adjusted based on how you track active trips
        .order("timestamp", { ascending: true })

      if (locationsError) throw locationsError

      // Calculate total distance
      let totalDistance = 0
      if (locations && locations.length > 1) {
        for (let i = 1; i < locations.length; i++) {
          const prev = locations[i - 1]
          const curr = locations[i]
          totalDistance += calculateDistance(prev.latitude, prev.longitude, curr.latitude, curr.longitude)
        }
      }

      const { error } = await supabase
        .from("trip_history")
        .update({
          end_time: new Date().toISOString(),
          total_distance: totalDistance,
          path_data: locations || [],
        })
        .eq("id", tripId)

      if (error) throw error
      return {}
    } catch (error: any) {
      console.error("Error ending trip:", error)
      return { error: error.message || "Failed to end trip" }
    }
  }

  const loadTrips = async (groupId: string) => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from("trip_history")
        .select("*")
        .eq("group_id", groupId)
        .order("start_time", { ascending: false })

      if (error) throw error
      setTrips(data || [])
    } catch (error) {
      console.error("Error loading trips:", error)
    } finally {
      setLoading(false)
    }
  }

  const getTripDetails = async (tripId: string): Promise<{ trip?: TripHistory; error?: string }> => {
    try {
      const { data: trip, error } = await supabase.from("trip_history").select("*").eq("id", tripId).single()

      if (error) throw error
      return { trip }
    } catch (error: any) {
      console.error("Error getting trip details:", error)
      return { error: error.message || "Failed to get trip details" }
    }
  }

  const deleteTrip = async (tripId: string): Promise<{ error?: string }> => {
    try {
      const { error } = await supabase.from("trip_history").delete().eq("id", tripId)

      if (error) throw error

      setTrips((prev) => prev.filter((trip) => trip.id !== tripId))
      return {}
    } catch (error: any) {
      console.error("Error deleting trip:", error)
      return { error: error.message || "Failed to delete trip" }
    }
  }

  const exportTripData = async (tripId: string): Promise<{ data?: any; error?: string }> => {
    try {
      const { trip, error } = await getTripDetails(tripId)
      if (error || !trip) return { error: error || "Trip not found" }

      const exportData = {
        trip: {
          name: trip.name,
          startTime: trip.start_time,
          endTime: trip.end_time,
          totalDistance: trip.total_distance,
          participants: trip.participants,
        },
        pathData: trip.path_data,
        exportedAt: new Date().toISOString(),
      }

      return { data: exportData }
    } catch (error: any) {
      console.error("Error exporting trip data:", error)
      return { error: error.message || "Failed to export trip data" }
    }
  }

  return (
    <TripHistoryContext.Provider
      value={{
        trips,
        loading,
        startTrip,
        endTrip,
        loadTrips,
        getTripDetails,
        deleteTrip,
        exportTripData,
      }}
    >
      {children}
    </TripHistoryContext.Provider>
  )
}

export const useTripHistory = () => {
  const context = useContext(TripHistoryContext)
  if (!context) {
    throw new Error("useTripHistory must be used within a TripHistoryProvider")
  }
  return context
}
