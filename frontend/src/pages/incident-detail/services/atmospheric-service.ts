import { ApiError, apiRequest } from '@/services/api-client';
import type { IncidentDetail } from '@/types/incidents';

type Readings = IncidentDetail['atmosphericData'];
type Status = 'PENDING' | 'PARTIAL' | 'COMPLETE' | 'UNAVAILABLE';
type ResponseData = { incidentId: string; status: Status; atmosphericData: Readings };
export type Weather = { readings: Readings; message?: string; retryable?: boolean };

const messages: Record<Status, string | undefined> = {
  PENDING: 'Datos pendientes de cálculo.',
  PARTIAL: 'Datos parciales.',
  COMPLETE: undefined,
  UNAVAILABLE: 'Sin datos disponibles.',
};

export async function getAtmosphere(id: string, signal: AbortSignal): Promise<Weather> {
  try {
    const data = await apiRequest<ResponseData>(
      '/api/atmospheric-data/incidents/' + encodeURIComponent(id), { signal }, true, 'json', 'atmospheric',
    );
    if (data?.incidentId !== id || !Object.hasOwn(messages, data.status)
      || !Array.isArray(data.atmosphericData)
      || !data.atmosphericData.every(row => row && typeof row.key === 'string'
        && typeof row.value === 'string' && typeof row.unit === 'string' && typeof row.source === 'string')) {
      throw new Error('Respuesta atmosférica inválida');
    }
    return { readings: data.atmosphericData, message: messages[data.status] };
  } catch (error) {
    if (signal.aborted) throw error;
    const status = error instanceof ApiError ? error.status : 0;
    if (status === 404) return { readings: [], message: 'Sin datos disponibles.' };
    if (status === 401 || status === 403) return { readings: [], message: 'Sin acceso a los datos atmosféricos.' };
    return { readings: [], message: 'No se pudieron cargar los datos atmosféricos.', retryable: true };
  }
}
