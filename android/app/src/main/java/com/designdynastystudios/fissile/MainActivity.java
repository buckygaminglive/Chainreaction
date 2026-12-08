package com.designdynastystudios.fissile;

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.WindowManager;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local multiplayer over Wi-Fi / hotspot (src/lan). Registered before
        // the bridge starts, as Capacitor requires for an app's own plugins.
        registerPlugin(LanPlugin.class);
        super.onCreate(savedInstanceState);
        // A turn-based game is mostly looking and thinking, not touching. The
        // screen timing out mid-thought and locking the phone is the most common
        // way a pass-and-play match gets abandoned.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        goFullscreen();
        preferFastestRefreshRate();
    }

    @Override
    public void onResume() {
        super.onResume();
        goFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // A dialog, the keyboard or the notification shade can bring the bars
        // back; hide them again as soon as the game has focus.
        if (hasFocus) goFullscreen();
    }

    /**
     * Asks for the screen's fastest refresh rate (90, 120Hz...) at its current
     * resolution. Without this, many phones run an app's window at 60Hz to
     * save power, and the WebView's animation frames are held to 60 however
     * fast the game could draw. The game itself decides how many of those
     * refreshes to use (its frame-rate setting, and a steady 60 on a phone
     * that can't keep up). A system setting that limits the refresh rate,
     * like a battery saver, still wins over this request.
     */
    private void preferFastestRefreshRate() {
        Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? getDisplay()
                : getWindowManager().getDefaultDisplay();
        if (display == null) return;
        Display.Mode current = display.getMode();
        Display.Mode best = current;
        for (Display.Mode mode : display.getSupportedModes()) {
            boolean sameSize = mode.getPhysicalWidth() == current.getPhysicalWidth()
                    && mode.getPhysicalHeight() == current.getPhysicalHeight();
            if (sameSize && mode.getRefreshRate() > best.getRefreshRate() + 0.5f) best = mode;
        }
        WindowManager.LayoutParams params = getWindow().getAttributes();
        params.preferredDisplayModeId = best.getModeId();
        params.preferredRefreshRate = best.getRefreshRate();
        getWindow().setAttributes(params);
    }

    /**
     * Immersive full screen: no status bar, no navigation bar. A swipe from
     * the edge shows them briefly (so Back and Home still work) and they hide
     * again on their own. The cutout mode is left at its default, so on a
     * notched phone the game sits below the notch instead of under it.
     */
    private void goFullscreen() {
        WindowInsetsControllerCompat bars =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
