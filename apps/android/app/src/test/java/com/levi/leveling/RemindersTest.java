package com.levi.leveling;

import static org.junit.Assert.assertEquals;

import java.util.Calendar;
import org.junit.Test;

public class RemindersTest {
    private static long at(int day, int hour, int minute) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(2026, Calendar.DECEMBER, day, hour, minute);
        return c.getTimeInMillis();
    }

    @Test public void comesLaterTodayOrTomorrow() {
        assertEquals(at(15, 21, 30), Reminders.next("21:30", at(15, 8, 0)));
        assertEquals(at(16, 8, 0), Reminders.next("08:00", at(15, 8, 0)));
        assertEquals(at(16, 8, 0), Reminders.next("08:00", at(15, 21, 30)));
    }

    @Test public void acceptsOnlyRealTimes() {
        assertEquals("08:05", Reminders.clean("08:05"));
        for (String bad : new String[] {null, "", "8:05", "24:00", "08:60", "08:05;x"}) assertEquals("", Reminders.clean(bad));
    }
}
