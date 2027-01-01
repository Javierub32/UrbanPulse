package com.leftjoiner.urbanpulse.atmospheric.entity;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

public final class ObservationHour {
    private ObservationHour() {}

    public static Instant nearest(Instant registeredAt) {
        return registeredAt.plus(30, ChronoUnit.MINUTES).truncatedTo(ChronoUnit.HOURS);
    }

    // At exactly half past the hour the selected observation is still in the future.
    public static Instant exclusiveCutoff(Instant now) {
        return now.truncatedTo(ChronoUnit.HOURS).plus(30, ChronoUnit.MINUTES);
    }
}
