FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml ./
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp verify

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
RUN addgroup -S atmospheric && adduser -S -G atmospheric atmospheric
COPY --from=build /workspace/target/*.jar app.jar
USER atmospheric
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
