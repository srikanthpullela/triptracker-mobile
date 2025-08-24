"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import AsyncStorage from "@react-native-async-storage/async-storage"
import type { Group, GroupMember, GroupSettings } from "@/types"

interface GroupContextType {
  groups: Group[]
  activeGroup: Group | null
  groupMembers: GroupMember[]
  loading: boolean
  createGroup: (name: string, settings?: Partial<GroupSettings>) => Promise<{ group?: Group; error?: string }>
  joinGroup: (code: string) => Promise<{ group?: Group; error?: string }>
  leaveGroup: (groupId: string) => Promise<{ error?: string }>
  endTrip: (groupId: string) => Promise<{ error?: string }>
  deleteGroup: (groupId: string) => Promise<{ error?: string }>
  setActiveGroup: (group: Group | null) => Promise<void>
  updateGroupSettings: (groupId: string, settings: Partial<GroupSettings>) => Promise<{ error?: string }>
  removeGroupMember: (groupId: string, userId: string) => Promise<{ error?: string }>
  loadUserGroups: () => Promise<void>
  loadGroupMembers: (groupId: string) => Promise<void>
  generateInviteLink: (groupId: string) => string
}

const GroupContext = createContext<GroupContextType | undefined>(undefined)

export function GroupProvider({ children }: { children: React.ReactNode }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [activeGroup, setActiveGroupState] = useState<Group | null>(null)
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([])
  const [loading, setLoading] = useState(false)

  const { user } = useAuth()

  useEffect(() => {
    if (user) {
      loadUserGroups()
      loadActiveGroup()
    }
  }, [user])

  const loadActiveGroup = async () => {
    try {
      const activeGroupId = await AsyncStorage.getItem("active_group_id")
      if (activeGroupId) {
        const group = groups.find((g) => g.id === activeGroupId)
        if (group) {
          setActiveGroupState(group)
          await loadGroupMembers(group.id)
        }
      }
    } catch (error) {
      console.error("Error loading active group:", error)
    }
  }

  const generateGroupCode = (): string => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    let result = ""
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return result
  }

  const createGroup = async (
    name: string,
    settings?: Partial<GroupSettings>,
  ): Promise<{ group?: Group; error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    setLoading(true)
    try {
      const code = generateGroupCode()
      const defaultSettings: GroupSettings = {
        proximity_alert_distance: 1000,
        update_interval: 3000,
        auto_center_map: true,
        show_speed: true,
        show_distance: true,
        ...settings,
      }

      // Create group
      const { data: group, error: groupError } = await supabase
        .from("groups")
        .insert({
          name,
          code,
          owner_id: user.id,
          settings: defaultSettings,
        })
        .select()
        .single()

      if (groupError) throw groupError

      // Add creator as admin member
      const { error: memberError } = await supabase.from("group_members").insert({
        group_id: group.id,
        user_id: user.id,
        is_admin: true,
      })

      if (memberError) throw memberError

      await loadUserGroups()
      return { group }
    } catch (error: any) {
      console.error("Error creating group:", error)
      return { error: error.message || "Failed to create group" }
    } finally {
      setLoading(false)
    }
  }

  const joinGroup = async (code: string): Promise<{ group?: Group; error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    setLoading(true)
    try {
      // Find group by code
      const { data: group, error: groupError } = await supabase
        .from("groups")
        .select("*")
        .eq("code", code.toUpperCase())
        .eq("is_active", true)
        .single()

      if (groupError || !group) {
        return { error: "Invalid group code or group not found" }
      }

      // Check if already a member
      const { data: existingMember } = await supabase
        .from("group_members")
        .select("id")
        .eq("group_id", group.id)
        .eq("user_id", user.id)
        .single()

      if (existingMember) {
        return { error: "You are already a member of this group" }
      }

      // Add user to group
      const { error: memberError } = await supabase.from("group_members").insert({
        group_id: group.id,
        user_id: user.id,
        is_admin: false,
      })

      if (memberError) throw memberError

      await loadUserGroups()
      return { group }
    } catch (error: any) {
      console.error("Error joining group:", error)
      return { error: error.message || "Failed to join group" }
    } finally {
      setLoading(false)
    }
  }

  const leaveGroup = async (groupId: string): Promise<{ error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    try {
      const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", user.id)

      if (error) throw error

      // If this was the active group, clear it
      if (activeGroup?.id === groupId) {
        await setActiveGroup(null)
      }

      await loadUserGroups()
      return {}
    } catch (error: any) {
      console.error("Error leaving group:", error)
      return { error: error.message || "Failed to leave group" }
    }
  }

  const endTrip = async (groupId: string): Promise<{ error?: string }> => {
    if (!user) return { error: "User not authenticated" }
    try {
      // Mark group inactive (owner only per RLS)
      const { error } = await supabase
        .from('groups')
        .update({ is_active: false })
        .eq('id', groupId)
        .eq('owner_id', user.id)

      if (error) return { error: error.message }

      // Optionally clear recent location updates for cleaner UI (not required)
      // await supabase.from('location_updates').delete().eq('group_id', groupId)

      await loadUserGroups()
      return {}
    } catch (e: any) {
      console.error('Error ending trip:', e)
      return { error: e.message || 'Failed to end trip' }
    }
  }

  const deleteGroup = async (groupId: string): Promise<{ error?: string }> => {
    if (!user) return { error: "User not authenticated" }
    try {
      // Only owner can delete; cascade removes related rows due to FK ON DELETE CASCADE in schema
      const { error } = await supabase
        .from('groups')
        .delete()
        .eq('id', groupId)
        .eq('owner_id', user.id)

      if (error) return { error: error.message }

      if (activeGroup?.id === groupId) {
        await setActiveGroup(null)
      }
      await loadUserGroups()
      return {}
    } catch (e: any) {
      console.error('Error deleting group:', e)
      return { error: e.message || 'Failed to delete group' }
    }
  }

  const setActiveGroup = async (group: Group | null) => {
    setActiveGroupState(group)
    if (group) {
      await AsyncStorage.setItem("active_group_id", group.id)
      await loadGroupMembers(group.id)
    } else {
      await AsyncStorage.removeItem("active_group_id")
      setGroupMembers([])
    }
  }

  const updateGroupSettings = async (
    groupId: string,
    settings: Partial<GroupSettings>,
  ): Promise<{ error?: string }> => {
    try {
      const { error } = await supabase.from("groups").update({ settings }).eq("id", groupId).eq("owner_id", user?.id) // Only owner can update settings

      if (error) throw error

      // Update local state
      setGroups((prev) =>
        prev.map((group) =>
          group.id === groupId ? { ...group, settings: { ...group.settings, ...settings } } : group,
        ),
      )

      if (activeGroup?.id === groupId) {
        setActiveGroupState({ ...activeGroup, settings: { ...activeGroup.settings, ...settings } })
      }

      return {}
    } catch (error: any) {
      console.error("Error updating group settings:", error)
      return { error: error.message || "Failed to update group settings" }
    }
  }

  const removeGroupMember = async (groupId: string, userId: string): Promise<{ error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    try {
      // Check if current user is admin
      const { data: currentMember } = await supabase
        .from("group_members")
        .select("is_admin")
        .eq("group_id", groupId)
        .eq("user_id", user.id)
        .single()

      if (!currentMember?.is_admin) {
        return { error: "Only group admins can remove members" }
      }

      const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId)

      if (error) throw error

      await loadGroupMembers(groupId)
      return {}
    } catch (error: any) {
      console.error("Error removing group member:", error)
      return { error: error.message || "Failed to remove member" }
    }
  }

  const loadUserGroups = async () => {
    if (!user) return

    try {
      const { data, error } = await supabase
        .from("group_members")
        .select(`
          group:groups(*)
        `)
        .eq("user_id", user.id)

      if (error) throw error

  const userGroups = (data?.map((item: any) => item.group as Group).filter(Boolean) as Group[]) || []
  setGroups(userGroups)
    } catch (error) {
      console.error("Error loading user groups:", error)
    }
  }

  const loadGroupMembers = async (groupId: string) => {
    try {
      const { data, error } = await supabase
        .from("group_members")
        .select(`
          *,
          user:users(*)
        `)
        .eq("group_id", groupId)
        .order("joined_at", { ascending: true })

      if (error) throw error
      setGroupMembers(data || [])
    } catch (error) {
      console.error("Error loading group members:", error)
    }
  }

  const generateInviteLink = (groupId: string): string => {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return ""

    // In a real app, this would be a deep link
    return `https://triptracker.app/join/${group.code}`
  }

  return (
    <GroupContext.Provider
      value={{
        groups,
        activeGroup,
        groupMembers,
        loading,
        createGroup,
        joinGroup,
        leaveGroup,
  endTrip,
  deleteGroup,
        setActiveGroup,
        updateGroupSettings,
        removeGroupMember,
        loadUserGroups,
        loadGroupMembers,
        generateInviteLink,
      }}
    >
      {children}
    </GroupContext.Provider>
  )
}

export const useGroups = () => {
  const context = useContext(GroupContext)
  if (!context) {
    throw new Error("useGroups must be used within a GroupProvider")
  }
  return context
}
