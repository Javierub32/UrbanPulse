package com.leftjoiner.urbanpulse.atmospheric.scheduler;

import com.leftjoiner.urbanpulse.atmospheric.service.AtmosphericSyncService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@EnableScheduling
@ConditionalOnProperty(name = "atmospheric.sync.enabled", havingValue = "true")
public class AtmosphericScheduler {
    private final AtmosphericSyncService sync;
    private final int batchSize;

    public AtmosphericScheduler(AtmosphericSyncService sync, @Value("${atmospheric.sync.batch-size}") int batchSize) {
        if (batchSize < 1) throw new IllegalArgumentException("Batch size must be positive");
        this.sync = sync;
        this.batchSize = batchSize;
    }

    @Scheduled(fixedDelayString = "${atmospheric.sync.delay}")
    public void run() {
        sync.syncBatch(batchSize);
    }
}
