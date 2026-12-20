package com.majaguas.net16.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {

    private static final String APP_URL = "https://majaguastv.vercel.app";
    private static final long DOUBLE_BACK_EXIT_WINDOW_MS = 2500L;

    private FrameLayout rootContainer;
    private WebView webView;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private long lastBackPressedAt = 0L;
    private Toast exitToast;

    private boolean isAllowedMainFrameUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null || !"https".equalsIgnoreCase(scheme)) {
            return false;
        }
        String lowerHost = host.toLowerCase();
        return lowerHost.equals("majaguastv.vercel.app")
                || lowerHost.equals("accounts.google.com")
                || lowerHost.endsWith(".firebaseapp.com");
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

            rootContainer = new FrameLayout(this);
            rootContainer.setBackgroundColor(Color.BLACK);

            webView = new WebView(this);
            webView.setBackgroundColor(Color.BLACK);
            webView.setScrollBarStyle(WebView.SCROLLBARS_INSIDE_OVERLAY);
            webView.setHorizontalScrollBarEnabled(false);

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setTextZoom(100);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setSupportMultipleWindows(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            }

            webView.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (customFullscreenView != null) {
                        onHideCustomView();
                    }
                    customFullscreenView = view;
                    customViewCallback = callback;
                    if (rootContainer != null) {
                        rootContainer.addView(
                                view,
                                new FrameLayout.LayoutParams(
                                        ViewGroup.LayoutParams.MATCH_PARENT,
                                        ViewGroup.LayoutParams.MATCH_PARENT,
                                        Gravity.CENTER
                                )
                        );
                    }
                    if (webView != null) {
                        webView.setVisibility(View.GONE);
                    }
                }

                @Override
                public void onHideCustomView() {
                    if (customFullscreenView != null && rootContainer != null) {
                        rootContainer.removeView(customFullscreenView);
                        customFullscreenView = null;
                    }
                    if (customViewCallback != null) {
                        try {
                            customViewCallback.onCustomViewHidden();
                        } catch (Throwable ignored) {
                        }
                        customViewCallback = null;
                    }
                    if (webView != null) {
                        webView.setVisibility(View.VISIBLE);
                        webView.requestFocus();
                    }
                }
            });

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request == null || request.getUrl() == null) return true;
                    try {
                        Uri uri = request.getUrl();
                        // Allow embedded video players (YouTube, Pelota Libre, Vimeo, Drive fallback, etc.) inside iframes
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && !request.isForMainFrame()) {
                            String scheme = uri.getScheme();
                            return scheme == null || !"https".equalsIgnoreCase(scheme);
                        }
                        return !isAllowedMainFrameUri(uri);
                    } catch (Throwable ignored) {
                        return true;
                    }
                }

                @SuppressWarnings("deprecation")
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    if (url == null) return true;
                    try {
                        return !isAllowedMainFrameUri(Uri.parse(url));
                    } catch (Throwable ignored) {
                        return true;
                    }
                }
            });

            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);

            rootContainer.addView(
                    webView,
                    new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                    )
            );
            setContentView(rootContainer);
            webView.requestFocus();
            webView.clearCache(true);
            webView.loadUrl(APP_URL);
        } catch (Throwable e) {
            showErrorOnScreen(e);
        }
    }

    private void showErrorOnScreen(Throwable e) {
        try {
            ScrollView scrollView = new ScrollView(this);
            scrollView.setBackgroundColor(Color.BLACK);

            TextView errorText = new TextView(this);
            errorText.setBackgroundColor(Color.BLACK);
            errorText.setTextColor(Color.WHITE);
            errorText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
            errorText.setGravity(Gravity.START);
            errorText.setPadding(48, 48, 48, 48);
            errorText.setText("Error al iniciar MAJAGUAS.NET16 TV:\n\n" + e.toString());

            scrollView.addView(errorText);
            setContentView(scrollView);
        } catch (Throwable ignored) {
            // Last-resort safeguard
        }
    }

    private void handleRemoteBackPress() {
        try {
            if (customFullscreenView != null && webView != null) {
                webView.evaluateJavascript(
                        "(function(){ try { if (document.fullscreenElement) { document.exitFullscreen(); } } catch(e) {} })()",
                        null
                );
                if (rootContainer != null) {
                    rootContainer.removeView(customFullscreenView);
                    customFullscreenView = null;
                }
                if (customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    customViewCallback = null;
                }
                webView.setVisibility(View.VISIBLE);
                webView.requestFocus();
                return;
            }
            if (webView != null) {
                webView.evaluateJavascript(
                        "(function(){ try { return typeof window.__majaguasHandleBack === 'function' ? window.__majaguasHandleBack() : 'fallback'; } catch(e) { return 'fallback'; } })()",
                        new ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                if ("\"handled\"".equals(value)) {
                                    // Web app closed a drawer/section or displayed its first-press exit prompt
                                    lastBackPressedAt = 0L;
                                    return;
                                }
                                if ("\"exit\"".equals(value)) {
                                    exitAppNow();
                                    return;
                                }
                                handleNativeDoubleBackExit();
                            }
                        }
                );
                return;
            }
        } catch (Throwable ignored) {
        }
        handleNativeDoubleBackExit();
    }

    private void handleNativeDoubleBackExit() {
        long now = System.currentTimeMillis();
        if (lastBackPressedAt > 0L && (now - lastBackPressedAt) < DOUBLE_BACK_EXIT_WINDOW_MS) {
            exitAppNow();
            return;
        }
        lastBackPressedAt = now;
        try {
            if (exitToast != null) {
                exitToast.cancel();
            }
            exitToast = Toast.makeText(
                    MainActivity.this,
                    "Presiona ATRÁS otra vez para salir de MAJAGUAS.NET16 TV",
                    Toast.LENGTH_SHORT
            );
            exitToast.show();
        } catch (Throwable ignored) {
        }
    }

    private void exitAppNow() {
        try {
            if (exitToast != null) {
                exitToast.cancel();
            }
        } catch (Throwable ignored) {
        }
        finish();
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (webView != null) {
                webView.onResume();
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onPause() {
        try {
            if (webView != null) {
                webView.onPause();
            }
        } catch (Throwable ignored) {
        }
        super.onPause();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        try {
            if (webView != null && !webView.hasFocus()) {
                webView.requestFocus();
            }
            if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) {
                    return true;
                }
                if (event.getAction() == KeyEvent.ACTION_UP && event.getRepeatCount() == 0) {
                    handleRemoteBackPress();
                    return true;
                }
                return true;
            }
        } catch (Throwable ignored) {
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleRemoteBackPress();
    }

    @Override
    protected void onDestroy() {
        try {
            if (exitToast != null) {
                exitToast.cancel();
                exitToast = null;
            }
            if (webView != null) {
                webView.destroy();
                webView = null;
            }
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }
}
