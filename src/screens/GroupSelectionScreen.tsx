"use client"

import { useState, useEffect } from "react"
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, Alert, Share, Modal } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import { useGroups } from "@/services/groups"
import { useAuth } from "@/hooks/useAuth"
import type { Group } from "@/types"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { SkeletonLoader } from "@/components/SkeletonLoader"

interface GroupSelectionScreenProps {
  onGroupSelected: (group: Group) => void
}

export default function GroupSelectionScreen({ onGroupSelected }: GroupSelectionScreenProps) {
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showJoinModal, setShowJoinModal] = useState(false)
  const [groupName, setGroupName] = useState("")
  const [joinCode, setJoinCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [groupsLoading, setGroupsLoading] = useState(true)

  const { user, signOut } = useAuth()
  const { groups, createGroup, joinGroup, leaveGroup, generateInviteLink } = useGroups()

  useEffect(() => {
    const timer = setTimeout(() => setGroupsLoading(false), 1000)
    return () => clearTimeout(timer)
  }, [])

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      Alert.alert("Error", "Please enter a group name")
      return
    }

    setLoading(true)
    const result = await createGroup(groupName.trim())

    if (result.error) {
      Alert.alert("Error", result.error)
    } else if (result.group) {
      setShowCreateModal(false)
      setGroupName("")
      Alert.alert("Success", `Group "${result.group.name}" created successfully!`, [
        {
          text: "Join Group",
          onPress: () => onGroupSelected(result.group!),
        },
      ])
    }
    setLoading(false)
  }

  const handleJoinGroup = async () => {
    if (!joinCode.trim()) {
      Alert.alert("Error", "Please enter a group code")
      return
    }

    setLoading(true)
    const result = await joinGroup(joinCode.trim())

    if (result.error) {
      Alert.alert("Error", result.error)
    } else if (result.group) {
      setShowJoinModal(false)
      setJoinCode("")
      Alert.alert("Success", `Joined group "${result.group.name}" successfully!`, [
        {
          text: "Open Group",
          onPress: () => onGroupSelected(result.group!),
        },
      ])
    }
    setLoading(false)
  }

  const handleLeaveGroup = (group: Group) => {
    Alert.alert("Leave Group", `Are you sure you want to leave "${group.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        onPress: async () => {
          const result = await leaveGroup(group.id)
          if (result.error) {
            Alert.alert("Error", result.error)
          }
        },
      },
    ])
  }

  const handleShareGroup = async (group: Group) => {
    try {
      const inviteLink = generateInviteLink(group.id)
      await Share.share({
        message: `Join my TripTracker group "${group.name}"!\n\nGroup Code: ${group.code}\nOr use this link: ${inviteLink}`,
        title: `Join ${group.name} on TripTracker`,
      })
    } catch (error) {
      console.error("Error sharing group:", error)
    }
  }

  const renderGroupItem = ({ item: group }: { item: Group }) => (
    <TouchableOpacity style={styles.groupItem} onPress={() => onGroupSelected(group)}>
      <View style={styles.groupInfo}>
        <Text style={styles.groupName}>{group.name}</Text>
        <Text style={styles.groupCode}>Code: {group.code}</Text>
        <Text style={styles.groupDate}>Created {new Date(group.created_at).toLocaleDateString()}</Text>
      </View>

      <View style={styles.groupActions}>
        <TouchableOpacity style={styles.actionButton} onPress={() => handleShareGroup(group)}>
          <Ionicons name="share-outline" size={20} color="#3b82f6" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={() => handleLeaveGroup(group)}>
          <Ionicons name="exit-outline" size={20} color="#ef4444" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton} onPress={() => onGroupSelected(group)}>
          <Ionicons name="chevron-forward" size={20} color="#6b7280" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  )

  if (groupsLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <SkeletonLoader width={120} height={28} />
            <SkeletonLoader width={180} height={16} style={{ marginTop: 8 }} />
          </View>
          <SkeletonLoader width={32} height={32} borderRadius={16} />
        </View>

        <View style={styles.skeletonList}>
          {[1, 2, 3].map((i) => (
            <View key={i} style={styles.skeletonItem}>
              <View style={styles.skeletonItemLeft}>
                <SkeletonLoader width={150} height={16} />
                <SkeletonLoader width={80} height={14} style={{ marginTop: 4 }} />
                <SkeletonLoader width={120} height={12} style={{ marginTop: 2 }} />
              </View>
              <View style={styles.skeletonActions}>
                <SkeletonLoader width={20} height={20} borderRadius={10} />
                <SkeletonLoader width={20} height={20} borderRadius={10} />
                <SkeletonLoader width={20} height={20} borderRadius={10} />
              </View>
            </View>
          ))}
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>My Groups</Text>
          <Text style={styles.subtitle}>Welcome back, {user?.name}!</Text>
        </View>
        <TouchableOpacity style={styles.profileButton} onPress={signOut}>
          <Ionicons name="person-circle-outline" size={32} color="#6b7280" />
        </TouchableOpacity>
      </View>

      {groups.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="people-outline" size={64} color="#6b7280" />
          <Text style={styles.emptyTitle}>No Groups Yet</Text>
          <Text style={styles.emptySubtitle}>
            Create a new group or join an existing one to start sharing locations
          </Text>
        </View>
      ) : (
        <FlatList
          data={groups}
          renderItem={renderGroupItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.groupList}
          showsVerticalScrollIndicator={false}
        />
      )}

      <View style={styles.actionButtons}>
        <TouchableOpacity style={styles.primaryButton} onPress={() => setShowCreateModal(true)}>
          <Ionicons name="add" size={20} color="#ffffff" />
          <Text style={styles.primaryButtonText}>Create Group</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryButton} onPress={() => setShowJoinModal(true)}>
          <Ionicons name="enter-outline" size={20} color="#3b82f6" />
          <Text style={styles.secondaryButtonText}>Join Group</Text>
        </TouchableOpacity>
      </View>

      {/* Create Group Modal */}
      <Modal visible={showCreateModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {loading ? (
              <LoadingSpinner message="Creating group..." />
            ) : (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Create New Group</Text>
                  <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                    <Ionicons name="close" size={24} color="#6b7280" />
                  </TouchableOpacity>
                </View>

                <View style={styles.modalBody}>
                  <Text style={styles.inputLabel}>Group Name</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Enter group name"
                    placeholderTextColor="#6b7280"
                    value={groupName}
                    onChangeText={setGroupName}
                    maxLength={50}
                  />

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={styles.cancelButton}
                      onPress={() => {
                        setShowCreateModal(false)
                        setGroupName("")
                      }}
                    >
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.confirmButton, loading && styles.buttonDisabled]}
                      onPress={handleCreateGroup}
                      disabled={loading}
                    >
                      <Text style={styles.confirmButtonText}>{loading ? "Creating..." : "Create"}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Join Group Modal */}
      <Modal visible={showJoinModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {loading ? (
              <LoadingSpinner message="Joining group..." />
            ) : (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Join Group</Text>
                  <TouchableOpacity onPress={() => setShowJoinModal(false)}>
                    <Ionicons name="close" size={24} color="#6b7280" />
                  </TouchableOpacity>
                </View>

                <View style={styles.modalBody}>
                  <Text style={styles.inputLabel}>Group Code</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Enter 6-digit code"
                    placeholderTextColor="#6b7280"
                    value={joinCode}
                    onChangeText={(text) => setJoinCode(text.toUpperCase())}
                    maxLength={6}
                    autoCapitalize="characters"
                  />

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={styles.cancelButton}
                      onPress={() => {
                        setShowJoinModal(false)
                        setJoinCode("")
                      }}
                    >
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.confirmButton, loading && styles.buttonDisabled]}
                      onPress={handleJoinGroup}
                      disabled={loading}
                    >
                      <Text style={styles.confirmButtonText}>{loading ? "Joining..." : "Join"}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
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
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 24,
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#ffffff",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 16,
    color: "#6b7280",
  },
  profileButton: {
    padding: 4,
  },
  emptyState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 48,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#ffffff",
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 20,
  },
  groupList: {
    paddingHorizontal: 24,
  },
  groupItem: {
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  groupInfo: {
    flex: 1,
  },
  groupName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#ffffff",
    marginBottom: 4,
  },
  groupCode: {
    fontSize: 14,
    color: "#3b82f6",
    marginBottom: 2,
  },
  groupDate: {
    fontSize: 12,
    color: "#6b7280",
  },
  groupActions: {
    flexDirection: "row",
    gap: 8,
  },
  actionButton: {
    padding: 8,
  },
  actionButtons: {
    flexDirection: "row",
    paddingHorizontal: 24,
    paddingBottom: 40,
    gap: 12,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: "#3b82f6",
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  secondaryButtonText: {
    color: "#3b82f6",
    fontSize: 16,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  modalContent: {
    backgroundColor: "#2d2d2d",
    borderRadius: 16,
    width: "100%",
    maxWidth: 400,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: "#404040",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#ffffff",
  },
  modalBody: {
    padding: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "500",
    color: "#ffffff",
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: "#404040",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: "#ffffff",
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: "row",
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: "#404040",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelButtonText: {
    color: "#6b7280",
    fontSize: 16,
    fontWeight: "500",
  },
  confirmButton: {
    flex: 1,
    backgroundColor: "#3b82f6",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  confirmButtonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  skeletonList: {
    paddingHorizontal: 24,
    flex: 1,
  },
  skeletonItem: {
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  skeletonItemLeft: {
    flex: 1,
  },
  skeletonActions: {
    flexDirection: "row",
    gap: 8,
  },
})
