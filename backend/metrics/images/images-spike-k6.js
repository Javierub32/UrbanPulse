import { sleep } from 'k6';
import { downloadImages, setupDownload, summaryTrendStats, thresholds } from './images-k6-common.js';

export const options = {
  scenarios: {
    images_spike: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '10s', target: 1 },
        { duration: '2s', target: 10 },
        { duration: '15s', target: 10 },
        { duration: '2s', target: 1 },
        { duration: '10s', target: 1 },
      ],
    },
  },
  summaryTrendStats,
  thresholds,
};

export const setup = setupDownload;

export default function (data) {
  downloadImages(data);
  sleep(1);
}
