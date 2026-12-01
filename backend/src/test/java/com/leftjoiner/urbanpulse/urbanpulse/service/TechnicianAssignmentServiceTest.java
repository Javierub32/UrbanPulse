package com.leftjoiner.urbanpulse.urbanpulse.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.leftjoiner.urbanpulse.urbanpulse.entity.*;
import com.leftjoiner.urbanpulse.urbanpulse.entity.enums.*;
import com.leftjoiner.urbanpulse.urbanpulse.exception.IncidentNotFoundException;
import com.leftjoiner.urbanpulse.urbanpulse.repository.*;
import com.leftjoiner.urbanpulse.urbanpulse.mapper.TechnicianAssignmentMapper;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class TechnicianAssignmentServiceTest {
    private final AssignmentRepository assignments = mock(AssignmentRepository.class);
    private final IncidentRepository incidents = mock(IncidentRepository.class);
    private final StatusChangeRepository history = mock(StatusChangeRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final IncidentResolutionRepository resolutions = mock(IncidentResolutionRepository.class);
    private final TechnicianAssignmentService service = new TechnicianAssignmentService(assignments, incidents, history, users, new TechnicianAssignmentMapper(), resolutions);
    private final UUID assignmentId = UUID.randomUUID();
    private final UUID incidentId = UUID.randomUUID();
    private final UUID userId = UUID.randomUUID();
    private final IncidentEntity incident = new IncidentEntity();
    private final AssignmentEntity assignment = new AssignmentEntity();
    private final UserEntity technician = new UserEntity();

    @BeforeEach
    void setup() {
        incident.setId(incidentId);
        incident.setStatus(IncidentStatus.ASSIGNED);
        assignment.setId(assignmentId);
        assignment.setIncident(incident);
        assignment.setTechnician(technician);
        assignment.setStatus(AssignmentStatus.PENDING);
        technician.setId(userId);
        when(assignments.findIncidentId(assignmentId)).thenReturn(Optional.of(incidentId));
        when(incidents.findForReview(incidentId)).thenReturn(Optional.of(incident));
        when(assignments.findById(assignmentId)).thenReturn(Optional.of(assignment));
        when(users.findByIdAndRoleAndActiveTrue(userId, UserRole.TECHNICIAN)).thenReturn(Optional.of(technician));
    }

    @Test
    void acceptThenStartRecordsBothActions() {
        service.accept(assignmentId, userId);
        assertEquals(AssignmentStatus.ACCEPTED, assignment.getStatus());
        assertSame(technician, assignment.getAcceptedBy());
        assertEquals(IncidentStatus.ASSIGNED, incident.getStatus());
        service.start(assignmentId, userId);
        assertEquals(AssignmentStatus.IN_PROGRESS, assignment.getStatus());
        assertEquals(IncidentStatus.IN_PROGRESS, incident.getStatus());
        assertNotNull(assignment.getStartedAt());
        var events = ArgumentCaptor.forClass(StatusChangeEntity.class);
        verify(history, times(2)).save(events.capture());
        assertEquals("ASSIGNMENT_ACCEPTED", events.getAllValues().get(0).getComment());
        assertEquals("WORK_STARTED", events.getAllValues().get(1).getComment());
    }

    @Test
    void rejectReturnsToValidatedOnlyWhenNoOtherActiveAssignmentRemains() {
        when(assignments.countByIncident_IdAndStatusIn(eq(incidentId), anyCollection())).thenReturn(0L);
        service.reject(assignmentId, userId, "  No disponible  ");
        assertEquals(AssignmentStatus.REJECTED, assignment.getStatus());
        assertEquals(IncidentStatus.VALIDATED, incident.getStatus());
        var event = ArgumentCaptor.forClass(StatusChangeEntity.class);
        verify(history).save(event.capture());
        assertEquals("No disponible", event.getValue().getReason());
        assertEquals("ASSIGNMENT_REJECTED", event.getValue().getComment());
    }

    @Test
    void rejectKeepsAssignedWhenAnotherAssignmentRemainsActive() {
        when(assignments.countByIncident_IdAndStatusIn(eq(incidentId), anyCollection())).thenReturn(1L);
        service.reject(assignmentId, userId, "No disponible");
        assertEquals(IncidentStatus.ASSIGNED, incident.getStatus());
    }

    @Test
    void cannotStartOrRejectTwiceAndCannotActForAnotherTechnician() {
        var conflict = assertThrows(ResponseStatusException.class, () -> service.start(assignmentId, userId));
        assertEquals(HttpStatus.CONFLICT, conflict.getStatusCode());
        assignment.setStatus(AssignmentStatus.REJECTED);
        assertThrows(ResponseStatusException.class, () -> service.reject(assignmentId, userId, "motivo"));
        assignment.setTechnician(new UserEntity());
        assignment.getTechnician().setId(UUID.randomUUID());
        assertThrows(IncidentNotFoundException.class, () -> service.accept(assignmentId, userId));
        verifyNoInteractions(history);
    }

    @Test
    void teamMemberWhoAcceptedIsTheOnlyOneWhoCanStart() {
        var team = mock(TeamEntity.class);
        when(team.getId()).thenReturn(UUID.randomUUID());
        assignment.setTechnician(null);
        assignment.setAssignedTeam(team);
        technician.setTeam(team);
        service.accept(assignmentId, userId);
        var otherId = UUID.randomUUID();
        var other = new UserEntity();
        other.setId(otherId);
        other.setTeam(team);
        when(users.findByIdAndRoleAndActiveTrue(otherId, UserRole.TECHNICIAN)).thenReturn(Optional.of(other));
        assertThrows(IncidentNotFoundException.class, () -> service.start(assignmentId, otherId));
        assertEquals(IncidentStatus.ASSIGNED, incident.getStatus());
        assertEquals(AssignmentStatus.ACCEPTED, assignment.getStatus());
    }
}
