import React, { useState, useEffect } from "react"
import { View, Text, StyleSheet, TouchableOpacity, Alert } from "react-native"
import MapView from "react-native-maps"
import { Ionicons } from "@expo/vector-icons"
import type { Group } from "@/types"
import { DevAlert } from "@/utils/devAlert"

interface MainScreenTestProps {
  group: Group | null
  onBack?: () => void
}

export default function MainScreenTest({ group, onBack }: MainScreenTestProps) {
  const [mapError, setMapError] = useState<string | null>(null)
  const [mapLoading, setMapLoading] = useState(true)

  // Immediate validation
  useEffect(() => {
    console.log("🧪 TEST: MainScreenTest mounted")
    console.log("🧪 TEST: Group:", group)
    
    if (!group) {
      DevAlert.error("TEST: No group provided")
      setMapError("No group provided")
      return
    }
    
    console.log("🧪 TEST: Group validation passed")
  }, [group])

  const handleMapReady = () => {
    try {
      console.log("🧪 TEST: Map ready callback triggered")
      setMapLoading(false)
      setMapError(null)
      DevAlert.success("TEST: Map loaded successfully")
    } catch (error) {
      console.error("🧪 TEST: Map ready error:", error)
      setMapError("Map initialization failed")
      DevAlert.error("TEST: Map ready failed", error)
    }
  }

  const handleBack = () => {
    console.log("🧪 TEST: Back button pressed")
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
        <Text style={styles.title}>TEST: {group.name}</Text>
      </View>

      {/* Debug Info */}
      <View style={styles.debugInfo}>
        <Text style={styles.debugText}>🧪 TEST MODE</Text>
        <Text style={styles.debugText}>Group ID: {group.id}</Text>
        <Text style={styles.debugText}>Loading: {mapLoading ? 'YES' : 'NO'}</Text>
        {mapError && <Text style={[styles.debugText, { color: '#ef4444' }]}>Error: {mapError}</Text>}
      </View>

      {/* Minimal Map */}
      <View style={styles.mapContainer}>
        <MapView
          style={styles.map}
          initialRegion={{
            latitude: 37.78825,
            longitude: -122.4324,
            latitudeDelta: 0.0922,
            longitudeDelta: 0.0421,
          }}
          onMapReady={handleMapReady}
          showsUserLocation={true}
        />
        
        {mapLoading && (
          <View style={styles.loadingOverlay}>
            <Text style={styles.loadingText}>Loading Map...</Text>
          </View>
        )}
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
    fontSize: 18,
    fontWeight: "bold",
    marginLeft: 16,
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
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#ffffff',
    fontSize: 16,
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
})
