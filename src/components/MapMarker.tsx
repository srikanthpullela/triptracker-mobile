"use client"

import { View, Text, StyleSheet } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import { useEffect } from "react"

interface MapMarkerProps {
  name: string
  color: string
  speed: number
  isMoving: boolean
  isSelected?: boolean
}

export default function MapMarker({ name, color, speed, isMoving, isSelected = false }: MapMarkerProps) {
  const scale = useSharedValue(1)
  const pulseOpacity = useSharedValue(0)

  useEffect(() => {
    if (isSelected) {
      scale.value = withSequence(withSpring(1.2), withSpring(1))
    }
  }, [isSelected])

  useEffect(() => {
    if (isMoving) {
      pulseOpacity.value = withSequence(withTiming(0.6, { duration: 1000 }), withTiming(0, { duration: 1000 }))
    }
  }, [isMoving, speed])

  const markerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }))

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }))

  return (
    <View style={styles.container}>
      {isMoving && <Animated.View style={[styles.pulse, { backgroundColor: color }, pulseStyle]} />}

      <Animated.View style={[styles.marker, { backgroundColor: color }, markerStyle]}>
        <Text style={styles.markerText}>{name.charAt(0).toUpperCase()}</Text>
      </Animated.View>

      {speed > 1 && (
        <View style={styles.speedIndicator}>
          <Ionicons name="speedometer" size={12} color="#ffffff" />
        </View>
      )}

      <View style={styles.shadow} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  pulse: {
    position: "absolute",
    width: 60,
    height: 60,
    borderRadius: 30,
    opacity: 0.3,
  },
  marker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#ffffff",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  markerText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "bold",
  },
  speedIndicator: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: "#10b981",
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  shadow: {
    position: "absolute",
    bottom: -20,
    width: 20,
    height: 8,
    backgroundColor: "#000000",
    opacity: 0.2,
    borderRadius: 10,
  },
})
