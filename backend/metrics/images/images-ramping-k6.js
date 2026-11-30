import { sleep } from 'k6';
import { downloadImages, setupDownload, summaryTrendStats, thresholds } from './images-k6-common.js';

export const options = {
  scenarios: {
    images_ramping: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '10s', target: 3 },
        { duration: '20s', target: 10 },
        { duration: '10s', target: 5 },
        { duration: '20s', target: 20 },
        { duration: '10s', target: 15 },
        { duration: '10s', target: 30 },
        { duration: '10s', target: 0 },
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
