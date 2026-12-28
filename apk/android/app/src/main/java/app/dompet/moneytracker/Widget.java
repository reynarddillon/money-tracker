package app.dompet.moneytracker;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Widget layar depan: angka hari ini, tombol catat, dan tombol pindai struk.
 * js/hp.js menitipkan angka untuk lima minggu ke depan, jadi tiap ganti hari widgetnya cukup mengambil barisnya sendiri.
 */
public class Widget extends AppWidgetProvider {

    static SharedPreferences box(Context c) { return c.getSharedPreferences("hp", Context.MODE_PRIVATE); }

    static JSONObject given(Context c) {
        try { return new JSONObject(box(c).getString("widget", "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    /** Dipasang, diubah ukurannya, lewat tengah malam, atau jam dan zona waktu HP-nya diganti: semuanya cukup digambar ulang. */
    @Override
    public void onReceive(Context c, Intent i) { draw(c); }

    static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids.length == 0) return;

        Map<SizeF, RemoteViews> sizes = sizes(c);
        for (int id : ids) m.updateAppWidget(id, Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? new RemoteViews(sizes) : fit(sizes, m.getAppWidgetOptions(id)));

        // Alarm biasa: tidak membangunkan HP, cukup jalan begitu HP-nya menyala setelah tengah malam.
        long midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        c.getSystemService(AlarmManager.class).setWindow(AlarmManager.RTC, midnight, 600_000, PendingIntent.getBroadcast(c, 0, new Intent(c, Widget.class), PendingIntent.FLAG_IMMUTABLE));
    }

    /** Semua pasangan lebar dan tinggi harus ada, karena Android 12 ke atas memilih yang ukurannya paling dekat di antara yang muat. */
    static Map<SizeF, RemoteViews> sizes(Context c) {
        Map<SizeF, RemoteViews> all = new LinkedHashMap<>();
        for (int w : new int[] { 110, 150, 230 }) for (int h : new int[] { 40, 135, 170 }) all.put(new SizeF(w, h), view(c, w, h));
        return all;
    }

    /** Sebelum Android 12, ukurannya harus dipilih sendiri. */
    private static RemoteViews fit(Map<SizeF, RemoteViews> sizes, Bundle room) {
        int w = room.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), h = room.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        RemoteViews best = null;
        for (Map.Entry<SizeF, RemoteViews> x : sizes.entrySet()) if (best == null || (x.getKey().getWidth() <= w && x.getKey().getHeight() <= h)) best = x.getValue();
        return best;
    }

    /** Makin besar widgetnya, makin banyak isinya. Angkanya selalu ada. */
    static RemoteViews view(Context c, int w, int h) {
        boolean card = h >= 135, tall = h >= 170;
        JSONObject g = given(c);
        JSONArray days = g.optJSONArray("days"), day = null;
        String today = LocalDate.now().toString();
        for (int i = 0; days != null && i < days.length(); i++) if (today.equals(days.optJSONArray(i).optString(0))) day = days.optJSONArray(i);
        boolean late = day != null && day.optInt(4) == 1;

        RemoteViews v = new RemoteViews(c.getPackageName(), card ? R.layout.widget : R.layout.widget_baris);
        if (day != null) {
            v.setTextViewText(tall ? R.id.judul_dua : R.id.judul, day.optString(1));
            v.setTextViewText(late ? R.id.lewat : R.id.angka, day.optString(2));
            v.setTextViewText(R.id.keterangan, day.optString(3));
        } else v.setTextViewText(R.id.kosong, g.optString("open", c.getString(R.string.widget_open)));
        show(v, R.id.judul, day != null && !tall);
        show(v, R.id.judul_dua, day != null && tall);
        show(v, R.id.angka, day != null && !late); // berganti dengan yang merah, supaya warnanya tetap ikut saat HP-nya beralih ke mode gelap
        show(v, R.id.lewat, late);
        show(v, R.id.keterangan, day != null && tall);
        show(v, R.id.kosong, day == null);
        show(v, R.id.catat, card || w >= 150);
        show(v, R.id.pindai, w >= (card ? 150 : 230));
        String add = g.optString("add", c.getString(R.string.widget_add));
        v.setTextViewText(R.id.catat_teks, add);
        v.setContentDescription(R.id.catat, add);
        v.setContentDescription(R.id.pindai, g.optString("scan", c.getString(R.string.shortcut_scan)));
        v.setOnClickPendingIntent(R.id.buka, open(c, null));
        v.setOnClickPendingIntent(R.id.catat, open(c, "catat"));
        v.setOnClickPendingIntent(R.id.pindai, open(c, "pindai"));
        return v;
    }

    private static void show(RemoteViews v, int id, boolean yes) { v.setViewVisibility(id, yes ? View.VISIBLE : View.GONE); }

    /** Alamatnya sama dengan pintasan di ikon aplikasi, dan dibaca oleh js/hp.js. */
    private static PendingIntent open(Context c, String where) {
        Intent i = new Intent(where == null ? Intent.ACTION_MAIN : Intent.ACTION_VIEW, where == null ? null : Uri.parse("moneytracker://" + where), c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 0, where == null ? i.addCategory(Intent.CATEGORY_LAUNCHER) : i, PendingIntent.FLAG_IMMUTABLE);
    }
}
