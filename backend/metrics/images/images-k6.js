import { sleep } from 'k6';
import { downloadImages, setupDownload, summaryTrendStats, thresholds } from './images-k6-common.js';

export const options = {
  vus: 1,
  duration: '30s',
  summaryTrendStats,
  thresholds,
};

export const setup = setupDownload;

export default function (data) {
  downloadImages(data);
  sleep(1);
}
