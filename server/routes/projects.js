/**
 * CORE Z — Projects Routes
 * GET    /api/projects           — list projects (filtered by role from JWT)
 * POST   /api/projects           — create project (runs pricing engine)
 * GET    /api/projects/:id       — get single project with deliverables
 * PATCH  /api/projects/:id/status — update project status (ops only)
 * POST   /api/projects/:id/feedback     — add timestamp feedback on deliverable
 * PATCH  /api/projects/:id/approve      — client approves deliverable
 */

const { Router }    = require('express');
const { z }         = require('zod');
const { createClient } = require('@supabase/supabase-js');
const { authenticate }  = require('../middleware/authenticate');
const { requireOps }    = require('../middleware/requireOps');
const { calculateEditorGigPayout } = require('../engines/pricingEngine');

const router = Router();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// --- Schemas ---
const CreateProjectSchema = z.object({
  title:              z.string().min(5).max(255),
  category_id:        z.enum(['events','realestate','captions','reels','wedding','decor','youtube','motion']),
  aspect_ratio:       z.enum(['9:16','16:9','1:1']).default('9:16'),
  turnaround_sla:     z.string().default('Standard (48 hrs)'),
  raw_footage_url:    z.string().url(),
  style_reference_url: z.string().url().optional(),
  guidelines:         z.string().optional(),
  video_count:        z.number().int().min(1).max(20).default(1),
  client_budget_local: z.number().positive(),
  client_budget_currency: z.string().length(3).default('USD'),
  deadline_hours:     z.number().positive().default(48)
});

const FeedbackSchema = z.object({
  deliverable_id:   z.string().uuid(),
  timestamp_marker: z.string().min(1).max(20),
  comment_text:     z.string().min(3).max(1000)
});

// GET /api/projects
router.get('/', authenticate, async (req, res) => {
  try {
    const { status, category } = req.query;
    let query = supabase
      .from('projects')
      .select(`
        id, title, status, category_id, aspect_ratio, turnaround_sla,
        deadline_timestamp, video_count, client_budget_local, client_budget_currency,
        editor_payout_inr, platform_margin_inr, escrow_status, payout_status,
        created_at, updated_at,
        client:client_id(id, full_name, company_name, avatar_url),
        editor:assigned_editor_id(id, full_name, avatar_url, trust_score)
      `);

    // Role-based filtering
    if (req.user.role === 'client') {
      query = query.eq('client_id', req.userId);
    } else if (req.user.role === 'editor') {
      query = query.eq('assigned_editor_id', req.userId);
    }
    // ops: no filter — sees all

    if (status)   query = query.eq('status', status);
    if (category) query = query.eq('category_id', category);

    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;

    // Sanitize data based on role
    const sanitizedProjects = (data || []).map(project => {
      if (req.user.role === 'client') {
        delete project.editor_payout_inr;
        delete project.platform_margin_inr;
      } else if (req.user.role === 'editor') {
        delete project.client_budget_local;
        delete project.client_budget_currency;
        delete project.platform_margin_inr;
      }
      return project;
    });

    return res.json({ success: true, projects: sanitizedProjects, count: sanitizedProjects.length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/projects
router.post('/', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'client') {
      return res.status(403).json({ success: false, message: 'Only clients can create projects.' });
    }

    const body = CreateProjectSchema.parse(req.body);

    // Run pricing engine server-side
    const pricing = calculateEditorGigPayout(
      body.client_budget_local,
      body.client_budget_currency,
      body.video_count
    );

    const deadlineTs = new Date(
      Date.now() + body.deadline_hours * 3600 * 1000
    ).toISOString();

    const projectData = {
      client_id:              req.userId,
      title:                  body.title,
      category_id:            body.category_id,
      aspect_ratio:           body.aspect_ratio,
      turnaround_sla:         body.turnaround_sla,
      deadline_timestamp:     deadlineTs,
      raw_footage_url:        body.raw_footage_url,
      style_reference_url:    body.style_reference_url || null,
      guidelines:             body.guidelines || null,
      video_count:            body.video_count,
      client_budget_local:    pricing.clientBudgetLocal,
      client_budget_currency: pricing.currencyCode,
      editor_payout_inr:      pricing.totalPayoutInr,
      platform_margin_inr:    pricing.marginInr,
      status:                 'SUBMITTED',
      escrow_status:          'LOCKED',
      payout_status:          'UNPAID',
      created_at:             new Date().toISOString(),
      updated_at:             new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('projects')
      .insert([projectData])
      .select()
      .single();

    if (error) throw error;

    return res.status(201).json({
      success: true,
      project: data,
      pricing
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: 'Validation error', errors: err.errors });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/projects/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const { data: project, error } = await supabase
      .from('projects')
      .select(`
        *,
        client:client_id(id, full_name, company_name, avatar_url, brand_color_hex),
        editor:assigned_editor_id(id, full_name, avatar_url, trust_score, software_stack),
        deliverables(id, version, cdn_watermarked_url, master_download_url, ops_approved, created_at,
          video_feedback(id, timestamp_marker, comment_text, created_at,
            author:author_id(id, role)
          )
        ),
        project_messages(id, sanitized_text, is_blocked, created_at,
          sender:sender_id(id, role)
        )
      `)
      .eq('id', req.params.id)
      .single();

    if (error || !project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }

    // Access control: client sees own, editor sees assigned, ops sees all
    const isOwner    = project.client_id === req.userId;
    const isAssigned = project.assigned_editor_id === req.userId;
    const isOps      = req.user.role === 'ops' || req.user.is_ops;

    if (!isOwner && !isAssigned && !isOps) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    // Sanitize data based on role
    if (req.user.role === 'client') {
      delete project.editor_payout_inr;
      delete project.platform_margin_inr;
    } else if (req.user.role === 'editor') {
      delete project.client_budget_local;
      delete project.client_budget_currency;
      delete project.platform_margin_inr;
    }

    return res.json({ success: true, project });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/projects/:id/feedback
router.post('/:id/feedback', authenticate, async (req, res) => {
  try {
    const body = FeedbackSchema.parse(req.body);

    const { data, error } = await supabase
      .from('video_feedback')
      .insert([{
        deliverable_id:   body.deliverable_id,
        author_id:        req.userId,
        timestamp_marker: body.timestamp_marker,
        comment_text:     body.comment_text,
        created_at:       new Date().toISOString()
      }])
      .select()
      .single();

    if (error) throw error;
    return res.status(201).json({ success: true, feedback: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, errors: err.errors });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/projects/:id/approve  — client approves deliverable
router.patch('/:id/approve', authenticate, async (req, res) => {
  try {
    const { data: project } = await supabase
      .from('projects').select('client_id, status').eq('id', req.params.id).single();

    if (!project || project.client_id !== req.userId) {
      return res.status(403).json({ success: false, message: 'Not authorized to approve this project.' });
    }

    const { data, error } = await supabase
      .from('projects')
      .update({ status: 'COMPLETED', escrow_status: 'RELEASED', updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select().single();

    if (error) throw error;
    return res.json({ success: true, project: data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/projects/:id/status  — ops only
router.patch('/:id/status', authenticate, requireOps, async (req, res) => {
  try {
    const { status, assigned_editor_id } = req.body;
    const updates = { status, updated_at: new Date().toISOString() };
    if (assigned_editor_id) updates.assigned_editor_id = assigned_editor_id;

    const { data, error } = await supabase
      .from('projects').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;
    return res.json({ success: true, project: data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
