package com.futurity.app;

import android.Manifest;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.text.InputType;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import java.io.File;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

import android.location.Location;
import android.os.Looper;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

public class MainActivity extends AppCompatActivity {
    private static final String TAG = "MainActivity";
    private static final int PERMISSION_REQUEST_CODE = 200;
    private static final int BACKGROUND_PERMISSION_REQUEST_CODE = 201;
    private static final int FILECHOOSER_RESULTCODE = 202;

    private WebView webView;
    private FusedLocationProviderClient fusedLocationClient;
    private SwipeRefreshLayout swipeRefreshLayout;
    private ValueCallback<Uri[]> uploadMessage;
    private Button btnDevServer;

    // Sensores de movimiento y muestreo WiFi por zona (sin ARCore ni fotos)
    private SensorManager sensorManager;
    private Sensor accelSensor;
    private Sensor linearAccelSensor;
    private Sensor stepDetectorSensor;
    private int stepsAccelSinceLast = 0;
    private int stepsHardwareSinceLast = 0;
    private double motionScoreSinceLast = 0.0;
    private long lastStepPeakMs = 0L;
    private long lastWifiMeasurementMs = 0L;
    private final float[] gravityEst = new float[]{0f, 0f, 9.81f};
    private boolean hasGravityInit = false;
    private final Handler wifiScanHandler = new Handler(Looper.getMainLooper());
    private Runnable activeWifiScanRunnable = null;
    private boolean devUrlPromptShownOnBoot = false;

    private final SensorEventListener motionSensorListener = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent event) {
            if (event == null || event.sensor == null) return;
            int type = event.sensor.getType();
            long now = System.currentTimeMillis();
            if (type == Sensor.TYPE_STEP_DETECTOR) {
                stepsHardwareSinceLast += 1;
                motionScoreSinceLast += 2.5;
                return;
            }
            if (type == Sensor.TYPE_LINEAR_ACCELERATION) {
                double mag = Math.sqrt(
                    event.values[0] * event.values[0] +
                    event.values[1] * event.values[1] +
                    event.values[2] * event.values[2]
                );
                if (mag > 1.25) {
                    motionScoreSinceLast += Math.min(mag, 6.0) * 0.25;
                    if (now - lastStepPeakMs >= 360) {
                        stepsAccelSinceLast += 1;
                        lastStepPeakMs = now;
                    }
                }
            } else if (type == Sensor.TYPE_ACCELEROMETER && linearAccelSensor == null) {
                final float alpha = 0.8f;
                if (!hasGravityInit) {
                    gravityEst[0] = event.values[0];
                    gravityEst[1] = event.values[1];
                    gravityEst[2] = event.values[2];
                    hasGravityInit = true;
                } else {
                    gravityEst[0] = alpha * gravityEst[0] + (1 - alpha) * event.values[0];
                    gravityEst[1] = alpha * gravityEst[1] + (1 - alpha) * event.values[1];
                    gravityEst[2] = alpha * gravityEst[2] + (1 - alpha) * event.values[2];
                }
                float lx = event.values[0] - gravityEst[0];
                float ly = event.values[1] - gravityEst[1];
                float lz = event.values[2] - gravityEst[2];
                double mag = Math.sqrt(lx * lx + ly * ly + lz * lz);
                if (mag > 1.35) {
                    motionScoreSinceLast += Math.min(mag, 6.0) * 0.25;
                    if (now - lastStepPeakMs >= 360) {
                        stepsAccelSinceLast += 1;
                        lastStepPeakMs = now;
                    }
                }
            }
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) {}
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webview);
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);

        swipeRefreshLayout = findViewById(R.id.swipeRefreshLayout);
        // Deshabilitar pull-to-refresh para evitar que el gesto de scroll hacia arriba o la firma del cliente recargue la página y borre formularios
        swipeRefreshLayout.setEnabled(false);
        swipeRefreshLayout.setOnRefreshListener(() -> webView.reload());

        setupWebView();

        // Check and request standard location and notification permissions
        checkAndRequestPermissions();

        // Handle Back button inside WebView
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        String url = getActiveServerUrl();
        Log.i(TAG, "Loading URL: " + url);
        setupDevServerButton();
        initMotionSensors();
        if (BuildConfig.IS_DEV_BUILD && !hasSavedDevServerUrl() && !devUrlPromptShownOnBoot) {
            devUrlPromptShownOnBoot = true;
            webView.postDelayed(() -> showDevServerUrlDialog(true), 400);
        } else {
            webView.loadUrl(url);
        }
    }

    private SharedPreferences getDevPrefs() {
        return getSharedPreferences("futurity_dev_prefs", MODE_PRIVATE);
    }

    private boolean hasSavedDevServerUrl() {
        String saved = getDevPrefs().getString("dev_server_url", "");
        return saved != null && !saved.trim().isEmpty();
    }

    private String getActiveServerUrl() {
        if (BuildConfig.IS_DEV_BUILD) {
            String saved = getDevPrefs().getString("dev_server_url", "");
            if (saved != null && !saved.trim().isEmpty()) {
                return saved.trim();
            }
        }
        return getString(R.string.server_url);
    }

    private void setupDevServerButton() {
        btnDevServer = findViewById(R.id.btnDevServer);
        if (btnDevServer == null) return;
        if (BuildConfig.IS_DEV_BUILD) {
            btnDevServer.setVisibility(View.VISIBLE);
            btnDevServer.setOnClickListener(v -> showDevServerUrlDialog(false));
        } else {
            btnDevServer.setVisibility(View.GONE);
        }
    }

    private void showDevServerUrlDialog(boolean isInitialSetup) {
        if (!BuildConfig.IS_DEV_BUILD) return;
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("http://100.x.x.x:5001 o https://xxx.trycloudflare.com");
        input.setText(getActiveServerUrl());
        input.setSelection(input.getText().length());

        new AlertDialog.Builder(this)
            .setTitle("Servidor de Pruebas (Atlas PRUEBAS)")
            .setMessage("Ingresa la URL del backend de pruebas (:5001, Tailscale o túnel HTTPS):")
            .setView(input)
            .setPositiveButton("Conectar", (d, w) -> {
                String raw = input.getText().toString().trim();
                if (!raw.isEmpty()) {
                    if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
                        raw = "http://" + raw;
                    }
                    while (raw.endsWith("/")) {
                        raw = raw.substring(0, raw.length() - 1);
                    }
                    getDevPrefs().edit().putString("dev_server_url", raw).apply();
                    webView.loadUrl(raw);
                }
            })
            .setNegativeButton(isInitialSetup ? "Usar por defecto" : "Cancelar", (d, w) -> {
                if (isInitialSetup) {
                    webView.loadUrl(getActiveServerUrl());
                }
            })
            .show();
    }

    private void initMotionSensors() {
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            linearAccelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
            accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            stepDetectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (sensorManager != null) {
            if (linearAccelSensor != null) {
                sensorManager.registerListener(motionSensorListener, linearAccelSensor, SensorManager.SENSOR_DELAY_UI);
            } else if (accelSensor != null) {
                sensorManager.registerListener(motionSensorListener, accelSensor, SensorManager.SENSOR_DELAY_UI);
            }
            if (stepDetectorSensor != null) {
                sensorManager.registerListener(motionSensorListener, stepDetectorSensor, SensorManager.SENSOR_DELAY_NORMAL);
            }
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (sensorManager != null) {
            sensorManager.unregisterListener(motionSensorListener);
        }
        if (activeWifiScanRunnable != null) {
            wifiScanHandler.removeCallbacks(activeWifiScanRunnable);
            activeWifiScanRunnable = null;
        }
    }

    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        
        // Inyectar User-Agent personalizado para detectar la versión en el servidor Flask
        String defaultUserAgent = settings.getUserAgentString();
        int currentVersionCode = 1;
        String currentVersionName = "1.0.0";
        try {
            currentVersionCode = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            currentVersionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            Log.e(TAG, "Error al obtener info de version", e);
        }
        settings.setUserAgentString(defaultUserAgent + " FuturityAtlas/" + currentVersionName + " (versionCode:" + currentVersionCode + ")");

        // Configurar DownloadListener para redirigir descargas (como el APK) al navegador del sistema
        webView.setDownloadListener(new android.webkit.DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setData(android.net.Uri.parse(url));
                    startActivity(intent);
                } catch (Exception e) {
                    Log.e(TAG, "Error iniciando descarga: " + url, e);
                    Toast.makeText(MainActivity.this, "Error al iniciar la descarga de la actualización", Toast.LENGTH_LONG).show();
                }
            }
        });
        
        // Enable file access & permissions
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        
        // Ensure cookies and mixed content work correctly across all Android versions
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }


        // WebApp client to ensure links stay in app
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                // Si es un enlace de Google Maps, lo abrimos en la app nativa del teléfono
                if (url.contains("maps.google") || url.contains("google.com/maps")) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        intent.setPackage("com.google.android.apps.maps");
                        startActivity(intent);
                        return true;
                    } catch (Exception e) {
                        try {
                            Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                            startActivity(fallback);
                            return true;
                        } catch (Exception ex) {
                            Log.e(TAG, "Error al abrir enlace de mapa: " + url, ex);
                        }
                    }
                }

                if (url.startsWith("http://") || url.startsWith("https://")) {
                    return false; // Load in WebView
                }
                // Handle tel:, mailto:, whatsapp: links externally
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    startActivity(intent);
                    return true;
                } catch (Exception e) {
                    Log.e(TAG, "Error handling external URL: " + url, e);
                    return true;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                swipeRefreshLayout.setRefreshing(false);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (BuildConfig.IS_DEV_BUILD && request != null && request.isForMainFrame()) {
                    Toast.makeText(MainActivity.this, "No se pudo conectar al servidor de pruebas. Revisa la URL.", Toast.LENGTH_LONG).show();
                }
            }
        });

        // Mantener pull-to-refresh desactivado para prevenir recargas accidentales
        swipeRefreshLayout.setEnabled(false);

        // Enable Geolocation inside WebView
        settings.setGeolocationEnabled(true);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback callback) {
                // Automatically grant Geolocation permissions to the WebView origin
                callback.invoke(origin, true, false);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // Concede automáticamente permisos de cámara/audio cuando el frontend HTML5 solicita getUserMedia
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    runOnUiThread(() -> {
                        try {
                            request.grant(request.getResources());
                        } catch (Exception e) {
                            Log.e(TAG, "Error concediendo permisos en WebChromeClient", e);
                        }
                    });
                }
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (uploadMessage != null) {
                    uploadMessage.onReceiveValue(null);
                    uploadMessage = null;
                }
                uploadMessage = filePathCallback;

                Intent intent = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    intent = fileChooserParams.createIntent();
                } else {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("image/*");
                }

                try {
                    startActivityForResult(intent, FILECHOOSER_RESULTCODE);
                } catch (Exception e) {
                    uploadMessage = null;
                    Toast.makeText(MainActivity.this, "Error al abrir cámara o galería", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });

        // Register the JS interface
        webView.addJavascriptInterface(new WebAppInterface(), "AndroidBridge");
    }

    private boolean checkAndRequestPermissions() {
        List<String> listPermissionsNeeded = new ArrayList<>();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            listPermissionsNeeded.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            listPermissionsNeeded.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            listPermissionsNeeded.add(Manifest.permission.CAMERA);
        }
        
        // Post notifications permission for Android 13+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }

        if (!listPermissionsNeeded.isEmpty()) {
            ActivityCompat.requestPermissions(this, listPermissionsNeeded.toArray(new String[0]), PERMISSION_REQUEST_CODE);
            return false;
        }

        // Standard permissions are already granted, let's request background if needed
        checkBackgroundLocationPermission();
        return true;
    }

    private void checkBackgroundLocationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                showBackgroundLocationRationaleDialog();
            }
        }
    }

    private void showBackgroundLocationRationaleDialog() {
        new AlertDialog.Builder(this)
                .setTitle("Permiso de ubicación en segundo plano")
                .setMessage("Para rastrear su ubicación en segundo plano cuando la pantalla esté apagada, seleccione \"Permitir todo el tiempo\" (Allow all the time) en la pantalla de configuración que aparecerá a continuación.")
                .setPositiveButton("Configurar", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            ActivityCompat.requestPermissions(MainActivity.this,
                                    new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION},
                                    BACKGROUND_PERMISSION_REQUEST_CODE);
                        }
                    }
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSION_REQUEST_CODE) {
            boolean allGranted = true;
            for (int res : grantResults) {
                if (res != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }
            if (allGranted) {
                Log.d(TAG, "Standard permissions granted. Checking background location.");
                checkBackgroundLocationPermission();
            } else {
                Toast.makeText(this, "Se requieren permisos de ubicación para el funcionamiento correcto de la app.", Toast.LENGTH_LONG).show();
            }
        } else if (requestCode == BACKGROUND_PERMISSION_REQUEST_CODE) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                Log.d(TAG, "Background location permission granted.");
            } else {
                Toast.makeText(this, "Para rastrear en segundo plano con pantalla apagada, configure el permiso en 'Permitir todo el tiempo'.", Toast.LENGTH_LONG).show();
            }
        }
    }

    // --- Javascript Interface Class ---
    public class WebAppInterface {
        @JavascriptInterface
        public void startGlobalTracking(String tecnicoNombre, String serverUrl) {
            startGlobalTracking(tecnicoNombre, serverUrl, "");
        }

        @JavascriptInterface
        public void startGlobalTracking(String tecnicoNombre, String serverUrl, String token) {
            Log.d(TAG, "JS triggered startGlobalTracking: " + tecnicoNombre + ", URL: " + serverUrl + ", hasToken: " + (token != null && !token.isEmpty()));
            runOnUiThread(() -> startGlobalTrackingService(tecnicoNombre, serverUrl, token));
        }

        @JavascriptInterface
        public String getDeviceInfo() {
            try {
                JSONObject obj = new JSONObject();
                String deviceId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
                String model = Build.MANUFACTURER + " " + Build.MODEL;
                int currentVersionCode = 3;
                String currentVersionName = "1.2.0";
                try {
                    currentVersionCode = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                    currentVersionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                } catch (Exception ignored) {}

                obj.put("device_id", deviceId);
                obj.put("model", model);
                obj.put("android_version", "Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
                obj.put("version_code", currentVersionCode);
                obj.put("version_name", currentVersionName);
                return obj.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(String apkUrl) {
            Log.d(TAG, "downloadAndInstallUpdate requested for URL: " + apkUrl);
            runOnUiThread(() -> startApkDownloadAndInstall(apkUrl));
        }

        @JavascriptInterface
        public void startTracking(String idVisita, String serverUrl) {
            startTracking(idVisita, serverUrl, "", "");
        }

        @JavascriptInterface
        public void startTracking(String idVisita, String serverUrl, String token, String tecnicoNombre) {
            Log.d(TAG, "JS triggered startTracking: " + idVisita + ", URL: " + serverUrl + ", tecnico: " + tecnicoNombre);
            runOnUiThread(() -> startTrackingService(idVisita, serverUrl, token, tecnicoNombre));
        }

        @JavascriptInterface
        public void stopTracking() {
            Log.d(TAG, "JS triggered stopTracking");
            runOnUiThread(() -> stopTrackingService());
        }

        @JavascriptInterface
        public void showSettings() {
            Log.d(TAG, "JS triggered showSettings");
            runOnUiThread(() -> {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                Uri uri = Uri.fromParts("package", getPackageName(), null);
                intent.setData(uri);
                startActivity(intent);
            });
        }

        @JavascriptInterface
        public void requestSingleLocation(final String tipo) {
            Log.d(TAG, "JS triggered requestSingleLocation for: " + tipo);
            runOnUiThread(() -> fetchSingleLocationAndSendBack(tipo));
        }

        private JSONObject readWifiSnapshotJson() {
            JSONObject obj = new JSONObject();
            try {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    obj.put("ok", false);
                    obj.put("error", "NO_LOCATION_PERMISSION");
                    obj.put("message", "Se requiere permiso de ubicación precisa para leer WiFi y BSSID.");
                    return obj;
                }

                WifiManager wifiManager = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wifiManager == null || !wifiManager.isWifiEnabled()) {
                    obj.put("ok", false);
                    obj.put("error", "WIFI_DISABLED");
                    obj.put("message", "El WiFi del teléfono está apagado.");
                    return obj;
                }

                WifiInfo wifiInfo = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    try {
                        ConnectivityManager cm = (ConnectivityManager) getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
                        if (cm != null) {
                            Network activeNet = cm.getActiveNetwork();
                            NetworkCapabilities caps = activeNet != null ? cm.getNetworkCapabilities(activeNet) : null;
                            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && caps.getTransportInfo() instanceof WifiInfo) {
                                wifiInfo = (WifiInfo) caps.getTransportInfo();
                            }
                        }
                    } catch (Exception ignored) {}
                }

                if (wifiInfo == null) {
                    wifiInfo = wifiManager.getConnectionInfo();
                }

                if (wifiInfo == null || (wifiInfo.getNetworkId() == -1 && wifiInfo.getRssi() <= -127)) {
                    obj.put("ok", false);
                    obj.put("error", "WIFI_DISCONNECTED");
                    obj.put("message", "El teléfono no está conectado a una red WiFi.");
                    return obj;
                }

                int rssi = wifiInfo.getRssi();
                if (rssi <= -127 || rssi >= 0) {
                    obj.put("ok", false);
                    obj.put("error", "INVALID_RSSI");
                    obj.put("message", "No se pudo obtener una lectura RSSI válida (" + rssi + " dBm).");
                    return obj;
                }

                String ssid = wifiInfo.getSSID();
                if (ssid != null) {
                    ssid = ssid.replace("\"", "").trim();
                    if ("<unknown ssid>".equalsIgnoreCase(ssid)) {
                        ssid = "";
                    }
                } else {
                    ssid = "";
                }

                String bssid = wifiInfo.getBSSID();
                if (bssid == null || "02:00:00:00:00:00".equals(bssid)) {
                    bssid = "";
                } else {
                    bssid = bssid.toUpperCase();
                }

                int freq = Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP ? wifiInfo.getFrequency() : 0;
                String band = freq >= 4900 ? "5GHz" : (freq >= 2400 ? "2.4GHz" : "");

                int pasos = Math.max(stepsAccelSinceLast, stepsHardwareSinceLast);
                long segPrev = lastWifiMeasurementMs > 0 ? Math.max(0, (System.currentTimeMillis() - lastWifiMeasurementMs) / 1000L) : 0L;

                obj.put("ok", true);
                obj.put("rssi_dbm", rssi);
                obj.put("ssid", ssid);
                obj.put("bssid", bssid);
                obj.put("frequency_mhz", freq);
                obj.put("band", band);
                obj.put("link_speed_mbps", wifiInfo.getLinkSpeed());
                obj.put("pasos_previos", pasos);
                obj.put("motion_score", Math.round(motionScoreSinceLast * 10.0) / 10.0);
                obj.put("segundos_previos", segPrev);
                return obj;
            } catch (Exception e) {
                Log.e(TAG, "Error leyendo señal WiFi en dBm", e);
                try {
                    obj.put("ok", false);
                    obj.put("error", "EXCEPTION");
                    obj.put("message", e.getMessage());
                } catch (Exception ignored) {}
                return obj;
            }
        }

        @JavascriptInterface
        public String getWifiSignalDbm() {
            return readWifiSnapshotJson().toString();
        }

        @JavascriptInterface
        public void resetMotionBaseline() {
            stepsAccelSinceLast = 0;
            stepsHardwareSinceLast = 0;
            motionScoreSinceLast = 0.0;
            lastWifiMeasurementMs = System.currentTimeMillis();
        }

        @JavascriptInterface
        public String getMotionStatus() {
            JSONObject obj = new JSONObject();
            try {
                int pasos = Math.max(stepsAccelSinceLast, stepsHardwareSinceLast);
                long seg = lastWifiMeasurementMs > 0 ? Math.max(0, (System.currentTimeMillis() - lastWifiMeasurementMs) / 1000L) : 0L;
                obj.put("pasos", pasos);
                obj.put("motion_score", Math.round(motionScoreSinceLast * 10.0) / 10.0);
                obj.put("segundos_desde_ultima", seg);
                obj.put("has_sensor", linearAccelSensor != null || accelSensor != null || stepDetectorSensor != null);
            } catch (Exception ignored) {}
            return obj.toString();
        }

        @JavascriptInterface
        public void openDevServerDialog() {
            if (BuildConfig.IS_DEV_BUILD) {
                runOnUiThread(() -> showDevServerUrlDialog(false));
            }
        }

        @JavascriptInterface
        public String startWifiZoneMeasurement(final String zoneName, final int durationMs) {
            final int dur = Math.max(2000, Math.min(10000, durationMs <= 0 ? 5000 : durationMs));
            final int totalTicks = Math.max(4, dur / 500);
            JSONObject initialCheck = readWifiSnapshotJson();
            if (!initialCheck.optBoolean("ok", false)) {
                try {
                    initialCheck.put("zona", zoneName != null ? zoneName : "");
                } catch (Exception ignored) {}
                final String errPayload = initialCheck.toString();
                runOnUiThread(() -> webView.evaluateJavascript(
                    "if(window.onWifiScanComplete){window.onWifiScanComplete(" + JSONObject.quote(errPayload) + ");}", null
                ));
                return "ERROR";
            }

            final int pasosPrevios = initialCheck.optInt("pasos_previos", 0);
            final double motionPrev = initialCheck.optDouble("motion_score", 0.0);
            final long segPrevios = initialCheck.optLong("segundos_previos", 0L);
            final boolean esPrimera = (lastWifiMeasurementMs == 0L);

            runOnUiThread(() -> {
                if (activeWifiScanRunnable != null) {
                    wifiScanHandler.removeCallbacks(activeWifiScanRunnable);
                    activeWifiScanRunnable = null;
                }

                final List<Integer> samples = new ArrayList<>();
                final String[] lastSsid = {initialCheck.optString("ssid", "")};
                final String[] lastBssid = {initialCheck.optString("bssid", "")};
                final String[] lastBand = {initialCheck.optString("band", "")};
                final int[] lastFreq = {initialCheck.optInt("frequency_mhz", 0)};
                final int[] lastSpeed = {initialCheck.optInt("link_speed_mbps", 0)};

                activeWifiScanRunnable = new Runnable() {
                    int tick = 0;

                    @Override
                    public void run() {
                        tick++;
                        JSONObject snap = readWifiSnapshotJson();
                        if (snap.optBoolean("ok", false)) {
                            int rssi = snap.optInt("rssi_dbm", -99);
                            samples.add(rssi);
                            if (!snap.optString("ssid", "").isEmpty()) lastSsid[0] = snap.optString("ssid", "");
                            if (!snap.optString("bssid", "").isEmpty()) lastBssid[0] = snap.optString("bssid", "");
                            if (!snap.optString("band", "").isEmpty()) lastBand[0] = snap.optString("band", "");
                            if (snap.optInt("frequency_mhz", 0) > 0) lastFreq[0] = snap.optInt("frequency_mhz", 0);
                            if (snap.optInt("link_speed_mbps", 0) > 0) lastSpeed[0] = snap.optInt("link_speed_mbps", 0);

                            try {
                                JSONObject prog = new JSONObject();
                                prog.put("zona", zoneName != null ? zoneName : "");
                                prog.put("tick", tick);
                                prog.put("total_ticks", totalTicks);
                                prog.put("progress_pct", Math.min(100, (tick * 100) / totalTicks));
                                prog.put("current_dbm", rssi);
                                prog.put("muestras", samples.size());
                                final String progStr = prog.toString();
                                webView.evaluateJavascript(
                                    "if(window.onWifiScanProgress){window.onWifiScanProgress(" + JSONObject.quote(progStr) + ");}", null
                                );
                            } catch (Exception ignored) {}
                        }

                        if (tick < totalTicks) {
                            wifiScanHandler.postDelayed(this, 500);
                        } else {
                            activeWifiScanRunnable = null;
                            JSONObject out = new JSONObject();
                            try {
                                if (samples.isEmpty()) {
                                    out.put("ok", false);
                                    out.put("zona", zoneName != null ? zoneName : "");
                                    out.put("error", "NO_SAMPLES");
                                    out.put("message", "Se perdió la señal WiFi durante los 5 segundos de muestreo.");
                                } else {
                                    int sum = 0;
                                    int min = Integer.MAX_VALUE;
                                    int max = Integer.MIN_VALUE;
                                    for (int v : samples) {
                                        sum += v;
                                        if (v < min) min = v;
                                        if (v > max) max = v;
                                    }
                                    int avg = Math.round((float) sum / samples.size());
                                    boolean movOk = esPrimera || pasosPrevios >= 4 || motionPrev >= 6.0 || segPrevios >= 15;

                                    out.put("ok", true);
                                    out.put("zona", zoneName != null ? zoneName : "");
                                    out.put("rssi_dbm", avg);
                                    out.put("dbm_min", min);
                                    out.put("dbm_max", max);
                                    out.put("muestras", samples.size());
                                    out.put("ssid", lastSsid[0]);
                                    out.put("bssid", lastBssid[0]);
                                    out.put("band", lastBand[0]);
                                    out.put("frequency_mhz", lastFreq[0]);
                                    out.put("link_speed_mbps", lastSpeed[0]);
                                    out.put("pasos_previos", pasosPrevios);
                                    out.put("motion_score", motionPrev);
                                    out.put("segundos_previos", segPrevios);
                                    out.put("movimiento_detectado", movOk);

                                    // Reiniciar contador de pasos para el siguiente ambiente
                                    stepsAccelSinceLast = 0;
                                    stepsHardwareSinceLast = 0;
                                    motionScoreSinceLast = 0.0;
                                    lastWifiMeasurementMs = System.currentTimeMillis();
                                }
                            } catch (Exception ex) {
                                Log.e(TAG, "Error finalizando scan WiFi", ex);
                            }
                            final String outStr = out.toString();
                            webView.evaluateJavascript(
                                "if(window.onWifiScanComplete){window.onWifiScanComplete(" + JSONObject.quote(outStr) + ");}", null
                            );
                        }
                    }
                };
                wifiScanHandler.post(activeWifiScanRunnable);
            });
            return "STARTED";
        }
    }

    private void fetchSingleLocationAndSendBack(final String tipo) {
        if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            checkAndRequestPermissions();
            return;
        }

        fusedLocationClient.getLastLocation()
            .addOnSuccessListener(this, location -> {
                if (location != null && (System.currentTimeMillis() - location.getTime() < 25000)) {
                    sendLocationToWebView(tipo, location.getLatitude(), location.getLongitude());
                } else {
                    LocationRequest singleRequest = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 0)
                            .setMaxUpdates(1)
                            .setDurationMillis(8000)
                            .build();

                    // LocationCallback con bandera para evitar ejecuciones duplicadas
                    class SafeLocationCallback extends LocationCallback {
                        public boolean finished = false;
                        @Override
                        public void onLocationResult(LocationResult locationResult) {
                            synchronized (this) {
                                if (!finished) {
                                    finished = true;
                                    if (locationResult != null && locationResult.getLastLocation() != null) {
                                        Location loc = locationResult.getLastLocation();
                                        sendLocationToWebView(tipo, loc.getLatitude(), loc.getLongitude());
                                    } else {
                                        fallbackToLocationManager(tipo);
                                    }
                                    fusedLocationClient.removeLocationUpdates(this);
                                }
                            }
                        }
                    }
                    final SafeLocationCallback callback = new SafeLocationCallback();

                    // Temporizador de seguridad de 4 segundos para FusedLocation
                    final android.os.Handler handler = new android.os.Handler(Looper.getMainLooper());
                    handler.postDelayed(() -> {
                        synchronized (callback) {
                            if (!callback.finished) {
                                callback.finished = true;
                                Log.d(TAG, "FusedLocation request timed out. Falling back to LocationManager.");
                                fusedLocationClient.removeLocationUpdates(callback);
                                fallbackToLocationManager(tipo);
                            }
                        }
                    }, 4000);

                    fusedLocationClient.requestLocationUpdates(singleRequest, callback, Looper.getMainLooper());
                }
            })
            .addOnFailureListener(e -> {
                fallbackToLocationManager(tipo);
            });
    }

    private void fallbackToLocationManager(final String tipo) {
        Log.d(TAG, "Falling back to LocationManager for single location");
        try {
            final android.location.LocationManager lm = (android.location.LocationManager) getSystemService(android.content.Context.LOCATION_SERVICE);
            if (lm != null) {
                Location gpsLoc = null;
                Location netLoc = null;
                if (lm.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER)) {
                    gpsLoc = lm.getLastKnownLocation(android.location.LocationManager.GPS_PROVIDER);
                }
                if (lm.isProviderEnabled(android.location.LocationManager.NETWORK_PROVIDER)) {
                    netLoc = lm.getLastKnownLocation(android.location.LocationManager.NETWORK_PROVIDER);
                }

                Location bestLocation = null;
                if (gpsLoc != null && netLoc != null) {
                    bestLocation = (gpsLoc.getTime() > netLoc.getTime()) ? gpsLoc : netLoc;
                } else {
                    bestLocation = (gpsLoc != null) ? gpsLoc : netLoc;
                }

                // If last known location is very fresh (less than 20 seconds), use it immediately
                if (bestLocation != null && (System.currentTimeMillis() - bestLocation.getTime() < 20000)) {
                    sendLocationToWebView(tipo, bestLocation.getLatitude(), bestLocation.getLongitude());
                    return;
                }

                // Request updates from both providers simultaneously
                final android.location.LocationListener oneTimeListener = new android.location.LocationListener() {
                    private boolean hasSent = false;
                    @Override
                    public void onLocationChanged(@NonNull Location loc) {
                        synchronized (this) {
                            if (!hasSent) {
                                hasSent = true;
                                sendLocationToWebView(tipo, loc.getLatitude(), loc.getLongitude());
                                lm.removeUpdates(this);
                            }
                        }
                    }
                    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
                    @Override public void onProviderEnabled(String provider) {}
                    @Override public void onProviderDisabled(String provider) {}
                };

                boolean requested = false;
                if (lm.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER)) {
                    lm.requestLocationUpdates(android.location.LocationManager.GPS_PROVIDER, 0, 0, oneTimeListener, Looper.getMainLooper());
                    requested = true;
                }
                if (lm.isProviderEnabled(android.location.LocationManager.NETWORK_PROVIDER)) {
                    lm.requestLocationUpdates(android.location.LocationManager.NETWORK_PROVIDER, 0, 0, oneTimeListener, Looper.getMainLooper());
                    requested = true;
                }

                if (!requested) {
                    runOnUiThread(() -> webView.evaluateJavascript("alert('Active la ubicación de su teléfono.');", null));
                }
            } else {
                runOnUiThread(() -> webView.evaluateJavascript("alert('Active la ubicación de su teléfono.');", null));
            }
        } catch (SecurityException se) {
            Log.e(TAG, "SecurityException in fallbackToLocationManager: " + se.getMessage());
        } catch (Exception ex) {
            Log.e(TAG, "Error in fallbackToLocationManager: " + ex.getMessage());
        }
    }

    private void sendLocationToWebView(String tipo, double lat, double lon) {
        String jsCode = String.format("javascript:if(window.recibirUbicacionNativa){window.recibirUbicacionNativa('%s', %s, %s);}", 
                tipo, String.valueOf(lat), String.valueOf(lon));
        runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                webView.evaluateJavascript(jsCode, null);
            } else {
                webView.loadUrl(jsCode);
            }
        });
    }

    private void checkBatteryOptimizations() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(intent);
                }
            } catch (Exception e) {
                Log.e(TAG, "Error requesting ignore battery optimization: " + e.getMessage());
            }
        }
    }

    public void startGlobalTrackingService(String tecnicoNombre, String serverUrl) {
        startGlobalTrackingService(tecnicoNombre, serverUrl, "");
    }

    public void startGlobalTrackingService(String tecnicoNombre, String serverUrl, String token) {
        checkBatteryOptimizations();
        
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            checkAndRequestPermissions();
            return;
        }

        String deviceId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        String deviceModel = Build.MANUFACTURER + " " + Build.MODEL;
        String versionName = "1.2.0";
        try {
            versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {}

        Intent serviceIntent = new Intent(this, LocationService.class);
        serviceIntent.putExtra("tecnico_nombre", tecnicoNombre);
        serviceIntent.putExtra("server_url", serverUrl);
        serviceIntent.putExtra("auth_token", token);
        serviceIntent.putExtra("device_id", deviceId);
        serviceIntent.putExtra("device_model", deviceModel);
        serviceIntent.putExtra("version_app", versionName);
        serviceIntent.putExtra("id_visita", "");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent);
        } else {
            startService(serviceIntent);
        }
        Log.d(TAG, "Global foreground location service started for tecnico: " + tecnicoNombre + ", deviceId: " + deviceId);
    }

    private void startApkDownloadAndInstall(String apkUrl) {
        try {
            if (apkUrl == null || apkUrl.isEmpty()) return;
            String fullUrl = apkUrl;
            if (apkUrl.startsWith("/")) {
                String baseUrl = getString(R.string.server_url);
                fullUrl = (baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl) + apkUrl;
            }

            Toast.makeText(this, "Descargando actualización en segundo plano...", Toast.LENGTH_LONG).show();

            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(fullUrl));
            request.setTitle("Actualización Futurity Atlas");
            request.setDescription("Descargando nueva versión...");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);

            File destination = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "futurity_update.apk");
            if (destination.exists()) {
                destination.delete();
            }
            request.setDestinationUri(Uri.fromFile(destination));

            final DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                final long downloadId = dm.enqueue(request);

                BroadcastReceiver onComplete = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                        if (id == downloadId) {
                            try {
                                unregisterReceiver(this);
                            } catch (Exception ignored) {}

                            launchApkInstaller(destination);
                        }
                    }
                };

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    registerReceiver(onComplete, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), Context.RECEIVER_EXPORTED);
                } else {
                    registerReceiver(onComplete, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Error starting APK download: " + e.getMessage(), e);
            try {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl));
                startActivity(browserIntent);
            } catch (Exception ignored) {}
        }
    }

    private void launchApkInstaller(File apkFile) {
        try {
            if (!apkFile.exists()) {
                Toast.makeText(this, "Error: archivo de instalación no encontrado.", Toast.LENGTH_SHORT).show();
                return;
            }

            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                Uri contentUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", apkFile);
                installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } else {
                installIntent.setDataAndType(Uri.fromFile(apkFile), "application/vnd.android.package-archive");
            }

            Toast.makeText(this, "Instalando actualización...", Toast.LENGTH_SHORT).show();
            startActivity(installIntent);
        } catch (Exception e) {
            Log.e(TAG, "Error launching APK installer: " + e.getMessage(), e);
            Toast.makeText(this, "Error al abrir instalador: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    public void startTrackingService(String idVisita, String serverUrl) {
        startTrackingService(idVisita, serverUrl, "", "");
    }

    public void startTrackingService(String idVisita, String serverUrl, String token, String tecnicoNombre) {
        checkBatteryOptimizations();
        
        // Double check permissions
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            checkAndRequestPermissions();
            return;
        }

        String deviceId = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        String deviceModel = Build.MANUFACTURER + " " + Build.MODEL;
        String versionName = "1.2.0";
        try {
            versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {}

        Intent serviceIntent = new Intent(this, LocationService.class);
        serviceIntent.putExtra("id_visita", idVisita);
        serviceIntent.putExtra("server_url", serverUrl);
        serviceIntent.putExtra("auth_token", token);
        serviceIntent.putExtra("tecnico_nombre", tecnicoNombre);
        serviceIntent.putExtra("device_id", deviceId);
        serviceIntent.putExtra("device_model", deviceModel);
        serviceIntent.putExtra("version_app", versionName);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent);
        } else {
            startService(serviceIntent);
        }
        Log.d(TAG, "Foreground location service started for visita: " + idVisita + ", tecnico: " + tecnicoNombre);
    }

    public void stopTrackingService() {
        Intent serviceIntent = new Intent(this, LocationService.class);
        stopService(serviceIntent);
        Log.d(TAG, "Foreground location service stopped from WebView trigger");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILECHOOSER_RESULTCODE) {
            if (uploadMessage == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK) {
                if (data != null) {
                    String dataString = data.getDataString();
                    if (dataString != null) {
                        results = new Uri[]{Uri.parse(dataString)};
                    } else if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    }
                }
            }
            uploadMessage.onReceiveValue(results);
            uploadMessage = null;
        }
    }
}
