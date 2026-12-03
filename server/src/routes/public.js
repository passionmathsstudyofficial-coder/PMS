import express from 'express';
import { languageResponse, requestLanguage } from '../middleware/language.js';
import { cache } from '../lib/cache.js';
import { asString, isObjectId } from '../lib/request.js';
import { AdSlot, SiteSettings, ActivityLog, ImportantQuestion } from '../models/index.js';
import { hmac } from '../lib/crypto.js';
import { optionalAuth, requireAuth, requirePermission } from '../middleware/auth.js';
import { ApiError } from '../middleware/error.js';
import { searchLimiter } from '../middleware/rateLimits.js';
import { stripProtected } from '../services/crud.js';
import { buildHome } from '../services/home.js';
import { savePreview } from '../services/previewStore.js';
import { previewLocation } from '../services/previewPath.js';
import { resolvePath } from '../services/publicContent.js';
import { search } from '../services/search.js';
import { getSiteBootstrap } from '../services/site.js';
import { visibleParents } from '../services/relationships.js';
import { downloadExternalPdf } from '../services/externalPdf.js';

const router = express.Router();
router.use(async (req, res, next) => { await cache.sync(); next(); });
router.use(languageResponse);
// Browsers must revalidate (cheap 304 via ETag) so admin changes appear immediately; the server cache is cleared on every save.
const FRESH = 'public, no-cache';
const PREVIEW_TYPES = new Set(['Class', 'Chapter', 'Exercise', 'Question', 'Note', 'Page', 'Topic', 'StudyClass', 'StudyChapter', 'StudyTopic', 'QuestionCategory', 'QuestionSet', 'ImportantQuestion']);

const isPreview = (req) => req.query.preview === '1' && Boolean(req.admin);
const intParam = (value, fallback) => Math.max(1, Number.parseInt(value, 10) || fallback);
router.get('/question-papers/:id/download', async (req, res) => {
  if (!isObjectId(req.params.id)) throw new ApiError(404, 'Question paper not found');
  const paper = await ImportantQuestion.findOne(ImportantQuestion.publicFilter({
    _id: req.params.id,
    pdfUrl: { $nin: ['', null] },
  })).lean();
  if (!paper || !await visibleParents(paper)) throw new ApiError(404, 'Question paper not found');

  let pdf;
  try {
    pdf = await downloadExternalPdf(paper.pdfUrl);
  } catch {
    throw new ApiError(502, 'The PDF is currently unavailable. Please try again later.');
  }
  const filename = `question-paper-${Number.isFinite(paper.year) ? paper.year : paper._id}.pdf`;
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  }).send(pdf);
});

router.get('/revision', async (req, res) => {
  const revision = await cache.wrap('public-revision', 1000, async () => {
    const latest = await ActivityLog.findOne().sort({ _id: -1 }).select('_id').lean();
    return hmac(String(latest?._id || 'initial'));
  });
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private').json({ revision });
});

router.get('/site', async (req, res) => {
  res.set('Cache-Control', FRESH);
  res.json(await getSiteBootstrap());
});

router.get('/home', optionalAuth, async (req, res) => {
  const preview = isPreview(req);
  res.set('Cache-Control', preview ? 'no-store' : FRESH);
  res.json(await buildHome(preview));
});

router.get('/sessions', async (req, res) => {
  res.set('Cache-Control', FRESH);
  const { AcademicSession } = await import('../models/index.js');
  const sessions = await AcademicSession.find({ isActive: true }).sort({ sortOrder: 1, year: -1 }).lean();
  res.json({ items: sessions, total: sessions.length });
});

router.get('/resolve', optionalAuth, async (req, res) => {
  const path = asString(req.query.path, 500) || '/';
  const page = intParam(req.query.page, 1);
  const session = asString(req.query.session, 30) || undefined;
  const preview = isPreview(req);
  const cacheKey = `resolve:${path.replace(/\/+$/, '') || '/'}:${page}:${session || 'default'}`;
  const studyPath = /^\/(?:important-questions|notes-formulas)(?:\/|$)/i.test(path);
  const data = preview || studyPath
    ? await resolvePath(path, { preview, page, session, previewToken: asString(req.query.previewToken, 60) })
    : await cache.wrap(cacheKey, 60_000, () => resolvePath(path, { page, session }));
  res.set('Cache-Control', preview ? 'no-store' : FRESH);
  res.json(data);
});

export async function searchHandler(req, res) {
  const data = await search({
    q: asString(req.query.q, 200),
    type: asString(req.query.type, 30) || undefined,
    classNumber: asString(req.query.class, 3) || undefined,
    page: intParam(req.query.page, 1),
    limit: Number.parseInt(req.query.limit, 10) || 20,
    language: requestLanguage(req),
  });
  res.set('Cache-Control', FRESH);
  res.json(data);
}

router.get('/search', searchLimiter, searchHandler);

router.get('/suggest', searchLimiter, async (req, res) => {
  const q = asString(req.query.q, 100);
  if (q.trim().length < 2) return res.json({ results: [] });
  const language = requestLanguage(req);
  const data = await cache.wrap(`suggest:${language}:${q.toLowerCase()}`, 30_000, () => search({ q, limit: 8, language }));
  res.json({ results: data.results, total: data.total });
});

// Stores unsaved editor changes so the admin can preview exactly how the page will look.
router.post('/preview', requireAuth, requirePermission('content:read'), async (req, res) => {
  const { entityType, id, data, solution } = req.body || {};
  if (!PREVIEW_TYPES.has(entityType) || !isObjectId(id)) throw new ApiError(400, 'Invalid preview request');
  const extraStrip = entityType === 'Topic'
    ? ['slug', 'status', 'publishedAt', 'class', 'subject', 'exercise']
    : ['slug', 'status', 'publishedAt', 'class', 'subject', 'chapter', 'exercise'];
  const location = await previewLocation(entityType, id);
  const token = await savePreview({
    entityType,
    id,
    data: { ...stripProtected(data || {}, extraStrip), ...location.relationships },
    solution: entityType === 'Question' && solution ? { blocks: solution.blocks || [], languageMode: solution.languageMode } : null,
  });
  const { relationships, ...responseLocation } = location;
  res.set('Cache-Control', 'no-store').json({ token, ...responseLocation });
});

// Advertisement code runs on its own document inside a sandboxed iframe (no access to the study page).
router.get('/ad-frame/:id', async (req, res) => {
  if (!isObjectId(req.params.id)) throw new ApiError(404, 'Not found');
  const [settings, slot] = await Promise.all([SiteSettings.getSingleton(), AdSlot.findById(req.params.id).lean()]);
  if (!settings.ads?.enabled || !slot?.isEnabled) throw new ApiError(404, 'Not found');
  res.set(
    'Content-Security-Policy',
    "default-src 'none'; script-src https: 'unsafe-inline'; img-src https: data:; style-src https: 'unsafe-inline'; frame-src https:; connect-src https:; font-src https: data:",
  );
  res.set('Cache-Control', FRESH);
  res.set('X-Robots-Tag', 'noindex');
  res
    .type('html')
    .send(
      `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden;display:flex;justify-content:center;align-items:center;min-height:100%}</style></head><body>${slot.code}</body></html>`,
    );
});

export default router;
