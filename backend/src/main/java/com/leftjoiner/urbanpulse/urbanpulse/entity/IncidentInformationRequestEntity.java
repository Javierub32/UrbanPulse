package com.leftjoiner.urbanpulse.urbanpulse.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "\"IncidentInformationRequest\"")
@Getter
@Setter
@NoArgsConstructor
public class IncidentInformationRequestEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "\"id\"", nullable = false, updatable = false)
    private UUID id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "\"incidentId\"", nullable = false)
    private IncidentEntity incident;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "\"requestedById\"", nullable = false)
    private UserEntity requestedBy;
    @Column(name = "\"reason\"", columnDefinition = "text", nullable = false)
    private String reason;
    @Column(name = "\"requestedAt\"", nullable = false)
    private LocalDateTime requestedAt;
    @Column(name = "\"response\"", columnDefinition = "text")
    private String response;
    @Column(name = "\"respondedAt\"")
    private LocalDateTime respondedAt;
    @Column(name = "\"cancelledAt\"")
    private LocalDateTime cancelledAt;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "\"cancelledById\"")
    private UserEntity cancelledBy;
    @Column(name = "\"cancellationReason\"", columnDefinition = "text")
    private String cancellationReason;
}
