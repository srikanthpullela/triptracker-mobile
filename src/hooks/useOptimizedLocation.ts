"use client"

import { useMemo } from "react"
import { useLocation } from "./useLocation"

export const useOptimizedLocation = (updateInterval = 5000) => {
  // useLocation provides `currentLocation` (Location.LocationObject | null)
  const { currentLocation, isTracking, startTracking, stopTracking } = useLocation()

  // Memoize location data to prevent unnecessary re-renders
  const optimizedLocation = useMemo(() => {
    if (!currentLocation) return null

    const { coords, timestamp } = currentLocation

    return {
      latitude: Math.round(coords.latitude * 1000000) / 1000000, // 6 decimal precision
      longitude: Math.round(coords.longitude * 1000000) / 1000000,
      timestamp,
      accuracy: coords.accuracy,
      speed: coords.speed,
      heading: coords.heading,
    }
  }, [currentLocation])

  return {
    location: optimizedLocation,
    isTracking,
    startTracking,
    stopTracking,
  }
}
