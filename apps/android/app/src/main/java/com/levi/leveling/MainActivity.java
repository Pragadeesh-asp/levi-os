package com.levi.leveling;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Parcelable;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * LEVI Leveling on Android. The app is the website, kept inside its own window: only LEVI's own
 * address opens here, every other link goes to the phone's browser. The phone adds what a
 * website cannot do by itself: reminders, the camera for receipts, and saving your data file.
 */
public class MainActivity extends Activity {
    static final String SITE = "https://levi-levelling.vercel.app";
    private static final int FILE = 1, PLACE = 2, NOTE = 3;

    private WebView web;
    /** The page that could not be opened, or null. It is opened as soon as the internet is back. */
    private String missed;
    private ValueCallback<Uri[]> waiting;
    private Uri photo;
    private String placeOrigin;
    private GeolocationPermissions.Callback placeAnswer;

    private final ConnectivityManager.NetworkCallback internet = new ConnectivityManager.NetworkCallback() {
        @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities can) {
            if (can.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) runOnUiThread(MainActivity.this::again);
        }
    };

    private void again() {
        if (missed == null || isDestroyed()) return;
        String page = missed;
        missed = null;
        web.loadUrl(page);
    }

    static boolean ours(Uri url) {
        return url != null && "https".equals(url.getScheme()) && Uri.parse(SITE).getHost().equals(url.getHost()) && url.getPort() == -1;
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(Color.WHITE);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        root.addView(web);
        setContentView(root);
        keepClearOfBars(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " LeviLeveling/" + version());
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web.addJavascriptInterface(new Phone(), "LeviPhone");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Asks());
        web.setDownloadListener((url, agent, disposition, type, size) -> save(url, agent, disposition, type));
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(internet);
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(SITE + page(getIntent(), "/home"));
    }

    private String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { return "0"; }
    }

    /** Where a reminder or a shortcut leads. Only a path on LEVI's own site is accepted. */
    private static String page(Intent intent, String otherwise) {
        String page = intent == null ? null : intent.getStringExtra("page");
        return page != null && page.matches("/[a-z][a-z0-9/-]*") ? page : otherwise;
    }

    /** The page never sits under the status bar, the home bar or the keyboard. */
    private void keepClearOfBars(View root) {
        if (Build.VERSION.SDK_INT < 30) { root.setFitsSystemWindows(true); return; }
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String page = page(intent, null);
        if (page != null) web.loadUrl(SITE + page);
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { getSystemService(ConnectivityManager.class).unregisterNetworkCallback(internet); web.destroy(); super.onDestroy(); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }

    private void openOutside(Uri url) {
        if (url.getScheme() == null || !url.getScheme().matches("https?|mailto|tel|geo")) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, url)); } catch (ActivityNotFoundException e) { say("No app can open that link."); }
    }

    private void say(String words) { Toast.makeText(this, words, Toast.LENGTH_LONG).show(); }

    private void save(String url, String agent, String disposition, String type) {
        if (!ours(Uri.parse(url))) { openOutside(Uri.parse(url)); return; }
        String name = URLUtil.guessFileName(url, disposition, type);
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url))
                .setTitle(name).setMimeType(type).addRequestHeader("User-Agent", agent)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies != null) request.addRequestHeader("Cookie", cookies);
        if (Build.VERSION.SDK_INT >= 29) request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        else request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name);
        getSystemService(DownloadManager.class).enqueue(request);
        say("Saving " + name + " to Downloads.");
    }

    private class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if ("levi:again".equals(request.getUrl().toString())) { again(); return true; }
            if (ours(request.getUrl())) return false;
            openOutside(request.getUrl());
            return true;
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            missed = ours(request.getUrl()) ? request.getUrl().toString() : SITE + "/home";
            view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
        }
    }

    private static final String OFFLINE = "<!doctype html><meta name=viewport content='width=device-width'><title>No connection</title>"
            + "<body style='margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;font:17px/1.5 sans-serif;color:#1d1a4a'><main style='padding:24px'>"
            + "<h1 style='font-style:italic'>You're offline</h1><p>LEVI Leveling needs the internet to load your day. Everything you saved is safe.</p>"
            + "<p><a style='display:inline-block;padding:13px 24px;border:3px solid;border-radius:15px;color:inherit;font-weight:800;text-decoration:none;box-shadow:5px 6px 0 #b8b3ff' href='levi:again'>Try again</a></p></main>";

    private class Asks extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams params) {
            if (waiting != null) waiting.onReceiveValue(null);
            waiting = answer;
            photo = null;
            Intent chooser = Intent.createChooser(params.createIntent(), "Choose a photo");
            // Android 10 and newer can hand the camera a place to put the photo without any permission.
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, "levi-receipt-" + System.currentTimeMillis() + ".jpg");
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (photo != null) {
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Parcelable[] {camera});
                }
            }
            try { startActivityForResult(chooser, FILE); } catch (ActivityNotFoundException e) { finishFile(null); }
            return true;
        }

        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback answer) {
            if (!ours(Uri.parse(origin))) { answer.invoke(origin, false, false); return; }
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { answer.invoke(origin, true, false); return; }
            placeOrigin = origin;
            placeAnswer = answer;
            requestPermissions(new String[] {Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}, PLACE);
        }
    }

    private void finishFile(Uri chosen) {
        // A photo that was never taken leaves an empty entry behind, so it is removed again.
        if (photo != null && !photo.equals(chosen)) getContentResolver().delete(photo, null, null);
        photo = null;
        if (waiting != null) waiting.onReceiveValue(chosen == null ? null : new Uri[] {chosen});
        waiting = null;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != FILE) return;
        Uri chosen = data == null ? null : data.getData();
        finishFile(result != RESULT_OK ? null : chosen != null ? chosen : photo);
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        boolean yes = false;
        for (int result : results) yes |= result == PackageManager.PERMISSION_GRANTED;
        if (request == PLACE && placeAnswer != null) { placeAnswer.invoke(placeOrigin, yes, false); placeAnswer = null; }
        if (request == NOTE) {
            if (!yes) { Reminders.set(this, "", ""); say("Reminders stay off until you allow notifications."); }
            web.evaluateJavascript("dispatchEvent(new Event('levi-reminders'))", null);
        }
    }

    /** What the website may ask of the phone. Only LEVI's own page can ever be open in this window. */
    private class Phone {
        /** "08:00,21:30"; an empty time means that reminder is off. */
        @JavascriptInterface public String reminders() { return Reminders.read(MainActivity.this); }

        @JavascriptInterface public void setReminders(String morning, String night) {
            Reminders.set(MainActivity.this, morning, night);
            boolean any = !Reminders.read(MainActivity.this).equals(",");
            if (any && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTE));
        }
    }
}
