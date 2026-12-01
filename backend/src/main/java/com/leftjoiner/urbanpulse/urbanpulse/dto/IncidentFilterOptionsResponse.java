package com.leftjoiner.urbanpulse.urbanpulse.dto;

import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class IncidentFilterOptionsResponse {
    private final List<String> districts;
    private final List<String> departments;
}
