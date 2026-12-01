package com.leftjoiner.urbanpulse.urbanpulse.mapper;

import com.leftjoiner.urbanpulse.urbanpulse.dto.IncidentCommentResponse;
import com.leftjoiner.urbanpulse.urbanpulse.entity.IncidentCommentEntity;
import org.springframework.stereotype.Component;

@Component
public class IncidentCommentMapper extends MapperDTO<IncidentCommentResponse, IncidentCommentEntity> {
    @Override
    public IncidentCommentResponse toDTO(IncidentCommentEntity comment) {
        return new IncidentCommentResponse(comment.getId(), comment.getAuthor().getId(),
                comment.getAuthor().getName(), comment.getBody(), comment.getCreatedAt(), comment.getVisibility());
    }
}
