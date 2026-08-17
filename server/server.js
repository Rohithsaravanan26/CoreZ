/**
 * CORE Z — Express API Server
 * Entry point for all backend API routes.
 *
 * Architecture:
 *   Browser → Express (Auth, Presign, Business Logic)
 *   Browser → Cloudflare Stream/R2 (Direct Upload — zero backend proxying)
 *   Express → Supabase (PostgreSQL via service role key)
 *
 * Start: node server.js
 * Dev:   nodemon server.js
 */

'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const express   = require('express');
const cors      = require('cors');
const helmet    = require('helmet');
const rateLimit = require('express-rate-limit');

// Route modules
const authRoutes     = require('./routes/auth');
const uploadRoutes   = require('./routes/upload');
const projectRoutes  = require('./routes/projects');
const proposalRoutes = require('./routes/proposals');
const editorRoutes   = require('./routes/editor');
const clientRoutes   = require('./routes/client');
const opsRoutes      = require('./routes/ops');
const messageRoutes  = require('./routes/messages');

// SLA background monitor
const { startSLAMonitor } = require('./engines/slaMonitor');

// ─── App Setup ────────────────────────────────────────────────────────────────
const app  = express();
const PORT = process.env.PORT || 3001;

// ─── Security Middleware ──────────────────────────────────────────────────────
app.use(helmet({
  crossOriginEmbedderPolicy: false, // Allow Cloudflare Stream iframes
  contentSecurityPolicy: false      // Frontend manages its own CSP
}));

// CORS — allow Vite dev server on any port and configured production frontend
const allowedOrigins = [
  process.env.FRONTEND_URL
].filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // curl / Postman / mobile / same-origin
    if (/^https?:\/\/localhost(:\d+)?$/.test(origin) || /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin) || origin.endsWith('.devtunnels.ms') || allowedOrigins.includes(origin)) {
      return cb(null, true);
    }
    cb(new Error(`CORS: Origin ${origin} not allowed.`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-ops-secret', 'x-requested-with']
}));

// ─── Body Parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Rate Limiting ────────────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again later.' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many auth attempts. Wait 15 minutes.' }
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { success: false, message: 'Upload rate limit exceeded. Wait 1 minute.' }
});

app.use(globalLimiter);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'CORE Z API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    env: process.env.NODE_ENV || 'development',
    supabase: !!process.env.SUPABASE_URL,
    cloudflare: !!process.env.CF_API_TOKEN
  });
});

// ─── API Routes ───────────────────────────────────────────────────────────────

// Auth
app.use('/api/auth', authLimiter, authRoutes);
// Current user profile (GET /api/me, PATCH /api/me) — handled inside authRoutes
// but exposed at /api/me
app.get('/api/me', authLimiter, (req, res, next) => {
  req.url = '/me'; next();
}, authRoutes);
app.patch('/api/me', authLimiter, (req, res, next) => {
  req.url = '/me'; next();
}, authRoutes);

// Upload presign
app.use('/api/upload', uploadLimiter, uploadRoutes);

// Projects (CRUD + feedback + approve + status)
app.use('/api/projects', projectRoutes);

// Marketplace + Proposals
app.use('/api', proposalRoutes);

// Editor routes (dashboard-stats, portfolio, earnings, payout-request)
app.use('/api/editor', editorRoutes);

// Deliverables — nested under projects but handled by editorRoutes
app.post('/api/projects/:id/deliverables', (req, res, next) => {
  req.url = `/${req.params.id}/deliverables`;
  next();
}, editorRoutes);

// Client routes (dashboard-stats, billing, discover)
app.use('/api/client', clientRoutes);
app.get('/api/discover', (req, res, next) => {
  req.url = '/discover';
  next();
}, clientRoutes);
app.get('/api/discover/feed', (req, res, next) => {
  req.url = '/discover/feed';
  next();
}, clientRoutes);

// Project messages — GET and POST /api/projects/:id/messages
app.use('/api/projects/:id/messages', messageRoutes);

// Ops routes (all protected by authenticate + requireOps middleware inside ops.js)
app.use('/api/ops', opsRoutes);

// Flagged messages under ops
app.use('/api/ops/messages', messageRoutes);

// ─── 404 Handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`
  });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} → ${status}:`, err.message);
  res.status(status).json({
    success: false,
    message: process.env.NODE_ENV === 'production'
      ? (status < 500 ? err.message : 'Internal server error')
      : err.message
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  const lines = [
    '',
    `  🚀 CORE Z API  →  http://localhost:${PORT}`,
    `  Health check  →  http://localhost:${PORT}/health`,
    `  Supabase      →  ${process.env.SUPABASE_URL ? '✅ Configured' : '⚠️  Not configured (set SUPABASE_URL)'}`,
    `  Cloudflare    →  ${process.env.CF_API_TOKEN  ? '✅ Configured' : '⚠️  Not configured (set CF_API_TOKEN)'}`,
    `  Env           →  ${process.env.NODE_ENV || 'development'}`,
    ''
  ];
  console.log(lines.join('\n'));

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    startSLAMonitor();
  } else {
    console.warn('  ⚠️  SLA Monitor disabled — configure Supabase first.\n');
  }
});

module.exports = app;
