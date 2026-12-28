package com.leftjoiner.urbanpulse.atmospheric.service;

import com.leftjoiner.urbanpulse.atmospheric.dto.AtmosphericDataResponse;
import com.leftjoiner.urbanpulse.atmospheric.mapper.AtmosphericDataMapper;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericReadingRepository;
import com.leftjoiner.urbanpulse.atmospheric.repository.AtmosphericRequestRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AtmosphericDataService {
    private final AtmosphericRequestRepository requests;
    private final AtmosphericReadingRepository readings;
    private final AtmosphericDataMapper mapper;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Optional<AtmosphericDataResponse> findByIncidentId(UUID id) {
        return requests.findById(id)
                .map(request -> mapper.toDTO(request, readings.findByRequest_IncidentId(id)));
    }
}
