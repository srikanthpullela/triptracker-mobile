"use client"

import React, { useEffect } from "react"
import { Text, StyleSheet, Animated, PanResponder, Dimensions } from "react-native"
import { Ionicons } from "@expo/vector-icons"

interface ToastProps {
  message: string
  type: "success" | "error" | "info"
  visible: boolean
  onHide: () => void
}

export const Toast: React.FC<ToastProps> = ({ message, type, visible, onHide }) => {
  const translateY = React.useRef(new Animated.Value(-100)).current
  const opacity = React.useRef(new Animated.Value(0)).current
  const pan = React.useRef(new Animated.ValueXY({ x: 0, y: 0 })).current
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const { width } = Dimensions.get('window')

  useEffect(() => {
    if (visible) {
      // reset swipe offset when showing
      pan.setValue({ x: 0, y: 0 })
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start()

      timerRef.current = setTimeout(() => {
        Animated.parallel([
          Animated.timing(translateY, {
            toValue: -100,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }),
        ]).start(() => onHide())
      }, 3000)

      return () => {
        if (timerRef.current) clearTimeout(timerRef.current)
      }
    }
  }, [visible, translateY, opacity, onHide])

  // Pan responder for swipe-to-dismiss (left, right, or up)
  const panResponder = React.useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) => {
        // start capturing when user intends to swipe
        return Math.abs(gesture.dx) > 5 || Math.abs(gesture.dy) > 5
      },
      onPanResponderGrant: () => {
        if (timerRef.current) {
          clearTimeout(timerRef.current)
          timerRef.current = null
        }
      },
      onPanResponderMove: Animated.event(
        [
          null,
          { dx: pan.x, dy: pan.y },
        ],
        { useNativeDriver: false }
      ),
      onPanResponderRelease: (_evt, gesture) => {
        const dismissByX = Math.abs(gesture.dx) > 80 || Math.abs(gesture.vx) > 0.7
        const dismissByY = gesture.dy < -50 || gesture.vy < -0.7 // swipe up

        if (dismissByX || dismissByY) {
          const targetX = dismissByX ? (gesture.dx > 0 ? width : -width) : 0
          const targetY = dismissByY ? -120 : 0
          Animated.parallel([
            Animated.timing(pan.x, { toValue: targetX, duration: 220, useNativeDriver: true }),
            Animated.timing(pan.y, { toValue: targetY, duration: 220, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }),
          ]).start(() => {
            pan.setValue({ x: 0, y: 0 })
            onHide()
          })
        } else {
          // restore position
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: true, bounciness: 0 }).start()
          // restart auto-hide timer
          if (!timerRef.current) {
            timerRef.current = setTimeout(() => onHide(), 2000)
          }
        }
      },
    })
  ).current

  if (!visible) return null

  const getIcon = () => {
    switch (type) {
      case "success":
        return "checkmark-circle"
      case "error":
        return "alert-circle"
      case "info":
        return "information-circle"
    }
  }

  const getColor = () => {
    switch (type) {
      case "success":
        return "#10b981"
      case "error":
        return "#ef4444"
      case "info":
        return "#3b82f6"
    }
  }

  return (
    <Animated.View
      style={[
        styles.container,
        {
          transform: [
            { translateX: pan.x },
            { translateY: Animated.add(translateY, pan.y) },
          ],
          opacity,
          backgroundColor: getColor(),
        },
      ]}
      {...panResponder.panHandlers}
    >
      <Ionicons name={getIcon()} size={20} color="#ffffff" />
      <Text style={styles.message}>{message}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 170,
    left: 20,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    zIndex: 1000,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  message: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "500",
    marginLeft: 8,
    flex: 1,
  },
})
