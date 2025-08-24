"use client"

import { useState, useEffect } from "react"
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, Alert, Share } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import { useGroups } from "@/services/groups"
import { useAuth } from "@/hooks/useAuth"
import type { Group } from "@/types"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { SkeletonLoader } from "@/components/SkeletonLoader"
import { ErrorBoundary } from "@/components/ErrorBoundary"
import { DevAlert, safeAsync } from "@/utils/devAlert"
import BottomSheet from "@/components/BottomSheet"

interface GroupSelectionScreenProps {
  onGroupSelected: (group: Group) => void
}

function GroupSelectionScreenComponent({ onGroupSelected }: GroupSelectionScreenProps) {
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showJoinModal, setShowJoinModal] = useState(false)
  const [groupName, setGroupName] = useState("")
  const [joinCode, setJoinCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [groupsLoading, setGroupsLoading] = useState(true)
  const [sheetVisible, setSheetVisible] = useState(false)
  const [sheetType, setSheetType] = useState<null | "menu" | "end" | "delete" | "leave" | "share">(null)
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [headerMenuVisible, setHeaderMenuVisible] = useState(false)

  const { user, signOut } = useAuth()
  const { groups, createGroup, joinGroup, leaveGroup, endTrip, deleteGroup, generateInviteLink } = useGroups()

  useEffect(() => {
    const timer = setTimeout(() => setGroupsLoading(false), 1000)
    return () => clearTimeout(timer)
  }, [])

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      DevAlert.warning("Attempted to create group without a name")
      Alert.alert("Error", "Please enter a group name")
      return
    }

    setLoading(true)
    const result = await safeAsync(async () => {
      const createResult = await createGroup(groupName.trim())
      
      if (createResult.error) {
        throw new Error(createResult.error)
      }
      
      if (!createResult.group) {
        throw new Error("Group creation succeeded but no group returned")
      }
      
      setShowCreateModal(false)
      setGroupName("")
      
      Alert.alert("Success", `Group "${createResult.group.name}" created successfully!`, [
        {
          text: "Join Group",
          onPress: () => onGroupSelected(createResult.group!),
        },
      ])
      
      return createResult.group
    }, "Creating group")

    if (!result) {
      Alert.alert("Error", "Failed to create group. Please try again.")
    }
    setLoading(false)
  }

  const handleJoinGroup = async () => {
    if (!joinCode.trim()) {
      DevAlert.warning("Attempted to join group without a code")
      Alert.alert("Error", "Please enter a group code")
      return
    }

    setLoading(true)
    const result = await safeAsync(async () => {
      const joinResult = await joinGroup(joinCode.trim())
      
      if (joinResult.error) {
        throw new Error(joinResult.error)
      }
      
      if (!joinResult.group) {
        throw new Error("Join succeeded but no group returned")
      }
      
      setShowJoinModal(false)
      setJoinCode("")
      
      Alert.alert("Success", `Joined group "${joinResult.group.name}" successfully!`, [
        {
          text: "Open Group",
          onPress: () => onGroupSelected(joinResult.group!),
        },
      ])
      
      return joinResult.group
    }, "Joining group")

    if (!result) {
      Alert.alert("Error", "Failed to join group. Please check the code and try again.")
    }
    setLoading(false)
  }

  const openSheet = (type: "menu" | "end" | "delete" | "leave" | "share", group: Group) => {
    setSelectedGroup(group)
    setSheetType(type)
    setSheetVisible(true)
  }

  const closeSheet = () => {
    if (actionLoading) return
    setSheetVisible(false)
    setTimeout(() => {
      setSheetType(null)
      setSelectedGroup(null)
    }, 250)
  }

  const confirmAction = async () => {
    if (!selectedGroup || !sheetType) return
    setActionLoading(true)
    try {
      if (sheetType === "end") {
        const { error } = await endTrip(selectedGroup.id)
        if (error) Alert.alert("Error", error)
      } else if (sheetType === "delete") {
        const { error } = await deleteGroup(selectedGroup.id)
        if (error) Alert.alert("Error", error)
      } else if (sheetType === "leave") {
        const { error } = await leaveGroup(selectedGroup.id)
        if (error) Alert.alert("Error", error)
      } else if (sheetType === "share") {
        const inviteLink = generateInviteLink(selectedGroup.id)
        await Share.share({
          message: `Join my TripTracker group "${selectedGroup.name}"!\n\nGroup Code: ${selectedGroup.code}\nOr use this link: ${inviteLink}`,
          title: `Join ${selectedGroup.name} on TripTracker`,
        })
      }
      closeSheet()
    } catch (e) {
      console.error("Action error:", e)
    } finally {
      setActionLoading(false)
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
        <TouchableOpacity style={styles.actionButton} onPress={() => openSheet('menu', group)}>
          <Ionicons name="ellipsis-vertical" size={18} color="#9ca3af" />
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity style={styles.profileButton} onPress={() => setHeaderMenuVisible(true)}>
            <Ionicons name="ellipsis-vertical" size={24} color="#9ca3af" />
          </TouchableOpacity>
        </View>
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

      {/* Create Group Sheet */}
      <BottomSheet visible={showCreateModal} onClose={() => setShowCreateModal(false)} height={320} testID="create-group-sheet">
        <View style={styles.sheetHeaderRow}>
          <View style={styles.sheetIconCircle}><Ionicons name="add" size={22} color="#3b82f6" /></View>
          <Text style={styles.sheetTitle}>Create New Group</Text>
        </View>
        {loading ? (
          <LoadingSpinner message="Creating group..." />
        ) : (
          <View style={{ marginTop: 8 }}>
            <Text style={styles.inputLabel}>Group Name</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Enter group name"
              placeholderTextColor="#6b7280"
              value={groupName}
              onChangeText={setGroupName}
              maxLength={50}
            />
            <View style={styles.sheetActionsRow}>
              <TouchableOpacity style={styles.sheetSecondaryBtn} onPress={() => { setShowCreateModal(false); setGroupName(""); }}>
                <Text style={styles.sheetSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.sheetPrimaryBtn} disabled={loading} onPress={handleCreateGroup}>
                <Text style={styles.sheetPrimaryText}>{loading ? 'Creating…' : 'Create'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </BottomSheet>

      {/* Join Group Sheet */}
      <BottomSheet visible={showJoinModal} onClose={() => setShowJoinModal(false)} height={320} testID="join-group-sheet">
        <View style={styles.sheetHeaderRow}>
          <View style={styles.sheetIconCircle}><Ionicons name="enter-outline" size={22} color="#3b82f6" /></View>
          <Text style={styles.sheetTitle}>Join Group</Text>
        </View>
        {loading ? (
          <LoadingSpinner message="Joining group..." />
        ) : (
          <View style={{ marginTop: 8 }}>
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
            <View style={styles.sheetActionsRow}>
              <TouchableOpacity style={styles.sheetSecondaryBtn} onPress={() => { setShowJoinModal(false); setJoinCode(""); }}>
                <Text style={styles.sheetSecondaryText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.sheetPrimaryBtn} disabled={loading} onPress={handleJoinGroup}>
                <Text style={styles.sheetPrimaryText}>{loading ? 'Joining…' : 'Join'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </BottomSheet>

      {/* Action Bottom Sheet */}
      {/* Actions via kebab menu: consolidated actions sheet */}
      <BottomSheet
        visible={sheetVisible}
        onClose={closeSheet}
        height={sheetType === 'share' ? 360 : 360}
        bottomOffset={16}
        testID="group-actions-sheet"
      >
        {selectedGroup && sheetType && (
          <View>
            {/* If type is share, show share UI. Otherwise, show consolidated action list for the selected group. */}
            {sheetType === 'share' ? (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.sheetLabel}>Group</Text>
                <Text style={styles.sheetValue}>{selectedGroup.name}</Text>
                <Text style={[styles.sheetLabel, { marginTop: 12 }]}>Code</Text>
                <View style={styles.codePill}><Text style={styles.codeText}>{selectedGroup.code}</Text></View>
                <Text style={[styles.sheetLabel, { marginTop: 12 }]}>Invite link</Text>
                <Text style={styles.linkText}>{generateInviteLink(selectedGroup.id)}</Text>

                <View style={styles.sheetActionsRow}>
                  <TouchableOpacity style={[styles.sheetSecondaryBtn]} onPress={closeSheet} disabled={actionLoading}>
                    <Text style={styles.sheetSecondaryText}>Close</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.sheetPrimaryBtn]} onPress={confirmAction} disabled={actionLoading}>
                    <Text style={styles.sheetPrimaryText}>{actionLoading ? 'Opening…' : 'Share'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={{ marginTop: 6 }}>
                {/* Action list driven by kebab menu */}
                <TouchableOpacity style={styles.menuRow} onPress={() => { onGroupSelected(selectedGroup); closeSheet(); }}>
                  <Ionicons name="navigate-outline" size={18} color="#e5e7eb" />
                  <Text style={styles.menuText}>Open Group</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuRow} onPress={() => setSheetType('share')}>
                  <Ionicons name="share-outline" size={18} color="#60a5fa" />
                  <Text style={styles.menuText}>Share Group</Text>
                </TouchableOpacity>

                {selectedGroup.owner_id === user?.id && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => setSheetType('end')}>
                    <Ionicons name="flag-outline" size={18} color={selectedGroup.is_active ? '#f59e0b' : '#6b7280'} />
                    <Text style={styles.menuText}>{selectedGroup.is_active ? 'End Trip' : 'Trip Ended'}</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity style={styles.menuRow} onPress={() => setSheetType('leave')}>
                  <Ionicons name="exit-outline" size={18} color="#ef4444" />
                  <Text style={styles.menuText}>Leave Group</Text>
                </TouchableOpacity>

                {selectedGroup.owner_id === user?.id && (
                  <TouchableOpacity style={styles.menuRow} onPress={() => setSheetType('delete')}>
                    <Ionicons name="trash-outline" size={18} color="#ef4444" />
                    <Text style={styles.menuText}>Delete Group</Text>
                  </TouchableOpacity>
                )}

                {/* Confirmation area for end/leave/delete when selected */}
                {sheetType === 'end' || sheetType === 'delete' || sheetType === 'leave' ? (
                  <View style={{ marginTop: 10 }}>
                    <Text style={styles.sheetDesc}>
                      {sheetType === 'end' && (selectedGroup.is_active ? 'Mark this trip as ended? Members will stop appearing as active.' : 'This trip is already ended.')}
                      {sheetType === 'delete' && 'This will delete the group and its data. This cannot be undone.'}
                      {sheetType === 'leave' && `Are you sure you want to leave "${selectedGroup.name}"?`}
                    </Text>
                    <View style={styles.sheetActionsRow}>
                      <TouchableOpacity style={styles.sheetSecondaryBtn} onPress={closeSheet} disabled={actionLoading}>
                        <Text style={styles.sheetSecondaryText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.sheetDangerBtn} onPress={confirmAction} disabled={actionLoading || (sheetType === 'end' && !selectedGroup.is_active)}>
                        <Text style={styles.sheetDangerText}>
                          {sheetType === 'end' ? (selectedGroup.is_active ? (actionLoading ? 'Ending…' : 'End') : 'OK') : null}
                          {sheetType === 'delete' ? (actionLoading ? 'Deleting…' : 'Delete') : null}
                          {sheetType === 'leave' ? (actionLoading ? 'Leaving…' : 'Leave') : null}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        )}
      </BottomSheet>

      {/* Header menu (logout) */}
      <BottomSheet visible={headerMenuVisible} onClose={() => setHeaderMenuVisible(false)} height={200} bottomOffset={16} testID="header-menu-sheet">
        <View style={{ marginTop: 10 }}>
          <TouchableOpacity
            style={styles.logoutBigBtn}
            onPress={() => { setHeaderMenuVisible(false); signOut(); }}
          >
            <Ionicons name="log-out-outline" size={20} color="#fff" />
            <Text style={styles.logoutBigText}>Log out</Text>
          </TouchableOpacity>
        </View>
      </BottomSheet>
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
  paddingLeft: 8,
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
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    paddingBottom: 4,
  },
  sheetIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#2d2d2d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  sheetDesc: {
    color: '#b3b3b3',
    fontSize: 14,
    lineHeight: 20,
  },
  sheetLabel: {
    color: '#9ca3af',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sheetValue: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 2,
  },
  codePill: {
    marginTop: 4,
    backgroundColor: '#2d2d2d',
    borderRadius: 10,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  codeText: {
    color: '#e5e7eb',
    fontFamily: 'Menlo',
    letterSpacing: 1.2,
    fontSize: 16,
  },
  linkText: {
    color: '#60a5fa',
    fontSize: 13,
    marginTop: 4,
  },
  sheetActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  sheetSecondaryBtn: {
    flex: 1,
    backgroundColor: '#2d2d2d',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  sheetSecondaryText: {
    color: '#9ca3af',
    fontWeight: '600',
    fontSize: 15,
  },
  sheetPrimaryBtn: {
    flex: 1,
    backgroundColor: '#3b82f6',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  sheetPrimaryText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  sheetDangerBtn: {
    flex: 1,
    backgroundColor: '#3a2323',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ef4444',
  },
  sheetDangerText: {
    color: '#ef4444',
    fontWeight: '700',
    fontSize: 15,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  menuText: {
    color: '#e5e7eb',
    fontSize: 15,
    fontWeight: '600',
  },
  logoutBigBtn: {
    backgroundColor: '#ef4444',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  logoutBigText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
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

// Wrap GroupSelectionScreen with ErrorBoundary
export default function GroupSelectionScreen(props: GroupSelectionScreenProps) {
  return (
    <ErrorBoundary>
      <GroupSelectionScreenComponent {...props} />
    </ErrorBoundary>
  )
}
