import { Alert } from 'react-native'

export class DevAlert {
  static show(title: string, message: string, error?: any) {
    if (__DEV__) {
      console.error(`🚨 ${title}:`, message)
      if (error) {
        console.error('Error details:', error)
      }

      Alert.alert(
        `🚨 DEV: ${title}`,
        message,
        [
          { 
            text: 'Copy to Console', 
            onPress: () => {
              console.log('📋 Copied to console:')
              console.log('Title:', title)
              console.log('Message:', message)
              if (error) console.log('Error:', error)
            }
          },
          { text: 'Dismiss' }
        ]
      )
    } else {
      // In production, just log the error
      console.error(`${title}: ${message}`, error)
    }
  }

  static error(message: string, error?: any) {
    this.show('Error', message, error)
  }

  static warning(message: string, details?: any) {
    if (__DEV__) {
      console.warn(`⚠️ Warning: ${message}`, details)
      Alert.alert(
        '⚠️ DEV Warning',
        message,
        [{ text: 'OK' }]
      )
    }
  }

  static info(message: string, details?: any) {
    if (__DEV__) {
      console.info(`ℹ️ Info: ${message}`, details)
    }
  }

  static success(message: string) {
    if (__DEV__) {
      console.log(`✅ Success: ${message}`)
    }
  }
}

// Helper function to safely execute async functions with error handling
export async function safeAsync<T>(
  fn: () => Promise<T>,
  context: string
): Promise<T | null> {
  try {
    const result = await fn()
    DevAlert.success(`${context} completed successfully`)
    return result
  } catch (error) {
    DevAlert.error(`${context} failed`, error)
    return null
  }
}

// Helper function to safely execute sync functions with error handling
export function safeSync<T>(
  fn: () => T,
  context: string,
  fallback?: T
): T | null {
  try {
    const result = fn()
    DevAlert.info(`${context} completed`)
    return result
  } catch (error) {
    DevAlert.error(`${context} failed`, error)
    return fallback || null
  }
}
