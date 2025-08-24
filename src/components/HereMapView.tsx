import React, { useRef, useState } from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { WebView } from 'react-native-webview';

interface HereMapViewProps {
  latitude?: number;
  longitude?: number;
  zoom?: number;
  style?: any;
  onMapReady?: () => void;
  markers?: Array<{
    lat: number;
    lng: number;
    title?: string;
    color?: string;
  }>;
}

export default function HereMapView({
  latitude = 37.78825,
  longitude = -122.4324,
  zoom = 10,
  style,
  onMapReady,
  markers = []
}: HereMapViewProps) {
  const webViewRef = useRef<WebView>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // HERE Maps API key from environment
  const HERE_API_KEY = process.env.EXPO_PUBLIC_HERE_MAPS_API_KEY || 'demo-api-key';

  // Create markers HTML
  const markersHTML = markers.map((marker, index) => `
    var marker${index} = new H.map.Marker({ lat: ${marker.lat}, lng: ${marker.lng} });
    map.getObjects().add(marker${index});
  `).join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <script type="text/javascript" src="https://js.api.here.com/v3/3.1/mapsjs-core.js"></script>
        <script type="text/javascript" src="https://js.api.here.com/v3/3.1/mapsjs-service.js"></script>
        <script type="text/javascript" src="https://js.api.here.com/v3/3.1/mapsjs-ui.js"></script>
        <script type="text/javascript" src="https://js.api.here.com/v3/3.1/mapsjs-mapevents.js"></script>
        <link rel="stylesheet" type="text/css" href="https://js.api.here.com/v3/3.1/mapsjs-ui.css" />
        <style>
            body, html { margin: 0; padding: 0; width: 100%; height: 100%; }
            #mapContainer { width: 100%; height: 100%; background: #1a1a1a; }
        </style>
    </head>
    <body>
        <div id="mapContainer"></div>
        <script>
            try {
                // Initialize HERE platform
                var platform = new H.service.Platform({
                    'apikey': '${HERE_API_KEY}'
                });

                // Obtain the default map types
                var defaultLayers = platform.createDefaultLayers();

                // Initialize the map
                var map = new H.Map(
                    document.getElementById('mapContainer'),
                    defaultLayers.vector.normal.map,
                    {
                        zoom: ${zoom},
                        center: { lat: ${latitude}, lng: ${longitude} }
                    }
                );

                // Make the map interactive
                var behavior = new H.mapevents.Behavior();
                var ui = new H.ui.UI.createDefault(map);

                // Add markers
                ${markersHTML}

                // Add current location marker
                var currentLocationMarker = new H.map.Marker({ lat: ${latitude}, lng: ${longitude} });
                map.getObjects().add(currentLocationMarker);

                // Notify React Native that map is ready
                window.ReactNativeWebView.postMessage(JSON.stringify({
                    type: 'mapReady',
                    success: true
                }));

                console.log('HERE Map initialized successfully');
            } catch (error) {
                console.error('Error initializing HERE Map:', error);
                window.ReactNativeWebView.postMessage(JSON.stringify({
                    type: 'mapError',
                    error: error.message
                }));
            }
        </script>
    </body>
    </html>
  `;

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      
      if (data.type === 'mapReady' && data.success) {
        setMapLoaded(true);
        if (onMapReady) {
          onMapReady();
        }
      } else if (data.type === 'mapError') {
        setError(data.error);
      }
    } catch (err) {
      console.error('Error parsing WebView message:', err);
    }
  };

  const handleError = (event: any) => {
    console.error('WebView error:', event.nativeEvent);
    setError('Failed to load map');
  };

  const handleLoad = () => {
    console.log('WebView loaded successfully');
  };

  if (error) {
    return (
      <View style={[styles.container, style]}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>❌ Map Error</Text>
          <Text style={styles.errorDetails}>{error}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webViewRef}
        source={{ html: htmlContent }}
        style={styles.webview}
        onMessage={handleMessage}
        onError={handleError}
        onLoad={handleLoad}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        startInLoadingState={true}
        renderLoading={() => (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>Loading HERE Map...</Text>
          </View>
        )}
      />
      
      {!mapLoaded && (
        <View style={styles.loadingOverlay}>
          <Text style={styles.loadingText}>🗺️ Initializing HERE Map...</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(26, 26, 26, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#ffffff',
    fontSize: 16,
    textAlign: 'center',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    padding: 20,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  errorDetails: {
    color: '#ffffff',
    fontSize: 14,
    textAlign: 'center',
  },
});
