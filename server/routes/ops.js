/**
 * CORE Z — Ops Routes
 * All routes require authenticate + requireOps middleware.
 *
 * GET  /api/ops/stats                   — platform-wide KPIs
 * GET  /api/ops/bids                    — all proposals grouped by project
 * POST /api/ops/assign                  — assign editor to project
 * GET  /api/ops/deliverables/pending    — deliverables awaiting QA
 * POST /api/ops/qa/approve              — approve deliverable, release to client
 * POST /api/ops/qa/reject               — reject deliverable, notify editor
 * GET  /api/ops/payouts/pending         — payout requests awaiting release
 * POST /api/ops/payouts/release         — release payout, recalculate trust score
 * GET  /api/ops/editors                 — all editor profiles
 * PATCH /api/ops/editors/:id            — update editor profile / trust score
 */

const { Router }    = require('express');
const { z }         = require('zod');
const { createClient } = require('@supabase/supabase-js');
const { authenticate }    = require('../middleware/authenticate');
const { requireOps }      = require('../middleware/requireOps');
const { recalculateTrustScore } = require('../engines/trustEngine');

const router = Router();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Apply auth + ops guard to all routes in this file
router.use(authenticate, requireOps);

// GET /api/ops/stats
router.get('/stats', async (req, res) => {
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const [
      { count: totalProjects },
      { count: activeProjects },
      { count: pendingQA },
      { count: pendingPayouts },
      { data: revenueData }
    ] = await Promise.all([
      supabase.from('projects').select('id', { count: 'exact', head: true }),
      supabase.from('projects').select('id', { count: 'exact', head: true }).in('status', ['IN_PRODUCTION', 'ASSIGNED', 'BIDDING']),
      supabase.from('deliverables').select('id', { count: 'exact', head: true }).eq('ops_approved', false),
      supabase.from('payout_requests').select('id', { count: 'exact', head: true }).eq('status', 'REQUESTED'),
      supabase.from('projects').select('platform_margin_inr').eq('status', 'COMPLETED').gte('updated_at', monthStart)
    ]);

    const monthlyMarginInr = (revenueData || []).reduce((sum, p) => sum + (p.platform_margin_inr || 0), 0);

    return res.json({
      success: true,
      stats: {
        total_projects:     totalProjects   || 0,
        active_projects:    activeProjects  || 0,
        pending_qa:         pendingQA       || 0,
        pending_payouts:    pendingPayouts  || 0,
        monthly_margin_inr: Math.round(monthlyMarginInr)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/ops/bids
router.get('/bids', async (req, res) => {
  try {
    const { data: projects, error } = await supabase
      .from('projects')
      .select(`
        id, title, category_id, editor_payout_inr, turnaround_sla, status,
        created_at,
        proposals(
          id, pitch_text, bid_score, is_assigned, created_at,
          editor:editor_id(id, full_name, trust_score, reputation_tier, software_stack)
        )
      `)
      .in('status', ['BIDDING', 'SUBMITTED'])
      .order('created_at', { ascending: false });

    if (error) throw error;
    return res.json({ success: true, projects: projects || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/ops/assign
router.post('/assign', async (req, res) => {
  try {
    const { project_id, editor_id, proposal_id } = req.body;
    if (!project_id || !editor_id) {
      return res.status(400).json({ success: false, message: 'project_id and editor_id required.' });
    }

    const now = new Date().toISOString();

    // Update project — assign editor and advance status
    const { data: project, error: projErr } = await supabase
      .from('projects')
      .update({ assigned_editor_id: editor_id, status: 'ASSIGNED', updated_at: now })
      .eq('id', project_id)
      .select().single();

    if (projErr) throw projErr;

    // Mark winning proposal as assigned
    if (proposal_id) {
      await supabase.from('proposals').update({ is_assigned: true }).eq('id', proposal_id);
    }

    return res.json({ success: true, project });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/ops/deliverables/pending
router.get('/deliverables/pending', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('deliverables')
      .select(`
        id, version, cdn_watermarked_url, cf_video_uid, ops_notes, created_at,
        project:project_id(id, title, category_id, client_id, turnaround_sla,
          editor:assigned_editor_id(id, full_name, avatar_url)
        )
      `)
      .eq('ops_approved', false)
      .order('created_at', { ascending: true });

    if (error) throw error;
    return res.json({ success: true, deliverables: data || [], count: (data || []).length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/ops/qa/approve
router.post('/qa/approve', async (req, res) => {
  try {
    const { deliverable_id, project_id } = req.body;
    if (!deliverable_id || !project_id) {
      return res.status(400).json({ success: false, message: 'deliverable_id and project_id required.' });
    }
    const now = new Date().toISOString();

    await supabase.from('deliverables').update({ ops_approved: true }).eq('id', deliverable_id);

    const { data: project, error } = await supabase
      .from('projects')
      .update({ status: 'CLIENT_REVIEW', updated_at: now })
      .eq('id', project_id)
      .select().single();

    if (error) throw error;
    return res.json({ success: true, project, message: 'Draft approved. Client notified for review.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/ops/qa/reject
router.post('/qa/reject', async (req, res) => {
  try {
    const { deliverable_id, project_id, reason } = req.body;
    if (!deliverable_id || !project_id) {
      return res.status(400).json({ success: false, message: 'deliverable_id and project_id required.' });
    }

    await supabase.from('deliverables')
      .update({ ops_notes: reason || 'Rejected — re-watermark required.' })
      .eq('id', deliverable_id);

    await supabase.from('projects')
      .update({ status: 'IN_PRODUCTION', updated_at: new Date().toISOString() })
      .eq('id', project_id);

    return res.json({ success: true, message: 'Draft rejected. Editor sent back to production.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/ops/payouts/pending
router.get('/payouts/pending', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('payout_requests')
      .select(`
        id, amount_inr, upi_id, status, created_at, project_ids,
        editor:editor_id(id, full_name, avatar_url, trust_score, reputation_tier)
      `)
      .eq('status', 'REQUESTED')
      .order('created_at', { ascending: true });

    if (error) throw error;
    return res.json({ success: true, payout_requests: data || [], count: (data || []).length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/ops/payouts/release
router.post('/payouts/release', async (req, res) => {
  try {
    const { payout_request_id } = req.body;
    if (!payout_request_id) {
      return res.status(400).json({ success: false, message: 'payout_request_id required.' });
    }

    const now = new Date().toISOString();

    // Fetch payout request
    const { data: payReq, error: payErr } = await supabase
      .from('payout_requests')
      .select('*, editor:editor_id(id, trust_score, reputation_tier, completed_projects_count)')
      .eq('id', payout_request_id)
      .single();

    if (payErr || !payReq) {
      return res.status(404).json({ success: false, message: 'Payout request not found.' });
    }

    // Mark payout PAID
    await supabase.from('payout_requests')
      .update({ status: 'PAID', processed_at: now })
      .eq('id', payout_request_id);

    // Mark projects as PAID
    if (payReq.project_ids?.length > 0) {
      await supabase.from('projects')
        .update({ payout_status: 'PAID', updated_at: now })
        .in('id', payReq.project_ids);
    }

    // Recalculate trust score after successful payout
    const editorProfile = payReq.editor || {};
    const { score: newScore, tier: newTier } = recalculateTrustScore({
      quality_score:   4.8, // Could be fetched from rating history in v2
      deadline_score:  4.9,
      revisions_count: editorProfile.revisions_count || 0,
      sla_breaches:    editorProfile.sla_breaches    || 0
    });

    await supabase.from('profiles')
      .update({
        trust_score:                newScore,
        reputation_tier:            newTier,
        completed_projects_count:   (editorProfile.completed_projects_count || 0) + (payReq.project_ids?.length || 0),
        updated_at:                 now
      })
      .eq('id', payReq.editor_id);

    return res.json({
      success: true,
      message: `Payout of ₹${payReq.amount_inr} released to ${payReq.upi_id}`,
      new_trust_score: newScore,
      new_tier:        newTier
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/ops/payouts/reject
router.post('/payouts/reject', async (req, res) => {
  try {
    const { payout_request_id, reason } = req.body;
    if (!payout_request_id) {
      return res.status(400).json({ success: false, message: 'payout_request_id required.' });
    }

    const now = new Date().toISOString();
    const { data: payReq, error } = await supabase
      .from('payout_requests')
      .update({
        status: 'FAILED',
        ops_notes: reason || 'Rejected by Ops',
        processed_at: now
      })
      .eq('id', payout_request_id)
      .select('id, project_ids')
      .single();

    if (error || !payReq) {
      return res.status(404).json({ success: false, message: 'Payout request not found.' });
    }

    if (payReq.project_ids?.length > 0) {
      await supabase.from('projects')
        .update({ payout_status: 'UNPAID', updated_at: now })
        .in('id', payReq.project_ids);
    }

    return res.json({ success: true, message: 'Payout request rejected and projects reset to UNPAID.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/ops/editors
router.get('/editors', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, avatar_url, trust_score, reputation_tier, software_stack, completed_projects_count, created_at')
      .eq('role', 'editor')
      .order('trust_score', { ascending: false });

    if (error) throw error;
    return res.json({ success: true, editors: data || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/ops/editors/:id
router.patch('/editors/:id', async (req, res) => {
  try {
    const allowed = ['trust_score', 'reputation_tier', 'is_ops', 'full_name', 'software_stack'];
    const updates = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('profiles').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;
    return res.json({ success: true, profile: data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
