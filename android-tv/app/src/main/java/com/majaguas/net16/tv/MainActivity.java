package com.majaguas.net16.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.PrintWriter;
import java.io.StringWriter;

public class MainActivity extends Activity {

    private static final String DEFAULT_URL = "https://vercel.app";

    private FrameLayout rootContainer;
    private WebView webView;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private LinearLayout errorOverlay;
    private TextView errorTitleView;
    private TextView errorDetailView;
    private String targetUrl = DEFAULT_URL;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            targetUrl = resolveTargetUrl();

            // Keep Smart TV display awake during live streaming
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

            rootContainer = new FrameLayout(this);
            rootContainer.setBackgroundColor(Color.parseColor("#07110E"));
            rootContainer.setLayoutParams(new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));

            webView = createConfiguredWebView();
            rootContainer.addView(webView);

            errorOverlay = buildErrorOverlay();
            errorOverlay.setVisibility(View.GONE);
            rootContainer.addView(errorOverlay);

            // Attach view hierarchy FIRST before touching window insets / fullscreen APIs
            setContentView(rootContainer);

            // Safely apply immersive fullscreen AFTER decor view is attached (prevents Android 11+ NPE)
            rootContainer.post(new Runnable() {
                @Override
                public void run() {
                    enableImmersiveFullscreen();
                    focusWebView();
                }
            });

            webView.loadUrl(targetUrl);
        } catch (Throwable t) {
            showFatalStartupError(t);
        }
    }

    private String resolveTargetUrl() {
        try {
            String configured = BuildConfig.TV_APP_URL;
            if (configured != null) {
                String trimmed = configured.trim();
                if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
                    return trimmed;
                }
            }
        } catch (Throwable ignored) {
            // Fall back to default URL
        }
        return DEFAULT_URL;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createConfiguredWebView() {
        WebView wv = new WebView(this);
        wv.setBackgroundColor(Color.parseColor("#07110E"));
        wv.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Immediate D-pad / TV remote focus
        wv.setFocusable(true);
        wv.setFocusableInTouchMode(true);
        wv.requestFocus();

        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        // CookieManager wrapped safely so stripped TV ROMs cannot crash startup
        try {
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                cookieManager.setAcceptThirdPartyCookies(wv, true);
            }
        } catch (Throwable ignored) {
            // Continue without third-party cookie config if unavailable
        }

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return false;
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                try {
                    hideErrorOverlay();
                    view.setFocusable(true);
                    view.setFocusableInTouchMode(true);
                    view.requestFocus();
                    view.evaluateJavascript(
                            "(function(){try{window.focus();}catch(e){}})();",
                            null
                    );
                } catch (Throwable ignored) {
                    // Ignore JS evaluation errors on early load
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                        CharSequence desc = error != null ? error.getDescription() : "Error de conexión";
                        int code = error != null ? error.getErrorCode() : -1;
                        showWebErrorOverlay(
                                "No se pudo cargar MAJAGUAS.NET16 TV",
                                "URL: " + targetUrl + "\nCódigo: " + code + "\nDetalle: " + desc
                        );
                    }
                } catch (Throwable ignored) {
                    // Ignore overlay display errors
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                super.onReceivedError(view, errorCode, description, failingUrl);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                    showWebErrorOverlay(
                            "No se pudo cargar MAJAGUAS.NET16 TV",
                            "URL: " + (failingUrl != null ? failingUrl : targetUrl)
                                    + "\nCódigo: " + errorCode + "\nDetalle: " + description
                    );
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                showWebErrorOverlay(
                        "El motor de video se reinició",
                        "Presiona Reintentar para volver a abrir MAJAGUAS.NET16 TV."
                );
                return true;
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                try {
                    if (customFullscreenView != null) {
                        callback.onCustomViewHidden();
                        return;
                    }
                    customFullscreenView = view;
                    customViewCallback = callback;
                    if (webView != null) {
                        webView.setVisibility(View.GONE);
                    }
                    rootContainer.addView(
                            customFullscreenView,
                            new FrameLayout.LayoutParams(
                                    ViewGroup.LayoutParams.MATCH_PARENT,
                                    ViewGroup.LayoutParams.MATCH_PARENT
                            )
                    );
                    enableImmersiveFullscreen();
                } catch (Throwable ignored) {
                    // Ignore fullscreen video view errors
                }
            }

            @Override
            public void onHideCustomView() {
                try {
                    if (customFullscreenView == null) {
                        return;
                    }
                    rootContainer.removeView(customFullscreenView);
                    customFullscreenView = null;
                    if (customViewCallback != null) {
                        customViewCallback.onCustomViewHidden();
                        customViewCallback = null;
                    }
                    if (webView != null) {
                        webView.setVisibility(View.VISIBLE);
                    }
                    focusWebView();
                    enableImmersiveFullscreen();
                } catch (Throwable ignored) {
                    // Ignore cleanup errors
                }
            }
        });

        return wv;
    }

    private LinearLayout buildErrorOverlay() {
        LinearLayout overlay = new LinearLayout(this);
        overlay.setOrientation(LinearLayout.VERTICAL);
        overlay.setGravity(Gravity.CENTER);
        overlay.setBackgroundColor(Color.parseColor("#07110E"));
        int pad = dp(32);
        overlay.setPadding(pad, pad, pad, pad);
        overlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        errorTitleView = new TextView(this);
        errorTitleView.setTextColor(Color.parseColor("#85E62E"));
        errorTitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        errorTitleView.setGravity(Gravity.CENTER);
        overlay.addView(errorTitleView);

        errorDetailView = new TextView(this);
        errorDetailView.setTextColor(Color.parseColor("#E2E8F0"));
        errorDetailView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        errorDetailView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        detailParams.topMargin = dp(16);
        detailParams.bottomMargin = dp(24);
        errorDetailView.setLayoutParams(detailParams);
        overlay.addView(errorDetailView);

        Button retryBtn = new Button(this);
        retryBtn.setText("Reintentar");
        retryBtn.setTextColor(Color.parseColor("#061104"));
        retryBtn.setBackgroundColor(Color.parseColor("#6BBF1A"));
        retryBtn.setPadding(dp(28), dp(12), dp(28), dp(12));
        retryBtn.setFocusable(true);
        retryBtn.setFocusableInTouchMode(true);
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                hideErrorOverlay();
                if (webView != null) {
                    webView.loadUrl(targetUrl);
                    focusWebView();
                }
            }
        });
        overlay.addView(retryBtn);

        return overlay;
    }

    private void showWebErrorOverlay(String title, String detail) {
        if (errorOverlay == null || errorTitleView == null || errorDetailView == null) {
            return;
        }
        errorTitleView.setText(title);
        errorDetailView.setText(detail);
        errorOverlay.setVisibility(View.VISIBLE);
        if (errorOverlay.getChildCount() > 2) {
            errorOverlay.getChildAt(2).requestFocus();
        }
    }

    private void hideErrorOverlay() {
        if (errorOverlay != null) {
            errorOverlay.setVisibility(View.GONE);
        }
    }

    private void showFatalStartupError(Throwable t) {
        try {
            ScrollView scroll = new ScrollView(this);
            scroll.setBackgroundColor(Color.parseColor("#07110E"));
            int pad = dp(28);

            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setPadding(pad, pad, pad, pad);

            TextView heading = new TextView(this);
            heading.setText("Error al iniciar MAJAGUAS.NET16 TV");
            heading.setTextColor(Color.parseColor("#F87171"));
            heading.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
            box.addView(heading);

            StringWriter sw = new StringWriter();
            t.printStackTrace(new PrintWriter(sw));

            TextView trace = new TextView(this);
            trace.setText(t.getClass().getName() + ": " + t.getMessage() + "\n\n" + sw.toString());
            trace.setTextColor(Color.parseColor("#F1F5F9"));
            trace.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            lp.topMargin = dp(16);
            trace.setLayoutParams(lp);
            box.addView(trace);

            scroll.addView(box);
            setContentView(scroll);
        } catch (Throwable ignored) {
            // Last-resort safeguard
        }
    }

    private void focusWebView() {
        try {
            if (webView != null && (errorOverlay == null || errorOverlay.getVisibility() != View.VISIBLE)) {
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
            }
        } catch (Throwable ignored) {
            // Ignore focus error
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
            focusWebView();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (webView != null) {
                webView.onResume();
            }
            enableImmersiveFullscreen();
            focusWebView();
        } catch (Throwable ignored) {
            // Ignore resume error
        }
    }

    @Override
    protected void onPause() {
        try {
            if (webView != null) {
                webView.onPause();
            }
        } catch (Throwable ignored) {
            // Ignore pause error
        }
        super.onPause();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        try {
            int keyCode = event.getKeyCode();

            if (webView != null
                    && customFullscreenView == null
                    && (errorOverlay == null || errorOverlay.getVisibility() != View.VISIBLE)
                    && isRemoteNavigationKey(keyCode)) {
                if (!webView.hasFocus()) {
                    webView.requestFocus();
                }
            }

            if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
                if (customFullscreenView != null && customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    return true;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return true;
                }
            }
        } catch (Throwable ignored) {
            // Fall through to super
        }

        return super.dispatchKeyEvent(event);
    }

    private boolean isRemoteNavigationKey(int keyCode) {
        return keyCode == KeyEvent.KEYCODE_DPAD_UP
                || keyCode == KeyEvent.KEYCODE_DPAD_DOWN
                || keyCode == KeyEvent.KEYCODE_DPAD_LEFT
                || keyCode == KeyEvent.KEYCODE_DPAD_RIGHT
                || keyCode == KeyEvent.KEYCODE_DPAD_CENTER
                || keyCode == KeyEvent.KEYCODE_ENTER
                || keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER;
    }

    @SuppressWarnings("deprecation")
    private void enableImmersiveFullscreen() {
        try {
            if (getWindow() == null) {
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                getWindow().setDecorFitsSystemWindows(false);
                WindowInsetsController controller = getWindow().getInsetsController();
                if (controller != null) {
                    controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    controller.setSystemBarsBehavior(
                            WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                }
            } else {
                View decorView = getWindow().getDecorView();
                if (decorView != null) {
                    decorView.setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    );
                }
            }
        } catch (Throwable ignored) {
            // Never crash on manufacturer-customized TV window APIs
        }
    }

    @Override
    protected void onDestroy() {
        try {
            if (webView != null) {
                webView.destroy();
                webView = null;
            }
        } catch (Throwable ignored) {
            // Ignore destroy error
        }
        super.onDestroy();
    }
}
