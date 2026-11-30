import { useEffect, useRef } from 'react';
import { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip } from 'chart.js';
import useResolvedTheme from '../hooks/useResolvedTheme.js';

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip);

export default function DailyTrend({ points, label, formatValue }) {
  const canvas = useRef(null);
  const theme = useResolvedTheme();
  useEffect(() => {
    const element = canvas.current;
    const style = getComputedStyle(element);
    const ink = style.getPropertyValue('--ink-3').trim() || (theme === 'dark' ? '#aaa' : '#777');
    const line = style.getPropertyValue('--line').trim() || (theme === 'dark' ? '#444' : '#ddd');
    const chart = new Chart(element, {
      type: 'line',
      data: {
        labels: points.map(p => p.date),
        datasets: [{
          label, data: points.map(p => p.value),
          borderColor: '#ee5c61', backgroundColor: '#ee5c61',
          borderWidth: 2, pointRadius: 0, pointHoverRadius: 4,
          // Daily counts are discrete measurements; do not synthesize hourly values.
          tension: 0,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { ticks: { color: ink, maxTicksLimit: 5, maxRotation: 0 }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: ink, precision: 0, maxTicksLimit: 4 }, grid: { color: line } },
        },
        plugins: {
          tooltip: { callbacks: { label: ctx => label + ': ' + formatValue(ctx.parsed.y) } },
        },
        layout: { padding: 8 },
      },
    });
    return () => chart.destroy();
  }, [points, label, formatValue, theme]);

  return (
    <>
      <canvas ref={canvas} role="img" aria-label={label} />
      <ul className="sr-only" aria-label={label}>
        {points.map(p => <li key={p.time}>{p.date}: {formatValue(p.value)}</li>)}
      </ul>
    </>
  );
}
