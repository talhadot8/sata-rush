package com.satarush.racing;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.Arrays;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class RaceActivity extends Activity {
    // The WebView intercepts requests to this origin and serves packaged assets.
    static final String ROOT = "http://127.0.0.1/";
    private WebView view;
    private PermissionRequest pending;
    private final ExecutorService hostJobs = Executors.newSingleThreadExecutor();
    private final ExecutorService searches = Executors.newSingleThreadExecutor();
    private LanRace server;

    private void fullscreen() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) fullscreen();
    }

    private static boolean local(Uri uri) {
        return "http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getAuthority());
    }

    private static String mime(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "html": return "text/html";
            case "woff2": return "font/woff2";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "webp": return "image/webp";
            case "png": return "image/png";
            default: return "text/plain";
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        fullscreen();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        view = new WebView(this);
        view.setBackgroundColor(0xff040913);
        setContentView(view);
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !local(r.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri uri = r.getUrl();
                String path = uri.getPath();
                if (local(uri) && "GET".equals(r.getMethod()) && path != null &&
                    path.startsWith("/") && !path.contains("..") && !path.contains("\\")) {
                    path = path.substring(1);
                    if (path.isEmpty()) path = "index.html";
                    try {
                        String type = mime(path);
                        return new WebResourceResponse(type, type.startsWith("text/") ? "UTF-8" : null,
                            getAssets().open(path));
                    } catch (IOException ignored) { /* Return a local 404 below. */ }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                    null, new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (view == v) {
                    ((ViewGroup)v.getParent()).removeView(v);
                    view = null;
                    v.destroy();
                }
                Toast.makeText(RaceActivity.this, "The graphics engine stopped. Reopen SaTa Rush.",
                    Toast.LENGTH_LONG).show();
                finish();
                return true;
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                if (!local(r.getOrigin()) || pending != null ||
                    !Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    r.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    pending = r;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, 14);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r) {
                if (pending == r) pending = null;
            }
        });
        view.addJavascriptInterface(new RaceBridge(), "MobileRace");
        view.loadUrl(ROOT + "index.html");
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] grants) {
        super.onRequestPermissionsResult(code, names, grants);
        if (code == 14 && pending != null) {
            if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED)
                pending.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pending.deny();
            pending = null;
        }
    }

    private void respond(int id, boolean ok, String json) {
        String js = "window.lanReply?.(" + id + "," + ok + "," + JSONObject.quote(json) + ")";
        runOnUiThread(() -> { if (view != null) view.evaluateJavascript(js, null); });
    }

    private void stopServer() {
        if (server != null) {
            server.closeLobby();
            server = null;
        }
    }

    private final class RaceBridge {
        @JavascriptInterface public void host(int id, String name, int seats) {
            hostJobs.execute(() -> {
                stopServer();
                try {
                    server = new LanRace(name, seats);
                    respond(id, true, server.openLobby().toString());
                } catch (Exception e) {
                    stopServer();
                    respond(id, false, "Cannot start LAN host. Check Wi-Fi and try again");
                }
            });
        }
        @JavascriptInterface public void stopHost() {
            hostJobs.execute(RaceActivity.this::stopServer);
        }
        @JavascriptInterface public void find(int id) {
            searches.execute(() -> respond(id, true, LanRace.find().toString()));
        }
    }

    @Override public void onBackPressed() {
        if (view == null) { finish(); return; }
        view.evaluateJavascript("window.mobileBack?.()", result -> {
            if (!"true".equals(result)) finish();
        });
    }
    @Override protected void onResume() {
        super.onResume();
        fullscreen();
        if (view != null) view.onResume();
    }
    @Override protected void onPause() {
        if (view != null) {
            view.evaluateJavascript("window.mobileSuspend?.()", null);
            view.onPause();
        }
        super.onPause();
    }
    @Override protected void onDestroy() {
        if (view != null) {
            view.removeJavascriptInterface("MobileRace");
            view.destroy();
            view = null;
        }
        searches.shutdownNow();
        hostJobs.execute(this::stopServer);
        hostJobs.shutdown();
        super.onDestroy();
    }
}
