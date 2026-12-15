package com.streetscorer.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final long SPLASH_SAFETY_TIMEOUT_MS = 10000L;
    private volatile boolean keepSplashOnScreen = true;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable releaseSplashRunnable = () -> keepSplashOnScreen = false;
    private final OnBackPressedCallback webBackPressedCallback = new OnBackPressedCallback(false) {
        @Override
        public void handleOnBackPressed() {
            WebView webView = bridge != null ? bridge.getWebView() : null;
            if (webView == null) {
                exitAppWithDefaultBack();
                return;
            }
            webView.evaluateJavascript(
                "(function(){try{return window.__streetScorerHandleBack ? Boolean(window.__streetScorerHandleBack()) : false;}catch(e){return false;}})()",
                result -> {
                    if ("true".equals(result)) {
                        return;
                    }
                    if (webView.canGoBack()) {
                        webView.goBack();
                        return;
                    }
                    exitAppWithDefaultBack();
                }
            );
        }
    };

    public static final class SplashBridge {
        private final Handler handler;
        private final Runnable releaseAction;

        public SplashBridge(Handler handler, Runnable releaseAction) {
            this.handler = handler;
            this.releaseAction = releaseAction;
        }

        @JavascriptInterface
        public void hide() {
            handler.removeCallbacks(releaseAction);
            handler.post(releaseAction);
        }
    }

    public static final class BackBridge {
        private final Handler handler;
        private final OnBackPressedCallback callback;

        public BackBridge(Handler handler, OnBackPressedCallback callback) {
            this.handler = handler;
            this.callback = callback;
        }

        @JavascriptInterface
        public void setCanGoBack(boolean canGoBack) {
            handler.post(() -> callback.setEnabled(canGoBack));
        }
    }

    private void exitAppWithDefaultBack() {
        webBackPressedCallback.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
        splashScreen.setKeepOnScreenCondition(() -> keepSplashOnScreen);

        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, webBackPressedCallback);
        mainHandler.postDelayed(releaseSplashRunnable, SPLASH_SAFETY_TIMEOUT_MS);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(
                new SplashBridge(mainHandler, releaseSplashRunnable),
                "StreetScorerNativeSplash"
            );
            this.bridge.getWebView().addJavascriptInterface(
                new BackBridge(mainHandler, webBackPressedCallback),
                "StreetScorerNativeBack"
            );
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(releaseSplashRunnable);
        super.onDestroy();
    }
}
