"use client"

import { useState, useEffect } from "react"
import { View, Text, StyleSheet, TouchableOpacity, Switch, ScrollView, Alert, TextInput } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import { useNotifications } from "@/hooks/useNotifications"
import Slider from "@react-native-community/slider"

interface NotificationSettingsScreenProps {
  onBack: () => void
}

export default function NotificationSettingsScreen({ onBack }: NotificationSettingsScreenProps) {
  const { settings, updateSettings, requestPermissions, notificationPermission, clearAllNotifications } =
    useNotifications()

  const [localSettings, setLocalSettings] = useState(settings)
  const [hasChanges, setHasChanges] = useState(false)

  useEffect(() => {
    setLocalSettings(settings)
  }, [settings])

  const handleSettingChange = (key: string, value: any) => {
    const newSettings = { ...localSettings, [key]: value }
    setLocalSettings(newSettings)
    setHasChanges(true)
  }

  const handleQuietHoursChange = (key: string, value: any) => {
    const newQuietHours = { ...localSettings.quietHours, [key]: value }
    const newSettings = { ...localSettings, quietHours: newQuietHours }
    setLocalSettings(newSettings)
    setHasChanges(true)
  }

  const saveSettings = async () => {
    try {
      await updateSettings(localSettings)
      setHasChanges(false)
      Alert.alert("Success", "Notification settings saved!")
    } catch (error) {
      Alert.alert("Error", "Failed to save settings")
    }
  }

  const handleRequestPermissions = async () => {
    const granted = await requestPermissions()
    if (granted) {
      Alert.alert("Success", "Notification permissions granted!")
    }
  }

  const handleClearNotifications = async () => {
    Alert.alert("Clear Notifications", "This will clear all notifications and reset the badge count.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        onPress: async () => {
          await clearAllNotifications()
          Alert.alert("Success", "All notifications cleared!")
        },
      },
    ])
  }

  const formatDistance = (meters: number): string => {
    if (meters < 1000) {
      return `${meters}m`
    } else {
      return `${(meters / 1000).toFixed(1)}km`
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text style={styles.title}>Notification Settings</Text>
        {hasChanges && (
          <TouchableOpacity style={styles.saveButton} onPress={saveSettings}>
            <Text style={styles.saveButtonText}>Save</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Permission Status */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Permission Status</Text>
          <View style={styles.permissionStatus}>
            <View style={styles.permissionInfo}>
              <Ionicons
                name={notificationPermission?.status === "granted" ? "checkmark-circle" : "alert-circle"}
                size={24}
                color={notificationPermission?.status === "granted" ? "#10b981" : "#ef4444"}
              />
              <Text style={styles.permissionText}>
                {notificationPermission?.status === "granted" ? "Notifications Enabled" : "Notifications Disabled"}
              </Text>
            </View>
            {notificationPermission?.status !== "granted" && (
              <TouchableOpacity style={styles.enableButton} onPress={handleRequestPermissions}>
                <Text style={styles.enableButtonText}>Enable</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Notification Types */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notification Types</Text>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Ionicons name="people" size={20} color="#3b82f6" />
              <View style={styles.settingText}>
                <Text style={styles.settingLabel}>Proximity Alerts</Text>
                <Text style={styles.settingDescription}>Get notified when friends are nearby</Text>
              </View>
            </View>
            <Switch
              value={localSettings.proximityAlerts}
              onValueChange={(value) => handleSettingChange("proximityAlerts", value)}
              trackColor={{ false: "#404040", true: "#3b82f6" }}
              thumbColor="#ffffff"
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Ionicons name="notifications" size={20} color="#10b981" />
              <View style={styles.settingText}>
                <Text style={styles.settingLabel}>Group Events</Text>
                <Text style={styles.settingDescription}>Member joins, leaves, and group updates</Text>
              </View>
            </View>
            <Switch
              value={localSettings.groupEvents}
              onValueChange={(value) => handleSettingChange("groupEvents", value)}
              trackColor={{ false: "#404040", true: "#3b82f6" }}
              thumbColor="#ffffff"
            />
          </View>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Ionicons name="battery-charging" size={20} color="#f59e0b" />
              <View style={styles.settingText}>
                <Text style={styles.settingLabel}>Battery Reminders</Text>
                <Text style={styles.settingDescription}>Tips for better background tracking</Text>
              </View>
            </View>
            <Switch
              value={localSettings.batteryReminders}
              onValueChange={(value) => handleSettingChange("batteryReminders", value)}
              trackColor={{ false: "#404040", true: "#3b82f6" }}
              thumbColor="#ffffff"
            />
          </View>
        </View>

        {/* Proximity Distance */}
        {localSettings.proximityAlerts && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Proximity Distance</Text>
            <View style={styles.sliderContainer}>
              <Text style={styles.sliderLabel}>Alert when friends are within:</Text>
              <Text style={styles.sliderValue}>{formatDistance(localSettings.proximityDistance)}</Text>
              <Slider
                style={styles.slider}
                minimumValue={100}
                maximumValue={5000}
                step={100}
                value={localSettings.proximityDistance}
                onValueChange={(value) => handleSettingChange("proximityDistance", value)}
                minimumTrackTintColor="#3b82f6"
                maximumTrackTintColor="#404040"
                thumbStyle={{ backgroundColor: "#3b82f6" }}
              />
              <View style={styles.sliderLabels}>
                <Text style={styles.sliderLabelText}>100m</Text>
                <Text style={styles.sliderLabelText}>5km</Text>
              </View>
            </View>
          </View>
        )}

        {/* Quiet Hours */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quiet Hours</Text>

          <View style={styles.settingItem}>
            <View style={styles.settingInfo}>
              <Ionicons name="moon" size={20} color="#8b5cf6" />
              <View style={styles.settingText}>
                <Text style={styles.settingLabel}>Enable Quiet Hours</Text>
                <Text style={styles.settingDescription}>Reduce notifications during specified hours</Text>
              </View>
            </View>
            <Switch
              value={localSettings.quietHours.enabled}
              onValueChange={(value) => handleQuietHoursChange("enabled", value)}
              trackColor={{ false: "#404040", true: "#3b82f6" }}
              thumbColor="#ffffff"
            />
          </View>

          {localSettings.quietHours.enabled && (
            <View style={styles.quietHoursContainer}>
              <View style={styles.timeInputContainer}>
                <Text style={styles.timeLabel}>Start Time</Text>
                <TextInput
                  style={styles.timeInput}
                  value={localSettings.quietHours.start}
                  onChangeText={(value) => handleQuietHoursChange("start", value)}
                  placeholder="22:00"
                  placeholderTextColor="#6b7280"
                />
              </View>
              <View style={styles.timeInputContainer}>
                <Text style={styles.timeLabel}>End Time</Text>
                <TextInput
                  style={styles.timeInput}
                  value={localSettings.quietHours.end}
                  onChangeText={(value) => handleQuietHoursChange("end", value)}
                  placeholder="08:00"
                  placeholderTextColor="#6b7280"
                />
              </View>
            </View>
          )}
        </View>

        {/* Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Actions</Text>

          <TouchableOpacity style={styles.actionButton} onPress={handleClearNotifications}>
            <Ionicons name="trash-outline" size={20} color="#ef4444" />
            <Text style={styles.actionButtonText}>Clear All Notifications</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a1a",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
  },
  backButton: {
    padding: 8,
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: "600",
    color: "#ffffff",
    textAlign: "center",
    marginHorizontal: 16,
  },
  saveButton: {
    backgroundColor: "#3b82f6",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  saveButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#ffffff",
    marginBottom: 16,
  },
  permissionStatus: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
  },
  permissionInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  permissionText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "500",
  },
  enableButton: {
    backgroundColor: "#3b82f6",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  enableButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },
  settingItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  settingInfo: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 12,
  },
  settingText: {
    flex: 1,
  },
  settingLabel: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "500",
    marginBottom: 2,
  },
  settingDescription: {
    color: "#6b7280",
    fontSize: 14,
  },
  sliderContainer: {
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
  },
  sliderLabel: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "500",
    marginBottom: 8,
  },
  sliderValue: {
    color: "#3b82f6",
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 16,
  },
  slider: {
    width: "100%",
    height: 40,
  },
  sliderLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  sliderLabelText: {
    color: "#6b7280",
    fontSize: 12,
  },
  quietHoursContainer: {
    flexDirection: "row",
    gap: 16,
    marginTop: 12,
  },
  timeInputContainer: {
    flex: 1,
  },
  timeLabel: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "500",
    marginBottom: 8,
  },
  timeInput: {
    backgroundColor: "#404040",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#ffffff",
    fontSize: 16,
    textAlign: "center",
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  actionButtonText: {
    color: "#ef4444",
    fontSize: 16,
    fontWeight: "500",
  },
})
