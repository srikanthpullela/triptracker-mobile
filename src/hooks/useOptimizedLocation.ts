"use client"

import { useMemo } from "react"
import { useLocation } from "./useLocation"

export const useOptimizedLocation = (updateInterval = 5000) => {
  const { location, isTracking, startTracking, stopTracking } = useLocation()

  // Memoize location data to prevent unnecessary re-renders
  const optimizedLocation = useMemo(() => {
    if (!location) return null

    return {
      latitude: Math.round(location.latitude * 1000000) / 1000000, // 6 decimal precision
      longitude: Math.round(location.longitude * 1000000) / 1000000,
      timestamp: location.timestamp,
      accuracy: location.accuracy,
      speed: location.speed,
      heading: location.heading,
    }
  }, [location])

  return {
    location: optimizedLocation,
    isTracking,
    startTracking,
    stopTracking,
  }
}
