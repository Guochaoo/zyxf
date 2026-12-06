import { settleLayout } from './graphLayout.js';

self.onmessage = ({ data }) => {
  const positions = settleLayout(data);
  self.postMessage(positions, [positions.buffer]);
};
