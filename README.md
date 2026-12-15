# TripTracker - Real-time Location Sharing App

A cross-platform mobile app built with Expo and React Native for real-time location sharing during group trips, trekking, biking, and family travel.

## Features

- **Real-time Location Sharing**: Share your location with group members in real-time
- **Group Management**: Create and join groups with invite codes
- **Interactive Maps**: View all group members on a map with smooth animations
- **Background Tracking**: Continue sharing location when app is in background
- **In-app Chat**: Communicate with group members
- **Trip History**: View past trips and replay routes
- **Push Notifications**: Get notified when friends are nearby
- **Privacy Controls**: Easy toggle to stop sharing location

## Quick Start

### Prerequisites

- Node.js 18+ and npm/yarn
- Expo CLI: `npm install -g @expo/cli`
- iOS Simulator (Mac) or Android Studio
- Supabase account for backend services

### Installation

1. **Clone and install dependencies:**
\`\`\`bash
git clone <repository-url>
cd triptracker
npm install
\`\`\`

2. **Set up Supabase:**
   - Create a new Supabase project
   - Run the SQL script in `scripts/01-create-tables.sql`
   - Update `src/services/supabase.ts` with your project URL and anon key

3. **Start development server:**
\`\`\`bash
npm start
\`\`\`

4. **Run on device:**
\`\`\`bash
# iOS
npm run ios

# Android
npm run android
\`\`\`

### Building for Production

\`\`\`bash
# Install EAS CLI
npm install -g eas-cli

# Configure EAS
eas build:configure

# Build for Android
npm run build:android

# Build for iOS
npm run build:ios
\`\`\`

## Project Structure

\`\`\`
src/
├── components/          # Reusable UI components
├── screens/            # Screen components
├── services/           # API and external services
├── hooks/              # Custom React hooks
├── utils/              # Utility functions
├── types/              # TypeScript type definitions
└── assets/             # Images, fonts, etc.
\`\`\`

## Production Notes

### Battery Optimization
- Location updates use adaptive intervals (3s when moving, 10m when stationary)
- Background location is only active when user explicitly enables sharing
- App includes battery usage warnings and optimization tips

### Permissions Flow
- **iOS**: Requests "When in Use" first, then "Always" when user starts sharing
- **Android**: Progressive permission requests with clear explanations
- Graceful degradation when permissions are denied

### Rate Limiting
- Location updates are throttled to prevent API abuse
- Supabase RLS policies prevent unauthorized data access
- Client-side validation before API calls

### API Keys & Security
- All sensitive keys should be stored in environment variables
- Supabase RLS policies enforce data security
- User authentication required for all operations

## Troubleshooting

### Background Permissions
- **iOS**: Ensure "Always" location permission is granted in Settings
- **Android**: Disable battery optimization for the app in device settings

#### Expo Go vs Development builds
- Background location tasks (TaskManager + startLocationUpdatesAsync) do NOT work reliably in the Expo Go app. To test background tracking you must either:
   - Build and install a development client (dev build) using EAS, or
   - Build a standalone APK / IPA for testing.

   In short: Expo Go is fine for foreground location and UI testing, but background location requires a dev-client or standalone build.

### Map Issues
- Verify Google Maps API key is configured correctly
- Check network connectivity for map tiles
- Ensure location permissions are granted

### Push Notifications
- Test on physical devices (not simulators)
- Verify Expo push notification credentials
- Check device notification settings

## Support

For issues and questions, please check the troubleshooting guide above or create an issue in the repository.
