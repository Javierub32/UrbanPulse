import { downloadImages, setupDownload, summaryTrendStats, thresholds } from './images-k6-common.js';

const rate = Number(__ENV.RATE || 100);
const duration = __ENV.DURATION || '1m';

export const options = {
  scenarios: {
    images_capacity: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration,
      preAllocatedVUs: 5,
      maxVUs: 30,
    },
  },
  tags: { requested_rate: String(rate) },
  summaryTrendStats,
  thresholds: {
    ...thresholds,
    http_req_duration: ['p(95)<500'],
    dropped_iterations: ['count<20'],
  },
};

export const setup = setupDownload;

export default downloadImages;
