package com.leftjoiner.urbanpulse.urbanpulse.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "\"IncidentComment\"")
@Getter
@Setter
@NoArgsConstructor
public class IncidentCommentEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "\"id\"", nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "\"incidentId\"", nullable = false)
    private IncidentEntity incident;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "\"authorId\"", nullable = false)
    private UserEntity author;

    @Column(name = "\"body\"", nullable = false, length = 2000)
    private String body;

    @Column(name = "\"createdAt\"", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "\"visibility\"", nullable = false, length = 32)
    private String visibility = "INTERNAL";
}
