/**
 * CORE Z — Client Routes
 * GET /api/client/dashboard-stats  — client workspace KPIs
 * GET /api/client/billing          — client billing / transaction history
 * GET /api/discover/feed           — Discover page content feed
 */

const { Router }    = require('express');
const { createClient } = require('@supabase/supabase-js');
const { authenticate, optionalAuth }  = require('../middleware/authenticate');

const router = Router();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// GET /api/client/dashboard-stats
router.get('/dashboard-stats', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'client') {
      return res.status(403).json({ success: false, message: 'Client role required.' });
    }

    // Active projects
    const { data: activeProjects } = await supabase
      .from('projects')
      .select('id, status, client_budget_local, client_budget_currency')
      .eq('client_id', req.userId)
      .in('status', ['SUBMITTED', 'BIDDING', 'ASSIGNED', 'IN_PRODUCTION', 'OPS_REVIEW', 'CLIENT_REVIEW']);

    // Completed projects
    const { data: completedProjects } = await supabase
      .from('projects')
      .select('id, client_budget_local, client_budget_currency')
      .eq('client_id', req.userId)
      .eq('status', 'COMPLETED');

    const totalSpentUsd = (completedProjects || []).reduce((sum, p) => {
      // Normalize to USD approximation for display
      const rates = { USD: 1, EUR: 1.08, GBP: 1.26, INR: 0.012, AUD: 0.65, CAD: 0.74 };
      return sum + (p.client_budget_local * (rates[p.client_budget_currency] || 1));
    }, 0);

    return res.json({
      success: true,
      stats: {
        active_projects:   (activeProjects || []).length,
        completed_projects: (completedProjects || []).length,
        total_spent_usd:   Math.round(totalSpentUsd * 100) / 100
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/client/billing
router.get('/billing', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'client') {
      return res.status(403).json({ success: false, message: 'Client role required.' });
    }

    const { data: projects, error } = await supabase
      .from('projects')
      .select(`
        id, title, category_id, status, escrow_status,
        client_budget_local, client_budget_currency, platform_margin_inr,
        created_at, updated_at,
        editor:assigned_editor_id(full_name, avatar_url)
      `)
      .eq('client_id', req.userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return res.json({ success: true, transactions: projects || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

const handleDiscoverFeed = async (req, res) => {
  try {
    const { category, limit = 24 } = req.query;

    let query = supabase
      .from('v_discover_feed')
      .select('*')
      .order('published_at', { ascending: false })
      .limit(parseInt(limit) || 24);

    if (category && category !== 'all') {
      query = query.eq('category', category);
    }

    const { data, error } = await query;
    if (error) throw error;

    return res.json({ success: true, feed: data || [], count: (data || []).length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// GET /api/client/discover
router.get('/discover', optionalAuth, handleDiscoverFeed);

// GET /api/client/discover/feed
router.get('/discover/feed', optionalAuth, handleDiscoverFeed);

module.exports = router;
