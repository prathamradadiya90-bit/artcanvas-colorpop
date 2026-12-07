const db = require('../config/db');
const { parsePositiveInt } = require('../utils/params');

const REPORT_REASONS = [
  'inappropriate',
  'spam',
  'harassment',
  'copyright',
  'misleading',
  'other',
];

function ensureJsonCollections(store) {
  store.post_reports = store.post_reports || [];
  store.counters = store.counters || {};
  store.counters.post_reports = store.counters.post_reports || 0;
}

async function createReport({ postId, reporterId, reason = 'inappropriate', details = null }) {
  const numPostId = parsePositiveInt(postId, 'post_id');
  const numReporterId = Number(reporterId);
  const cleanReason =
    typeof reason === 'string' && reason.trim()
      ? reason.trim().slice(0, 100)
      : 'inappropriate';
  const cleanDetails =
    typeof details === 'string' && details.trim() ? details.trim().slice(0, 500) : null;

  if (db.getMode() === 'postgres') {
    const postRes = await db.getPool().query('SELECT id, user_id FROM posts WHERE id = $1', [numPostId]);
    if (postRes.rowCount === 0) return { status: 'not_found' };
    if (postRes.rows[0].user_id === numReporterId) {
      const err = new Error('You cannot report your own post');
      err.statusCode = 400;
      throw err;
    }

    const existing = await db.getPool().query(
      'SELECT id FROM post_reports WHERE post_id = $1 AND reporter_id = $2',
      [numPostId, numReporterId]
    );
    if (existing.rowCount > 0) {
      const err = new Error('You have already reported this post');
      err.statusCode = 409;
      throw err;
    }

    const { rows } = await db.getPool().query(
      `INSERT INTO post_reports (post_id, reporter_id, reason, details)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [numPostId, numReporterId, cleanReason, cleanDetails]
    );
    return { status: 'created', report: rows[0] };
  }

  const store = db.getJsonStore();
  ensureJsonCollections(store);
  const post = (store.posts || []).find((p) => p.id === numPostId);
  if (!post) return { status: 'not_found' };
  if (post.user_id === numReporterId) {
    const err = new Error('You cannot report your own post');
    err.statusCode = 400;
    throw err;
  }

  const dup = store.post_reports.some(
    (r) => r.post_id === numPostId && r.reporter_id === numReporterId
  );
  if (dup) {
    const err = new Error('You have already reported this post');
    err.statusCode = 409;
    throw err;
  }

  store.counters.post_reports += 1;
  const report = {
    id: store.counters.post_reports,
    post_id: numPostId,
    reporter_id: numReporterId,
    reason: cleanReason,
    details: cleanDetails,
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  store.post_reports.push(report);
  db.saveJsonStore();
  return { status: 'created', report };
}

module.exports = {
  REPORT_REASONS,
  createReport,
  ensureJsonCollections,
};
