import React from "react"
import { View, Text, TouchableOpacity, StyleSheet, Alert, ScrollView } from "react-native"
import { Ionicons } from "@expo/vector-icons"

interface Props {
  children: React.ReactNode
}

interface State {
  hasError: boolean
  error?: Error
  errorInfo?: React.ErrorInfo
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("🚨 ErrorBoundary caught an error:", error)
    console.error("🚨 Error Info:", errorInfo)
    
    this.setState({
      error,
      errorInfo,
    })

    // Show detailed alert for debugging in development
    if (__DEV__) {
      Alert.alert(
        '🚨 Development Error',
        `Error: ${error.message}\n\nComponent: ${errorInfo?.componentStack?.split('\n')[1] || 'Unknown'}\n\nStack: ${error.stack?.substring(0, 100)}...`,
        [
          { 
            text: 'Copy Details', 
            onPress: () => {
              console.log('📋 Full Error Details:')
              console.log('Error:', error)
              console.log('Component Stack:', errorInfo.componentStack)
              console.log('Error Stack:', error.stack)
            }
          },
          { text: 'Dismiss' }
        ]
      )
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: undefined, errorInfo: undefined })
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Ionicons name="warning-outline" size={64} color="#ef4444" />
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.message}>
            {this.state.error?.message || "An unexpected error occurred"}
          </Text>
          
          {__DEV__ && this.state.error && (
            <ScrollView style={styles.debugContainer} showsVerticalScrollIndicator={false}>
              <Text style={styles.debugTitle}>🐛 Debug Information:</Text>
              <Text style={styles.debugLabel}>Error Name:</Text>
              <Text style={styles.debugText}>{this.state.error.name}</Text>
              
              <Text style={styles.debugLabel}>Error Message:</Text>
              <Text style={styles.debugText}>{this.state.error.message}</Text>
              
              {this.state.errorInfo && (
                <>
                  <Text style={styles.debugLabel}>Component Stack:</Text>
                  <Text style={styles.debugText}>
                    {this.state.errorInfo.componentStack}
                  </Text>
                </>
              )}
              
              {this.state.error.stack && (
                <>
                  <Text style={styles.debugLabel}>Error Stack:</Text>
                  <Text style={styles.debugText}>
                    {this.state.error.stack}
                  </Text>
                </>
              )}
            </ScrollView>
          )}

          <TouchableOpacity style={styles.button} onPress={this.handleRetry}>
            <Ionicons name="refresh" size={20} color="#ffffff" />
            <Text style={styles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )
    }

    return this.props.children
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#1a1a1a",
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#ffffff",
    marginBottom: 16,
  },
  message: {
    fontSize: 16,
    color: "#9ca3af",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 24,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#3b82f6",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "600",
  },
  debugContainer: {
    backgroundColor: "#2d2d2d",
    borderRadius: 8,
    padding: 16,
    marginVertical: 16,
    maxHeight: 300,
    width: "100%",
  },
  debugTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#ef4444",
    marginBottom: 12,
  },
  debugLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#3b82f6",
    marginTop: 8,
    marginBottom: 4,
  },
  debugText: {
    fontSize: 12,
    color: "#9ca3af",
    fontFamily: "monospace",
    lineHeight: 16,
    marginBottom: 8,
  },
})
