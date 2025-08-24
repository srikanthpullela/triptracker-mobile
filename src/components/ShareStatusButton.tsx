import React from "react"
import { TouchableOpacity, Text, StyleSheet, Alert, Share, Platform } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import type { Group, GroupMember, LocationUpdate, User } from "@/types"
import { formatDistance, calculateDistance } from "@/utils/location"

interface ShareStatusButtonProps {
  group: Group
  groupMembers: GroupMember[]
  memberLocations: LocationUpdate[]
  currentUser: User
  destinationLocation?: { latitude: number; longitude: number; name?: string }
}

interface MemberStatus {
  member: GroupMember
  location?: LocationUpdate
  status: "arrived" | "traveling" | "offline"
  distanceToDestination?: number
  lastSeen: string
}

export default function ShareStatusButton({
  group,
  groupMembers,
  memberLocations,
  currentUser,
  destinationLocation,
}: ShareStatusButtonProps) {
  const generateMemberStatuses = (): MemberStatus[] => {
    return groupMembers.map((member) => {
      const location = memberLocations.find((loc) => loc.user_id === member.user_id)
      
      let status: "arrived" | "traveling" | "offline" = "offline"
      let distanceToDestination: number | undefined

      if (location) {
        const timeDiff = Date.now() - new Date(location.timestamp).getTime()
        const isRecentLocation = timeDiff < 5 * 60 * 1000 // 5 minutes

        if (destinationLocation && isRecentLocation) {
          distanceToDestination = calculateDistance(
            location.latitude,
            location.longitude,
            destinationLocation.latitude,
            destinationLocation.longitude
          )
          
          // Consider arrived if within 100 meters of destination
          status = distanceToDestination < 0.1 ? "arrived" : "traveling"
        } else if (isRecentLocation) {
          status = "traveling"
        }
      }

      return {
        member,
        location,
        status,
        distanceToDestination,
        lastSeen: location?.timestamp || member.last_seen,
      }
    })
  }

  const formatShareMessage = (): string => {
    const memberStatuses = generateMemberStatuses()
    const arrivedMembers = memberStatuses.filter((m) => m.status === "arrived")
    const travelingMembers = memberStatuses.filter((m) => m.status === "traveling")
    const offlineMembers = memberStatuses.filter((m) => m.status === "offline")

    const currentTime = new Date().toLocaleString()
    const destinationName = destinationLocation?.name || "destination"

    let message = `🗺️ *TripTracker Status Update*\n`
    message += `📍 Group: *${group.name}*\n`
    message += `⏰ Updated: ${currentTime}\n`
    
    if (destinationLocation) {
      message += `🎯 Destination: ${destinationName}\n`
    }
    
    message += `\n`

    // Arrived members
    if (arrivedMembers.length > 0) {
      message += `✅ *ARRIVED (${arrivedMembers.length})*\n`
      arrivedMembers.forEach((memberStatus) => {
        const arrivalTime = memberStatus.location 
          ? new Date(memberStatus.location.timestamp).toLocaleTimeString()
          : "Unknown"
        message += `   • ${memberStatus.member.user.name} - ${arrivalTime}\n`
      })
      message += `\n`
    }

    // Traveling members
    if (travelingMembers.length > 0) {
      message += `🚗 *TRAVELING (${travelingMembers.length})*\n`
      travelingMembers.forEach((memberStatus) => {
        const distanceText = memberStatus.distanceToDestination 
          ? ` - ${formatDistance(memberStatus.distanceToDestination)} away`
          : ""
        const speedText = memberStatus.location?.speed 
          ? ` (${Math.round(memberStatus.location.speed * 3.6)} km/h)`
          : ""
        const lastUpdate = memberStatus.location
          ? new Date(memberStatus.location.timestamp).toLocaleTimeString()
          : "No location"
        
        message += `   • ${memberStatus.member.user.name}${distanceText}${speedText}\n`
        message += `     📍 Last update: ${lastUpdate}\n`
      })
      message += `\n`
    }

    // Offline members
    if (offlineMembers.length > 0) {
      message += `📴 *OFFLINE (${offlineMembers.length})*\n`
      offlineMembers.forEach((memberStatus) => {
        const lastSeen = new Date(memberStatus.lastSeen).toLocaleString()
        message += `   • ${memberStatus.member.user.name} - Last seen: ${lastSeen}\n`
      })
      message += `\n`
    }

    // Summary
    const totalMembers = memberStatuses.length
    const progressPercentage = totalMembers > 0 
      ? Math.round((arrivedMembers.length / totalMembers) * 100)
      : 0

    message += `📊 *SUMMARY*\n`
    message += `Progress: ${arrivedMembers.length}/${totalMembers} arrived (${progressPercentage}%)\n`
    
    if (destinationLocation && travelingMembers.length > 0) {
      const avgDistance = travelingMembers
        .filter(m => m.distanceToDestination !== undefined)
        .reduce((sum, m) => sum + (m.distanceToDestination || 0), 0) / 
        travelingMembers.filter(m => m.distanceToDestination !== undefined).length

      if (avgDistance > 0) {
        message += `Average distance remaining: ${formatDistance(avgDistance)}\n`
      }
    }

    message += `\n🔗 *Join our group:* ${group.code}\n`
    message += `📱 Download TripTracker to track with us!`

    return message
  }

  const handleShare = async () => {
    try {
      const message = formatShareMessage()
      
      const shareOptions = {
        message,
        title: `${group.name} - Trip Status Update`,
      }

      if (Platform.OS === 'android') {
        // On Android, we can try to share directly to WhatsApp
        shareOptions.message = message
      }

      const result = await Share.share(shareOptions)
      
      if (result.action === Share.sharedAction) {
        console.log("Status shared successfully")
      }
    } catch (error) {
      console.error("Error sharing status:", error)
      Alert.alert("Error", "Failed to share status. Please try again.")
    }
  }

  const handleShareToWhatsApp = async () => {
    try {
      const message = formatShareMessage()
      const encodedMessage = encodeURIComponent(message)
      const whatsappUrl = `whatsapp://send?text=${encodedMessage}`
      
      // Note: This would require additional setup to check if WhatsApp is available
      // For now, we'll fall back to the general share
      handleShare()
    } catch (error) {
      console.error("Error sharing to WhatsApp:", error)
      handleShare() // Fallback to general share
    }
  }

  return (
    <TouchableOpacity style={styles.shareButton} onPress={handleShare}>
      <Ionicons name="share-outline" size={20} color="#ffffff" />
      <Text style={styles.shareButtonText}>Share Status</Text>
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#3b82f6",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  shareButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },
})
