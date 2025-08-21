"use client"

import React, { useEffect } from "react"
import { Text, StyleSheet, Animated } from "react-native"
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

  useEffect(() => {
    if (visible) {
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

      const timer = setTimeout(() => {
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

      return () => clearTimeout(timer)
    }
  }, [visible, translateY, opacity, onHide])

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
          transform: [{ translateY }],
          opacity,
          backgroundColor: getColor(),
        },
      ]}
    >
      <Ionicons name={getIcon()} size={20} color="#ffffff" />
      <Text style={styles.message}>{message}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 50,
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
