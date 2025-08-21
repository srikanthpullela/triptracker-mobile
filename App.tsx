import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Import providers
import { AuthProvider, useAuth } from './src/services/auth';
import { LocationProvider } from './src/services/location';
import { NotificationProvider } from './src/services/notifications';
import { GroupProvider, useGroups } from './src/services/groups';

// Import screens
import AuthScreen from './src/screens/AuthScreen';
import GroupSelectionScreen from './src/screens/GroupSelectionScreen';
import MainScreen from './src/screens/MainScreen';
import ChatScreen from './src/screens/ChatScreen';
import NotificationSettingsScreen from './src/screens/NotificationSettingsScreen';

// Import components
import { LoadingSpinner } from './src/components/LoadingSpinner';
import { ErrorBoundary } from './src/components/ErrorBoundary';

import { StyleSheet } from 'react-native';
import type { Group } from './src/types';

function AppContent() {
  const { user, loading } = useAuth();
  const { activeGroup, setActiveGroup } = useGroups();
  const [currentScreen, setCurrentScreen] = useState<'groupSelection' | 'main' | 'chat' | 'notifications'>('groupSelection');

  // Sync currentScreen with activeGroup state (but don't override manual navigation)
  React.useEffect(() => {
    console.log("🔄 App navigation: activeGroup changed:", activeGroup ? `"${activeGroup.name}"` : "null");
    console.log("� Current screen:", currentScreen);
    
    // Only auto-navigate to main if we're on group selection and have an active group
    if (activeGroup && currentScreen === 'groupSelection') {
      console.log("📍 Auto-setting currentScreen to 'main'");
      setCurrentScreen('main');
    }
    // Don't auto-navigate away from groupSelection if user manually went there
  }, [activeGroup]);

  if (loading) {
    return <LoadingSpinner />;
  }

  if (!user) {
    return <AuthScreen />;
  }

  const handleGroupSelected = async (group: Group) => {
    await setActiveGroup(group);
    setCurrentScreen('main');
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
      return <MainScreen group={activeGroup} onBack={handleBack} />;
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
              <GroupProvider>
                <NotificationProvider>
                  <AppContent />
                  <StatusBar style="light" backgroundColor="#1a1a1a" />
                </NotificationProvider>
              </GroupProvider>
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
