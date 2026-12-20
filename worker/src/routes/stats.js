import { Hono } from 'hono';
import { dbAll, dbGet } from '../db.js';
import { readEdgeCache, respondWithEdgeCache } from '../cache.js';
import {
  DAY_MS as DAY,
  STATS_CACHE_TTL_SEC,
  STATS_RECENT_LIMIT,
  STATS_TOP_DOWNLOADS_LIMIT,
  STATS_TYPE_LIMIT,
} from '../constants.js';

const app = new Hono();

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayLabel(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

async function countByDay(d1, table, tsCol, todayStart, seriesStart) {
  return await dbAll(
    d1,
    `SELECT FLOOR((${tsCol} - ?) / ?) AS i, COUNT(*) AS c FROM ${table}
     WHERE ${tsCol} >= ? GROUP BY i`,
    todayStart,
    DAY,
    seriesStart
  );
}

async function dailySeries(d1, days, todayStart) {
  const seriesStart = todayStart - (days - 1) * DAY;
  const dlByDay = await countByDay(d1, 'download_logs', 'downloaded_at', todayStart, seriesStart);
  const upByDay = await countByDay(d1, 'files', 'created_at', todayStart, seriesStart);

  const series = Array.from({ length: days }, (_, k) => {
    const start = todayStart - (days - 1 - k) * DAY;
    return { date: dayLabel(start), ts: start, downloads: 0, uploads: 0 };
  });

  for (const r of dlByDay) {
    const idx = days - 1 + r.i;
    if (series[idx]) series[idx].downloads = r.c;
  }
  for (const r of upByDay) {
    const idx = days - 1 + r.i;
    if (series[idx]) series[idx].uploads = r.c;
  }
  return series;
}

app.get('/heatmap', async (c) => {
  const days = Math.min(Math.max(parseInt(c.req.query('days'), 10) || 365, 31), 731);
  const cachePath = `/api/stats/heatmap?days=${days}`;
  const cached = await readEdgeCache(c, cachePath);
  if (cached) return cached;

  const series = await dailySeries(c.env.DB, days, startOfToday());
  return respondWithEdgeCache(c, cachePath, { days, series }, STATS_CACHE_TTL_SEC);
});

app.get('/', async (c) => {
  const range = Math.min(Math.max(parseInt(c.req.query('range'), 10) || 30, 7), 90);
  const cachePath = `/api/stats?range=${range}`;
  const cached = await readEdgeCache(c, cachePath);
  if (cached) return cached;

  const todayStart = startOfToday();
  const yesterdayStart = todayStart - DAY;
  const sevenAgo = todayStart - 6 * DAY;
  const prevSevenStart = todayStart - 13 * DAY;

  const cnt = async (sql, ...args) => {
    const r = await dbGet(c.env.DB, sql, ...args);
    return r?.c ?? 0;
  };
  const sum = async (sql, ...args) => {
    const r = await dbGet(c.env.DB, sql, ...args);
    return r?.s ?? 0;
  };

  const [
    today_downloads,
    yesterday_downloads,
    downloads_7d,
    downloads_prev_7d,
    total_downloads,
    total_files,
    total_folders,
    total_size,
    files_added_7d,
    size_added_7d,
  ] = await Promise.all([
    cnt('SELECT COUNT(*) c FROM download_logs WHERE downloaded_at >= ?', todayStart),
    cnt('SELECT COUNT(*) c FROM download_logs WHERE downloaded_at >= ? AND downloaded_at < ?', yesterdayStart, todayStart),
    cnt('SELECT COUNT(*) c FROM download_logs WHERE downloaded_at >= ?', sevenAgo),
    cnt('SELECT COUNT(*) c FROM download_logs WHERE downloaded_at >= ? AND downloaded_at < ?', prevSevenStart, sevenAgo),
    cnt('SELECT COUNT(*) c FROM download_logs'),
    cnt('SELECT COUNT(*) c FROM files'),
    cnt('SELECT COUNT(*) c FROM folders'),
    sum('SELECT COALESCE(SUM(size), 0) s FROM files'),
    cnt('SELECT COUNT(*) c FROM files WHERE created_at >= ?', sevenAgo),
    sum('SELECT COALESCE(SUM(size), 0) s FROM files WHERE created_at >= ?', sevenAgo),
  ]);

  const series = await dailySeries(c.env.DB, range, todayStart);

  const typeRows = await dbAll(
    c.env.DB,
    `SELECT ext, COUNT(*) AS count, COALESCE(SUM(size), 0) AS size
     FROM (SELECT COALESCE(NULLIF(LOWER(ext), ''), 'other') AS ext, size FROM files)
     GROUP BY ext ORDER BY count DESC LIMIT ${STATS_TYPE_LIMIT}`
  );

  const typeTotalRow = await dbGet(
    c.env.DB,
    "SELECT COUNT(DISTINCT COALESCE(NULLIF(LOWER(ext), ''), 'other')) c FROM files"
  );

  const last30Start = todayStart - 29 * DAY;
  const top_downloads = await dbAll(
    c.env.DB,
    `SELECT dl.file_id, f.name AS file_name, COUNT(*) AS count, f.ext AS ext, f.size AS size, f.folder_id AS folder_id
     FROM download_logs dl
     JOIN files f ON f.id = dl.file_id
     WHERE dl.downloaded_at >= ?
     GROUP BY dl.file_id
     ORDER BY count DESC, f.name ASC LIMIT ${STATS_TOP_DOWNLOADS_LIMIT}`,
    last30Start
  );

  const recent_uploads = await dbAll(
    c.env.DB,
    `SELECT id, name, ext, size, folder_id, created_at FROM files ORDER BY created_at DESC LIMIT ${STATS_RECENT_LIMIT}`
  );

  const recent_downloads = await dbAll(
    c.env.DB,
    `SELECT f.id, f.name, f.ext, f.size, f.folder_id, MAX(dl.downloaded_at) AS downloaded_at
     FROM download_logs dl
     JOIN files f ON f.id = dl.file_id
     GROUP BY dl.file_id
     ORDER BY downloaded_at DESC LIMIT ${STATS_RECENT_LIMIT}`
  );

  return respondWithEdgeCache(
    c,
    cachePath,
    {
      range,
      today_downloads,
      yesterday_downloads,
      downloads_7d,
      downloads_prev_7d,
      total_downloads,
      total_files,
      total_folders,
      total_size,
      files_added_7d,
      size_added_7d,
      series,
      type_breakdown: typeRows,
      type_total: typeTotalRow?.c ?? 0,
      types: {
        items: typeRows,
        total: typeTotalRow?.c ?? 0,
      },
      top_downloads,
      recent_uploads,
      recent_downloads,
    },
    STATS_CACHE_TTL_SEC
  );
});

export default app;
