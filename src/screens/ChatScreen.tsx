"use client"

import { useState, useEffect, useRef } from "react"
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native"
import { Ionicons } from "@expo/vector-icons"
import { useChat } from "@/services/chat"
import { useAuth } from "@/hooks/useAuth"
import type { ChatMessage, Group } from "@/types"

interface ChatScreenProps {
  group: Group
  onBack: () => void
}

export default function ChatScreen({ group, onBack }: ChatScreenProps) {
  const [messageText, setMessageText] = useState("")
  const [sending, setSending] = useState(false)

  const { user } = useAuth()
  const { messages, loading, sendMessage, loadMessages, subscribeToMessages, unsubscribeFromMessages, deleteMessage } =
    useChat()

  const flatListRef = useRef<FlatList>(null)

  useEffect(() => {
    loadMessages(group.id)
    subscribeToMessages(group.id)

    return () => {
      unsubscribeFromMessages()
    }
  }, [group.id])

  useEffect(() => {
    // Scroll to bottom when new messages arrive
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true })
      }, 100)
    }
  }, [messages])

  const handleSendMessage = async () => {
    if (!messageText.trim() || sending) return

    setSending(true)
    const result = await sendMessage(group.id, messageText)

    if (result.error) {
      Alert.alert("Error", result.error)
    } else {
      setMessageText("")
    }
    setSending(false)
  }

  const handleDeleteMessage = (message: ChatMessage) => {
    if (message.user_id !== user?.id) return

    Alert.alert("Delete Message", "Are you sure you want to delete this message?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const result = await deleteMessage(message.id)
          if (result.error) {
            Alert.alert("Error", result.error)
          }
        },
      },
    ])
  }

  const renderMessage = ({ item: message }: { item: ChatMessage }) => {
    const isOwnMessage = message.user_id === user?.id
    const messageTime = new Date(message.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })

    return (
      <TouchableOpacity
        style={[styles.messageContainer, isOwnMessage ? styles.ownMessage : styles.otherMessage]}
        onLongPress={() => handleDeleteMessage(message)}
        delayLongPress={500}
      >
        {!isOwnMessage && <Text style={styles.senderName}>{message.user.name}</Text>}
        <Text style={[styles.messageText, isOwnMessage ? styles.ownMessageText : styles.otherMessageText]}>
          {message.message}
        </Text>
        <Text style={[styles.messageTime, isOwnMessage ? styles.ownMessageTime : styles.otherMessageTime]}>
          {messageTime}
        </Text>
      </TouchableOpacity>
    )
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.groupName}>{group.name}</Text>
          <Text style={styles.groupSubtitle}>Group Chat</Text>
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id}
        style={styles.messagesList}
        contentContainerStyle={styles.messagesContent}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
      />

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.textInput}
          placeholder="Type a message..."
          placeholderTextColor="#6b7280"
          value={messageText}
          onChangeText={setMessageText}
          multiline
          maxLength={500}
          onSubmitEditing={handleSendMessage}
          blurOnSubmit={false}
        />
        <TouchableOpacity
          style={[styles.sendButton, (!messageText.trim() || sending) && styles.sendButtonDisabled]}
          onPress={handleSendMessage}
          disabled={!messageText.trim() || sending}
        >
          <Ionicons name="send" size={20} color={messageText.trim() && !sending ? "#ffffff" : "#6b7280"} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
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
    paddingHorizontal: 16,
    paddingTop: 60,
    paddingBottom: 16,
    backgroundColor: "#2d2d2d",
    borderBottomWidth: 1,
    borderBottomColor: "#404040",
  },
  backButton: {
    padding: 8,
    marginRight: 8,
  },
  headerInfo: {
    flex: 1,
  },
  groupName: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 2,
  },
  groupSubtitle: {
    color: "#6b7280",
    fontSize: 14,
  },
  messagesList: {
    flex: 1,
  },
  messagesContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  messageContainer: {
    maxWidth: "80%",
    marginBottom: 12,
    padding: 12,
    borderRadius: 16,
  },
  ownMessage: {
    alignSelf: "flex-end",
    backgroundColor: "#3b82f6",
    borderBottomRightRadius: 4,
  },
  otherMessage: {
    alignSelf: "flex-start",
    backgroundColor: "#2d2d2d",
    borderBottomLeftRadius: 4,
  },
  senderName: {
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "500",
    marginBottom: 4,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 20,
    marginBottom: 4,
  },
  ownMessageText: {
    color: "#ffffff",
  },
  otherMessageText: {
    color: "#ffffff",
  },
  messageTime: {
    fontSize: 11,
    alignSelf: "flex-end",
  },
  ownMessageTime: {
    color: "rgba(255, 255, 255, 0.7)",
  },
  otherMessageTime: {
    color: "#6b7280",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#2d2d2d",
    borderTopWidth: 1,
    borderTopColor: "#404040",
  },
  textInput: {
    flex: 1,
    backgroundColor: "#404040",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 12,
    color: "#ffffff",
    fontSize: 16,
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: "#3b82f6",
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "#404040",
  },
})
