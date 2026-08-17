/**
 * CORE Z — Editor Routes
 * GET  /api/editor/dashboard-stats  — editor dashboard KPIs
 * GET  /api/editor/portfolio        — get editor's 3 showcase reel slots
 * POST /api/editor/portfolio        — save/update a showcase reel slot
 * POST /api/projects/:id/deliverables — submit a deliverable draft
 * GET  /api/editor/earnings         — earnings history + pending payout requests
 * POST /api/editor/payout-request   — request a payout for completed projects
 */

const { Router }    = require('express');
const { z }         = require('zod');
const { createClient } = require('@supabase/supabase-js');
const { authenticate }  = require('../middleware/authenticate');

const router = Router();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const DeliverableSchema = z.object({
  cdn_watermarked_url: z.string().url(),
  cf_video_uid:        z.string().optional(),
  r2_video_key:        z.string().optional(),
  ops_notes:           z.string().optional()
});

const PortfolioSchema = z.object({
  slot_number:     z.number().int().min(1).max(3),
  reel_title:      z.string().min(2).max(255),
  category_id:     z.enum(['events','realestate','captions','reels','wedding','decor','youtube','motion']),
  cdn_stream_url:  z.string(),
  // Stream UIDs are intentionally null for R2-only MP4 showcase reels.
  cf_video_uid:    z.string().nullable().optional(),
  r2_object_key:   z.string().nullable().optional(),
  is_live:         z.boolean().default(true)
});

const PayoutRequestSchema = z.object({
  project_ids: z.array(z.string().uuid()).min(1),
  amount_inr:  z.number().positive(),
  upi_id:      z.string().min(5)
});

// GET /api/editor/dashboard-stats
router.get('/dashboard-stats', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'editor') {
      return res.status(403).json({ success: false, message: 'Editor role required.' });
    }

    // Active projects
    const { data: activeProjects } = await supabase
      .from('projects')
      .select('id, status, editor_payout_inr')
      .eq('assigned_editor_id', req.userId)
      .in('status', ['ASSIGNED', 'IN_PRODUCTION', 'OPS_REVIEW', 'CLIENT_REVIEW']);

    // Completed projects this month
    const monthStart = new Date();
    monthStart.setDate(1); monthStart.setHours(0,0,0,0);

    const { data: completedThisMonth } = await supabase
      .from('projects')
      .select('id, editor_payout_inr, payout_status')
      .eq('assigned_editor_id', req.userId)
      .eq('status', 'COMPLETED')
      .gte('updated_at', monthStart.toISOString());

    // Total earnings
    const { data: allCompleted } = await supabase
      .from('projects')
      .select('editor_payout_inr, payout_status')
      .eq('assigned_editor_id', req.userId)
      .eq('status', 'COMPLETED');

    const totalEarnedInr     = (allCompleted || []).reduce((sum, p) => sum + (p.editor_payout_inr || 0), 0);
    const pendingPayoutInr   = (allCompleted || []).filter(p => p.payout_status === 'UNPAID').reduce((sum, p) => sum + (p.editor_payout_inr || 0), 0);

    return res.json({
      success: true,
      stats: {
        active_projects_count:    (activeProjects || []).length,
        completed_this_month:     (completedThisMonth || []).length,
        total_earned_inr:         Math.round(totalEarnedInr),
        pending_payout_inr:       Math.round(pendingPayoutInr),
        trust_score:              req.user.trust_score,
        reputation_tier:          req.user.reputation_tier
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/editor/portfolio
router.get('/portfolio', authenticate, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('showcase_reels')
      .select('*')
      .eq('editor_id', req.userId)
      .order('slot_number');

    if (error) throw error;
    return res.json({ success: true, portfolio: data || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/editor/portfolio
router.post('/portfolio', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'editor') {
      return res.status(403).json({ success: false, message: 'Editor role required.' });
    }
    const body = PortfolioSchema.parse(req.body);

    const { data, error } = await supabase
      .from('showcase_reels')
      .upsert({
        editor_id:      req.userId,
        slot_number:    body.slot_number,
        reel_title:     body.reel_title,
        category_id:    body.category_id,
        cdn_stream_url: body.cdn_stream_url,
        cf_video_uid:   body.cf_video_uid || null,
        r2_object_key:  body.r2_object_key || null,
        is_live:        body.is_live,
        updated_at:     new Date().toISOString()
      }, { onConflict: 'editor_id,slot_number' })
      .select()
      .single();

    if (error) throw error;
    return res.json({ success: true, reel: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        message: err.errors.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; '),
        errors: err.errors
      });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/projects/:id/deliverables
router.post('/:id/deliverables', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'editor') {
      return res.status(403).json({ success: false, message: 'Editor role required.' });
    }
    const body = DeliverableSchema.parse(req.body);

    // Verify editor is assigned to this project
    const { data: project } = await supabase
      .from('projects').select('id, assigned_editor_id, status').eq('id', req.params.id).single();

    if (!project || project.assigned_editor_id !== req.userId) {
      return res.status(403).json({ success: false, message: 'You are not assigned to this project.' });
    }

    // Get next version number
    const { data: lastDeliverable } = await supabase
      .from('deliverables')
      .select('version')
      .eq('project_id', req.params.id)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();

    const version = (lastDeliverable?.version || 0) + 1;

    const { data: deliverable, error } = await supabase
      .from('deliverables')
      .insert([{
        project_id:           req.params.id,
        version,
        cdn_watermarked_url:  body.cdn_watermarked_url,
        cf_video_uid:         body.cf_video_uid || null,
        r2_video_key:         body.r2_video_key || null,
        ops_notes:            body.ops_notes || null,
        ops_approved:         false,
        created_at:           new Date().toISOString()
      }])
      .select().single();

    if (error) throw error;

    // Move project to OPS_REVIEW
    await supabase.from('projects')
      .update({ status: 'OPS_REVIEW', updated_at: new Date().toISOString() })
      .eq('id', req.params.id);

    return res.status(201).json({ success: true, deliverable });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, errors: err.errors });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/editor/earnings
router.get('/earnings', authenticate, async (req, res) => {
  try {
    const { data: projects } = await supabase
      .from('projects')
      .select('id, title, editor_payout_inr, payout_status, status, category_id, updated_at')
      .eq('assigned_editor_id', req.userId)
      .eq('status', 'COMPLETED')
      .order('updated_at', { ascending: false });

    const { data: payoutRequests } = await supabase
      .from('payout_requests')
      .select('*')
      .eq('editor_id', req.userId)
      .order('created_at', { ascending: false });

    const unpaidTotal = (projects || [])
      .filter(p => p.payout_status === 'UNPAID')
      .reduce((sum, p) => sum + (p.editor_payout_inr || 0), 0);

    return res.json({
      success: true,
      projects:       projects || [],
      payout_requests: payoutRequests || [],
      pending_inr:    Math.round(unpaidTotal)
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/editor/payout-request
router.post('/payout-request', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'editor') {
      return res.status(403).json({ success: false, message: 'Editor role required.' });
    }
    const body = PayoutRequestSchema.parse(req.body);

    // Verify all projects are UNPAID and assigned to this editor
    const { data: projects, error: projErr } = await supabase
      .from('projects')
      .select('id, editor_payout_inr, payout_status')
      .in('id', body.project_ids)
      .eq('assigned_editor_id', req.userId)
      .eq('status', 'COMPLETED')
      .eq('payout_status', 'UNPAID');

    if (projErr) throw projErr;
    if (!projects || projects.length === 0) {
      return res.status(400).json({ success: false, message: 'No eligible unpaid projects found.' });
    }

    const totalInr = projects.reduce((sum, p) => sum + (p.editor_payout_inr || 0), 0);

    const { data: request, error } = await supabase
      .from('payout_requests')
      .insert([{
        editor_id:   req.userId,
        project_ids: body.project_ids,
        amount_inr:  Math.round(totalInr),
        upi_id:      body.upi_id,
        status:      'REQUESTED',
        created_at:  new Date().toISOString()
      }])
      .select().single();

    if (error) throw error;

    // Mark projects as payout REQUESTED
    await supabase.from('projects')
      .update({ payout_status: 'REQUESTED', updated_at: new Date().toISOString() })
      .in('id', body.project_ids);

    return res.status(201).json({ success: true, payout_request: request, total_inr: Math.round(totalInr) });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, errors: err.errors });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
