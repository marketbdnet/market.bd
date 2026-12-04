package com.marketbd.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

public class MarketBdPushSyncJobService extends JobService {

    private static final int JOB_ID = 94021;
    private static final String PREFS_NAME = "marketbd_push_prefs";
    private static final String KEY_USER_ID = "user_id";
    private static final String KEY_PHONE = "user_phone";
    private static final String KEY_LAST_SEEN_IDS = "last_seen_push_ids";

    public static void schedulePeriodicSync(Context context) {
        if (context == null) return;
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;

            ComponentName component = new ComponentName(context, MarketBdPushSyncJobService.class);
            JobInfo info = new JobInfo.Builder(JOB_ID, component)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(15 * 60 * 1000L)
                    .setPersisted(true)
                    .build();
            scheduler.schedule(info);
        } catch (Exception ignored) {
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        final String userId = prefs.getString(KEY_USER_ID, "");
        final String phone = prefs.getString(KEY_PHONE, "");
        if (userId == null || userId.isEmpty()) {
            jobFinished(params, false);
            return false;
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String q = "https://marketbd.net/api/push?action=pending&userId="
                        + URLEncoder.encode(userId, "UTF-8")
                        + "&phone=" + URLEncoder.encode(phone != null ? phone : "", "UTF-8");
                URL url = new URL(q);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);

                if (conn.getResponseCode() == 200) {
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader reader = new BufferedReader(
                            new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = reader.readLine()) != null) {
                            sb.append(line);
                        }
                    }

                    JSONObject root = new JSONObject(sb.toString());
                    JSONArray list = root.optJSONArray("notifications");
                    if (list != null && list.length() > 0) {
                        String seenIds = prefs.getString(KEY_LAST_SEEN_IDS, "");
                        StringBuilder updatedSeen = new StringBuilder(seenIds);
                        for (int i = 0; i < list.length(); i++) {
                            JSONObject item = list.optJSONObject(i);
                            if (item == null) continue;
                            String id = item.optString("id", "");
                            if (!id.isEmpty() && seenIds.contains("|" + id + "|")) {
                                continue;
                            }
                            String title = item.optString("title", "MarketBD.Net");
                            String body = item.optString("body", "");
                            String route = item.optString("route", "#/home");
                            String dedup = item.optString("dedupKey", id);

                            NotificationHelper.showNotification(
                                    MarketBdPushSyncJobService.this,
                                    title,
                                    body,
                                    route,
                                    dedup
                            );
                            if (!id.isEmpty()) {
                                updatedSeen.append("|").append(id).append("|");
                            }
                        }
                        String finalSeen = updatedSeen.toString();
                        if (finalSeen.length() > 4000) {
                            finalSeen = finalSeen.substring(finalSeen.length() - 2500);
                        }
                        prefs.edit().putString(KEY_LAST_SEEN_IDS, finalSeen).apply();
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
                jobFinished(params, false);
            }
        }).start();

        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
