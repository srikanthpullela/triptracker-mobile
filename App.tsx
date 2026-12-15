import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Notifications from 'expo-notifications';

// Import providers
import { AuthProvider, useAuth } from './src/services/auth';
import { LocationProvider } from './src/services/location';
import { RealtimeLocationProvider } from './src/services/realtimeLocation';
import { NotificationProvider } from './src/services/enhancedNotifications';
import { GroupProvider, useGroups } from './src/services/groups';
// Import background tasks to ensure they are registered
import './src/services/backgroundTasks';

// Import screens
import AuthScreen from './src/screens/AuthScreen';
import GroupSelectionScreen from './src/screens/GroupSelectionScreen';
import MainScreen from './src/screens/MainScreen';
import MainScreenTest from './src/screens/MainScreenTest';
import MainScreenHereTest from './src/screens/MainScreenHereTest';
import MainScreenOSMTest from './src/screens/MainScreenOSMTest';
import ChatScreen from './src/screens/ChatScreen';
import NotificationSettingsScreen from './src/screens/NotificationSettingsScreen';

// Import components
import { LoadingSpinner } from './src/components/LoadingSpinner';
import { ErrorBoundary } from './src/components/ErrorBoundary';

import { StyleSheet } from 'react-native';
import type { Group } from './src/types';

// Configure notifications for foreground services
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false, // Don't show alert for foreground service notifications
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: false,
    shouldShowList: false,
  }),
});

// Configure notification categories for location sharing
const configureNotifications = async () => {
  try {
    await Notifications.setNotificationCategoryAsync('location-sharing', [
      {
        identifier: 'open-app',
        buttonTitle: 'Open App',
        options: {
          opensAppToForeground: true,
        },
      },
      {
        identifier: 'stop-sharing',
        buttonTitle: 'Stop Sharing',
        options: {
          opensAppToForeground: false,
        },
      },
    ]);
  } catch (error) {
    console.warn('Failed to configure notification categories:', error);
  }
};

function AppContent() {
  const { user, loading } = useAuth();
  const { activeGroup, setActiveGroup } = useGroups();
  // Always start on group selection screen after login
  const [currentScreen, setCurrentScreen] = useState<'groupSelection' | 'main' | 'chat' | 'notifications'>('groupSelection');
  const [isAppReady, setIsAppReady] = useState(false);

  // Configure notifications on app start
  useEffect(() => {
    configureNotifications();
  }, []);

  // Handle app ready state to prevent flash
  useEffect(() => {
    if (!loading) {
      // Add small delay to ensure smooth transition
      const timer = setTimeout(() => {
        setIsAppReady(true);
      }, 100);
      
      return () => clearTimeout(timer);
    }
  }, [loading]);

  // Ensure we always start on group selection after login
  useEffect(() => {
    if (user && isAppReady && currentScreen !== 'groupSelection') {
      console.log("🏠 User logged in - ensuring we're on group selection screen");
      setCurrentScreen('groupSelection');
    }
  }, [user, isAppReady]);

  // Sync currentScreen with activeGroup state (but don't auto-navigate)
  React.useEffect(() => {
    console.log("🔄 App navigation: activeGroup changed:", activeGroup ? `"${activeGroup.name}"` : "null");
    console.log("📱 Current screen:", currentScreen);
    
    // Don't auto-navigate - let user manually choose to track
    // Users should stay on group selection screen and manually start tracking
  }, [activeGroup]);

  // Show loading spinner while auth is loading or app isn't ready
  if (loading || !isAppReady) {
    return <LoadingSpinner />;
  }

  // Only show auth screen after loading is complete and user is not authenticated
  if (!user) {
    return <AuthScreen />;
  }

  const handleGroupSelected = async (group: Group) => {
    console.log("🎯 App.handleGroupSelected called with group:", group);
    console.log("📋 Group details:", {
      id: group?.id,
      name: group?.name,
      code: group?.code,
      created_at: group?.created_at
    });
    
    try {
      console.log("🔄 Setting active group...");
      await setActiveGroup(group);
      console.log("✅ Active group set successfully");
      
      // Now navigate to tracking screen when user explicitly selects a group
      console.log("🔄 Setting current screen to main...");
      setCurrentScreen('main');
      console.log("✅ Screen set to main");
    } catch (error) {
      console.error("❌ Error in handleGroupSelected:", error);
      // Don't navigate if there was an error
    }
  };

  const handleOpenChat = () => {
    setCurrentScreen('chat');
  };

  const handleOpenNotifications = () => {
    setCurrentScreen('notifications');
  };

  const handleBack = async () => {
    console.log("🔙 App handleBack called, currentScreen:", currentScreen);
    if (currentScreen === 'chat' || currentScreen === 'notifications') {
      console.log("📍 Going back to main screen");
      setCurrentScreen('main');
    } else {
      console.log("📍 Going back to group selection - forcing navigation");
      // Force navigation to group selection and clear group
      setCurrentScreen('groupSelection');
      // Clear the active group after setting screen to prevent race condition
      setTimeout(async () => {
        await setActiveGroup(null);
        console.log("📍 Active group cleared after navigation");
      }, 100);
    }
  };

  switch (currentScreen) {
    case 'groupSelection':
      return <GroupSelectionScreen onGroupSelected={handleGroupSelected} />;
    case 'main':
      return <MainScreenOSMTest group={activeGroup} onBack={handleBack} />;
    case 'chat':
      return activeGroup ? <ChatScreen group={activeGroup} onBack={handleBack} /> : <GroupSelectionScreen onGroupSelected={handleGroupSelected} />;
    case 'notifications':
      return <NotificationSettingsScreen onBack={handleBack} />;
    default:
      return <GroupSelectionScreen onGroupSelected={handleGroupSelected} />;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={styles.container}>
        <SafeAreaProvider>
          <AuthProvider>
            <LocationProvider>
              <RealtimeLocationProvider>
                <GroupProvider>
                  <NotificationProvider>
                    <AppContent />
                    <StatusBar style="light" backgroundColor="#1a1a1a" />
                  </NotificationProvider>
                </GroupProvider>
              </RealtimeLocationProvider>
            </LocationProvider>
          </AuthProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
