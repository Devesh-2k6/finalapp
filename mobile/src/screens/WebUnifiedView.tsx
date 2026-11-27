import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  BackHandler,
  Platform,
  Vibration,
  TouchableOpacity,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";
import * as Location from "expo-location";
import { UniversalScannerModal, type ScannedBarcodeResult } from "../components/UniversalScannerModal";
import { broadcastScannerResult } from "../services/products";

const AnyWebView = WebView as any;
const WEB_BASE = "https://expirygo.vercel.app";
const WEB_URL = `${WEB_BASE}?app=true`;

// Constant source object defined OUTSIDE the component so its reference is 100% static.
// In react-native-webview, passing an inline { uri: ... } object on every render causes native
// Android WebView to compare props, detect difference with current URL, and forcibly reload the initial URL.
const INITIAL_SOURCE = { uri: WEB_URL };

const INJECTED_SCANNER_BRIDGE = `
  (function() {
    function notifyNav() {
      try {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'NAV_STATE_CHANGE',
            url: window.location.href,
            pathname: window.location.pathname,
            canGoBack: window.history.length > 1 && window.location.pathname !== '/'
          }));
        }
      } catch(e) {}
    }

    // Intercept Next.js SPA client-side history navigation
    var origPush = window.history.pushState;
    window.history.pushState = function() {
      var res = origPush.apply(this, arguments);
      setTimeout(notifyNav, 50);
      return res;
    };
    var origReplace = window.history.replaceState;
    window.history.replaceState = function() {
      var res = origReplace.apply(this, arguments);
      setTimeout(notifyNav, 50);
      return res;
    };
    window.addEventListener('popstate', function() {
      setTimeout(notifyNav, 50);
    });

    // Safely check scanner clicks without invalid CSS selectors or unhandled errors
    document.addEventListener('click', function(e) {
      try {
        if (!e || !e.target) return;
        var node = e.target;
        while (node && node !== document.body) {
          if (node.tagName === 'A' && (node.getAttribute('href') || '').indexOf('/scanner') !== -1) {
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_CAMERA_SCANNER' }));
            break;
          }
          if (node.getAttribute && (node.getAttribute('data-scan') || (node.getAttribute('aria-label') || '').toLowerCase().indexOf('scan') !== -1)) {
            window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_CAMERA_SCANNER' }));
            break;
          }
          node = node.parentNode;
        }
      } catch(err) {}
    }, false);

    // Global helper for web app to request native camera
    window.openExpoGoScanner = function() {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_CAMERA_SCANNER' }));
      } catch(e) {}
    };

    // Forward web geolocation requests to Expo Go native location bridge
    try {
      if (navigator && navigator.geolocation) {
        var origGeo = navigator.geolocation.getCurrentPosition ? navigator.geolocation.getCurrentPosition.bind(navigator.geolocation) : null;
        navigator.geolocation.getCurrentPosition = function(success, error, options) {
          if (window.ReactNativeWebView) {
            window._pendingGeoSuccess = success;
            window._pendingGeoError = error;
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'REQUEST_DEVICE_LOCATION' }));
            setTimeout(function() {
              if (window._pendingGeoError) {
                var errFn = window._pendingGeoError;
                window._pendingGeoError = null;
                window._pendingGeoSuccess = null;
                if (origGeo) {
                  try { origGeo(success, error, options); } catch(e) { errFn({ code: 3, message: 'Native GPS lookup timeout' }); }
                } else {
                  errFn({ code: 3, message: 'Native GPS lookup timeout' });
                }
              }
            }, 7000);
            return;
          }
          if (origGeo) origGeo(success, error, options);
        };
      }
    } catch(e) {}
  })();
  true;
`;

export const WebUnifiedView: React.FC = () => {
  const webViewRef = useRef<any>(null);
  const canGoBackRef = useRef(false);
  const currentUrlRef = useRef(WEB_URL);
  const [scannerVisible, setScannerVisible] = useState(false);

  // Hardware Android back button
  useEffect(() => {
    if (Platform.OS === "android") {
      const onBackPress = () => {
        // 1. If scanner modal is visible, close it
        if (scannerVisible) {
          setScannerVisible(false);
          return true;
        }

        // 2. If webview can navigate back, do so in history
        if (webViewRef.current) {
          const url = currentUrlRef.current || "";
          const isRoot =
            !url ||
            url === WEB_URL ||
            url === WEB_BASE ||
            url.endsWith(".app/") ||
            url.endsWith(".app/?app=true") ||
            url.endsWith(".app");

          if (canGoBackRef.current || !isRoot) {
            webViewRef.current.goBack();
            return true;
          }
        }

        // 3. Otherwise on root, allow Android default behavior (exit/minimize app)
        return false;
      };

      const sub = BackHandler.addEventListener("hardwareBackPress", onBackPress);
      return () => sub.remove();
    }
  }, [scannerVisible]);

  // Request native phone GPS and bridge it into the WebView
  const requestAndInjectDeviceLocation = async () => {
    try {
      let { status } = await Location.getForegroundPermissionsAsync();
      if (status !== "granted") {
        const req = await Location.requestForegroundPermissionsAsync();
        status = req.status;
      }

      if (status !== "granted") {
        webViewRef.current?.injectJavaScript(`
          try {
            if (window._pendingGeoError) {
              window._pendingGeoError({ code: 1, message: "Device location permission denied" });
              window._pendingGeoError = null;
              window._pendingGeoSuccess = null;
            }
          } catch(e) {}
          true;
        `);
        return;
      }

      // Check last known position first for instant response
      let loc = await Location.getLastKnownPositionAsync({});
      if (!loc) {
        loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }

      const lat = loc.coords.latitude;
      const lng = loc.coords.longitude;
      let city = "My Location";
      let address = `Coordinates: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;

      try {
        const geo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (geo && geo[0]) {
          const item = geo[0];
          const locality = item.district || item.subregion || item.name;
          const town = item.city || item.region;
          if (locality && town && locality !== town) {
            city = `${locality}, ${town}`;
          } else {
            city = town || locality || "My Location";
          }
          const parts = [item.name, item.street, item.city, item.region, item.postalCode].filter(Boolean);
          if (parts.length > 0) {
            address = parts.join(", ");
          }
        }
      } catch (e) {
        // Reverse geocoding optional
      }

      const payload = {
        lat,
        lng,
        city,
        address,
        source: "gps",
        timestamp: Date.now(),
      };

      const payloadStr = JSON.stringify(payload);

      webViewRef.current?.injectJavaScript(`
        try {
          var payload = ${payloadStr};
          localStorage.setItem("EXPIRYGO_CUSTOMER_LOCATION", JSON.stringify(payload));
          window.dispatchEvent(new CustomEvent("EXPIRYGO_LOCATION_CHANGED", { detail: payload }));
          if (window._pendingGeoSuccess) {
            window._pendingGeoSuccess({
              coords: {
                latitude: payload.lat,
                longitude: payload.lng,
                accuracy: 10,
                altitude: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null
              },
              timestamp: Date.now()
            });
            window._pendingGeoSuccess = null;
            window._pendingGeoError = null;
          }
        } catch(e) {}
        true;
      `);
    } catch (err) {
      console.warn("Native location error:", err);
      webViewRef.current?.injectJavaScript(`
        try {
          if (window._pendingGeoError) {
            window._pendingGeoError({ code: 2, message: "Device GPS unavailable" });
            window._pendingGeoError = null;
            window._pendingGeoSuccess = null;
          }
        } catch(e) {}
        true;
      `);
    }
  };

  // Proactively fetch device location shortly after webview mounts
  useEffect(() => {
    const timer = setTimeout(() => {
      void requestAndInjectDeviceLocation();
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Handle messages from web page
  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === "OPEN_CAMERA_SCANNER") {
        setScannerVisible(true);
      } else if (data.type === "REQUEST_DEVICE_LOCATION") {
        void requestAndInjectDeviceLocation();
      } else if (data.type === "NAV_STATE_CHANGE") {
        if (data.url) currentUrlRef.current = data.url;
        if (typeof data.canGoBack === "boolean") {
          canGoBackRef.current = data.canGoBack;
        }
      }
    } catch {
      // not json
    }
  };

  const handleBarcodeScanned = (res: ScannedBarcodeResult) => {
    setScannerVisible(false);
    try {
      Vibration.vibrate(80);
    } catch {}

    const code = res.barcode || res.name || "";
    if (!code) return;

    // 1. Broadcast live to Vercel Companion Hub
    void broadcastScannerResult(res);

    if (webViewRef.current) {
      // 2. Inject live postMessage into current web page
      const payloadStr = JSON.stringify({
        type: "EXPIRYGO_SCANNER_EVENT",
        barcode: res.barcode,
        code: res.barcode,
        name: res.name,
        category: res.category,
        brand: res.brand,
        suggested_price: res.suggested_price,
        description: res.description,
      });

      const injectScript = `
        try {
          const detail = ${payloadStr};
          window.postMessage(detail, "*");
          window.dispatchEvent(new CustomEvent("EXPIRYGO_SCANNER_EVENT", { detail }));
        } catch(e) {}
        true;
      `;
      webViewRef.current.injectJavaScript(injectScript);

      // 3. If on default pages, navigate to search or deals
      const curr = currentUrlRef.current || "";
      if (
        !curr.includes("/shop/products/add") &&
        !curr.includes("/scanner") &&
        !curr.includes("/reservations") &&
        !res.is_pickup_verification
      ) {
        const target = `${WEB_BASE}/deals?q=${encodeURIComponent(code)}&app=true`;
        webViewRef.current.injectJavaScript(`window.location.href = "${target}"; true;`);
      }
    }
  };

  const handleQrScanned = (qr: string) => {
    setScannerVisible(false);
    try {
      Vibration.vibrate(80);
    } catch {}

    void broadcastScannerResult({
      barcode: qr,
      name: qr.startsWith("http") ? "Web Link: " + qr : "QR Pass: " + qr,
      category: "OTHER",
    });

    if (webViewRef.current) {
      const payloadStr = JSON.stringify({
        type: "EXPIRYGO_SCANNER_EVENT",
        barcode: qr,
        code: qr,
        name: "QR Code: " + qr,
      });
      webViewRef.current.injectJavaScript(`
        try {
          const detail = ${payloadStr};
          window.postMessage(detail, "*");
          window.dispatchEvent(new CustomEvent("EXPIRYGO_SCANNER_EVENT", { detail }));
        } catch(e) {}
        true;
      `);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <StatusBar style="dark" />

      {/* Main Full-Screen Web App (Hosted on Vercel) */}
      <View style={styles.webWrap}>
        <AnyWebView
          ref={webViewRef}
          source={INITIAL_SOURCE}
          style={styles.webview}
          injectedJavaScript={INJECTED_SCANNER_BRIDGE}
          onMessage={handleMessage}
          onLoadEnd={() => {
            void requestAndInjectDeviceLocation();
          }}
          onNavigationStateChange={(nav: any) => {
            if (typeof nav?.canGoBack === "boolean") {
              canGoBackRef.current = nav.canGoBack;
            }
            if (nav?.url) {
              currentUrlRef.current = nav.url;
              // If user navigated to /scanner on the web app, trigger the real hardware camera
              if (nav.url.includes("/scanner") && !scannerVisible) {
                setScannerVisible(true);
              }
            }
          }}
          onShouldStartLoadWithRequest={(request: any) => {
            const url = request?.url || "";
            if (
              url.startsWith("tel:") ||
              url.startsWith("mailto:") ||
              url.startsWith("whatsapp:") ||
              url.startsWith("geo:") ||
              url.startsWith("intent:") ||
              url.startsWith("maps:")
            ) {
              Linking.openURL(url).catch(() => {});
              return false;
            }
            return true;
          }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          startInLoadingState={true}
          scalesPageToFit={false}
          allowsBackForwardNavigationGestures={true}
          pullToRefreshEnabled={true}
          sharedCookiesEnabled={true}
          cacheEnabled={true}
          cacheMode="LOAD_DEFAULT"
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          bounces={Platform.OS === "ios"}
          geolocationEnabled={true}
          allowsInlineMediaPlayback={true}
          mediaPlaybackRequiresUserAction={false}
          renderLoading={() => (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#7c3aed" />
              <Text style={styles.loadingText}>Loading ExpiryGo...</Text>
            </View>
          )}
        />
      </View>

      {/* Hardware Camera / Barcode Modal */}
      <UniversalScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        initialMode="qr_pickup"
        onBarcodeDetected={handleBarcodeScanned}
        onQrScanned={handleQrScanned}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  webWrap: {
    flex: 1,
    backgroundColor: "#FAFAFE",
  },
  webview: {
    flex: 1,
    backgroundColor: "#FAFAFE",
  },
  loadingOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    color: "#6D28D9",
    fontSize: 14,
    fontWeight: "700",
  },
});
