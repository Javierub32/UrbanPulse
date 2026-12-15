package es.leftjoiners.urbanpulse.auditservice.queue;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

@Component
public class IncidentEventListener {

    private static final Logger log = LoggerFactory.getLogger(IncidentEventListener.class);

    @RabbitListener(queues = "audit.incidents")
    public void receive(String payload) {
        log.info("Evento de prueba recibido: {}", payload);
    }
}