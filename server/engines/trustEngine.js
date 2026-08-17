/**
 * CORE Z — Trust Score & Reputation Tier Engine (Algorithm 3)
 * Recalculates editor trust score and tier after each payout release.
 */

/**
 * @param {Object} editor  - Editor metrics from DB
 * @returns {{ score: number, tier: string }}
 */
function recalculateTrustScore(editor = {}) {
  const qualityAvg   = (parseFloat(editor.quality_score)  || 4.8) / 5.0;
  const deadlineAvg  = (parseFloat(editor.deadline_score) || 4.9) / 5.0;
  const revPenalty   = Math.max(0, 1.0 - (parseInt(editor.revisions_count) || 0) * 0.05);
  const slaPenalty   = Math.max(0, 1.0 - (parseInt(editor.sla_breaches)   || 0) * 0.15);

  const score = Math.round(
    (0.30 * qualityAvg + 0.30 * deadlineAvg + 0.25 * revPenalty + 0.15 * slaPenalty) * 100
  );

  let tier = 'VERIFIED';
  if (score >= 90) tier = 'ELITE';
  if (score < 70)  tier = 'PROBATION';

  return { score, tier };
}

/**
 * Apply SLA breach penalty to trust score.
 * Called automatically by slaMonitor.js when a project deadline passes.
 * @param {number} currentScore
 * @returns {number} penalised score
 */
function applySLABreachPenalty(currentScore = 80) {
  return Math.max(0, currentScore - 15);
}

module.exports = { recalculateTrustScore, applySLABreachPenalty };
