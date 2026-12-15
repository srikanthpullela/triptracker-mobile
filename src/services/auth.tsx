"use client"

import type React from "react"
import { createContext, useContext, useEffect, useState } from "react"
import { supabase, handleSupabaseError, testSupabaseConnection } from "./supabase"
import type { User } from "@/types"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { DevAlert } from "@/utils/devAlert"

interface AuthContextType {
  user: User | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error?: string }>
  signUp: (email: string, password: string, name: string, phone?: string) => Promise<{ error?: string }>
  signOut: () => Promise<void>
  updateProfile: (updates: Partial<User>) => Promise<{ error?: string }>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const initializeAuth = async () => {
      try {
        console.log("🔄 Initializing authentication...")
        setLoading(true)
        
        // Set a timeout for the entire initialization process
        const initTimeout = setTimeout(() => {
          console.warn("⏰ Auth initialization timeout - forcing completion")
          setLoading(false)
        }, 10000) // 10 second timeout

        try {
          // Test Supabase connection first with shorter timeout
          console.log("🔍 Testing Supabase connection...")
          const connectionTest = await Promise.race([
            testSupabaseConnection(),
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Connection test timeout')), 5000)
            )
          ]) as any

          if (!connectionTest.success) {
            console.error("🚨 Connection test failed:", connectionTest.error)
            clearTimeout(initTimeout)
            setLoading(false)
            return
          }

          console.log("✅ Supabase connection verified")

          // Get initial session with timeout
          console.log("🔍 Getting initial session...")
          const sessionResult = await Promise.race([
            supabase.auth.getSession(),
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Session fetch timeout')), 5000)
            )
          ]) as any

          const { data: { session }, error } = sessionResult
          
          if (error) {
            console.error("🚨 Session error:", error)
            clearTimeout(initTimeout)
            setLoading(false)
            return
          }

          if (session?.user) {
            console.log("👤 Existing session found, checking validity...")
            
            // Check if token is expired or close to expiring
            const now = Date.now() / 1000
            const expiresAt = session.expires_at || 0
            const timeUntilExpiry = expiresAt - now
            
            if (timeUntilExpiry < 300) { // Less than 5 minutes left
              console.warn("⏰ Token expiring soon, attempting refresh...")
              try {
                const refreshPromise = supabase.auth.refreshSession()
                const refreshTimeout = new Promise((_, reject) => 
                  setTimeout(() => reject(new Error('Refresh timeout')), 8000)
                )
                
                const { data: refreshData, error: refreshError } = await Promise.race([
                  refreshPromise, 
                  refreshTimeout
                ]) as any
                
                if (refreshError || !refreshData.session) {
                  console.warn("🔄 Token refresh failed, clearing session:", refreshError)
                  await supabase.auth.signOut()
                  clearTimeout(initTimeout)
                  setLoading(false)
                  return
                }
                console.log("✅ Token refreshed successfully")
                await fetchUserProfile(refreshData.session.user.id)
              } catch (refreshError) {
                console.warn("🚨 Token refresh error, signing out:", refreshError)
                await supabase.auth.signOut()
                clearTimeout(initTimeout)
                setLoading(false)
                return
              }
            } else if (timeUntilExpiry > 0) {
              console.log("✅ Valid session found, fetching user profile...")
              await fetchUserProfile(session.user.id)
            } else {
              console.warn("🚨 Token already expired, signing out...")
              await supabase.auth.signOut()
              clearTimeout(initTimeout)
              setLoading(false)
              return
            }
          } else {
            console.log("👤 No existing session found")
          }
        } catch (timeoutError) {
          console.warn("⏰ Auth initialization step timed out:", timeoutError)
        }
        
        clearTimeout(initTimeout)
        setLoading(false)
      } catch (error) {
        console.error("🚨 Error initializing authentication:", error)
        setLoading(false)
      }
    }

    initializeAuth()

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      try {
        console.log(`📱 Auth state changed: ${event}`)
        
        if (session?.user) {
          await fetchUserProfile(session.user.id)
        } else {
          setUser(null)
          setLoading(false)
        }
      } catch (error) {
        console.error("🚨 Error handling auth state change:", error)
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const fetchUserProfile = async (userId: string) => {
    try {
      console.log(`🔍 Fetching user profile for ID: ${userId.substring(0, 8)}...`)
      
      // Add timeout to profile fetch
      const profileResult = await Promise.race([
        supabase.from("users").select("*").eq("id", userId).single(),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Profile fetch timeout')), 5000)
        )
      ]) as any

      const { data, error } = profileResult

      if (error) {
        console.error("🚨 Failed to fetch user profile:", error)
        throw error
      }
      
      if (!data) {
        console.warn("⚠️ No user data returned from profile fetch")
        return
      }

      setUser(data)
      console.log("✅ User profile fetched successfully")
    } catch (error) {
      console.error("🚨 Error fetching user profile:", error)
      // Don't throw error here - allow app to continue
    } finally {
      setLoading(false)
    }
  }

  const signIn = async (email: string, password: string) => {
    try {
      DevAlert.info(`Attempting sign in for: ${email}`)
      
      // Test connection before attempting sign in
      console.log("🔍 Testing connection before sign in...")
      const connectionTest = await testSupabaseConnection()
      if (!connectionTest.success) {
        const errorMessage = connectionTest.error || "Failed to connect to authentication service"
        DevAlert.error("Connection test failed before sign in", errorMessage)
        return { error: errorMessage }
      }
      
      console.log("✅ Connection verified, proceeding with sign in...")
      
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        const errorMessage = handleSupabaseError(error, "signIn")
        DevAlert.error(`Sign in failed: ${errorMessage}`)
        return { error: errorMessage }
      }
      
      DevAlert.success("Sign in successful")
      return {}
    } catch (error: any) {
      let errorMessage = "Network connection failed. Please check your internet connection."
      
      if (error?.message?.includes('fetch')) {
        errorMessage = "Unable to reach authentication servers. Please check your internet connection."
      } else if (error?.message?.includes('timeout')) {
        errorMessage = "Request timed out. Please check your internet connection and try again."
      } else if (error?.message) {
        errorMessage = error.message
      }
      
      DevAlert.error("Sign in exception", error)
      return { error: errorMessage }
    }
  }

  const signUp = async (email: string, password: string, name: string, phone?: string) => {
    try {
      DevAlert.info(`Attempting sign up for: ${email}`)
      
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
      })

      if (error) {
        const errorMessage = handleSupabaseError(error, "signUp")
        DevAlert.error(`Sign up failed: ${errorMessage}`)
        return { error: errorMessage }
      }

      if (!data.user) {
        const errorMessage = "Sign up failed - no user data returned"
        DevAlert.error(errorMessage)
        return { error: errorMessage }
      }

      // Create user profile
      DevAlert.info("Creating user profile")
      const { error: profileError } = await supabase.from("users").insert({
        id: data.user.id,
        email,
        name,
        phone,
      })

      if (profileError) {
        const errorMessage = handleSupabaseError(profileError, "createUserProfile")
        DevAlert.error(`Profile creation failed: ${errorMessage}`)
        return { error: errorMessage }
      }

      DevAlert.success("Sign up and profile creation successful")
      return {}
    } catch (error) {
      const errorMessage = "Network connection failed. Please check your internet connection."
      DevAlert.error("Sign up exception", error)
      return { error: errorMessage }
    }
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    await AsyncStorage.clear()
  }

  const updateProfile = async (updates: Partial<User>) => {
    if (!user) return { error: "No user logged in" }

    try {
      const { error } = await supabase.from("users").update(updates).eq("id", user.id)

      if (error) return { error: error.message }

      setUser({ ...user, ...updates })
      return {}
    } catch (error) {
      return { error: "An unexpected error occurred" }
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        signUp,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
