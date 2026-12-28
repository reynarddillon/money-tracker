package app.dompet.moneytracker;

import android.app.KeyguardManager;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager.Authenticators;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.widget.TextView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Layar aplikasinya, dan kuncinya: kalau dinyalakan di Settings, isinya baru terlihat setelah lolos sidik jari atau PIN HP. */
public class MainActivity extends BridgeActivity {

    private static final int ASK = 71;
    private static final int LARGEST = 130; // persen. Di atas ini tulisannya mulai bertabrakan di layar 360 dp
    private static final long GRACE = 60_000; // ditinggal sebentar untuk memotret struk atau mengirim laporan tidak dikunci lagi

    private View cover; // menutupi aplikasinya selama terkunci
    private boolean asking, refused;
    private long left = -GRACE;
    private CancellationSignal question = new CancellationSignal();
    private Consumer<Boolean> answer; // hanya untuk Android 10 ke bawah
    private final List<Runnable> waiting = new ArrayList<>();
    private final OnBackPressedCallback back = new OnBackPressedCallback(false) {
        @Override
        public void handleOnBackPressed() { moveTaskToBack(true); }
    };

    @Override
    protected void onCreate(Bundle state) {
        // Dibuka lagi dari daftar aplikasi terakhir: tautan dari widget atau pintasannya sudah dijalankan dulu
        if (state != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) getIntent().setData(null);
        registerPlugin(Phone.class);
        super.onCreate(state);
        EdgeToEdge.enable(this);
        if (bridge != null) { // kosong kalau HP-nya tidak punya WebView
            WebSettings text = bridge.getWebView().getSettings();
            text.setTextZoom(Math.min(text.getTextZoom(), LARGEST)); // mengikuti ukuran huruf di setelan HP
        }
        getOnBackPressedDispatcher().addCallback(back);
        shade();
    }

    @Override
    public void onStart() {
        super.onStart();
        refused = false;
        if (cover == null && bridge != null && locked() && SystemClock.elapsedRealtime() - left >= GRACE) close();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (cover != null && !asking && !refused) unlock();
    }

    @Override
    public void onStop() {
        super.onStop();
        if (cover == null) left = SystemClock.elapsedRealtime();
    }

    /* ---------- kunci aplikasi ---------- */

    private boolean locked() { return Widget.box(this).getBoolean("lock", false); }

    boolean secure() { return getSystemService(KeyguardManager.class).isDeviceSecure(); }

    void lock(boolean on, Consumer<Boolean> done) {
        Consumer<Boolean> then = ok -> {
            if (ok) Widget.box(this).edit().putBoolean("lock", on).apply();
            shade();
            done.accept(ok);
        };
        if (secure()) ask(then); else then.accept(true);
    }

    void whenOpen(Runnable r) { if (cover == null) r.run(); else waiting.add(r); }

    /** Saat terkunci, isinya juga tidak terlihat di daftar aplikasi terakhir. */
    private void shade() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) setRecentsScreenshotEnabled(!locked());
        else getWindow().setFlags(locked() ? WindowManager.LayoutParams.FLAG_SECURE : 0, WindowManager.LayoutParams.FLAG_SECURE);
    }

    private void close() {
        cover = getLayoutInflater().inflate(R.layout.kunci, null);
        TextView button = cover.findViewById(R.id.buka_kunci);
        button.setText(Widget.given(this).optString("unlock", getString(R.string.unlock)));
        button.setOnClickListener(v -> unlock());
        addContentView(cover, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        bridge.getWebView().setVisibility(View.INVISIBLE); // pembaca layar juga tidak boleh membacanya
        back.setEnabled(true);
    }

    private void open() {
        ((ViewGroup) cover.getParent()).removeView(cover);
        cover = null;
        bridge.getWebView().setVisibility(View.VISIBLE);
        back.setEnabled(false);
        for (Runnable r : waiting) r.run();
        waiting.clear();
    }

    private void unlock() {
        if (secure()) ask(ok -> { if (ok && cover != null) open(); else refused = true; });
        else open(); // kunci layar HP-nya sudah dilepas, jadi tidak ada yang bisa ditanyakan
    }

    /** Yang ditanyakan adalah kunci HP-nya sendiri: sidik jari, wajah, PIN, atau pola. */
    private void ask(Consumer<Boolean> done) {
        question.cancel(); // yang sebelumnya, kalau belum sempat dijawab
        question = new CancellationSignal();
        asking = true;
        Consumer<Boolean> reply = ok -> { asking = false; done.accept(ok); };
        String name = getString(R.string.app_name);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            answer = reply;
            startActivityForResult(getSystemService(KeyguardManager.class).createConfirmDeviceCredentialIntent(name, null), ASK);
            return;
        }
        new BiometricPrompt.Builder(this).setTitle(name).setConfirmationRequired(false).setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL).build()
            .authenticate(question, getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) { reply.accept(true); }

                @Override
                public void onAuthenticationError(int code, CharSequence why) { reply.accept(false); }
            });
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != ASK) super.onActivityResult(code, result, data);
        else if (answer != null) answer.accept(result == RESULT_OK);
    }
}
