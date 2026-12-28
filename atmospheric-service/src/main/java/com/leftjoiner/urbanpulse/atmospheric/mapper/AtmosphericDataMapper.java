package com.leftjoiner.urbanpulse.atmospheric.mapper;

import com.leftjoiner.urbanpulse.atmospheric.dto.AtmosphericDataResponse;
import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericReading;
import com.leftjoiner.urbanpulse.atmospheric.entity.AtmosphericRequest;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;

@Component
public class AtmosphericDataMapper {
    public AtmosphericDataResponse toDTO(AtmosphericRequest request, List<AtmosphericReading> readings) {
        var data = readings.stream()
                .sorted(Comparator.comparing(AtmosphericReading::getVariable)
                        .thenComparing(AtmosphericReading::getObservedAt))
                .map(reading -> new AtmosphericDataResponse.Reading(
                        reading.getVariable(), reading.getValue().toPlainString(), reading.getUnit(),
                        reading.getSource(), reading.getObservedAt()))
                .toList();
        return new AtmosphericDataResponse(request.getIncidentId(), request.getStatus(), data);
    }
}
