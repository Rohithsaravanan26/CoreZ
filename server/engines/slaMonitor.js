/**
 * CORE Z — SLA Monitor (Algorithm 5)
 * Runs every 15 minutes via setInterval.
 * Queries Supabase for overdue IN_PRODUCTION projects and marks them SLA_BREACH.
 * Applies -15 trust score penalty to assigned editor.
 */

const { createClient } = require('@supabase/supabase-js');
const { applySLABreachPenalty } = require('./trustEngine');

let supabase = null;

function initSupabase() {
  if (supabase) return supabase;
  const url  = process.env.SUPABASE_URL;
  const key  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.warn('[SLA Monitor] Supabase not configured — monitor disabled.');
    return null;
  }
  supabase = createClient(url, key);
  return supabase;
}

async function checkSLABreaches() {
  const sb = initSupabase();
  if (!sb) return;

  try {
    const now = new Date().toISOString();

    // Find projects past their deadline still in production
    const { data: overdueProjects, error } = await sb
      .from('projects')
      .select('id, assigned_editor_id, title')
      .lt('deadline_timestamp', now)
      .in('status', ['IN_PRODUCTION', 'ASSIGNED'])
      .not('assigned_editor_id', 'is', null);

    if (error) {
      console.error('[SLA Monitor] Query error:', error.message);
      return;
    }

    if (!overdueProjects || overdueProjects.length === 0) return;

    console.log(`[SLA Monitor] Found ${overdueProjects.length} SLA breach(es). Processing...`);

    for (const project of overdueProjects) {
      // 1. Update project status to SLA_BREACH
      await sb
        .from('projects')
        .update({ status: 'SLA_BREACH', updated_at: now })
        .eq('id', project.id);

      // 2. Fetch editor's current trust score
      const { data: editor } = await sb
        .from('profiles')
        .select('trust_score, reputation_tier')
        .eq('id', project.assigned_editor_id)
        .single();

      if (editor) {
        const newScore = applySLABreachPenalty(editor.trust_score || 80);
        const newTier  = newScore >= 90 ? 'ELITE' : newScore >= 70 ? 'VERIFIED' : 'PROBATION';

        await sb
          .from('profiles')
          .update({
            trust_score:     newScore,
            reputation_tier: newTier,
            updated_at:      now
          })
          .eq('id', project.assigned_editor_id);

        console.log(`[SLA Monitor] Editor ${project.assigned_editor_id} trust: ${editor.trust_score} → ${newScore} (${newTier})`);
      }
    }
  } catch (err) {
    console.error('[SLA Monitor] Unexpected error:', err.message);
  }
}

/**
 * Start the SLA monitor. Runs immediately then every 15 minutes.
 */
function startSLAMonitor() {
  const INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
  console.log('[SLA Monitor] Started — checking every 15 minutes.');

  // Run immediately on startup
  checkSLABreaches();

  // Then on interval
  setInterval(checkSLABreaches, INTERVAL_MS);
}

module.exports = { startSLAMonitor, checkSLABreaches };
