package com.marketbd.app;

import android.content.SharedPreferences;

import androidx.annotation.NonNull;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

public class MarketBdFirebaseMessagingService extends FirebaseMessagingService {

    private static final String PREFS_NAME = "marketbd_push_prefs";
    private static final String KEY_FCM_TOKEN = "fcm_token";
    private static final String KEY_USER_ID = "user_id";
    private static final String KEY_PHONE = "user_phone";
    private static final String KEY_EMAIL = "user_email";
    private static final String KEY_ROLE = "user_role";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        prefs.edit().putString(KEY_FCM_TOKEN, token).apply();

        final String userId = prefs.getString(KEY_USER_ID, "");
        final String phone = prefs.getString(KEY_PHONE, "");
        final String email = prefs.getString(KEY_EMAIL, "");
        final String role = prefs.getString(KEY_ROLE, "buyer");

        if (userId != null && !userId.isEmpty()) {
            new Thread(() -> registerTokenOnBackend(token, userId, phone, email, role)).start();
        }
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Map<String, String> data = remoteMessage.getData();
        RemoteMessage.Notification notif = remoteMessage.getNotification();

        String title = (notif != null && notif.getTitle() != null)
                ? notif.getTitle()
                : (data != null ? data.get("title") : null);
        String body = (notif != null && notif.getBody() != null)
                ? notif.getBody()
                : (data != null ? data.get("body") : null);
        String route = data != null
                ? (data.get("route") != null ? data.get("route") : data.get("url"))
                : "#/home";
        String dedupKey = data != null ? data.get("dedupKey") : null;
        if (dedupKey == null && data != null) {
            dedupKey = data.get("notificationId");
        }

        if (title != null || body != null) {
            NotificationHelper.showNotification(this, title, body, route, dedupKey);
        }
    }

    static void registerTokenOnBackend(
            String token,
            String userId,
            String phone,
            String email,
            String role
    ) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://marketbd.net/api/push");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("x-user-id", userId);

            JSONObject json = new JSONObject();
            json.put("action", "register_token");
            json.put("token", token);
            json.put("userId", userId);
            json.put("platform", "android");
            json.put("phone", phone != null ? phone : "");
            json.put("email", email != null ? email : "");
            json.put("role", role != null ? role : "buyer");
            json.put("deviceName", android.os.Build.MODEL);
            json.put("permissionsGranted", true);

            byte[] bytes = json.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }
            conn.getResponseCode();
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
