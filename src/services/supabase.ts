import { createClient } from "@supabase/supabase-js"
import AsyncStorage from "@react-native-async-storage/async-storage"

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!

// Log configuration for debugging
if (__DEV__) {
  console.log("🔧 Supabase Configuration:")
  console.log("URL:", supabaseUrl ? "✅ Set" : "❌ Missing")
  console.log("Anon Key:", supabaseAnonKey ? "✅ Set" : "❌ Missing")
  
  if (!supabaseUrl) {
    console.error("❌ EXPO_PUBLIC_SUPABASE_URL is not set!")
  }
  if (!supabaseAnonKey) {
    console.error("❌ EXPO_PUBLIC_SUPABASE_ANON_KEY is not set!")
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    debug: __DEV__, // Enable debug logging in development
  },
  global: {
    headers: {
      'x-client-info': 'triptracker-mobile',
    },
  },
})

// Test connection function with detailed diagnostics
export async function testSupabaseConnection(): Promise<{
  success: boolean
  error?: string
  details?: any
}> {
  try {
    console.log("🔍 Starting Supabase connection test...")
    
    // Test 1: Basic connectivity
    console.log("🔍 Test 1: Basic connectivity to Supabase URL")
    const response = await fetch(`${supabaseUrl}/rest/v1/`, {
      method: 'HEAD',
      headers: {
        'apikey': supabaseAnonKey,
        'Authorization': `Bearer ${supabaseAnonKey}`,
      },
    })
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }
    console.log("✅ Basic connectivity test passed")
    
    // Test 2: Database query
    console.log("🔍 Test 2: Database query test")
    const { data, error } = await supabase.from('users').select('count').limit(1)
    
    if (error) {
      console.error("❌ Database query failed:", error)
      return {
        success: false,
        error: handleSupabaseError(error, "Connection Test"),
        details: error
      }
    }
    
    console.log("✅ Database query test passed")
    
    // Test 3: Auth service
    console.log("🔍 Test 3: Auth service test")
    const { data: authData, error: authError } = await supabase.auth.getSession()
    
    if (authError) {
      console.error("❌ Auth service test failed:", authError)
      return {
        success: false,
        error: handleSupabaseError(authError, "Auth Service Test"),
        details: authError
      }
    }
    
    console.log("✅ Auth service test passed")
    console.log("🎉 All Supabase connection tests passed!")
    
    return { success: true }
    
  } catch (error: any) {
    console.error("❌ Supabase connection test exception:", error)
    
    let errorMessage = "Connection test failed"
    if (error?.message?.includes('Network request failed')) {
      errorMessage = "Network connection failed. Please check your internet connection and try again."
    } else if (error?.message?.includes('fetch')) {
      errorMessage = "Unable to reach Supabase servers. Please check your internet connection."
    } else {
      errorMessage = error?.message || "Unknown connection error"
    }
    
    return {
      success: false,
      error: errorMessage,
      details: error
    }
  }
}

// Enhanced error handler for Supabase operations
export function handleSupabaseError(error: any, context: string) {
  console.error(`🚨 Supabase Error in ${context}:`, error)
  
  if (__DEV__) {
    // Provide detailed error information in development
    console.error("Error details:", {
      message: error?.message,
      details: error?.details,
      hint: error?.hint,
      code: error?.code,
    })
  }
  
  // Return user-friendly error message
  if (error?.message?.includes('Network request failed')) {
    return "Network connection failed. Please check your internet connection."
  } else if (error?.message?.includes('Invalid login credentials')) {
    return "Invalid email or password."
  } else if (error?.code === 'PGRST116') {
    return "Database connection issue. Please try again."
  } else {
    return error?.message || "An unexpected error occurred."
  }
}
