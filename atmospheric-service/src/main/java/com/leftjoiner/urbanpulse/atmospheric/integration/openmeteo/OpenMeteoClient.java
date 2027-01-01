package com.leftjoiner.urbanpulse.atmospheric.integration.openmeteo;

import com.leftjoiner.urbanpulse.atmospheric.entity.ObservationHour;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

@Component
public class OpenMeteoClient {
    private static final List<String> WEATHER = List.of("precipitation");
    private static final List<String> AIR = List.of("pm2_5", "pm10", "nitrogen_dioxide");
    public static final List<String> VARIABLES = java.util.stream.Stream.concat(WEATHER.stream(), AIR.stream()).toList();

    public record Observation(String variable, BigDecimal value, String unit, String source,
                              Instant observedAt, double gridLatitude, double gridLongitude) {}

    private final HttpClient http;
    private final JsonMapper json;
    private final URI weatherUrl;
    private final URI airUrl;
    private final Duration timeout;

    public OpenMeteoClient(JsonMapper json,
                           @Value("${open-meteo.weather-url}") URI weatherUrl,
                           @Value("${open-meteo.air-url}") URI airUrl,
                           @Value("${open-meteo.connect-timeout}") Duration connectTimeout,
                           @Value("${open-meteo.request-timeout}") Duration timeout) {
        this.json = json;
        this.weatherUrl = weatherUrl;
        this.airUrl = airUrl;
        this.timeout = timeout;
        this.http = HttpClient.newBuilder().connectTimeout(connectTimeout).build();
    }

    public List<Observation> weather(double lat, double lon, Instant registeredAt)
            throws IOException, InterruptedException {
        return fetch(UriComponentsBuilder.fromUri(weatherUrl), WEATHER,
                "Open-Meteo Weather API", lat, lon, registeredAt);
    }

    public List<Observation> air(double lat, double lon, Instant registeredAt)
            throws IOException, InterruptedException {
        return fetch(UriComponentsBuilder.fromUri(airUrl).queryParam("domains", "cams_europe"),
                AIR,
                "Open-Meteo Air Quality API / CAMS ENSEMBLE", lat, lon, registeredAt);
    }

    private List<Observation> fetch(UriComponentsBuilder url, List<String> variables, String source,
                                    double lat, double lon, Instant registeredAt)
            throws IOException, InterruptedException {
        Instant hour = ObservationHour.nearest(registeredAt);
        var date = hour.atZone(ZoneOffset.UTC).toLocalDate();
        URI uri = url.queryParam("latitude", lat).queryParam("longitude", lon)
                .queryParam("hourly", String.join(",", variables))
                .queryParam("start_date", date).queryParam("end_date", date)
                .queryParam("timezone", "GMT").queryParam("timeformat", "unixtime")
                .build().toUri();
        var request = HttpRequest.newBuilder(uri).timeout(timeout).header("Accept", "application/json").build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IOException("HTTP " + response.statusCode());
        }
        try {
            return parse(json.readTree(response.body()), variables, source, hour);
        } catch (JacksonException ex) {
            throw new IOException("Invalid Open-Meteo JSON", ex);
        }
    }

    private List<Observation> parse(JsonNode root, List<String> variables, String source, Instant hour)
            throws IOException {
        var hourly = root.path("hourly");
        var times = hourly.path("time");
        if (!times.isArray() || !root.path("latitude").isNumber() || !root.path("longitude").isNumber()) {
            throw new IOException("Missing hourly series or grid coordinates");
        }
        double lat = root.path("latitude").doubleValue();
        double lon = root.path("longitude").doubleValue();
        if (!Double.isFinite(lat) || Math.abs(lat) > 90 || !Double.isFinite(lon) || Math.abs(lon) > 180) {
            throw new IOException("Invalid grid coordinates");
        }
        List<Observation> result = new ArrayList<>();
        for (int i = 0; i < times.size(); i++) {
            if (!times.get(i).isIntegralNumber()) {
                throw new IOException("Invalid hourly timestamp");
            }
            if (times.get(i).longValue() != hour.getEpochSecond()) continue;

            for (String variable : variables) {
                var values = hourly.path(variable);
                var unit = root.path("hourly_units").path(variable);
                if (!values.isArray() || values.size() != times.size() || !values.get(i).isNumber()
                        || !unit.isString() || unit.asString().isBlank() || unit.asString().length() > 32) {
                    continue;
                }
                result.add(new Observation(variable, values.get(i).decimalValue(), unit.asString(),
                        source, hour, lat, lon));
            }
            break;
        }
        return result;
    }
}
