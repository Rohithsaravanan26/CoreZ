/**
 * CORE Z — Proposals Routes
 * GET  /api/proposals?project_id=xxx  — get all proposals for a project (ops)
 * POST /api/proposals                 — editor submits a bid (runs bid scoring)
 * GET  /api/marketplace               — get BIDDING/SUBMITTED projects for editors
 */

const { Router }    = require('express');
const { z }         = require('zod');
const { createClient } = require('@supabase/supabase-js');
const { authenticate }  = require('../middleware/authenticate');
const { requireOps }    = require('../middleware/requireOps');
const { computeBidScore } = require('../engines/bidScoringEngine');

const router = Router();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const ProposalSchema = z.object({
  project_id: z.string().uuid(),
  pitch_text: z.string().min(20, 'Pitch must be at least 20 characters').max(2000)
});

// GET /api/marketplace  — open briefs available to editors
router.get('/marketplace', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'editor' && !req.user.is_ops) {
      return res.status(403).json({ success: false, message: 'Only editors can access the marketplace.' });
    }

    const { category, search } = req.query;

    let query = supabase
      .from('projects')
      .select(`
        id, title, category_id, aspect_ratio, turnaround_sla,
        deadline_timestamp, video_count, editor_payout_inr,
        created_at, guidelines,
        client:client_id(company_name, selected_category)
      `)
      .in('status', ['SUBMITTED', 'BIDDING'])
      .is('assigned_editor_id', null)  // don't show already-assigned projects
      .order('created_at', { ascending: false });

    if (category && category !== 'all') query = query.eq('category_id', category);

    const { data, error } = await query;
    if (error) throw error;

    // Filter search client-side (title / guidelines)
    let results = data || [];
    if (search) {
      const q = search.toLowerCase();
      results = results.filter(p =>
        p.title?.toLowerCase().includes(q) ||
        p.guidelines?.toLowerCase().includes(q) ||
        p.category_id?.includes(q)
      );
    }

    return res.json({ success: true, briefs: results, count: results.length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/proposals?project_id=xxx
router.get('/proposals', authenticate, requireOps, async (req, res) => {
  try {
    const { project_id } = req.query;
    let query = supabase
      .from('proposals')
      .select(`
        id, pitch_text, bid_score, is_assigned, created_at,
        editor:editor_id(
          id, full_name, avatar_url, trust_score, reputation_tier,
          software_stack, sla_rate, rating
        ),
        project:project_id(id, title, category_id)
      `)
      .order('bid_score', { ascending: false });

    if (project_id) query = query.eq('project_id', project_id);

    const { data, error } = await query;
    if (error) throw error;
    return res.json({ success: true, proposals: data || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/proposals — editor submits a bid
router.post('/proposals', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'editor') {
      return res.status(403).json({ success: false, message: 'Only editors can submit proposals.' });
    }

    const body = ProposalSchema.parse(req.body);

    // Fetch project to check it's in BIDDING/SUBMITTED status
    const { data: project, error: projErr } = await supabase
      .from('projects').select('id, status, category_id').eq('id', body.project_id).single();

    if (projErr || !project) {
      return res.status(404).json({ success: false, message: 'Project not found.' });
    }
    if (!['SUBMITTED', 'BIDDING'].includes(project.status)) {
      return res.status(400).json({ success: false, message: 'Project is no longer accepting proposals.' });
    }

    // Compute bid score using editor profile data
    const bidScore = computeBidScore({
      trust_score:    req.user.trust_score,
      rating:         req.user.rating,
      sla_rate:       req.user.on_time_delivery_rate,
      years_exp:      req.user.years_exp,
      specialization: req.user.software_stack
    }, project.category_id);

    const { data: proposal, error: propErr } = await supabase
      .from('proposals')
      .insert([{
        project_id:  body.project_id,
        editor_id:   req.userId,
        pitch_text:  body.pitch_text,
        bid_score:   bidScore,
        is_assigned: false,
        created_at:  new Date().toISOString()
      }])
      .select()
      .single();

    if (propErr) {
      if (propErr.code === '23505') {
        return res.status(409).json({ success: false, message: 'You have already submitted a proposal for this project.' });
      }
      throw propErr;
    }

    // Update project status to BIDDING if it was SUBMITTED
    if (project.status === 'SUBMITTED') {
      await supabase.from('projects')
        .update({ status: 'BIDDING', updated_at: new Date().toISOString() })
        .eq('id', body.project_id);
    }

    return res.status(201).json({ success: true, proposal, bid_score: bidScore });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, errors: err.errors });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
