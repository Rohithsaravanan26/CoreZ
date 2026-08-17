/**
 * CORE Z — Bid Scoring Engine (Algorithm 2)
 * Computes a 0–100 match score for each editor candidate against a project brief.
 * Mirrors store.js computeBidScore() for server-side enforcement.
 */

/**
 * @param {Object} editor         - Editor profile from DB
 * @param {string} briefCategory  - Category of the project brief
 * @returns {number}              - Match score 0–100
 */
function computeBidScore(editor = {}, briefCategory = '') {
  const ratingRatio  = (parseFloat(editor.rating)       || 4.8)  / 5.0;
  const slaRatio     = (parseFloat(editor.sla_rate)     || 98.0) / 100.0;
  const trustRatio   = (parseFloat(editor.trust_score)  || 90.0) / 100.0;
  const expRatio     = Math.min(1.0, (parseInt(editor.years_exp) || 3) / 10.0);

  let rawScore = (
    0.30 * ratingRatio +
    0.30 * slaRatio +
    0.25 * trustRatio +
    0.15 * expRatio
  ) * 100;

  // Discover reel likes bonus (max +5 pts)
  const reelLikesBonus = Math.min(5, ((parseInt(editor.likes_count) || 1200) / 1000) * 2.5);
  rawScore += reelLikesBonus;

  // Specialization match bonus (+5 pts)
  if (
    editor.specialization &&
    briefCategory &&
    editor.specialization.toLowerCase().includes(briefCategory.toLowerCase())
  ) {
    rawScore += 5;
  }

  return Math.min(100, Math.round(rawScore * 10) / 10);
}

module.exports = { computeBidScore };
