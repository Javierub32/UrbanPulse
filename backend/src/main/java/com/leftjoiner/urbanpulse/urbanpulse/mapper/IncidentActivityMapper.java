package com.leftjoiner.urbanpulse.urbanpulse.mapper;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentActivityResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentCommentEntity;
import com.leftjoiner.urbanpulse.urbanpulse.entity.StatusChangeEntity;
import java.util.Map;
import org.springframework.stereotype.Component;

@Component
public class IncidentActivityMapper extends MapperDTO<IncidentActivityResponse, StatusChangeEntity> {
    private static final Map<String, String> TYPES = Map.of(
            "VALIDATED", "INCIDENT_VALIDATED", "REJECTED", "INCIDENT_REJECTED",
            "ASSIGNED", "ASSIGNMENT_CREATED");

    @Override
    public IncidentActivityResponse toDTO(StatusChangeEntity change) {
        return status(change, true, null, null);
    }

    public IncidentActivityResponse status(StatusChangeEntity change, boolean operator, String resolution, java.util.UUID resourceId) {
        String action = change.getComment();
        String type = action == null ? "STATUS_CHANGED" : TYPES.getOrDefault(action, action);
        if (change.getPreviousStatus() == null && change.getStatus() == com.leftjoiner.urbanpulse.urbanpulse.entity.enums.IncidentStatus.REPORTED
                && (action == null || "INCIDENT_REPORTED".equals(action))) type = "INCIDENT_REPORTED";
        boolean stateChange = change.getPreviousStatus() != change.getStatus();
        String description = resolution != null ? resolution : change.getReason();
        if (!operator && action != null && java.util.Set.of("ASSIGNMENT_REJECTED", "ASSIGNMENT_CANCELLED", "ASSIGNMENT_WITHDRAWN", "INCIDENT_REOPENED").contains(action)) {
            description = null;
            if (stateChange) type = "STATUS_CHANGED";
        }
        var actor = change.getUser();
        return new IncidentActivityResponse("status:" + change.getId(), type, stateChange ? "STATUS" : "ACTION",
                change.getChangedAt(), operator && actor != null ? actor.getName() : null,
                operator && actor != null && actor.getRole() != null ? actor.getRole().name() : null,
                change.getPreviousStatus(), change.getStatus(), description, operator ? resourceId : null);
    }

    public IncidentActivityResponse comment(IncidentCommentEntity comment) {
        var author = comment.getAuthor();
        return new IncidentActivityResponse("comment:" + comment.getId(), "COMMENT_ADDED", "ACTION", comment.getCreatedAt(),
                author.getName(), author.getRole() == null ? null : author.getRole().name(), null, null,
                comment.getBody(), comment.getId());
    }
}
