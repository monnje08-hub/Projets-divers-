package com.psion.samegame;

import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int LIGHT_CHASSIS = Color.parseColor("#E7E5DE");
    private static final int DARK_CHASSIS = Color.parseColor("#121315");
    private static final int RETRO_CHASSIS = Color.parseColor("#C6C4B2");
    private static final int RETRO_SAGE_CHASSIS = Color.parseColor("#8BA490");
    private static final int FUTURISTIC_CHASSIS = Color.parseColor("#070B14");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        applySystemBars("light");

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge()
                .getWebView()
                .addJavascriptInterface(new ThemeBridge(), "AndroidThemeBridge");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBarsImmersive();
        }
    }

    private void hideSystemBarsImmersive() {
        Window window = getWindow();
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.navigationBars());
        }
    }

    @SuppressWarnings("deprecation")
    private void applySystemBars(String mode) {
        Window window = getWindow();
        boolean isDark = "dark".equals(mode) || "futuristic".equals(mode);
        int barColor;
        if ("futuristic".equals(mode)) {
            barColor = FUTURISTIC_CHASSIS;
        } else if ("dark".equals(mode)) {
            barColor = DARK_CHASSIS;
        } else if ("retro-sage".equals(mode)) {
            barColor = RETRO_SAGE_CHASSIS;
        } else if ("retro".equals(mode)) {
            barColor = RETRO_CHASSIS;
        } else {
            barColor = LIGHT_CHASSIS;
        }

        window.setStatusBarColor(barColor);
        window.setNavigationBarColor(barColor);
        window.getDecorView().setBackgroundColor(barColor);

        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
        hideSystemBarsImmersive();
    }

    private void applyOrientation(String mode) {
        if ("portrait".equals(mode)) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
        } else if ("landscape".equals(mode)) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
        }
    }

    private final class ThemeBridge {
        @JavascriptInterface
        public void setThemeMode(final String mode) {
            runOnUiThread(() -> applySystemBars(mode));
        }

        @JavascriptInterface
        public void setDarkTheme(final boolean isDark) {
            runOnUiThread(() -> applySystemBars(isDark ? "dark" : "light"));
        }

        @JavascriptInterface
        public void setOrientationMode(final String mode) {
            runOnUiThread(() -> applyOrientation(mode));
        }
    }
}
