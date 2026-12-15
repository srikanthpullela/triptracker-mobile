"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import { supabase } from "./supabase"
import { useAuth } from "./auth"
import type { ChatMessage } from "@/types"

interface ChatContextType {
  messages: ChatMessage[]
  loading: boolean
  sendMessage: (groupId: string, message: string) => Promise<{ error?: string }>
  loadMessages: (groupId: string) => Promise<void>
  subscribeToMessages: (groupId: string) => void
  unsubscribeFromMessages: () => void
  markMessagesAsRead: (groupId: string) => Promise<void>
  deleteMessage: (messageId: string) => Promise<{ error?: string }>
}

const ChatContext = createContext<ChatContextType | undefined>(undefined)

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [activeChannel, setActiveChannel] = useState<any>(null)

  const { user } = useAuth()

  useEffect(() => {
    return () => {
      if (activeChannel) {
        supabase.removeChannel(activeChannel)
      }
    }
  }, [])

  const sendMessage = async (groupId: string, message: string): Promise<{ error?: string }> => {
    if (!user || !message.trim()) return { error: "Invalid message or user" }

    try {
      console.log(`💬 Sending message to group ${groupId}: ${message.startsWith('[SOS]') ? 'SOS ALERT' : 'Regular message'}`)
      
      // Use timeout protection for message sending
      const sendPromise = supabase.from("chat_messages").insert({
        group_id: groupId,
        user_id: user.id,
        message: message.trim(),
      })

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Message send timeout')), 8000)
      })

      const { error } = await Promise.race([sendPromise, timeoutPromise]) as any

      if (error) throw error
      
      console.log(`✅ Message sent successfully`)
      return {}
    } catch (error: any) {
      console.error("🚨 Error sending message:", error)
      return { error: error.message || "Failed to send message" }
    }
  }

  const loadMessages = async (groupId: string) => {
    if (!groupId) return

    setLoading(true)
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select(`
          *,
          user:users(*)
        `)
        .eq("group_id", groupId)
        .order("timestamp", { ascending: true })
        .limit(100)

      if (error) throw error
      setMessages(data || [])
    } catch (error) {
      console.error("Error loading messages:", error)
    } finally {
      setLoading(false)
    }
  }

  const subscribeToMessages = (groupId: string) => {
    if (activeChannel) {
      supabase.removeChannel(activeChannel)
    }

    const channel = supabase
      .channel(`chat_${groupId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `group_id=eq.${groupId}`,
        },
        async (payload) => {
          // Fetch user data for the new message
          const { data: userData } = await supabase.from("users").select("*").eq("id", payload.new.user_id).single()

          if (userData) {
            const newMessage: ChatMessage = {
              ...payload.new,
              user: userData,
            } as ChatMessage

            setMessages((prev) => [...prev, newMessage])
          }
        },
      )
      .subscribe()

    setActiveChannel(channel)
  }

  const unsubscribeFromMessages = () => {
    if (activeChannel) {
      supabase.removeChannel(activeChannel)
      setActiveChannel(null)
    }
  }

  const markMessagesAsRead = async (groupId: string) => {
    // This could be implemented to track read status
    // For now, we'll just clear any unread indicators
  }

  const deleteMessage = async (messageId: string): Promise<{ error?: string }> => {
    if (!user) return { error: "User not authenticated" }

    try {
      const { error } = await supabase.from("chat_messages").delete().eq("id", messageId).eq("user_id", user.id) // Only allow users to delete their own messages

      if (error) throw error

      // Remove from local state
      setMessages((prev) => prev.filter((msg) => msg.id !== messageId))
      return {}
    } catch (error: any) {
      console.error("Error deleting message:", error)
      return { error: error.message || "Failed to delete message" }
    }
  }

  return (
    <ChatContext.Provider
      value={{
        messages,
        loading,
        sendMessage,
        loadMessages,
        subscribeToMessages,
        unsubscribeFromMessages,
        markMessagesAsRead,
        deleteMessage,
      }}
    >
      {children}
    </ChatContext.Provider>
  )
}

export const useChat = () => {
  const context = useContext(ChatContext)
  if (!context) {
    throw new Error("useChat must be used within a ChatProvider")
  }
  return context
}
