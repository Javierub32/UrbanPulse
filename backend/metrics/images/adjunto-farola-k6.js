import { attachmentSmokeTest } from './images-k6-common.js';

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: { checks: ['rate==1'] },
};

export default attachmentSmokeTest('jpg');
