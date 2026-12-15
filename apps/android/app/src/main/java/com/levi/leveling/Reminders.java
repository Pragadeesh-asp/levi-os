package com.levi.leveling;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import java.util.Calendar;

/** One reminder in the morning and one at night, both off until you turn them on. Everything stays on the phone. */
public class Reminders extends BroadcastReceiver {
    private static final String[] KINDS = {"morning", "night"};

    private static SharedPreferences saved(Context context) { return context.getSharedPreferences("reminders", Context.MODE_PRIVATE); }

    static String read(Context context) { return saved(context).getString("morning", "") + "," + saved(context).getString("night", ""); }

    /** A time such as "08:30", or "" for anything else. */
    static String clean(String time) { return time != null && time.matches("([01]\\d|2[0-3]):[0-5]\\d") ? time : ""; }

    static void set(Context context, String morning, String night) {
        saved(context).edit().putString("morning", clean(morning)).putString("night", clean(night)).apply();
        for (String kind : KINDS) plan(context, kind);
    }

    /** The next moment the clock shows this time, always later than now. */
    static long next(String time, long now) {
        Calendar at = Calendar.getInstance();
        at.setTimeInMillis(now);
        at.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time.substring(0, 2)));
        at.set(Calendar.MINUTE, Integer.parseInt(time.substring(3)));
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        if (at.getTimeInMillis() <= now) at.add(Calendar.DAY_OF_YEAR, 1);
        return at.getTimeInMillis();
    }

    private static void plan(Context context, String kind) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent ring = PendingIntent.getBroadcast(context, kind.hashCode(), new Intent(context, Reminders.class).setAction(kind),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.cancel(ring);
        String time = saved(context).getString(kind, "");
        // A reminder may come a few minutes late: that saves battery and needs no special permission.
        if (!time.isEmpty()) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next(time, System.currentTimeMillis()), ring);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String kind = intent.getAction();
        for (String known : KINDS) {
            if (known.equals(kind) && !saved(context).getString(kind, "").isEmpty()) show(context, kind);
            plan(context, known);
        }
    }

    private static void show(Context context, String kind) {
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel("reminders", "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
        boolean morning = kind.equals("morning");
        PendingIntent open = PendingIntent.getActivity(context, 0,
                new Intent(context, MainActivity.class).putExtra("page", "/home").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        notes.notify(1, new Notification.Builder(context, "reminders")
                .setSmallIcon(R.drawable.ic_note).setColor(context.getColor(R.color.brand))
                .setContentTitle(morning ? "Good morning" : "How was today?")
                .setContentText(morning ? "How did you sleep, and what matters today?" : "Tell Levi in a few taps, or skip it.")
                .setContentIntent(open).setAutoCancel(true).build());
    }
}
