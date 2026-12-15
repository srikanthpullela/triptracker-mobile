import React, { useRef, useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import { useLocation } from '@/hooks/useLocation';
import * as Location from 'expo-location';

interface GroupMember {
  id: string;
  name: string;
  email: string;
  lat: number;
  lng: number;
  timestamp: string;
  speed?: number;
  heading?: number;
  accuracy?: number;
}

interface OpenStreetMapViewProps {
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
  groupId?: string;
  showLiveLocation?: boolean;
  trackGroupMembers?: boolean;
  groupMembers?: GroupMember[];
  // Presence states keyed by user id: 'active' | 'background'
  appStatesByUser?: Record<string, 'active' | 'background'>;
  // Optional explicit recenter trigger from parent
  centerLat?: number;
  centerLng?: number;
  recenterKey?: number;
  autoCenter?: boolean;
  // New: trigger to fit map to group members
  recenterGroupKey?: number;
  // New: center on specific coordinates with key
  centerOnCoords?: { lat: number; lng: number; zoom?: number };
  centerCoordsKey?: number;
}

export default function OpenStreetMapView({
  latitude = 0,
  longitude = 0,
  zoom = 2,
  style,
  onMapReady,
  markers = [],
  groupId,
  showLiveLocation = true,
  trackGroupMembers = true,
  groupMembers = [],
  appStatesByUser = {},
  centerLat,
  centerLng,
  recenterKey,
  autoCenter,
  recenterGroupKey,
  centerOnCoords,
  centerCoordsKey,
}: OpenStreetMapViewProps) {
  const webViewRef = useRef<WebView>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<Location.LocationObject | null>(null);
  
  const { 
    currentLocation, 
    isTracking, 
    requestPermissions, 
    startTracking, 
    stopTracking 
  } = useLocation();

  // track auto-center and interaction states
  const hasAutoCenteredOnce = useRef(false);
  const hasUserInteracted = useRef(false);
  const lastKeysRef = useRef({ recenterKey: 0, recenterGroupKey: 0, centerCoordsKey: 0 });

  // Capture initial center only once to keep HTML stable
  const initialCenterRef = useRef({
    lat: latitude ?? 0,
    lng: longitude ?? 0,
    zoom: zoom ?? 2,
  });

  // No internal permission flow; rely on provider/parent to request permissions and start tracking

  // Update user location when currentLocation changes
  useEffect(() => {
    if (currentLocation) {
      setUserLocation(currentLocation);
      updateUserLocationOnMap(currentLocation);
    }
  }, [currentLocation]);

  // Cleanup: stop tracking if this component initiated it (we no longer auto-start here)
  useEffect(() => {
    return () => {
      // Do nothing; tracking controlled by parent/provider
    };
  }, []);

  // Removed: internal permission and initial location request (handled in parent)

  // Removed: internal start tracking (handled in parent)

  // Always allow location updates, but only show marker if showLiveLocation is true
  const updateUserLocationOnMap = (location: Location.LocationObject) => {
    if (!mapLoaded || !webViewRef.current) return;

    const { latitude: lat, longitude: lng, accuracy, speed, heading } = location.coords;
    const shouldCenter = Boolean(autoCenter && !hasUserInteracted.current && !hasAutoCenteredOnce.current);

    const updateLocationJS = `
      try {
        if (${showLiveLocation}) {
          if (typeof window.currentLocationMarker === 'undefined') {
            var currentLocationIcon = L.divIcon({
              className: 'current-location-marker',
              html: '<div style="background: linear-gradient(45deg, #3b82f6, #1d4ed8); width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 8px rgba(59, 130, 246, 0.4); position: relative;"><div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 8px; height: 8px; background: white; border-radius: 50%;"></div></div>',
              iconSize: [20, 20],
              iconAnchor: [10, 10]
            });
            window.currentLocationMarker = L.marker([${lat}, ${lng}], { icon: currentLocationIcon }).addTo(map);
            window.accuracyCircle = L.circle([${lat}, ${lng}], { radius: ${accuracy || 50}, color: '#3b82f6', fillColor: '#3b82f6', className: 'accuracy-circle' }).addTo(map);
          } else {
            window.currentLocationMarker.setLatLng([${lat}, ${lng}]);
            if (typeof window.accuracyCircle !== 'undefined') {
              window.accuracyCircle.setLatLng([${lat}, ${lng}]);
              window.accuracyCircle.setRadius(${accuracy || 50});
            }
          }
          const locationDetails = ` +
          JSON.stringify(
            `<div style="font-family: Arial, sans-serif; min-width: 200px;">
              <h4 style="margin: 0 0 10px 0; color: #3b82f6;">📍 Your Location</h4>
              <div style="font-size: 12px; line-height: 1.4;">
                <div><strong>Lat:</strong> ${lat.toFixed(6)}</div>
                <div><strong>Lng:</strong> ${lng.toFixed(6)}</div>
                <div><strong>Accuracy:</strong> ±${Math.round(accuracy || 0)}m</div>
                ${speed ? `<div><strong>Speed:</strong> ${Math.round((speed || 0) * 3.6)} km/h</div>` : ''}
                ${heading ? `<div><strong>Heading:</strong> ${Math.round(heading || 0)}°</div>` : ''}
                <div><strong>Updated:</strong> ${new Date().toLocaleTimeString()}</div>
              </div>
            </div>`
          ) + `;
          window.currentLocationMarker.bindPopup(locationDetails);
        } else {
          if (typeof window.currentLocationMarker !== 'undefined') {
            try { map.removeLayer(window.currentLocationMarker); } catch (e) {}
            try { if (typeof window.accuracyCircle !== 'undefined') map.removeLayer(window.accuracyCircle); } catch (e) {}
            window.currentLocationMarker = undefined;
            window.accuracyCircle = undefined;
          }
        }
        ${shouldCenter ? `map.setView([${lat}, ${lng}], map.getZoom(), { animate: true });` : ''}
      } catch (e) { console.error('updateLocation error', e); }
    `;

    webViewRef.current.injectJavaScript(
      `(function(){ try { window.handleRNMessage && window.handleRNMessage(${JSON.stringify({ type: 'updateLocation', script: updateLocationJS })}); } catch (e) { console.error(e); } })();`
    );
    if (shouldCenter) hasAutoCenteredOnce.current = true;
  };

  // Update group members when the array changes
  useEffect(() => {
    updateGroupMembersOnMap();
  }, [groupMembers, mapLoaded, trackGroupMembers]);

  // Create markers JavaScript
  const markersJS = markers.map((marker, index) => `
    var marker${index} = L.marker([${marker.lat}, ${marker.lng}])
      .addTo(map)
      ${marker.title ? `.bindPopup('${marker.title}')` : ''};
  `).join('');

  // Use stable initial center to prevent reloads on prop changes
  const mapLat = initialCenterRef.current.lat;
  const mapLng = initialCenterRef.current.lng;
  const initialZoom = initialCenterRef.current.zoom;

  const htmlContent = useMemo(() => `
    <!DOCTYPE html>
    <html>
    <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>
            body, html { 
                margin: 0; 
                padding: 0; 
                width: 100%; 
                height: 100%; 
                font-family: Arial, sans-serif;
            }
            #map { 
                width: 100%; 
                height: 100%; 
            }
            .loading {
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: rgba(0,0,0,0.8);
                color: white;
                padding: 20px;
                border-radius: 10px;
                text-align: center;
                z-index: 1000;
            }
            .current-location-marker { z-index: 1000; }
            .group-member-marker { z-index: 999; }
            .accuracy-circle { fill-opacity: 0.1; stroke-opacity: 0.6; }
        </style>
    </head>
    <body>
        <div id="map"></div>
        <div id="loading" class="loading">🗺️ Loading OpenStreetMap with Live Tracking...</div>
        
        <script>
            var map, currentLocationMarker, accuracyCircle;
            var hasAutoCenteredOnce = false;
            try {
                console.log('Initializing OpenStreetMap with live location...');
                map = L.map('map').setView([${mapLat}, ${mapLng}], ${initialZoom});
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    maxZoom: 19,
                    attribution: '© OpenStreetMap contributors'
                }).addTo(map);
                ${showLiveLocation ? `
                var currentLocationIcon = L.divIcon({
                    className: 'current-location-marker',
                    html: '<div style="background: linear-gradient(45deg, #3b82f6, #1d4ed8); width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 8px rgba(59, 130, 246, 0.4); position: relative;"><div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 8px; height: 8px; background: white; border-radius: 50%;"></div></div>',
                    iconSize: [20, 20],
                    iconAnchor: [10, 10]
                });
                currentLocationMarker = L.marker([${mapLat}, ${mapLng}], { icon: currentLocationIcon }).addTo(map);
                accuracyCircle = L.circle([${mapLat}, ${mapLng}], { radius: 50, color: '#3b82f6', fillColor: '#3b82f6', className: 'accuracy-circle' }).addTo(map);
                ` : ''}

                // Add custom markers (initial only)
                ${markersJS}
                
                document.getElementById('loading').style.display = 'none';
                map.whenReady(function() {
                    console.log('OpenStreetMap with live tracking ready!');
                    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'mapReady', success: true }));
                });
                
                // Signal user interaction to stop auto-centering
                ['zoomstart','dragstart','movestart','touchstart'].forEach(function(evt){
                  map.on(evt, function(){
                    try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'userInteracted' })); } catch (e) {}
                  });
                });
                
                map.on('click', function(e) {
                    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'mapClick', lat: e.latlng.lat, lng: e.latlng.lng }));
                });
                
                window.addEventListener('message', function(event) {
                    try {
                        const data = JSON.parse(event.data);
                        if (data.type === 'updateLocation' || data.type === 'updateGroupMembers' || data.type === 'setView') {
                            eval(data.script);
                        }
                    } catch (error) {
                        console.error('Error handling message:', error);
                    }
                });
                // Provide a direct handler for React Native to call via injected JS
                window.handleRNMessage = function(data) {
                  try {
                    if (data && (data.type === 'updateLocation' || data.type === 'updateGroupMembers' || data.type === 'setView')) {
                      eval(data.script);
                    }
                  } catch (error) {
                    console.error('Error in handleRNMessage:', error);
                  }
                };
            } catch (error) {
                console.error('Error initializing OpenStreetMap:', error);
                document.getElementById('loading').innerHTML = '❌ Map Error: ' + error.message;
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'mapError', error: error.message }));
            }
        </script>
    </body>
    </html>
  `, []);

  const webviewSource = useMemo(() => ({ html: htmlContent }), [htmlContent]);

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'mapReady' && data.success) {
        setMapLoaded(true);
        if (onMapReady) onMapReady();
        if (userLocation && showLiveLocation) {
          updateUserLocationOnMap(userLocation);
        }
      } else if (data.type === 'mapError') {
        setError(data.error);
      } else if (data.type === 'mapClick') {
        console.log('Map clicked at:', data.lat, data.lng);
      } else if (data.type === 'userInteracted') {
        hasUserInteracted.current = true;
      }
    } catch (err) {
      console.error('Error parsing WebView message:', err);
    }
  };

  const handleError = (event: any) => {
    console.error('WebView error:', event.nativeEvent);
    setError('Failed to load OpenStreetMap');
  };

  // Deterministic color per id
  const colorForId = (id: string) => {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 70%, 45%)`;
  };

  // Update group members markers in WebView
  const updateGroupMembersOnMap = () => {
    if (!mapLoaded || !webViewRef.current) return;

    if (!groupMembers || groupMembers.length === 0) {
      const clearJS = `
        try {
          if (typeof window.groupMarkers !== 'undefined') {
            Object.values(window.groupMarkers).forEach(function(m){ try { map.removeLayer(m); } catch (e) {} });
            window.groupMarkers = {};
          }
        } catch (e) { console.error(e); }
      `;
      webViewRef.current.injectJavaScript(
        `(function(){ try { window.handleRNMessage && window.handleRNMessage(${JSON.stringify({ type: 'updateGroupMembers', script: clearJS })}); } catch (e) { console.error(e); } })();`
      );
      return;
    }

  const allowedIds = groupMembers.map(m => m.id);
  const now = Date.now();
  const STALE_MS = 60000; // 1 minute without updates => consider "stopped" and dim the marker
  const membersJS = `
      try {
        if (!window.groupMarkers) window.groupMarkers = {};
        var allowed = new Set(${JSON.stringify(allowedIds)});
        // Remove stale markers
        Object.keys(window.groupMarkers).forEach(function(key){
          if (!allowed.has(key)) { try { map.removeLayer(window.groupMarkers[key]); } catch (e) {} delete window.groupMarkers[key]; }
        });
      } catch (e) { console.error(e); }
    ` + groupMembers.map((member) => {
      const isRecent = now - new Date(member.timestamp).getTime() < STALE_MS;
      const presence = appStatesByUser?.[member.id];
      const baseColor = colorForId(member.id);
      const color = presence === 'background' ? '#f59e0b' : baseColor;
      const initial = (member.name || member.email || '?').trim().charAt(0).toUpperCase();
      const dimStyle = presence === 'background' ? '' : (isRecent ? '' : 'opacity: 0.45; filter: grayscale(100%);');
      const popup = `<div style="font-family: Arial, sans-serif; min-width: 180px;">
        <h4 style=\"margin: 0 0 8px 0; color: #10b981;\">👤 ${member.name || member.email}</h4>
        <div style=\"font-size: 11px; line-height: 1.3;\">
          <div><strong>Lat:</strong> ${member.lat.toFixed(6)}</div>
          <div><strong>Lng:</strong> ${member.lng.toFixed(6)}</div>
          ${member.speed ? `<div><strong>Speed:</strong> ${Math.round((member.speed || 0) * 3.6)} km/h</div>` : ''}
          ${member.accuracy ? `<div><strong>Accuracy:</strong> ±${Math.round(member.accuracy)}m</div>` : ''}
          <div><strong>Last seen:</strong> ${new Date(member.timestamp).toLocaleTimeString()}</div>
        </div>
      </div>`;
      return `
        try {
          var id = ${JSON.stringify(member.id)};
          var lat = ${member.lat};
          var lng = ${member.lng};
          if (window.groupMarkers[id]) {
            window.groupMarkers[id].setLatLng([lat, lng]);
          } else {
            var memberIcon = L.divIcon({
              className: 'group-member-marker',
              html: '<div style="background-color: ${color}; width: 26px; height: 26px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; color: #ffffff; font-weight: 700; font-size: 13px; ${dimStyle}">${initial}</div>',
              iconSize: [26, 26],
              iconAnchor: [13, 13]
            });
            window.groupMarkers[id] = L.marker([lat, lng], { icon: memberIcon }).addTo(map);
            window.groupMarkers[id].bindPopup(${JSON.stringify(popup)});
          }
          // Also update dimming on existing icons by recreating icon with new style
          if (window.groupMarkers[id]) {
            try {
              var el = window.groupMarkers[id]._icon; // Leaflet marker element
              if (el && el.firstChild) {
                el.firstChild.style.opacity = ${presence === 'background' ? '1' : (isRecent ? '1' : '0.45')};
                el.firstChild.style.filter = ${presence === 'background' ? "'none'" : (isRecent ? "'none'" : "'grayscale(100%)'")};
                el.firstChild.style.backgroundColor = '${color}';
              }
            } catch (e) { /* ignore */ }
          }
        } catch (e) { console.error('member marker error', e); }
      `;
    }).join('');

    webViewRef.current.injectJavaScript(
      `(function(){ try { window.handleRNMessage && window.handleRNMessage(${JSON.stringify({ type: 'updateGroupMembers', script: membersJS })}); } catch (e) { console.error(e); } })();`
    );
  };

  // Update group members when the array changes
  useEffect(() => {
    updateGroupMembersOnMap();
  }, [groupMembers, mapLoaded, trackGroupMembers, appStatesByUser]);

  // Prioritized recenter handling: coords > self > group, only when key changes
  useEffect(() => {
    if (!mapLoaded || !webViewRef.current) return;

    // Center on explicit coordinates (highest priority)
    if (centerCoordsKey && centerCoordsKey !== lastKeysRef.current.centerCoordsKey && centerOnCoords) {
      hasUserInteracted.current = false; // allow centering
      const zoom = centerOnCoords.zoom || 16;
      const script = `try { map.setView([${centerOnCoords.lat}, ${centerOnCoords.lng}], ${zoom}, { animate: true }); } catch (e) { console.error(e); }`;
      webViewRef.current.injectJavaScript(
        `(function(){ try { window.handleRNMessage && window.handleRNMessage(${JSON.stringify({ type: 'setView', script })}); } catch (e) { console.error(e); } })();`
      );
      lastKeysRef.current.centerCoordsKey = centerCoordsKey;
      hasAutoCenteredOnce.current = true;
      return;
    }

    // Recenter to My Location
    if (recenterKey && recenterKey !== lastKeysRef.current.recenterKey && centerLat != null && centerLng != null) {
      hasUserInteracted.current = false;
      const script = `try { map.setView([${centerLat}, ${centerLng}], Math.max(map.getZoom(), 16), { animate: true }); } catch (e) { console.error(e); }`;
      webViewRef.current.injectJavaScript(
        `(function(){ try { window.handleRNMessage && window.handleRNMessage(${JSON.stringify({ type: 'setView', script })}); } catch (e) { console.error(e); } })();`
      );
      lastKeysRef.current.recenterKey = recenterKey;
      hasAutoCenteredOnce.current = true;
      return;
    }

    // Group fit
    if (recenterGroupKey && recenterGroupKey !== lastKeysRef.current.recenterGroupKey && groupMembers && groupMembers.length > 0) {
      const coordsArr: Array<[number, number]> = groupMembers.map(m => [m.lat, m.lng]);
      if (userLocation && showLiveLocation) {
        coordsArr.push([userLocation.coords.latitude, userLocation.coords.longitude]);
      }
      const coordsLiteral = `[${coordsArr.map((c) => `[${c[0]}, ${c[1]}]`).join(',')}]`;
      const script = `try { var coords = ${coordsLiteral}; var b = L.latLngBounds(coords); map.fitBounds(b, { padding: [40, 40] }); } catch (e) { console.error(e); }`;
      webViewRef.current.injectJavaScript(
        `(function(){ try { window.handleRNMessage && window.handleRNMessage(${JSON.stringify({ type: 'setView', script })}); } catch (e) { console.error(e); } })();`
      );
      lastKeysRef.current.recenterGroupKey = recenterGroupKey;
      hasAutoCenteredOnce.current = true;
    }
  }, [mapLoaded, centerCoordsKey, recenterKey, recenterGroupKey, groupMembers, userLocation, showLiveLocation]);

  if (error) {
    return (
      <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center', backgroundColor: 'white' }]}>
        <Text style={{ marginBottom: 10, color: 'red' }}>Error loading map:</Text>
        <Text style={{ textAlign: 'center', color: 'black' }}>{error}</Text>
      </View>
    );
  }

  return (
    <WebView
      ref={webViewRef}
      originWhitelist={['*']}
      source={webviewSource}
      style={[style, { opacity: mapLoaded ? 1 : 0 }]}
      javaScriptEnabled={true}
      domStorageEnabled={true}
      onMessage={handleMessage}
      onError={handleError}
      startInLoadingState={true}
      scalesPageToFit={false}
      mixedContentMode="always"
      allowsInlineMediaPlayback={true}
      mediaPlaybackRequiresUserAction={false}
      bounces={false}
      nestedScrollEnabled={true}
      // InjectedJavaScript={injectedJavaScript}
    />
  );
}
