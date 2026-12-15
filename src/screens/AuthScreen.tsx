"use client"

import { useState } from "react"
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
  Keyboard,
} from "react-native"
import { useAuth } from "@/hooks/useAuth"
import { Ionicons } from "@expo/vector-icons"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Toast } from "@/components/Toast"
import { ErrorBoundary } from "@/components/ErrorBoundary"
import { DevAlert, safeAsync } from "@/utils/devAlert"

export default function AuthScreen() {
  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const fadeAnim = useState(new Animated.Value(0))[0]
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info"; visible: boolean }>({
    message: "",
    type: "info",
    visible: false,
  })

  const { signIn, signUp } = useAuth()

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type, visible: true })
  }

  useState(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start()
  })

  const handleAuth = async () => {
    if (!email || !password || (isSignUp && !name)) {
      DevAlert.warning("Missing required fields")
      showToast("Please fill in all required fields", "error")
      return
    }

    DevAlert.info(`Starting ${isSignUp ? 'sign up' : 'sign in'} process`)
    setLoading(true)

    const result = await safeAsync(async () => {
      // Check network connectivity first
      try {
        console.log("🔍 Testing network connectivity...")
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000)
        
        // Test with multiple endpoints for better reliability
        const connectivityTests = [
          fetch('https://www.google.com', { 
            method: 'HEAD',
            signal: controller.signal
          }),
          fetch('https://httpbin.org/status/200', { 
            method: 'HEAD',
            signal: controller.signal
          })
        ]
        
        try {
          await Promise.any(connectivityTests)
          console.log("✅ Network connectivity verified")
        } catch (networkError) {
          throw new Error('No internet connection available')
        }
        
        clearTimeout(timeoutId)
        
      } catch (networkError: any) {
        console.error("🚨 Network connectivity failed:", networkError)
        let errorMessage = 'Please check your internet connection and try again.'
        
        if (networkError?.name === 'AbortError') {
          errorMessage = 'Connection timeout. Please check your internet and try again.'
        } else if (networkError?.message?.includes('No internet')) {
          errorMessage = 'No internet connection. Please connect to WiFi or cellular data.'
        }
        
        throw new Error(errorMessage)
      }

      const authResult = isSignUp 
        ? await signUp(email, password, name, phone) 
        : await signIn(email, password)

      if (authResult.error) {
        // Provide more specific error messages
        let errorMessage = authResult.error
        
        if (authResult.error.includes('Network request failed')) {
          errorMessage = "Network connection failed. Please check your internet connection and try again."
        } else if (authResult.error.includes('Invalid login credentials')) {
          errorMessage = "Invalid email or password. Please check your credentials."
        } else if (authResult.error.includes('User already registered')) {
          errorMessage = "This email is already registered. Try signing in instead."
        } else if (authResult.error.includes('Password should be at least 6 characters')) {
          errorMessage = "Password must be at least 6 characters long."
        } else if (authResult.error.includes('AuthRetryableFetchError')) {
          errorMessage = "Connection timeout. Please check your internet and try again."
        } else if (authResult.error.includes('session has expired')) {
          errorMessage = "Your session has expired. Please sign in again."
        } else if (authResult.error.includes('refresh_token')) {
          errorMessage = "Authentication expired. Please sign in again."
        }
        
        throw new Error(errorMessage)
      }

      DevAlert.success(`${isSignUp ? 'Sign up' : 'Sign in'} successful`)
      return authResult
    }, `${isSignUp ? 'Sign Up' : 'Sign In'} Authentication`)

    if (!result) {
      // Error was already handled by safeAsync, show user-friendly message with retry option
      showToast("Authentication failed. Tap to retry.", "error")
    }

    setLoading(false)
  }

  if (loading) {
    return <LoadingSpinner message={isSignUp ? "Creating your account..." : "Signing you in..."} />
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Animated.View style={{ opacity: fadeAnim }}>
          <View style={styles.header}>
            <Ionicons name="location" size={60} color="#3b82f6" />
            <Text style={styles.title}>TripTracker</Text>
            <Text style={styles.subtitle}>Share your journey with friends and family</Text>
          </View>

          <View style={styles.form}>
            {isSignUp && (
              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color="#6b7280" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Full Name"
                  placeholderTextColor="#6b7280"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                />
              </View>
            )}

            <View style={styles.inputContainer}>
              <Ionicons name="mail-outline" size={20} color="#6b7280" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Email"
                placeholderTextColor="#6b7280"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            {isSignUp && (
              <View style={styles.inputContainer}>
                <Ionicons name="call-outline" size={20} color="#6b7280" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Phone (Optional)"
                  placeholderTextColor="#6b7280"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                />
              </View>
            )}

            <View style={styles.inputContainer}>
              <Ionicons name="lock-closed-outline" size={20} color="#6b7280" style={styles.inputIcon} />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Password"
                placeholderTextColor="#6b7280"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
              />
              <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeIcon}>
                <Ionicons name={showPassword ? "eye-outline" : "eye-off-outline"} size={20} color="#6b7280" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.button, loading && styles.buttonDisabled]}
              onPress={handleAuth}
              disabled={loading}
            >
              <Text style={styles.buttonText}>{isSignUp ? "Create Account" : "Sign In"}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.switchButton} onPress={() => setIsSignUp(!isSignUp)}>
              <Text style={styles.switchText}>
                {isSignUp ? "Already have an account? Sign In" : "Don't have an account? Sign Up"}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>By continuing, you agree to our Terms of Service and Privacy Policy</Text>
          </View>
        </Animated.View>
        </ScrollView>
      </TouchableWithoutFeedback>
      
      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.visible}
        onHide={() => setToast({ ...toast, visible: false })}
      />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1a1a1a",
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  header: {
    alignItems: "center",
    marginBottom: 48,
  },
  title: {
    fontSize: 36,
    fontWeight: "800",
    color: "#ffffff",
    marginTop: 16,
    marginBottom: 8,
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 16,
    color: "#9ca3af",
    textAlign: "center",
    lineHeight: 24,
    marginHorizontal: 20,
    fontWeight: "400",
  },
  form: {
    marginBottom: 32,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2a2a2a",
    borderRadius: 16,
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#374151",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  inputIcon: {
    marginRight: 12,
    opacity: 0.7,
  },
  input: {
    flex: 1,
    color: "#ffffff",
    fontSize: 16,
    paddingVertical: 16,
    fontWeight: "500",
  },
  eyeIcon: {
    padding: 4,
    opacity: 0.7,
  },
  button: {
    backgroundColor: "#3b82f6",
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: "center",
    marginTop: 8,
    shadowColor: "#3b82f6",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    opacity: 0.6,
    shadowOpacity: 0.1,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  switchButton: {
    alignItems: "center",
    marginTop: 24,
  },
  switchText: {
    color: "#3b82f6",
    fontSize: 14,
  },
  footer: {
    alignItems: "center",
  },
  footerText: {
    color: "#6b7280",
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
})
