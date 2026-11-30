import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
vi.mock('chart.js', () => {
  const Chart = vi.fn(function () { this.destroy = vi.fn(); });
  Chart.register = vi.fn();
  return { Chart, LineController: {}, LineElement: {}, PointElement: {}, LinearScale: {}, CategoryScale: {}, Tooltip: {} };
});

import { Chart } from 'chart.js';
import DailyTrend from '../components/DailyTrend.jsx';

describe('DailyTrend', () => {
  test('passes real daily points without interpolation, and destroys the chart on unmount', () => {
    const points = [
      { time: 1, date: '11/1', value: 0 },
      { time: 2, date: '11/2', value: 7 },
      { time: 3, date: '11/3', value: 0 },
    ];
    const view = render(<DailyTrend points={points} label="下载" formatValue={String} />);
    const config = Chart.mock.calls.at(-1)[1];
    expect(config.data.labels).toEqual(['11/1', '11/2', '11/3']);
    expect(config.data.datasets[0].data).toEqual([0, 7, 0]);
    expect(config.options.scales.y.beginAtZero).toBe(true);
    expect(config.options.animation).toBe(false);
    expect(screen.getByRole('img', {name:'下载'})).toBeInTheDocument();
    expect(screen.getByText('11/2: 7')).toBeInTheDocument();
    const instance = Chart.mock.instances.at(-1);
    view.unmount();
    expect(instance.destroy).toHaveBeenCalledTimes(1);
  });
});
