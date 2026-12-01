package com.leftjoiner.urbanpulse.urbanpulse.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.leftjoiner.urbanpulse.urbanpulse.dto.ReviewEditRequest;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.StatusChangeEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.UserEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentCategory;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.Priority;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.IncidentMapper;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentInformationRequestRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.IncidentRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.StatusChangeRepository;
import com.leftjoiner.urbanpulse.urbanpulse.repository.UserRepository;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;

class InitialReviewEditingStatusTest {
    @ParameterizedTest
    @EnumSource(IncidentStatus.class)
    void editPreservesStatusAndRecordsActor(IncidentStatus status) {
        var incidents = mock(IncidentRepository.class);
        var history = mock(StatusChangeRepository.class);
        var users = mock(UserRepository.class);
        var service = new InitialReviewService(incidents, history, users, new IncidentMapper(),
            mock(IncidentInformationRequestRepository.class));
        var id = UUID.randomUUID();
        var actorId = UUID.randomUUID();
        var actor = new UserEntity();
        var incident = new IncidentEntity();
        incident.setStatus(status);
        incident.setCategory(IncidentCategory.CLEANING);
        incident.setPriority(Priority.LOW);
        when(incidents.findForReview(id)).thenReturn(Optional.of(incident));
        when(users.findById(actorId)).thenReturn(Optional.of(actor));

        service.edit(id, new ReviewEditRequest(IncidentCategory.TRAFFIC, Priority.HIGH, 36.7, -4.4), actorId);

        var saved = ArgumentCaptor.forClass(StatusChangeEntity.class);
        verify(history).save(saved.capture());
        assertEquals(status, incident.getStatus());
        assertEquals(status, saved.getValue().getPreviousStatus());
        assertEquals(status, saved.getValue().getStatus());
        assertSame(actor, saved.getValue().getUser());
        assertEquals("INCIDENT_EDITED", saved.getValue().getComment());
        assertEquals(IncidentCategory.TRAFFIC, incident.getCategory());
        assertEquals(Priority.HIGH, incident.getPriority());
    }
}
