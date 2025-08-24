import React, { useState, useEffect } from "react"
import { View, Text, StyleSheet, TouchableOpacity, Alert } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import type { Group } from "@/types"
import { DevAlert } from "@/utils/devAlert"
import HereMapView from "@/components/HereMapView"

interface MainScreenHereTestProps {
  group: Group | null
  onBack?: () => void
}

export default function MainScreenHereTest({ group, onBack }: MainScreenHereTestProps) {
  const [mapError, setMapError] = useState<string | null>(null)
  const [mapLoading, setMapLoading] = useState(true)

  // Immediate validation
  useEffect(() => {
    console.log("🗺️ HERE TEST: MainScreenHereTest mounted")
    console.log("🗺️ HERE TEST: Group:", group)
    
    if (!group) {
      DevAlert.error("HERE TEST: No group provided")
      setMapError("No group provided")
      return
    }
    
    console.log("🗺️ HERE TEST: Group validation passed")
  }, [group])

  const handleMapReady = () => {
    try {
      console.log("🗺️ HERE TEST: HERE Map ready callback triggered")
      setMapLoading(false)
      setMapError(null)
      DevAlert.success("HERE TEST: HERE Map loaded successfully")
    } catch (error) {
      console.error("🗺️ HERE TEST: Map ready error:", error)
      setMapError("HERE Map initialization failed")
      DevAlert.error("HERE TEST: Map ready failed", error)
    }
  }

  const handleBack = () => {
    console.log("🗺️ HERE TEST: Back button pressed")
    if (onBack) {
      onBack()
    } else {
      Alert.alert("No back handler provided")
    }
  }

  if (!group) {
    return (
      <View style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>❌ No Group Provided</Text>
          <TouchableOpacity style={styles.backButton} onPress={handleBack}>
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <Ionicons name="chevron-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text style={styles.title}>🗺️ HERE TEST: {group.name}</Text>
      </View>

      {/* Debug Info */}
      <View style={styles.debugInfo}>
        <Text style={styles.debugText}>🗺️ HERE MAPS TEST MODE</Text>
        <Text style={styles.debugText}>Group ID: {group.id}</Text>
        <Text style={styles.debugText}>Loading: {mapLoading ? 'YES' : 'NO'}</Text>
        {mapError && <Text style={[styles.debugText, { color: '#ef4444' }]}>Error: {mapError}</Text>}
      </View>

      {/* HERE Map */}
      <View style={styles.mapContainer}>
        <HereMapView
          latitude={37.78825}
          longitude={-122.4324}
          zoom={10}
          style={styles.map}
          onMapReady={handleMapReady}
          markers={[
            {
              lat: 37.78825,
              lng: -122.4324,
              title: "Test Location",
              color: "#3b82f6"
            }
          ]}
        />
      </View>

      {/* Status */}
      <View style={styles.statusBar}>
        <Text style={styles.statusText}>
          🗺️ HERE Maps Integration Test
        </Text>
        <Text style={styles.statusText}>
          {mapLoading ? "🔄 Loading..." : "✅ Ready"}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a1a",
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#2d2d2d',
    paddingTop: 50,
  },
  backButton: {
    padding: 8,
    backgroundColor: '#3b82f6',
    borderRadius: 8,
  },
  backButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  title: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "bold",
    marginLeft: 16,
    flex: 1,
  },
  debugInfo: {
    backgroundColor: '#2d2d2d',
    padding: 12,
    margin: 16,
    borderRadius: 8,
  },
  debugText: {
    color: "#6b7280",
    fontSize: 12,
    marginBottom: 4,
  },
  mapContainer: {
    flex: 1,
    margin: 16,
    borderRadius: 12,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 18,
    marginBottom: 20,
  },
  statusBar: {
    backgroundColor: '#2d2d2d',
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusText: {
    color: '#6b7280',
    fontSize: 12,
  },
})
