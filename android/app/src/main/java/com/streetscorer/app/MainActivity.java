package com.streetscorer.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final long SPLASH_SAFETY_TIMEOUT_MS = 10000L;
    private volatile boolean keepSplashOnScreen = true;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable releaseSplashRunnable = () -> keepSplashOnScreen = false;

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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
        splashScreen.setKeepOnScreenCondition(() -> keepSplashOnScreen);

        super.onCreate(savedInstanceState);

        mainHandler.postDelayed(releaseSplashRunnable, SPLASH_SAFETY_TIMEOUT_MS);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(
                new SplashBridge(mainHandler, releaseSplashRunnable),
                "StreetScorerNativeSplash"
            );
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(releaseSplashRunnable);
        super.onDestroy();
    }
}
