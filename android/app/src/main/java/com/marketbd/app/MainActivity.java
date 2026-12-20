package com.marketbd.app;

import android.Manifest;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PathMeasure;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.style.MetricAffectingSpan;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.LinearInterpolator;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;
import com.google.firebase.messaging.FirebaseMessaging;

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends AppCompatActivity {

    private static final String TARGET_URL = "https://marketbd.net/";
    private static final String APP_USER_AGENT_SUFFIX = " MarketBDAndroidApp/2.6.0";
    private static final long LOAD_WATCHDOG_TIMEOUT_MS = 22000L; // 22s generous cold-start allowance before fallback/retry
    private static final long RESUME_RELOAD_THRESHOLD_MS = 10 * 60 * 1000L; // 10 minutes
    private static final int MAX_AUTO_RETRIES = 3;

    private WebView webView;
    private SwipeRefreshLayout swipeRefreshLayout;
    private FrameLayout loadingOverlay;
    private MarketBdSignatureSplashView nativeSplashView;
    private TextView loadingStatusText;
    private Button retryButton;
    private Button skipIntroButton;
    private ProgressBar loadingSpinner;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable loadWatchdogRunnable;
    private Runnable autoRetryRunnable;
    private Runnable periodicHealthRetryRunnable;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean pageRenderedSuccessfully = false;
    private boolean nativeSplashCompleted = false;
    private boolean isLoadFailedState = false;
    private boolean mainFrameErrorTriggered = false;
    private boolean triedCacheFallback = false;
    private int autoRetryCount = 0;

    private ValueCallback<Uri[]> filePathCallback;
    private Uri cameraImageUri;
    private String currentCameraPhotoPath;
    private WebChromeClient.FileChooserParams pendingFileChooserParams;
    private boolean pendingPreferCamera = false;
    private final List<PermissionRequest> pendingWebPermissionRequests = new ArrayList<>();
    private boolean awaitingMediaPermissionResult = false;
    private boolean isChatScreenProtected = false;
    private long pausedAtMs = 0;
    private long activeApkDownloadId = -1L;
    private long nativeSplashStartedAtMs = 0L;
    private String pendingPushRoute = null;
    private String pendingRetrievedOtp = "";
    private long pendingRetrievedOtpAtMs = 0L;
    private static final long PENDING_OTP_TTL_MS = 3 * 60 * 1000L;
    private Dialog exitConfirmDialog = null;

    private final BroadcastReceiver apkDownloadReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                return;
            }
            long completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
            if (completedId == -1L || completedId != activeApkDownloadId) {
                return;
            }
            activeApkDownloadId = -1L;
            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) return;

            DownloadManager.Query query = new DownloadManager.Query();
            query.setFilterById(completedId);
            try (Cursor cursor = dm.query(query)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
                    int status = statusIdx >= 0 ? cursor.getInt(statusIdx) : -1;
                    if (status == DownloadManager.STATUS_SUCCESSFUL) {
                        Uri downloadedUri = dm.getUriForDownloadedFile(completedId);
                        if (downloadedUri != null) {
                            Toast.makeText(
                                    MainActivity.this,
                                    "Download \u09ab\u09cb\u09b2\u09cd\u09a1\u09be\u09b0\u09c7 APK \u09b8\u09c7\u09ad \u09b9\u09af\u09bc\u09c7\u099b\u09c7! \u0987\u09a8\u09b8\u09cd\u099f\u09b2\u09be\u09b0 \u099a\u09be\u09b2\u09c1 \u09b9\u099a\u09cd\u099b\u09c7...",
                                    Toast.LENGTH_LONG
                            ).show();
                            Intent installIntent = new Intent(Intent.ACTION_VIEW);
                            installIntent.setDataAndType(downloadedUri, "application/vnd.android.package-archive");
                            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            try {
                                startActivity(installIntent);
                            } catch (Exception ignored) {
                            }
                        }
                    } else {
                        Toast.makeText(
                                MainActivity.this,
                                "APK \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u09b8\u09ae\u09cd\u09aa\u09a8\u09cd\u09a8 \u09b9\u09af\u09bc\u09a8\u09bf\u0964 \u09aa\u09c1\u09a8\u09b0\u09be\u09af\u09bc \u099a\u09c7\u09b7\u09cd\u099f\u09be \u0995\u09b0\u09c1\u09a8\u0964",
                                Toast.LENGTH_LONG
                        ).show();
                    }
                }
            } catch (Exception ignored) {
            }
        }
    };

    private final BroadcastReceiver smsRetrieverReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction())) {
                return;
            }
            Bundle extras = intent.getExtras();
            if (extras == null) return;
            Object statusObj = extras.get(SmsRetriever.EXTRA_STATUS);
            if (!(statusObj instanceof Status)) return;
            Status status = (Status) statusObj;
            if (status.getStatusCode() == CommonStatusCodes.SUCCESS) {
                String message = extras.getString(SmsRetriever.EXTRA_SMS_MESSAGE);
                if (message != null) {
                    Matcher matcher = Pattern.compile("(?<!\\d)(\\d{6})(?!\\d)").matcher(message);
                    if (matcher.find()) {
                        final String otp = matcher.group(1);
                        if (otp != null && otp.length() == 6) {
                            pendingRetrievedOtp = otp;
                            pendingRetrievedOtpAtMs = System.currentTimeMillis();
                            mainHandler.post(() -> {
                                if (webView != null) {
                                    webView.evaluateJavascript(
                                            "window.__onMarketBdAndroidOtp && window.__onMarketBdAndroidOtp('" + otp + "');",
                                            null
                                    );
                                }
                            });
                        }
                    }
                }
            }
        }
    };

    private class SmsRetrieverBridge {
        @JavascriptInterface
        public void startSmsRetriever() {
            mainHandler.post(() -> {
                try {
                    if (System.currentTimeMillis() - pendingRetrievedOtpAtMs > PENDING_OTP_TTL_MS) {
                        pendingRetrievedOtp = "";
                        pendingRetrievedOtpAtMs = 0L;
                    }
                    SmsRetriever.getClient(MainActivity.this)
                            .startSmsRetriever()
                            .addOnFailureListener(e -> {
                            });
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public String consumePendingOtp() {
            if (pendingRetrievedOtp != null && !pendingRetrievedOtp.isEmpty()) {
                if (System.currentTimeMillis() - pendingRetrievedOtpAtMs <= PENDING_OTP_TTL_MS) {
                    String otp = pendingRetrievedOtp;
                    pendingRetrievedOtp = "";
                    pendingRetrievedOtpAtMs = 0L;
                    return otp;
                }
                pendingRetrievedOtp = "";
                pendingRetrievedOtpAtMs = 0L;
            }
            return "";
        }

        @JavascriptInterface
        public boolean isSupported() {
            return true;
        }
    }

    private class PushBridge {
        private static final String PREFS_NAME = "marketbd_push_prefs";

        @JavascriptInterface
        public void syncUserSession(String userId, String phone, String email, String role) {
            try {
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                prefs.edit()
                        .putString("user_id", userId != null ? userId : "")
                        .putString("user_phone", phone != null ? phone : "")
                        .putString("user_email", email != null ? email : "")
                        .putString("user_role", role != null ? role : "buyer")
                        .apply();

                MarketBdPushSyncJobService.schedulePeriodicSync(MainActivity.this);

                try {
                    FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                        if (task.isSuccessful() && task.getResult() != null) {
                            String tok = task.getResult();
                            prefs.edit().putString("fcm_token", tok).apply();
                            if (userId != null && !userId.isEmpty()) {
                                new Thread(() -> MarketBdFirebaseMessagingService.registerTokenOnBackend(
                                        tok, userId, phone, email, role
                                )).start();
                            }
                        }
                    });
                } catch (Throwable ignored) {
                }
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public String getPushToken() {
            try {
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                return prefs.getString("fcm_token", "");
            } catch (Exception ignored) {
                return "";
            }
        }

        @JavascriptInterface
        public void showLocalNotification(String title, String body, String route, String dedupKey) {
            mainHandler.post(() -> NotificationHelper.showNotification(
                    MainActivity.this,
                    title,
                    body,
                    route,
                    dedupKey
            ));
        }
    }

    private class MediaSecurityBridge {
        @JavascriptInterface
        public boolean hasAudioPermission() {
            return ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                    == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public boolean hasCameraPermission() {
            return ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                    == PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void requestMediaPermissions(final boolean includeCamera) {
            mainHandler.post(() -> {
                List<String> needed = new ArrayList<>();
                if (!hasAudioPermission()) {
                    needed.add(Manifest.permission.RECORD_AUDIO);
                }
                if (includeCamera && !hasCameraPermission()) {
                    needed.add(Manifest.permission.CAMERA);
                }
                if (needed.isEmpty()) {
                    notifyJsMediaPermissions(hasAudioPermission(), hasCameraPermission());
                    return;
                }
                if (!awaitingMediaPermissionResult) {
                    awaitingMediaPermissionResult = true;
                    mediaPermissionsLauncher.launch(needed.toArray(new String[0]));
                }
            });
        }

        @JavascriptInterface
        public void openAppSettings() {
            mainHandler.post(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.fromParts("package", getPackageName(), null));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void setSpeakerphoneOn(final boolean speakerOn) {
            mainHandler.post(() -> {
                try {
                    AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                    if (am != null) {
                        am.setMode(AudioManager.MODE_IN_COMMUNICATION);
                        am.setSpeakerphoneOn(speakerOn);
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void resetAudioMode() {
            mainHandler.post(() -> {
                try {
                    AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                    if (am != null) {
                        am.setSpeakerphoneOn(false);
                        am.setMode(AudioManager.MODE_NORMAL);
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void setChatScreenProtection(final boolean enabled) {
            mainHandler.post(() -> {
                // Global FLAG_SECURE stays enabled across the entire MarketBD app to block screenshots & screen recording
                isChatScreenProtected = true;
                getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
            });
        }
    }

    private void notifyJsMediaPermissions(boolean micGranted, boolean camGranted) {
        if (webView == null) return;
        mainHandler.post(() -> {
            if (webView != null) {
                String js = "window.__onMarketBdMediaPermissionResult && window.__onMarketBdMediaPermissionResult({mic:"
                        + micGranted + ",cam:" + camGranted + "});";
                webView.evaluateJavascript(js, null);
            }
        });
    }

    // Runtime CAMERA & RECORD_AUDIO permission launcher for WebRTC voice/video calls & camera capture
    private final ActivityResultLauncher<String[]> mediaPermissionsLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            grants -> {
                awaitingMediaPermissionResult = false;
                boolean camOk = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
                boolean micOk = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;

                notifyJsMediaPermissions(micOk, camOk);

                if (!pendingWebPermissionRequests.isEmpty()) {
                    List<PermissionRequest> requestsToResolve = new ArrayList<>(pendingWebPermissionRequests);
                    pendingWebPermissionRequests.clear();
                    for (PermissionRequest req : requestsToResolve) {
                        try {
                            String[] resources = req.getResources();
                            if (resources == null || resources.length == 0) {
                                req.deny();
                                continue;
                            }
                            boolean needsVideo = false;
                            boolean needsAudio = false;
                            for (String res : resources) {
                                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) needsVideo = true;
                                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) needsAudio = true;
                            }
                            boolean allSatisfied = (!needsVideo || camOk) && (!needsAudio || micOk);
                            if (allSatisfied) {
                                req.grant(resources);
                            } else {
                                req.deny();
                            }
                        } catch (Exception ignored) {
                        }
                    }
                }

                if (filePathCallback != null && pendingPreferCamera) {
                    WebChromeClient.FileChooserParams params = pendingFileChooserParams;
                    pendingFileChooserParams = null;
                    pendingPreferCamera = false;
                    if (camOk) {
                        launchCameraOrChooser(params, true);
                    } else {
                        Toast.makeText(
                                MainActivity.this,
                                "\u0995\u09cd\u09af\u09be\u09ae\u09c7\u09b0\u09be \u09a6\u09bf\u09af\u09bc\u09c7 \u099b\u09ac\u09bf \u09a4\u09c1\u09b2\u09a4\u09c7 \u0995\u09cd\u09af\u09be\u09ae\u09c7\u09b0\u09be \u09aa\u09be\u09b0\u09ae\u09bf\u09b6\u09a8 \u09aa\u09cd\u09b0\u09af\u09bc\u09cb\u099c\u09a8\u0964 \u0997\u09cd\u09af\u09be\u09b2\u09be\u09b0\u09bf \u09a5\u09c7\u0995\u09c7\u0993 \u099b\u09ac\u09bf \u09a6\u09bf\u09a4\u09c7 \u09aa\u09be\u09b0\u09ac\u09c7\u09a8\u0964",
                                Toast.LENGTH_LONG
                        ).show();
                        launchCameraOrChooser(params, false);
                    }
                } else {
                    pendingFileChooserParams = null;
                    pendingPreferCamera = false;
                }
            }
    );

    // Modern AndroidX ActivityResultLauncher for Camera/Gallery file selection
    private final ActivityResultLauncher<Intent> fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (filePathCallback == null) {
                    cameraImageUri = null;
                    currentCameraPhotoPath = null;
                    return;
                }

                Uri[] results = null;
                if (result.getResultCode() == Activity.RESULT_OK) {
                    Intent data = result.getData();
                    if (data != null) {
                        ClipData clipData = data.getClipData();
                        if (clipData != null && clipData.getItemCount() > 0) {
                            List<Uri> uriList = new ArrayList<>();
                            for (int i = 0; i < clipData.getItemCount(); i++) {
                                Uri itemUri = clipData.getItemAt(i).getUri();
                                if (itemUri != null) {
                                    uriList.add(itemUri);
                                }
                            }
                            if (!uriList.isEmpty()) {
                                results = uriList.toArray(new Uri[0]);
                            }
                        } else if (data.getData() != null) {
                            results = new Uri[]{data.getData()};
                        }
                    }

                    if (results == null && cameraImageUri != null && currentCameraPhotoPath != null) {
                        File cameraFile = new File(currentCameraPhotoPath);
                        if (cameraFile.exists() && cameraFile.length() > 0) {
                            results = new Uri[]{cameraImageUri};
                        }
                    }
                }

                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
                cameraImageUri = null;
                currentCameraPhotoPath = null;
            }
    );

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Global anti-screenshot & screen-recording protection across the entire Android app
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        NotificationHelper.ensureChannel(this);
        pendingPushRoute = extractPushRouteFromIntent(getIntent());

        // Root FrameLayout holds SwipeRefreshLayout(WebView) + fast native splash/retry overlay
        FrameLayout rootContainer = new FrameLayout(this);
        rootContainer.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // 1. Setup Pull-To-Refresh Layout
        swipeRefreshLayout = new SwipeRefreshLayout(this);
        swipeRefreshLayout.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // 2. Setup High-Performance Hardware-Accelerated WebView
        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        // Disable long-press text selection and image save callout globally inside WebView
        webView.setLongClickable(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setOnLongClickListener(v -> true);

        swipeRefreshLayout.addView(webView);
        rootContainer.addView(swipeRefreshLayout);

        // Build Native Splash / Loading Overlay (shown only during initial cold load)
        buildLoadingOverlay(rootContainer);
        setContentView(rootContainer);

        // Pull-to-refresh listener: force fresh revalidation only when user manually swipes down
        swipeRefreshLayout.setOnRefreshListener(() -> {
            String currentUrl = (webView != null && webView.getUrl() != null) ? webView.getUrl() : TARGET_URL;
            loadPage(currentUrl, true);
        });

        // Prevent pull-to-refresh conflict while scrolling inner page content
        webView.getViewTreeObserver().addOnScrollChangedListener(() -> {
            if (webView != null) {
                swipeRefreshLayout.setEnabled(webView.getScrollY() == 0);
            }
        });

        // 3. Configure Fast & Secure WebSettings (Allow HTTP Cache for hashed JS/CSS/Image bundles)
        WebSettings webSettings = webView.getSettings();
        webSettings.setJavaScriptEnabled(true);
        webSettings.setDomStorageEnabled(true);
        webSettings.setDatabaseEnabled(true);
        webSettings.setGeolocationEnabled(true);

        if (isNetworkAvailable()) {
            webSettings.setCacheMode(WebSettings.LOAD_DEFAULT);
        } else {
            webSettings.setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
        }

        // Security Hardening
        webSettings.setAllowFileAccess(false);
        webSettings.setAllowContentAccess(true);
        webSettings.setAllowFileAccessFromFileURLs(false);
        webSettings.setAllowUniversalAccessFromFileURLs(false);
        webSettings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webSettings.setSafeBrowsingEnabled(true);
        }

        // Layout & Viewport Configuration (match Desktop 1:1 scale & palette)
        webSettings.setSupportZoom(true);
        webSettings.setBuiltInZoomControls(false);
        webSettings.setDisplayZoomControls(false);
        webSettings.setUseWideViewPort(true);
        webSettings.setLoadWithOverviewMode(true);
        webSettings.setTextZoom(100);
        webSettings.setMediaPlaybackRequiresUserGesture(false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            webSettings.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            @SuppressWarnings("deprecation")
            int forceDarkOff = WebSettings.FORCE_DARK_OFF;
            webSettings.setForceDark(forceDarkOff);
        }

        String defaultUa = webSettings.getUserAgentString();
        webSettings.setUserAgentString(defaultUa + APP_USER_AGENT_SUFFIX);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Register Google SMS Retriever + Push Notification + Media/Security JS bridges
        webView.addJavascriptInterface(new SmsRetrieverBridge(), "MarketBDSmsRetriever");
        webView.addJavascriptInterface(new PushBridge(), "MarketBDPush");
        webView.addJavascriptInterface(new MediaSecurityBridge(), "MarketBDMedia");

        // 4. Setup WebViewClient with fast error recovery and watchdog cancellation
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request != null && request.getUrl() != null) {
                    return handleUrlRouting(view, request.getUrl());
                }
                return false;
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null) {
                    return handleUrlRouting(view, Uri.parse(url));
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                boolean isChromeErrorPage = url != null && (url.startsWith("chrome-error://") || "about:blank".equals(url));
                if (isChromeErrorPage || mainFrameErrorTriggered) {
                    return;
                }
                pageRenderedSuccessfully = true;
                isLoadFailedState = false;
                autoRetryCount = 0;
                triedCacheFallback = false;
                cancelLoadWatchdog();
                cancelAutoRetryTimers();
                hideLoadingOverlay();
                if (swipeRefreshLayout != null && swipeRefreshLayout.isRefreshing()) {
                    swipeRefreshLayout.setRefreshing(false);
                }
                CookieManager.getInstance().flush();
                dispatchPendingPushRoute();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    handleMainFrameLoadFailure();
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                super.onReceivedError(view, errorCode, description, failingUrl);
                if (failingUrl != null && failingUrl.equals(view.getUrl())) {
                    handleMainFrameLoadFailure();
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
                if (request != null && request.isForMainFrame() && errorResponse != null && errorResponse.getStatusCode() >= 500) {
                    handleMainFrameLoadFailure();
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
                handleMainFrameLoadFailure();
            }
        });

        // 5. Setup WebChromeClient with Progress-driven splash dismissal & File Chooser
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                super.onProgressChanged(view, newProgress);
                String currentUrl = view != null ? view.getUrl() : null;
                boolean isChromeError = currentUrl != null && currentUrl.startsWith("chrome-error://");
                if (newProgress >= 65 && !mainFrameErrorTriggered && !isChromeError) {
                    pageRenderedSuccessfully = true;
                    isLoadFailedState = false;
                    autoRetryCount = 0;
                    cancelLoadWatchdog();
                    cancelAutoRetryTimers();
                    hideLoadingOverlay();
                }
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;

                boolean wantsCapture = fileChooserParams != null && fileChooserParams.isCaptureEnabled();
                if (wantsCapture && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    pendingFileChooserParams = fileChooserParams;
                    pendingPreferCamera = true;
                    mediaPermissionsLauncher.launch(new String[]{Manifest.permission.CAMERA});
                    return true;
                }

                return launchCameraOrChooser(fileChooserParams, wantsCapture);
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (origin != null && (origin.startsWith("https://marketbd.net") || origin.startsWith("http://localhost") || origin.startsWith("https://localhost"))) {
                    callback.invoke(origin, true, false);
                } else {
                    callback.invoke(origin, false, false);
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null) return;
                runOnUiThread(() -> {
                    Uri origin = request.getOrigin();
                    String originStr = origin != null ? origin.toString() : "";
                    boolean trustedOrigin = originStr.isEmpty()
                            || originStr.startsWith("https://marketbd.net")
                            || originStr.startsWith("https://www.marketbd.net")
                            || originStr.startsWith("http://localhost")
                            || originStr.startsWith("https://localhost")
                            || originStr.startsWith("http://127.0.0.1");
                    if (!trustedOrigin) {
                        request.deny();
                        return;
                    }

                    String[] resources = request.getResources();
                    List<String> neededPermissions = new ArrayList<>();
                    if (resources != null) {
                        for (String res : resources) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                                    neededPermissions.add(Manifest.permission.CAMERA);
                                }
                            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                    neededPermissions.add(Manifest.permission.RECORD_AUDIO);
                                }
                            }
                        }
                    }
                    if (!neededPermissions.isEmpty()) {
                        pendingWebPermissionRequests.add(request);
                        if (!awaitingMediaPermissionResult) {
                            awaitingMediaPermissionResult = true;
                            mediaPermissionsLauncher.launch(neededPermissions.toArray(new String[0]));
                        }
                    } else {
                        request.grant(resources);
                    }
                });
            }
        });

        // 6. Native Android DownloadListener (saves APK directly into phone Downloads folder + triggers Install)
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) ->
                startApkOrFileDownload(url, userAgent, contentDisposition, mimetype)
        );

        ContextCompat.registerReceiver(
                this,
                apkDownloadReceiver,
                new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),
                ContextCompat.RECEIVER_EXPORTED
        );

        try {
            IntentFilter smsFilter = new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(smsRetrieverReceiver, smsFilter, SmsRetriever.SEND_PERMISSION, null, Context.RECEIVER_EXPORTED);
            } else {
                registerReceiver(smsRetrieverReceiver, smsFilter, SmsRetriever.SEND_PERMISSION, null);
            }
        } catch (Exception ignored) {
        }

        // 7. Modern AndroidX Back Navigation: delegate to in-app SPA / modal / lightbox stack before WebView history or Exit dialog
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    showExitConfirmationDialog();
                    return;
                }
                webView.evaluateJavascript(
                        "(function(){try{return typeof window.__handleMarketBdBack==='function'?Boolean(window.__handleMarketBdBack()):false;}catch(e){return false;}})();",
                        result -> {
                            boolean handledByJs = "true".equalsIgnoreCase(String.valueOf(result).trim());
                            if (handledByJs) {
                                return;
                            }
                            if (webView != null && webView.canGoBack()) {
                                webView.goBack();
                            } else {
                                showExitConfirmationDialog();
                            }
                        }
                );
            }
        });

        // 8. Request Android 13+ Notification Permission
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1001);
            }
        }

        // 9. Register real-time NetworkCallback so app self-recovers the instant data/Wi-Fi stabilizes
        registerNetworkRecoveryCallback();

        // 10. Initial Page Load using cache-resilient strategy (instant launch even on flaky connections)
        if (savedInstanceState == null) {
            loadPage(TARGET_URL, false);
        } else {
            webView.restoreState(savedInstanceState);
            nativeSplashCompleted = true;
            if (nativeSplashView != null) {
                nativeSplashView.jumpToSettled();
            }
            hideLoadingOverlay();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String route = extractPushRouteFromIntent(intent);
        if (route != null && !route.isEmpty()) {
            pendingPushRoute = route;
            if (pageRenderedSuccessfully) {
                dispatchPendingPushRoute();
            }
        }
    }

    private String extractPushRouteFromIntent(Intent intent) {
        if (intent == null) return null;
        String route = intent.getStringExtra(NotificationHelper.EXTRA_PUSH_ROUTE);
        if (route == null || route.trim().isEmpty()) {
            route = intent.getStringExtra("route");
        }
        if (route == null || route.trim().isEmpty()) {
            route = intent.getStringExtra("url");
        }
        return (route != null && !route.trim().isEmpty()) ? route.trim() : null;
    }

    private void dispatchPendingPushRoute() {
        if (webView == null || pendingPushRoute == null || pendingPushRoute.isEmpty()) return;
        final String routeToOpen = pendingPushRoute;
        pendingPushRoute = null;
        String escaped = routeToOpen.replace("\\", "\\\\").replace("'", "\\'");
        mainHandler.post(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('marketbd:navigate_notification', { detail: { url: '" + escaped + "' } }));",
                        null
                );
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    private void buildLoadingOverlay(FrameLayout parent) {
        nativeSplashStartedAtMs = System.currentTimeMillis();
        nativeSplashCompleted = false;
        isLoadFailedState = false;

        loadingOverlay = new FrameLayout(this);
        loadingOverlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        loadingOverlay.setBackgroundColor(Color.BLACK);

        // Full-screen Video-Matched Native Canvas (Pure White Slow-Motion Outline-to-Fill + Bouncing M + Mirror)
        nativeSplashView = new MarketBdSignatureSplashView(this);
        nativeSplashView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        loadingOverlay.addView(nativeSplashView);

        // Subtle Bottom Status & Action Container (hidden spinner during video intro so stage stays pure)
        LinearLayout bottomControls = new LinearLayout(this);
        bottomControls.setOrientation(LinearLayout.VERTICAL);
        bottomControls.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams bottomParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL
        );
        bottomParams.bottomMargin = dpToPx(36);
        int hPad = dpToPx(24);
        bottomControls.setPadding(hPad, dpToPx(8), hPad, dpToPx(8));

        loadingSpinner = new ProgressBar(this);
        loadingSpinner.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));
        LinearLayout.LayoutParams spinnerParams = new LinearLayout.LayoutParams(
                dpToPx(26), dpToPx(26)
        );
        spinnerParams.bottomMargin = dpToPx(8);
        loadingSpinner.setLayoutParams(spinnerParams);
        loadingSpinner.setVisibility(View.GONE);

        loadingStatusText = new TextView(this);
        loadingStatusText.setText("");
        loadingStatusText.setTextColor(Color.parseColor("#94A3B8"));
        loadingStatusText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        loadingStatusText.setIncludeFontPadding(true);
        loadingStatusText.setTextLocale(Locale.forLanguageTag("bn-BD"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            loadingStatusText.setLetterSpacing(0f);
        }
        loadingStatusText.setGravity(Gravity.CENTER);
        loadingStatusText.setVisibility(View.GONE);

        retryButton = new Button(this);
        retryButton.setVisibility(View.GONE);
        retryButton.setBackgroundColor(Color.WHITE);
        retryButton.setTextColor(Color.BLACK);
        retryButton.setPadding(dpToPx(20), dpToPx(10), dpToPx(20), dpToPx(10));
        applyBengaliText(retryButton, "\u09aa\u09c1\u09a8\u09b0\u09be\u09af\u09bc \u099a\u09c7\u09b7\u09cd\u099f\u09be \u0995\u09b0\u09c1\u09a8 (Retry)", true);
        LinearLayout.LayoutParams btnParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        btnParams.topMargin = dpToPx(14);
        retryButton.setLayoutParams(btnParams);
        retryButton.setOnClickListener(v -> loadPage(TARGET_URL, true));

        skipIntroButton = new Button(this);
        skipIntroButton.setBackgroundColor(Color.TRANSPARENT);
        skipIntroButton.setTextColor(Color.parseColor("#9CA3AF"));
        skipIntroButton.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        skipIntroButton.setPadding(dpToPx(18), dpToPx(8), dpToPx(18), dpToPx(8));
        skipIntroButton.setMinimumHeight(dpToPx(44));
        applyBengaliText(skipIntroButton, "\u09aa\u09cd\u09b0\u09ac\u09c7\u09b6 \u0995\u09b0\u09c1\u09a8 \u2192", false);
        skipIntroButton.setOnClickListener(v -> {
            nativeSplashCompleted = true;
            if (nativeSplashView != null) {
                nativeSplashView.jumpToSettled();
            }
            if (pageRenderedSuccessfully) {
                hideLoadingOverlay();
            } else {
                showLoadingState();
            }
        });

        bottomControls.addView(loadingSpinner);
        bottomControls.addView(loadingStatusText);
        bottomControls.addView(retryButton);
        bottomControls.addView(skipIntroButton);
        loadingOverlay.addView(bottomControls, bottomParams);
        parent.addView(loadingOverlay);

        nativeSplashView.startAnimation(() -> {
            nativeSplashCompleted = true;
            if (isLoadFailedState) return;
            if (pageRenderedSuccessfully) {
                hideLoadingOverlay();
            } else {
                showLoadingState();
            }
        });
    }

    private Typeface bengaliRegularTypeface;
    private Typeface bengaliBoldTypeface;

    private Typeface getBengaliTypeface(boolean bold) {
        if (bold && bengaliBoldTypeface != null) return bengaliBoldTypeface;
        if (!bold && bengaliRegularTypeface != null) return bengaliRegularTypeface;
        try {
            String assetPath = bold ? "fonts/NotoSansBengali-Bold.ttf" : "fonts/NotoSansBengali-Regular.ttf";
            Typeface loaded = Typeface.createFromAsset(getAssets(), assetPath);
            if (bold) {
                bengaliBoldTypeface = loaded;
            } else {
                bengaliRegularTypeface = loaded;
            }
            return loaded;
        } catch (Exception ignored) {
            return bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT;
        }
    }

    private static boolean isBengaliChar(char c) {
        return (c >= '\u0980' && c <= '\u09FF') || c == '\u0964' || c == '\u0965';
    }

    private static final class BengaliTypefaceSpan extends MetricAffectingSpan {
        private final Typeface typeface;

        BengaliTypefaceSpan(Typeface typeface) {
            this.typeface = typeface;
        }

        private void apply(TextPaint paint) {
            if (typeface != null) {
                paint.setTypeface(typeface);
            }
        }

        @Override
        public void updateDrawState(TextPaint tp) {
            apply(tp);
        }

        @Override
        public void updateMeasureState(TextPaint tp) {
            apply(tp);
        }
    }

    private void applyBengaliText(TextView view, String text, boolean bold) {
        if (view == null) return;
        view.setAllCaps(false);
        view.setTransformationMethod(null);
        view.setIncludeFontPadding(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            view.setLetterSpacing(0f);
        }
        view.setTextLocale(Locale.forLanguageTag("bn-BD"));
        Typeface bnTf = getBengaliTypeface(bold);
        view.setTypeface(bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        if (text == null || text.isEmpty()) {
            view.setText("");
            return;
        }
        SpannableString spannable = new SpannableString(text);
        int i = 0;
        int len = text.length();
        while (i < len) {
            if (isBengaliChar(text.charAt(i))) {
                int start = i;
                while (i < len && isBengaliChar(text.charAt(i))) {
                    i++;
                }
                spannable.setSpan(new BengaliTypefaceSpan(bnTf), start, i, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            } else {
                i++;
            }
        }
        view.setText(spannable, TextView.BufferType.SPANNABLE);
    }

    private int dpToPx(int dp) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                dp,
                getResources().getDisplayMetrics()
        ));
    }

    private void showLoadingState() {
        if (loadingOverlay == null) return;
        isLoadFailedState = false;
        loadingOverlay.setAlpha(1f);
        loadingOverlay.setVisibility(View.VISIBLE);
        if (retryButton != null) retryButton.setVisibility(View.GONE);
        if (nativeSplashCompleted) {
            if (loadingSpinner != null) loadingSpinner.setVisibility(View.VISIBLE);
            if (loadingStatusText != null) {
                loadingStatusText.setText("");
                loadingStatusText.setVisibility(View.GONE);
            }
            if (skipIntroButton != null) skipIntroButton.setVisibility(View.GONE);
        } else {
            if (loadingSpinner != null) loadingSpinner.setVisibility(View.GONE);
            if (loadingStatusText != null) {
                loadingStatusText.setText("");
                loadingStatusText.setVisibility(View.GONE);
            }
            if (skipIntroButton != null) skipIntroButton.setVisibility(View.VISIBLE);
        }
    }

    private void hideLoadingOverlay() {
        if (loadingOverlay == null || loadingOverlay.getVisibility() != View.VISIBLE) {
            return;
        }
        // Let the 7.8s native slow-motion intro finish cleanly before revealing the WebView
        if (!nativeSplashCompleted) {
            return;
        }
        long elapsed = Math.max(0L, System.currentTimeMillis() - nativeSplashStartedAtMs);
        if (webView != null) {
            try {
                webView.evaluateJavascript(
                        "window.__marketbdNativeIntroActive=true;window.__marketbdNativeIntroElapsed=" + elapsed + ";",
                        null
                );
            } catch (Exception ignored) {
            }
        }
        if (isLoadFailedState || mainFrameErrorTriggered) {
            return;
        }
        loadingOverlay.animate()
                .alpha(0f)
                .setDuration(350L)
                .setListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        if (loadingOverlay != null && !isLoadFailedState) {
                            loadingOverlay.setVisibility(View.GONE);
                            loadingOverlay.setAlpha(1f);
                        }
                    }
                })
                .start();
    }

    private void handleMainFrameLoadFailure() {
        cancelLoadWatchdog();
        mainFrameErrorTriggered = true;

        // First line of defense: try WebView HTTP/ServiceWorker cache fallback before surfacing any error
        if (!triedCacheFallback && webView != null) {
            triedCacheFallback = true;
            mainFrameErrorTriggered = false;
            webView.getSettings().setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
            String currentUrl = (webView.getUrl() != null && !webView.getUrl().startsWith("chrome-error://"))
                    ? webView.getUrl()
                    : TARGET_URL;
            startLoadWatchdog();
            webView.loadUrl(currentUrl);
            return;
        }

        // Second line of defense: silent exponential auto-retries so temporary DNS/CDN hiccups self-heal
        if (autoRetryCount < MAX_AUTO_RETRIES && webView != null) {
            autoRetryCount++;
            long backoffMs = 1500L * autoRetryCount;
            if (loadingOverlay != null && loadingOverlay.getVisibility() == View.VISIBLE) {
                if (loadingSpinner != null && nativeSplashCompleted) {
                    loadingSpinner.setVisibility(View.VISIBLE);
                }
                if (loadingStatusText != null) {
                    loadingStatusText.setText("");
                    loadingStatusText.setVisibility(View.GONE);
                }
            }
            cancelAutoRetryTimers();
            autoRetryRunnable = () -> loadPage(TARGET_URL, false);
            mainHandler.postDelayed(autoRetryRunnable, backoffMs);
            return;
        }

        // Surface interactive recovery UI & schedule background reconnect retry every 5s
        isLoadFailedState = true;
        nativeSplashCompleted = true;
        if (nativeSplashView != null) {
            nativeSplashView.jumpToSettled();
        }
        if (swipeRefreshLayout != null && swipeRefreshLayout.isRefreshing()) {
            swipeRefreshLayout.setRefreshing(false);
        }
        if (loadingOverlay != null) {
            loadingOverlay.animate().cancel();
            loadingOverlay.setAlpha(1f);
            loadingOverlay.setVisibility(View.VISIBLE);
        }
        if (loadingSpinner != null) loadingSpinner.setVisibility(View.GONE);
        if (skipIntroButton != null) skipIntroButton.setVisibility(View.GONE);
        if (retryButton != null) retryButton.setVisibility(View.VISIBLE);
        if (loadingStatusText != null) {
            loadingStatusText.setVisibility(View.VISIBLE);
            loadingStatusText.setText(isNetworkAvailable()
                    ? "Connection timed out. Auto-retrying or tap Retry."
                    : "No internet connection. Tap Retry once online.");
        }
        scheduleBackgroundRecoveryRetry();
    }

    /**
     * Custom hardware-accelerated View rendering MarketBD's original 6.6s slow-motion signature choreography:
     *   - Deep #000000 stage with subtle radial crimson ambient glow
     *   - Act 1 (0.00 -> 0.40): Tracking-condense white "Welcome to" + symmetric center-outward horizon beam
     *   - Act 2 (0.12 -> 0.52): Twin rotating Red (#E50914) + White (#FFFFFF) orbital emblem arcs framing
     *                           the 2x Crimson Red "M" arriving smoothly from depth (1.48x -> 1.0x)
     *   - Act 3 (0.34 -> 0.82): Progressive per-letter white vector etching -> solid white fill on "arketBD"
     *   - Act 4 (0.74 -> 1.00): Bi-color Red+White baseline horizon gleam & synchronized floor mirror reflection
     */
    private static final class MarketBdSignatureSplashView extends View {
        private static final String WORDMARK = "MarketBD";
        private static final String OFFICIAL_SLOGAN = "Buy, Sell & Exchange with Trust";
        private static final long LOGO_DURATION_MS = 6600L;
        private static final long ANIM_DURATION_MS = 8400L;
        private static final long HOLD_DURATION_MS = 1150L;
        private static final int BRAND_RED = Color.parseColor("#E50914");

        private final Paint ambientGlowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint welcomePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint sloganPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint mFillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint horizonBeamPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint arcRedPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint arcWhitePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint seamGlowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint reflectionMaskPaint = new Paint(Paint.ANTI_ALIAS_FLAG);

        private final Path[] charPaths = new Path[WORDMARK.length()];
        private final float[] charPathLengths = new float[WORDMARK.length()];
        private final float[] charXs = new float[WORDMARK.length()];
        private final RectF arcRect = new RectF();
        private final Path reusableDstPath = new Path();
        private final PathMeasure reusablePm = new PathMeasure();

        private ValueAnimator progressAnimator;
        private float animProgress = 0f;
        private float wordWidth = 0f;
        private float capHeight = 0f;
        private float mAdvance = 0f;
        private float strokeBasePx = 3f;
        private float density = 2f;
        private boolean geometryReady = false;
        private Shader ambientGlowShader;
        private Shader seamGlowShader;
        private Shader reflectionMaskShader;
        private float maskTopY = -1f;
        private float maskBottomY = -1f;

        MarketBdSignatureSplashView(Context context) {
            super(context);
            density = context.getResources().getDisplayMetrics().density;
            strokeBasePx = Math.max(2f, 1.55f * density);

            Typeface welcomeTf = Typeface.create("sans-serif-medium", Typeface.NORMAL);
            welcomePaint.setColor(Color.WHITE);
            welcomePaint.setTypeface(welcomeTf);
            welcomePaint.setTextAlign(Paint.Align.CENTER);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                welcomePaint.setLetterSpacing(0.38f);
            }
            welcomePaint.setTextSize(TypedValue.applyDimension(
                    TypedValue.COMPLEX_UNIT_SP, 22, context.getResources().getDisplayMetrics()));

            sloganPaint.setColor(Color.WHITE);
            sloganPaint.setTypeface(welcomeTf);
            sloganPaint.setTextAlign(Paint.Align.CENTER);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                sloganPaint.setLetterSpacing(0.32f);
            }
            sloganPaint.setTextSize(TypedValue.applyDimension(
                    TypedValue.COMPLEX_UNIT_SP, 15, context.getResources().getDisplayMetrics()));

            Typeface heavyTf = Typeface.create("sans-serif-black", Typeface.BOLD);
            fillPaint.setColor(Color.WHITE);
            fillPaint.setStyle(Paint.Style.FILL);
            fillPaint.setTypeface(heavyTf);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                fillPaint.setLetterSpacing(-0.02f);
            }

            mFillPaint.setColor(BRAND_RED);
            mFillPaint.setStyle(Paint.Style.FILL);
            mFillPaint.setTypeface(heavyTf);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                mFillPaint.setLetterSpacing(-0.02f);
            }

            strokePaint.setColor(Color.WHITE);
            strokePaint.setStyle(Paint.Style.STROKE);
            strokePaint.setStrokeJoin(Paint.Join.ROUND);
            strokePaint.setStrokeCap(Paint.Cap.ROUND);
            strokePaint.setStrokeWidth(strokeBasePx);

            horizonBeamPaint.setColor(Color.WHITE);
            horizonBeamPaint.setStyle(Paint.Style.STROKE);
            horizonBeamPaint.setStrokeCap(Paint.Cap.ROUND);
            horizonBeamPaint.setStrokeWidth(Math.max(2f, 1.5f * density));

            arcRedPaint.setColor(BRAND_RED);
            arcRedPaint.setStyle(Paint.Style.STROKE);
            arcRedPaint.setStrokeCap(Paint.Cap.ROUND);
            arcRedPaint.setStrokeWidth(Math.max(2.6f, 2.2f * density));

            arcWhitePaint.setColor(Color.WHITE);
            arcWhitePaint.setStyle(Paint.Style.STROKE);
            arcWhitePaint.setStrokeCap(Paint.Cap.ROUND);
            arcWhitePaint.setStrokeWidth(Math.max(2.1f, 1.75f * density));

            seamGlowPaint.setStyle(Paint.Style.STROKE);
            seamGlowPaint.setStrokeCap(Paint.Cap.ROUND);
            seamGlowPaint.setStrokeWidth(Math.max(1.8f, 1.4f * density));

            for (int i = 0; i < WORDMARK.length(); i++) {
                charPaths[i] = new Path();
            }
        }

        void startAnimation(final Runnable onComplete) {
            stopAnimation();
            animProgress = 0f;
            progressAnimator = ValueAnimator.ofFloat(0f, 1f);
            progressAnimator.setDuration(ANIM_DURATION_MS);
            progressAnimator.setInterpolator(new LinearInterpolator());
            progressAnimator.addUpdateListener(animation -> {
                animProgress = (float) animation.getAnimatedValue();
                invalidate();
            });
            progressAnimator.addListener(new AnimatorListenerAdapter() {
                private boolean cancelled = false;

                @Override
                public void onAnimationCancel(Animator animation) {
                    cancelled = true;
                }

                @Override
                public void onAnimationEnd(Animator animation) {
                    if (cancelled || onComplete == null) return;
                    postDelayed(onComplete, HOLD_DURATION_MS);
                }
            });
            progressAnimator.start();
        }

        void jumpToSettled() {
            stopAnimation();
            animProgress = 1f;
            invalidate();
        }

        void stopAnimation() {
            if (progressAnimator != null) {
                progressAnimator.cancel();
                progressAnimator = null;
            }
        }

        @Override
        protected void onSizeChanged(int w, int h, int oldw, int oldh) {
            super.onSizeChanged(w, h, oldw, oldh);
            if (w <= 0 || h <= 0) return;

            float targetWidth = w * 0.92f;
            float testSize = Math.min(w * 0.24f, 128f * density);
            fillPaint.setTextSize(testSize);
            float measured = fillPaint.measureText(WORDMARK);
            if (measured > targetWidth && measured > 0f) {
                testSize = testSize * (targetWidth / measured);
                fillPaint.setTextSize(testSize);
                measured = fillPaint.measureText(WORDMARK);
            }
            mFillPaint.setTextSize(testSize);
            wordWidth = measured;
            mAdvance = fillPaint.measureText(WORDMARK, 0, 1);

            android.graphics.Rect bounds = new android.graphics.Rect();
            fillPaint.getTextBounds("M", 0, 1, bounds);
            capHeight = Math.max(testSize * 0.72f, bounds.height());

            for (int i = 0; i < WORDMARK.length(); i++) {
                charXs[i] = (i == 0) ? 0f : fillPaint.measureText(WORDMARK, 0, i);
                charPaths[i].reset();
                fillPaint.getTextPath(WORDMARK, i, i + 1, charXs[i], 0f, charPaths[i]);

                reusablePm.setPath(charPaths[i], false);
                float totalLen = 0f;
                do {
                    totalLen += reusablePm.getLength();
                } while (reusablePm.nextContour());
                charPathLengths[i] = totalLen;
            }

            ambientGlowShader = new RadialGradient(
                    w * 0.46f,
                    h * 0.48f,
                    Math.max(w, h) * 0.56f,
                    new int[]{Color.argb(38, 229, 9, 20), Color.argb(12, 0, 0, 0), Color.BLACK},
                    new float[]{0f, 0.52f, 1f},
                    Shader.TileMode.CLAMP
            );
            ambientGlowPaint.setShader(ambientGlowShader);

            seamGlowShader = new LinearGradient(
                    0f,
                    0f,
                    Math.max(1f, wordWidth),
                    0f,
                    new int[]{
                            Color.argb(242, 229, 9, 20),
                            Color.argb(242, 229, 9, 20),
                            Color.argb(217, 255, 255, 255),
                            Color.argb(38, 255, 255, 255)
                    },
                    new float[]{0f, 0.18f, 0.32f, 1f},
                    Shader.TileMode.CLAMP
            );
            seamGlowPaint.setShader(seamGlowShader);

            // Fit slogan cleanly within screen width with target tracking
            float maxSloganWidth = w * 0.90f;
            float baseSloganSize = TypedValue.applyDimension(
                    TypedValue.COMPLEX_UNIT_SP, 15, getResources().getDisplayMetrics());
            sloganPaint.setTextSize(baseSloganSize);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                sloganPaint.setLetterSpacing(0.14f);
            }
            float sloganW = sloganPaint.measureText(OFFICIAL_SLOGAN);
            if (sloganW > maxSloganWidth && sloganW > 0f) {
                sloganPaint.setTextSize(baseSloganSize * (maxSloganWidth / sloganW));
            }

            geometryReady = true;
            reflectionMaskShader = null;
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            canvas.drawColor(Color.BLACK);
            if (!geometryReady) return;

            float w = getWidth();
            float h = getHeight();
            canvas.drawRect(0f, 0f, w, h, ambientGlowPaint);

            float elapsedMs = animProgress * ANIM_DURATION_MS;
            float logoP = clamp01(elapsedMs / (float) LOGO_DURATION_MS);

            float wordLeftX = (w - wordWidth) * 0.5f;
            float baselineY = h * 0.49f;

            // 1. Crisp White "Welcome to" with tracking condense reveal above MarketBD
            float welcomeFrac = easeOutCubic(clamp01(logoP / 0.23f));
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                welcomePaint.setLetterSpacing(lerp(0.38f, 0.18f, welcomeFrac));
            }
            float welcomeDropY = lerp(6f * density, 0f, welcomeFrac);
            welcomePaint.setAlpha(Math.round(255f * welcomeFrac));
            float welcomeY = baselineY - capHeight * 1.72f - 18f * density + welcomeDropY;
            canvas.drawText("Welcome to", w * 0.5f, welcomeY, welcomePaint);

            // 2. Upright Primary Wordmark (Crimson M + Etched/Filled White arketBD + Orbital Arcs)
            drawWordmarkPass(canvas, logoP, wordLeftX, baselineY, false, 1f);

            // 3. Bi-Color Signature Baseline Seam Gleam (Act 4: 0.74 -> 0.96 of logo timeline)
            float seamProg = easeOutCubic(clamp01((logoP - 0.74f) / 0.22f));
            if (seamProg > 0.01f) {
                float seamY = baselineY + Math.max(1.5f, 1.2f * density);
                seamGlowPaint.setAlpha(Math.round(216f * clamp01(seamProg * 1.4f)));
                canvas.save();
                canvas.translate(wordLeftX, seamY);
                canvas.drawLine(0f, 0f, wordWidth * seamProg, 0f, seamGlowPaint);
                canvas.restore();
            }

            // 4. Synchronized Floor Mirror Reflection (directly below baseline seam)
            float reflectBaselineY = baselineY + Math.max(3f, 2.2f * density);
            drawWordmarkPass(canvas, logoP, wordLeftX, reflectBaselineY, true, 0.54f);

            // 5. Smooth Black Floor Mirror Fade Gradient
            float maskBottom = reflectBaselineY + capHeight * 0.92f;
            if (reflectionMaskShader == null || Math.abs(maskTopY - reflectBaselineY) > 1f || Math.abs(maskBottomY - maskBottom) > 1f) {
                maskTopY = reflectBaselineY;
                maskBottomY = maskBottom;
                reflectionMaskShader = new LinearGradient(
                        0f,
                        reflectBaselineY,
                        0f,
                        maskBottom,
                        new int[]{Color.argb(40, 0, 0, 0), Color.argb(205, 0, 0, 0), Color.BLACK},
                        new float[]{0f, 0.48f, 1f},
                        Shader.TileMode.CLAMP
                );
                reflectionMaskPaint.setShader(reflectionMaskShader);
            }
            canvas.drawRect(0f, reflectBaselineY, w, maskBottom + 12f * density, reflectionMaskPaint);

            // 6. Act 5: Official Slogan Reveal matching "Welcome to" tracking-condense style (6.4s -> 8.0s)
            float sloganFrac = easeOutCubic(clamp01((elapsedMs - 6400f) / 1600f));
            if (sloganFrac > 0.005f) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    sloganPaint.setLetterSpacing(lerp(0.28f, 0.14f, sloganFrac));
                }
                float sloganRiseY = lerp(8f * density, 0f, sloganFrac);
                sloganPaint.setAlpha(Math.round(255f * sloganFrac));
                float sloganY = maskBottom + 26f * density + sloganRiseY;
                canvas.drawText(OFFICIAL_SLOGAN, w * 0.5f, sloganY, sloganPaint);
            }
        }

        private void drawWordmarkPass(Canvas canvas, float p, float wordLeftX, float baselineY, boolean flipped, float baseOpacity) {
            canvas.save();
            canvas.translate(wordLeftX, baselineY);
            if (flipped) {
                canvas.scale(1f, -1f);
            }

            float centerX = wordWidth * 0.5f;
            float mSlotCenter = charXs[0] + mAdvance * 0.48f;
            float mAnchorY = -capHeight * 0.50f;

            // Act 1: Symmetric Center-Outward Horizon Split Beam (0.00 -> 0.42)
            if (p <= 0.42f) {
                float expandFrac = easeOutCubic(clamp01(p / 0.22f));
                float beamFadeOut = p < 0.22f ? 1f : 1f - easeInOutCubic(clamp01((p - 0.22f) / 0.18f));
                float beamHalfW = (wordWidth * 0.56f) * expandFrac;
                float beamAlpha = beamFadeOut * 0.85f * baseOpacity;
                if (beamHalfW > 0.5f && beamAlpha > 0.01f) {
                    horizonBeamPaint.setAlpha(Math.round(255f * beamAlpha));
                    canvas.drawLine(centerX - beamHalfW, 0f, centerX + beamHalfW, 0f, horizonBeamPaint);
                }
            }

            // Act 2A: Twin Rotating Red (#E50914) + White (#FFFFFF) Orbital Emblem Arcs around "M" (Upright stage only)
            if (!flipped && p >= 0.12f && p <= 0.52f) {
                float arcDraw = easeInOutCubic(clamp01((p - 0.12f) / 0.22f));
                float arcFade = p < 0.36f ? 1f : 1f - easeInOutCubic(clamp01((p - 0.36f) / 0.14f));
                float arcRot = lerp(-55f, 25f, easeInOutCubic(clamp01((p - 0.12f) / 0.36f)));
                float arcRadius = capHeight * 0.76f;
                float arcSpan = Math.max(2f, 148f * arcDraw);

                arcRect.set(
                        mSlotCenter - arcRadius,
                        mAnchorY - arcRadius,
                        mSlotCenter + arcRadius,
                        mAnchorY + arcRadius
                );

                float alphaFactor = arcDraw * arcFade * baseOpacity;
                if (alphaFactor > 0.01f) {
                    arcRedPaint.setAlpha(Math.round(255f * alphaFactor * 0.95f));
                    canvas.drawArc(arcRect, 106f + arcRot, arcSpan, false, arcRedPaint);

                    arcWhitePaint.setAlpha(Math.round(255f * alphaFactor * 0.90f));
                    canvas.drawArc(arcRect, -74f + arcRot, arcSpan, false, arcWhitePaint);
                }
            }

            // Act 2B: Majestic Crimson Red "M" Depth Arrival & Lock-In (0.16 -> 0.49)
            if (p >= 0.16f) {
                float mIn = easeOutCubic(clamp01((p - 0.16f) / 0.26f));
                float mAlpha = clamp01(mIn * 1.35f);
                float mScale = lerp(1.48f, 1.0f, mIn);
                float mTranslateY = lerp(-capHeight * 0.20f, 0f, mIn);
                if (p >= 0.42f && p < 0.49f) {
                    float s = (p - 0.42f) / 0.07f;
                    mScale = 1f + (float) Math.sin(s * Math.PI) * 0.035f;
                }

                canvas.save();
                canvas.translate(0f, mTranslateY);
                canvas.scale(mScale, mScale, mSlotCenter, mAnchorY);
                mFillPaint.setAlpha(Math.round(255f * mAlpha * baseOpacity));
                canvas.drawPath(charPaths[0], mFillPaint);
                canvas.restore();
            }

            // Act 3: Progressive White Vector Etching -> Solid White Fill on "arketBD" (0.34 -> 0.82)
            for (int i = 1; i < WORDMARK.length(); i++) {
                int idx = i - 1; // 0..6 ('a'..'D')
                float etchStart = 0.34f + idx * 0.028f;
                float etchFrac = easeInOutCubic((p - etchStart) / 0.12f);

                float fillStart = 0.54f + idx * 0.032f;
                float fillFrac = easeInOutCubic((p - fillStart) / 0.13f);

                if (etchFrac > 0f && fillFrac < 0.99f) {
                    float targetDist = charPathLengths[i] * etchFrac;
                    reusablePm.setPath(charPaths[i], false);
                    reusableDstPath.reset();
                    float remaining = targetDist;
                    do {
                        float contourLen = reusablePm.getLength();
                        if (contourLen <= 0f) continue;
                        if (remaining >= contourLen) {
                            reusablePm.getSegment(0f, contourLen, reusableDstPath, true);
                            remaining -= contourLen;
                        } else if (remaining > 0f) {
                            reusablePm.getSegment(0f, remaining, reusableDstPath, true);
                            remaining = 0f;
                        }
                    } while (remaining > 0f && reusablePm.nextContour());

                    float strokeAlpha = Math.max(0f, 1f - fillFrac * 0.88f) * baseOpacity;
                    strokePaint.setAlpha(Math.round(255f * strokeAlpha));
                    strokePaint.setStrokeWidth(lerp(strokeBasePx, strokeBasePx * 0.35f, fillFrac));
                    canvas.drawPath(reusableDstPath, strokePaint);
                }

                if (fillFrac > 0f) {
                    fillPaint.setAlpha(Math.round(255f * fillFrac * baseOpacity));
                    canvas.drawPath(charPaths[i], fillPaint);
                }
            }

            canvas.restore();
        }

        private static float clamp01(float v) {
            return v < 0f ? 0f : (v > 1f ? 1f : v);
        }

        private static float easeInOutCubic(float t) {
            float x = clamp01(t);
            return x < 0.5f ? 4f * x * x * x : 1f - (float) Math.pow(-2f * x + 2f, 3) / 2f;
        }

        private static float easeOutCubic(float t) {
            float x = clamp01(t);
            return 1f - (float) Math.pow(1f - x, 3);
        }

        private static float lerp(float a, float b, float t) {
            return a + (b - a) * t;
        }
    }

    private void startLoadWatchdog() {
        cancelLoadWatchdog();
        loadWatchdogRunnable = () -> {
            if (!pageRenderedSuccessfully) {
                handleMainFrameLoadFailure();
            }
        };
        mainHandler.postDelayed(loadWatchdogRunnable, LOAD_WATCHDOG_TIMEOUT_MS);
    }

    private void cancelLoadWatchdog() {
        if (loadWatchdogRunnable != null) {
            mainHandler.removeCallbacks(loadWatchdogRunnable);
            loadWatchdogRunnable = null;
        }
    }

    private void cancelAutoRetryTimers() {
        if (autoRetryRunnable != null) {
            mainHandler.removeCallbacks(autoRetryRunnable);
            autoRetryRunnable = null;
        }
        if (periodicHealthRetryRunnable != null) {
            mainHandler.removeCallbacks(periodicHealthRetryRunnable);
            periodicHealthRetryRunnable = null;
        }
    }

    private void scheduleBackgroundRecoveryRetry() {
        if (periodicHealthRetryRunnable != null) {
            mainHandler.removeCallbacks(periodicHealthRetryRunnable);
        }
        periodicHealthRetryRunnable = () -> {
            if (isLoadFailedState && !pageRenderedSuccessfully && isNetworkAvailable()) {
                autoRetryCount = 0;
                triedCacheFallback = false;
                loadPage(TARGET_URL, false);
            } else if (isLoadFailedState && !pageRenderedSuccessfully) {
                scheduleBackgroundRecoveryRetry();
            }
        };
        mainHandler.postDelayed(periodicHealthRetryRunnable, 5000L);
    }

    private void registerNetworkRecoveryCallback() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                networkCallback = new ConnectivityManager.NetworkCallback() {
                    @Override
                    public void onAvailable(android.net.Network network) {
                        mainHandler.post(() -> {
                            if (isLoadFailedState && !pageRenderedSuccessfully) {
                                autoRetryCount = 0;
                                triedCacheFallback = false;
                                loadPage(TARGET_URL, false);
                            }
                        });
                    }
                };
                cm.registerDefaultNetworkCallback(networkCallback);
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * Checks if active internet connection is available
     */
    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    android.net.Network activeNetwork = cm.getActiveNetwork();
                    if (activeNetwork != null) {
                        NetworkCapabilities capabilities = cm.getNetworkCapabilities(activeNetwork);
                        return capabilities != null && (
                                capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && (
                                        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                                        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
                                        capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                                )
                        );
                    }
                    return false;
                } else {
                    android.net.NetworkInfo activeNetworkInfo = cm.getActiveNetworkInfo();
                    return activeNetworkInfo != null && activeNetworkInfo.isConnected();
                }
            }
        } catch (Exception ignored) {
        }
        return true;
    }

    /**
     * Loads target URL resiliently. Uses disk HTTP/ServiceWorker cache fallback whenever offline
     * or if live network fails, and never stalls permanently on failed loads.
     */
    private void loadPage(String url, boolean forceFresh) {
        if (webView == null || url == null) return;
        if (forceFresh) {
            autoRetryCount = 0;
            triedCacheFallback = false;
        }
        pageRenderedSuccessfully = false;
        mainFrameErrorTriggered = false;
        isLoadFailedState = false;
        cancelAutoRetryTimers();
        if (!forceFresh || (loadingOverlay != null && loadingOverlay.getVisibility() == View.VISIBLE)) {
            showLoadingState();
        }
        startLoadWatchdog();

        if (isNetworkAvailable() && !triedCacheFallback) {
            webView.getSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
        } else {
            webView.getSettings().setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
        }

        if (forceFresh) {
            Map<String, String> extraHeaders = new HashMap<>();
            extraHeaders.put("Cache-Control", "no-cache");
            webView.loadUrl(url, extraHeaders);
        } else {
            webView.loadUrl(url);
        }
    }

    /**
     * Handles internal navigation vs external links (WhatsApp, Phone dialer, Email, External browsers)
     */
    private boolean handleUrlRouting(WebView view, Uri uri) {
        if (uri == null) return false;

        String scheme = uri.getScheme();
        String host = uri.getHost();

        if ("tel".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme) ||
                "sms".equalsIgnoreCase(scheme) || "whatsapp".equalsIgnoreCase(scheme)) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                startActivity(intent);
                return true;
            } catch (Exception ignored) {
                return true;
            }
        }

        if ("intent".equalsIgnoreCase(scheme)) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                startActivity(intent);
                return true;
            } catch (Exception ignored) {
                return true;
            }
        }

        if (host != null && host.contains("vercel.app")) {
            String path = uri.getPath() != null ? uri.getPath() : "";
            String query = uri.getQuery() != null ? "?" + uri.getQuery() : "";
            loadPage("https://marketbd.net" + path + query, false);
            return true;
        }

        if (isDirectApkUri(uri)) {
            String ua = webView != null ? webView.getSettings().getUserAgentString() : null;
            startApkOrFileDownload(uri.toString(), ua, null, "application/vnd.android.package-archive");
            return true;
        }

        if (host != null && (host.equalsIgnoreCase("marketbd.net") || host.endsWith(".marketbd.net"))) {
            return false;
        }

        try {
            Intent browserIntent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(browserIntent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isDirectApkUri(Uri uri) {
        if (uri == null) return false;
        String urlStr = uri.toString().toLowerCase(Locale.US);
        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.US) : "";
        return path.endsWith(".apk")
                || path.startsWith("/api/download/apk")
                || (urlStr.contains("drive.google.com") && urlStr.contains("export=download"))
                || (urlStr.contains("dropbox.com") && urlStr.contains("dl=1"));
    }

    private void startApkOrFileDownload(String url, String userAgent, String contentDisposition, String mimetype) {
        if (url == null || url.isEmpty()) return;

        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
            }
            return;
        }

        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1002);
            Toast.makeText(
                    this,
                    "\u09ab\u09be\u0987\u09b2 \u09b8\u09c7\u09ad \u0995\u09b0\u09a4\u09c7 \u09b8\u09cd\u099f\u09cb\u09b0\u09c7\u099c \u09aa\u09be\u09b0\u09ae\u09bf\u09b6\u09a8 \u09a6\u09bf\u09a8 \u098f\u09ac\u0982 \u09aa\u09c1\u09a8\u09b0\u09be\u09af\u09bc \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u099a\u09be\u09aa\u09c1\u09a8\u0964",
                    Toast.LENGTH_LONG
            ).show();
            return;
        }

        String lowerUrl = url.toLowerCase(Locale.US);
        String lowerMime = mimetype != null ? mimetype.toLowerCase(Locale.US) : "";
        boolean isApk = lowerMime.contains("android.package-archive")
                || lowerUrl.contains(".apk")
                || lowerUrl.contains("/api/download/apk")
                || (lowerUrl.contains("drive.google.com") && lowerUrl.contains("export=download"));

        String fileName = URLUtil.guessFileName(url, contentDisposition, mimetype);
        if (isApk && (fileName == null || !fileName.toLowerCase(Locale.US).endsWith(".apk"))) {
            fileName = "MarketBD.apk";
        }

        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null && !cookies.isEmpty()) {
                request.addRequestHeader("Cookie", cookies);
            }
            if (userAgent != null && !userAgent.isEmpty()) {
                request.addRequestHeader("User-Agent", userAgent);
            }
            request.setTitle(fileName);
            request.setDescription(isApk
                    ? "MarketBD.Net \u0985\u09cd\u09af\u09be\u09aa \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u09b9\u099a\u09cd\u099b\u09c7 (Download \u09ab\u09cb\u09b2\u09cd\u09a1\u09be\u09b0)..."
                    : "MarketBD.Net \u09ab\u09be\u0987\u09b2 \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u09b9\u099a\u09cd\u099b\u09c7...");
            if (isApk) {
                request.setMimeType("application/vnd.android.package-archive");
            } else if (mimetype != null && !mimetype.isEmpty()) {
                request.setMimeType(mimetype);
            }
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                long downloadId = dm.enqueue(request);
                if (isApk) {
                    activeApkDownloadId = downloadId;
                }
                Toast.makeText(
                        this,
                        "Download \u09ab\u09cb\u09b2\u09cd\u09a1\u09be\u09b0\u09c7 " + fileName + " \u09b8\u09c7\u09ad \u09b9\u099a\u09cd\u099b\u09c7...",
                        Toast.LENGTH_LONG
                ).show();
                return;
            }
        } catch (Exception ignored) {
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) {
        }
    }

    private boolean launchCameraOrChooser(WebChromeClient.FileChooserParams fileChooserParams, boolean preferDirectCamera) {
        Intent targetIntent;
        if (preferDirectCamera) {
            Intent directCam = createCameraCaptureIntent();
            targetIntent = (directCam != null) ? directCam : createFileChooserIntent(fileChooserParams);
        } else {
            targetIntent = createFileChooserIntent(fileChooserParams);
        }

        try {
            fileChooserLauncher.launch(targetIntent);
            return true;
        } catch (Exception e) {
            if (MainActivity.this.filePathCallback != null) {
                MainActivity.this.filePathCallback.onReceiveValue(null);
                MainActivity.this.filePathCallback = null;
            }
            cameraImageUri = null;
            currentCameraPhotoPath = null;
            return false;
        }
    }

    private Intent createCameraCaptureIntent() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            return null;
        }
        Intent takePictureIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        File photoFile = null;
        try {
            String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date());
            String imageFileName = "JPEG_" + timeStamp + "_";
            File storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            if (storageDir != null && !storageDir.exists()) {
                storageDir.mkdirs();
            }
            photoFile = File.createTempFile(imageFileName, ".jpg", storageDir);
            currentCameraPhotoPath = photoFile.getAbsolutePath();
        } catch (IOException ignored) {
            currentCameraPhotoPath = null;
        }

        if (photoFile == null) {
            return null;
        }

        cameraImageUri = FileProvider.getUriForFile(
                this,
                getApplicationContext().getPackageName() + ".fileprovider",
                photoFile
        );
        takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, cameraImageUri);
        takePictureIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return takePictureIntent;
    }

    /**
     * Creates an integrated Intent Chooser supporting Camera Capture + Image/Video Gallery Pick
     */
    private Intent createFileChooserIntent(WebChromeClient.FileChooserParams fileChooserParams) {
        Intent takePictureIntent = createCameraCaptureIntent();

        Intent contentSelectionIntent = new Intent(Intent.ACTION_GET_CONTENT);
        contentSelectionIntent.addCategory(Intent.CATEGORY_OPENABLE);
        contentSelectionIntent.setType("*/*");
        String[] defaultMimeTypes = new String[]{"image/*", "video/*"};
        contentSelectionIntent.putExtra(Intent.EXTRA_MIME_TYPES, defaultMimeTypes);

        if (fileChooserParams != null) {
            String[] acceptTypes = fileChooserParams.getAcceptTypes();
            if (acceptTypes != null && acceptTypes.length > 0 && !acceptTypes[0].isEmpty()) {
                contentSelectionIntent.putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes);
                if (acceptTypes.length == 1 && acceptTypes[0].startsWith("image/")) {
                    contentSelectionIntent.setType("image/*");
                }
            }
            if (fileChooserParams.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                contentSelectionIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
        }

        Intent[] intentArray = (takePictureIntent != null) ? new Intent[]{takePictureIntent} : new Intent[0];

        Intent chooserIntent = new Intent(Intent.ACTION_CHOOSER);
        chooserIntent.putExtra(Intent.EXTRA_INTENT, contentSelectionIntent);
        chooserIntent.putExtra(Intent.EXTRA_TITLE, "Select Photo / Video / Camera");
        chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, intentArray);

        return chooserIntent;
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Re-assert FLAG_SECURE every time the activity returns to foreground
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        if (webView != null) {
            webView.onResume();
            if (isLoadFailedState && !pageRenderedSuccessfully) {
                autoRetryCount = 0;
                triedCacheFallback = false;
                loadPage(TARGET_URL, false);
            } else if (pausedAtMs > 0 && (System.currentTimeMillis() - pausedAtMs) > RESUME_RELOAD_THRESHOLD_MS) {
                String currentUrl = webView.getUrl() != null ? webView.getUrl() : TARGET_URL;
                loadPage(currentUrl, false);
            } else if (pageRenderedSuccessfully && !isLoadFailedState) {
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('marketbd:app_resumed'));", null);
            }
            pausedAtMs = 0;
        }
    }

    @Override
    protected void onPause() {
        pausedAtMs = System.currentTimeMillis();
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    private void showExitConfirmationDialog() {
        if (isFinishing() || isDestroyed()) {
            return;
        }
        if (exitConfirmDialog != null && exitConfirmDialog.isShowing()) {
            return;
        }

        final Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setCancelable(true);
        dialog.setCanceledOnTouchOutside(true);

        // Dark rounded bottom sheet matching reference design
        LinearLayout sheet = new LinearLayout(this);
        sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setGravity(Gravity.CENTER_HORIZONTAL);
        sheet.setPadding(dpToPx(24), dpToPx(14), dpToPx(24), dpToPx(28));

        GradientDrawable sheetBg = new GradientDrawable();
        sheetBg.setColor(Color.parseColor("#1C1C1E"));
        float topRadius = dpToPx(28);
        sheetBg.setCornerRadii(new float[]{topRadius, topRadius, topRadius, topRadius, 0, 0, 0, 0});
        sheet.setBackground(sheetBg);

        // Top drag handle bar
        View handle = new View(this);
        LinearLayout.LayoutParams handleLp = new LinearLayout.LayoutParams(dpToPx(42), dpToPx(4));
        handleLp.bottomMargin = dpToPx(26);
        handle.setLayoutParams(handleLp);
        GradientDrawable handleBg = new GradientDrawable();
        handleBg.setColor(Color.parseColor("#A1A1AA"));
        handleBg.setCornerRadius(dpToPx(999));
        handle.setBackground(handleBg);
        sheet.addView(handle);

        // Title
        TextView titleView = new TextView(this);
        titleView.setText("Are you sure you wish to exit?");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        titleLp.bottomMargin = dpToPx(10);
        titleView.setLayoutParams(titleLp);
        sheet.addView(titleView);

        // Subtitle
        TextView subtitleView = new TextView(this);
        subtitleView.setText("This will close the application");
        subtitleView.setTextColor(Color.parseColor("#D4D4D8"));
        subtitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        subtitleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        subLp.bottomMargin = dpToPx(28);
        subtitleView.setLayoutParams(subLp);
        sheet.addView(subtitleView);

        // Actions row: Cancel (left) + bright red pill Confirm (right)
        LinearLayout btnRow = new LinearLayout(this);
        btnRow.setOrientation(LinearLayout.HORIZONTAL);
        btnRow.setGravity(Gravity.CENTER_VERTICAL);
        btnRow.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        TextView cancelBtn = new TextView(this);
        cancelBtn.setText("Cancel");
        cancelBtn.setTextColor(Color.parseColor("#E4E4E7"));
        cancelBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        cancelBtn.setTypeface(Typeface.DEFAULT_BOLD);
        cancelBtn.setGravity(Gravity.CENTER);
        cancelBtn.setPadding(dpToPx(12), dpToPx(14), dpToPx(12), dpToPx(14));
        LinearLayout.LayoutParams cancelLp = new LinearLayout.LayoutParams(0, dpToPx(52), 1f);
        cancelLp.rightMargin = dpToPx(12);
        cancelBtn.setLayoutParams(cancelLp);
        cancelBtn.setOnClickListener(v -> dialog.dismiss());
        btnRow.addView(cancelBtn);

        TextView confirmBtn = new TextView(this);
        confirmBtn.setText("Confirm");
        confirmBtn.setTextColor(Color.WHITE);
        confirmBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        confirmBtn.setTypeface(Typeface.DEFAULT_BOLD);
        confirmBtn.setGravity(Gravity.CENTER);
        GradientDrawable confirmBg = new GradientDrawable();
        confirmBg.setColor(Color.parseColor("#FF0033"));
        confirmBg.setCornerRadius(dpToPx(999));
        confirmBtn.setBackground(confirmBg);
        LinearLayout.LayoutParams confirmLp = new LinearLayout.LayoutParams(0, dpToPx(52), 1f);
        confirmBtn.setLayoutParams(confirmLp);
        confirmBtn.setOnClickListener(v -> {
            dialog.dismiss();
            finish();
        });
        btnRow.addView(confirmBtn);

        sheet.addView(btnRow);
        dialog.setContentView(sheet);

        Window window = dialog.getWindow();
        if (window != null) {
            window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            window.setGravity(Gravity.BOTTOM);
            window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            WindowManager.LayoutParams params = window.getAttributes();
            params.dimAmount = 0.6f;
            window.setAttributes(params);
        }

        exitConfirmDialog = dialog;
        dialog.show();
    }

    @Override
    protected void onDestroy() {
        if (exitConfirmDialog != null && exitConfirmDialog.isShowing()) {
            exitConfirmDialog.dismiss();
        }
        exitConfirmDialog = null;
        cancelLoadWatchdog();
        cancelAutoRetryTimers();
        try {
            if (networkCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    cm.unregisterNetworkCallback(networkCallback);
                }
            }
        } catch (Exception ignored) {
        }
        if (nativeSplashView != null) {
            nativeSplashView.stopAnimation();
        }
        try {
            unregisterReceiver(apkDownloadReceiver);
        } catch (Exception ignored) {
        }
        try {
            unregisterReceiver(smsRetrieverReceiver);
        } catch (Exception ignored) {
        }
        pendingRetrievedOtp = "";
        pendingRetrievedOtpAtMs = 0L;
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
