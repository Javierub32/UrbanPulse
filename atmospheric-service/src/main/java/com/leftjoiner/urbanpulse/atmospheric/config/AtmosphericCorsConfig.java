package com.leftjoiner.urbanpulse.atmospheric.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Arrays;

@Configuration
public class AtmosphericCorsConfig implements WebMvcConfigurer {
    private final String[] origins;

    public AtmosphericCorsConfig(@Value("${atmospheric.cors.allowed-origins}") String origins) {
        if (origins.contains("*")) {
            throw new IllegalArgumentException("Specify individual CORS origins instead of wildcards");
        }
        this.origins = Arrays.stream(origins.split(",")).map(String::trim)
                .filter(origin -> !origin.isEmpty()).toArray(String[]::new);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/atmospheric-data/incidents/*")
                .allowedOrigins(origins)
                .allowedMethods("GET")
                .allowedHeaders("Authorization", "Accept", "Content-Type");
    }
}
