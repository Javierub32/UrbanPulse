import { downloadImages, setupDownload, summaryTrendStats, thresholds } from './images-k6-common.js';

export const options = {
  scenarios: {
    images_constant_rate: {
      executor: 'constant-arrival-rate',
      rate: 2,
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 3,
      maxVUs: 10,
    },
  },
  summaryTrendStats,
  thresholds: { ...thresholds, dropped_iterations: ['count==0'] },
};

export const setup = setupDownload;

export default downloadImages;
