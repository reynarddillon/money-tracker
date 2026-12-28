package app.dompet.moneytracker;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Pasangannya ada di js/hp.js: mengisi widget dan mengatur kunci aplikasi. */
@CapacitorPlugin(name = "Phone")
public class Phone extends Plugin {

    private MainActivity app() { return (MainActivity) getActivity(); }

    @PluginMethod
    public void widget(PluginCall call) {
        Widget.box(getContext()).edit().putString("widget", call.getString("data")).apply();
        Widget.draw(getContext());
        call.resolve();
    }

    /** Menawarkan widgetnya untuk ditaruh di layar depan. Tidak semua HP bisa ditawari begini. */
    @PluginMethod
    public void pin(PluginCall call) {
        AppWidgetManager m = AppWidgetManager.getInstance(getContext());
        call.resolve(new JSObject().put("ok", m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(new ComponentName(getContext(), Widget.class), null, null)));
    }

    @PluginMethod
    public void lock(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        app().runOnUiThread(() -> {
            if (on && !app().secure()) call.resolve(new JSObject().put("ok", false).put("none", true));
            else app().lock(on, ok -> call.resolve(new JSObject().put("ok", ok)));
        });
    }

    /** Menjawab begitu aplikasinya tidak sedang terkunci. */
    @PluginMethod
    public void unlocked(PluginCall call) { app().runOnUiThread(() -> app().whenOpen(call::resolve)); }
}
