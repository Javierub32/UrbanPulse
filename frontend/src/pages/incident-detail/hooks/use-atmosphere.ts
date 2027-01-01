import { useEffect, useState } from 'react';

import { atmosphericEnabled } from '@/services/api-client';
import type { IncidentDetail } from '@/types/incidents';
import { getAtmosphere, type Weather } from '../services/atmospheric-service';

export function useAtmosphere(incident?: IncidentDetail) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ incident: IncidentDetail; attempt: number; weather: Weather }>();

  useEffect(() => {
    if (!atmosphericEnabled || !incident?.id) return;
    const controller = new AbortController();
    getAtmosphere(incident.id, controller.signal).then(weather => {
      if (!controller.signal.aborted) setResult({ incident, attempt, weather });
    }).catch(error => {
      if (!controller.signal.aborted) console.warn(error);
    });
    return () => controller.abort();
  }, [incident, attempt]);

  const weather: Weather = !atmosphericEnabled || !incident?.id
    ? { readings: incident?.atmosphericData ?? [] }
    : result && result.incident === incident && result.attempt === attempt
      ? result.weather
      : { readings: [], message: 'Cargando datos atmosféricos…' };
  return { ...weather, retry: weather.retryable ? () => setAttempt(n => n + 1) : undefined };
}
