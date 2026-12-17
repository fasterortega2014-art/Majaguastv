package com.majaguas.net16.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {

    private static final String APP_URL = "https://majaguastv.vercel.app";
    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

            webView = new WebView(this);
            webView.setBackgroundColor(Color.BLACK);

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            }

            webView.setWebViewClient(new WebViewClient() {
                @SuppressWarnings("deprecation")
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    return false;
                }
            });

            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);

            setContentView(webView);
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
            if (event.getKeyCode() == KeyEvent.KEYCODE_BACK
                    && event.getAction() == KeyEvent.ACTION_UP
                    && webView != null
                    && webView.canGoBack()) {
                webView.goBack();
                return true;
            }
        } catch (Throwable ignored) {
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onDestroy() {
        try {
            if (webView != null) {
                webView.destroy();
                webView = null;
            }
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }
}
