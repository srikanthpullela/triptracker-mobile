// Haversine formula to calculate distance between two points
export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000 // Earth's radius in meters
  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

export function toRadians(degrees: number): number {
  return degrees * (Math.PI / 180)
}

// Calculate speed in km/h from m/s
export function formatSpeed(speedMs: number): string {
  const speedKmh = speedMs * 3.6
  return `${speedKmh.toFixed(1)} km/h`
}

// Format distance for display
export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)}m`
  } else {
    return `${(meters / 1000).toFixed(1)}km`
  }
}

// Check if location is stale (older than threshold)
export function isLocationStale(timestamp: string, thresholdMinutes = 5): boolean {
  const locationTime = new Date(timestamp).getTime()
  const now = Date.now()
  const thresholdMs = thresholdMinutes * 60 * 1000

  return now - locationTime > thresholdMs
}

// Calculate bearing between two points
export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = toRadians(lon2 - lon1)
  const lat1Rad = toRadians(lat1)
  const lat2Rad = toRadians(lat2)

  const y = Math.sin(dLon) * Math.cos(lat2Rad)
  const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLon)

  const bearing = Math.atan2(y, x)
  return ((bearing * 180) / Math.PI + 360) % 360
}

// Get center point of multiple locations
export function getCenterPoint(locations: { latitude: number; longitude: number }[]): {
  latitude: number
  longitude: number
} {
  if (locations.length === 0) {
    return { latitude: 0, longitude: 0 }
  }

  if (locations.length === 1) {
    return locations[0]
  }

  let x = 0
  let y = 0
  let z = 0

  for (const location of locations) {
    const lat = toRadians(location.latitude)
    const lon = toRadians(location.longitude)

    x += Math.cos(lat) * Math.cos(lon)
    y += Math.cos(lat) * Math.sin(lon)
    z += Math.sin(lat)
  }

  x /= locations.length
  y /= locations.length
  z /= locations.length

  const centralLon = Math.atan2(y, x)
  const centralSquareRoot = Math.sqrt(x * x + y * y)
  const centralLat = Math.atan2(z, centralSquareRoot)

  return {
    latitude: (centralLat * 180) / Math.PI,
    longitude: (centralLon * 180) / Math.PI,
  }
}

// Optimize location updates based on movement
export function shouldUpdateLocation(
  currentLocation: { latitude: number; longitude: number; speed?: number },
  lastLocation: { latitude: number; longitude: number; timestamp: string } | null,
  minDistance = 10,
  minTime = 3000,
): boolean {
  if (!lastLocation) return true

  const timeDiff = Date.now() - new Date(lastLocation.timestamp).getTime()
  if (timeDiff < minTime) return false

  const distance = calculateDistance(
    currentLocation.latitude,
    currentLocation.longitude,
    lastLocation.latitude,
    lastLocation.longitude,
  )

  // If moving fast, update more frequently
  const speed = currentLocation.speed || 0
  const dynamicMinDistance = speed > 5 ? minDistance / 2 : minDistance

  return distance >= dynamicMinDistance
}
