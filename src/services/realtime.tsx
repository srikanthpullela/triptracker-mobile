"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import type { LocationUpdate } from "@/types"

interface RealtimeContextType {
  isConnected: boolean
  subscribeToGroup: (groupId: string) => void
  unsubscribeFromGroup: () => void
  sendLocationUpdate: (location: LocationUpdate) => Promise<void>
  sendChatMessage: (groupId: string, message: string) => Promise<void>
}

const RealtimeContext = createContext<RealtimeContextType | undefined>(undefined)

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const [isConnected, setIsConnected] = useState(false)
  const [activeChannel, setActiveChannel] = useState<any>(null)

  const { user } = useAuth()

  useEffect(() => {
    // Supabase Realtime client doesn't expose onOpen/onClose on the typed client in some SDK versions.
    // Instead, update `isConnected` when channels are subscribed/unsubscribed below.
    return () => {
      if (activeChannel) {
        supabase.removeChannel(activeChannel)
      }
    }
  }, [])

  const subscribeToGroup = (groupId: string) => {
    if (activeChannel) {
      supabase.removeChannel(activeChannel)
    }

    const channel = supabase
      .channel(`group_${groupId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "location_updates",
          filter: `group_id=eq.${groupId}`,
        },
        (payload) => {
          // Handle location updates
          console.log("New location update:", payload.new)
        },
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `group_id=eq.${groupId}`,
        },
        (payload) => {
          // Handle chat messages
          console.log("New chat message:", payload.new)
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "group_members",
          filter: `group_id=eq.${groupId}`,
        },
        (payload) => {
          // Handle group member changes
          console.log("Group member change:", payload)
        },
      )
      .subscribe()

    setActiveChannel(channel)
  }

  const unsubscribeFromGroup = () => {
    if (activeChannel) {
      supabase.removeChannel(activeChannel)
      setActiveChannel(null)
    }
  }

  const sendLocationUpdate = async (location: LocationUpdate) => {
    if (!user) return

    try {
      const { error } = await supabase.from("location_updates").insert({
        ...location,
        user_id: user.id,
      })

      if (error) throw error
    } catch (error) {
      console.error("Error sending location update:", error)
    }
  }

  const sendChatMessage = async (groupId: string, message: string) => {
    if (!user) return

    try {
      const { error } = await supabase.from("chat_messages").insert({
        group_id: groupId,
        user_id: user.id,
        message,
      })

      if (error) throw error
    } catch (error) {
      console.error("Error sending chat message:", error)
    }
  }

  return (
    <RealtimeContext.Provider
      value={{
        isConnected,
        subscribeToGroup,
        unsubscribeFromGroup,
        sendLocationUpdate,
        sendChatMessage,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  )
}

export const useRealtime = () => {
  const context = useContext(RealtimeContext)
  if (!context) {
    throw new Error("useRealtime must be used within a RealtimeProvider")
  }
  return context
}
