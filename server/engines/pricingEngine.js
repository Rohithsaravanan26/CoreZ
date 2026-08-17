/**
 * CORE Z — Pricing Engine
 * Converts client budget (any currency) → clamped INR editor payout.
 * Single source of truth — identical logic to frontend store.js for auditability.
 */

const EXCHANGE_RATES = {
  USD: { rate: 83.0,  symbol: '$'  },
  EUR: { rate: 90.0,  symbol: '€'  },
  GBP: { rate: 105.0, symbol: '£'  },
  INR: { rate: 1.0,   symbol: '₹'  },
  AUD: { rate: 54.0,  symbol: '$'  },
  CAD: { rate: 61.0,  symbol: '$'  }
};

/**
 * @param {number} budgetAmount  - Client budget in local currency
 * @param {string} currencyCode  - e.g. 'USD', 'EUR', 'INR'
 * @param {number} videoCount    - Number of videos in the project
 * @returns {Object} Pricing breakdown
 */
function calculateEditorGigPayout(budgetAmount = 25, currencyCode = 'USD', videoCount = 1) {
  const curr = EXCHANGE_RATES[currencyCode?.toUpperCase()] || EXCHANGE_RATES.USD;
  const safeCount  = Math.max(1, parseInt(videoCount) || 1);
  const safeAmount = Math.max(1, parseFloat(budgetAmount) || 25);

  // Convert to INR gross, then derive per-video USD for clamping formula
  const grossInr    = safeAmount * curr.rate;
  const grossUsd    = grossInr / EXCHANGE_RATES.USD.rate;
  const perVideoUsd = grossUsd / safeCount;

  // Clamped payout formula: ₹500–₹2000 per video
  let payoutInr = 500;
  if (perVideoUsd <= 15) {
    payoutInr = 500;
  } else if (perVideoUsd >= 100) {
    payoutInr = 2000;
  } else {
    payoutInr = 500 + ((perVideoUsd - 15) / 85) * 1500;
  }
  payoutInr = Math.min(2000, Math.max(500, Math.round(payoutInr)));

  const totalPayoutInr = payoutInr * safeCount;
  const marginInr      = Math.max(0, Math.round(grossInr - totalPayoutInr));

  return {
    currencyCode:          currencyCode?.toUpperCase() || 'USD',
    currencySymbol:        curr.symbol,
    clientBudgetLocal:     safeAmount,
    clientBudgetFormatted: `${curr.symbol}${safeAmount.toLocaleString('en-US')}`,
    grossInr,
    perVideoUsd,
    payoutInrPerVideo:     payoutInr,
    totalPayoutInr,
    marginInr,
    videoCount:            safeCount
  };
}

module.exports = { calculateEditorGigPayout };
