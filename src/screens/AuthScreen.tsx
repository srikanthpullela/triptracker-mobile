"use client"

import { useState } from "react"
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
} from "react-native"
import { useAuth } from "@/hooks/useAuth"
import { Ionicons } from "@expo/vector-icons"
import { LoadingSpinner } from "@/components/LoadingSpinner"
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

  const { signIn, signUp } = useAuth()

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
      Alert.alert("Error", "Please fill in all required fields")
      return
    }

    DevAlert.info(`Starting ${isSignUp ? 'sign up' : 'sign in'} process`)
    setLoading(true)

    const result = await safeAsync(async () => {
      // Check network connectivity first
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000)
        
        const response = await fetch('https://www.google.com', { 
          method: 'HEAD',
          signal: controller.signal
        })
        
        clearTimeout(timeoutId)
        
        if (!response.ok) {
          throw new Error('Network connectivity test failed')
        }
      } catch (networkError: any) {
        const errorMessage = networkError?.message || 'Unknown network error'
        throw new Error(`Network connectivity issue: ${errorMessage}. Please check your internet connection.`)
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
        }
        
        throw new Error(errorMessage)
      }

      DevAlert.success(`${isSignUp ? 'Sign up' : 'Sign in'} successful`)
      return authResult
    }, `${isSignUp ? 'Sign Up' : 'Sign In'} Authentication`)

    if (!result) {
      // Error was already handled by safeAsync
      Alert.alert(
        "Authentication Failed", 
        "Please check your internet connection and try again. If the problem persists, contact support.",
        [
          { text: "Retry", onPress: () => handleAuth() },
          { text: "Cancel" }
        ]
      )
    }

    setLoading(false)
  }

  if (loading) {
    return <LoadingSpinner message={isSignUp ? "Creating your account..." : "Signing you in..."} />
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentContainerStyle={styles.scrollContainer}>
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
    fontSize: 32,
    fontWeight: "bold",
    color: "#ffffff",
    marginTop: 16,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 24,
  },
  form: {
    marginBottom: 32,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#2d2d2d",
    borderRadius: 12,
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    color: "#ffffff",
    fontSize: 16,
    paddingVertical: 16,
  },
  eyeIcon: {
    padding: 4,
  },
  button: {
    backgroundColor: "#3b82f6",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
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
