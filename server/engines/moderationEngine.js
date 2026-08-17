/**
 * CORE Z — Chat Moderation Engine (Algorithm 4)
 * Strips or flags messages containing contact info, payment bypass attempts,
 * or off-platform social handles before INSERT into project_messages table.
 */

const MODERATION_RULES = [
  { pattern: /(\+91[\s-]?)?[6-9]\d{9}\b/g,                              reason: 'Phone number detected' },
  { pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,        reason: 'Email address detected' },
  { pattern: /\b(whatsapp|telegram|instagram\s?dm|direct\s?message|dm\s?me)\b/gi, reason: 'Off-platform contact attempt' },
  { pattern: /\b(pay\s?me|gpay|paytm|upi|neft|bank\s?transfer|account\s?number|ifsc)\b/gi, reason: 'Direct payment bypass' },
  { pattern: /\b(my\s?rate|bypass|outside\s?corezone?|direct\s?pay(ment)?)\b/gi, reason: 'Platform bypass attempt' }
];

/**
 * @param {string} text  - Raw message text
 * @returns {{ isValid: boolean, sanitizedText: string, isFlagged: boolean, reasons: string[] }}
 */
function moderateMessage(text = '') {
  if (!text || typeof text !== 'string') {
    return { isValid: true, sanitizedText: '', isFlagged: false, reasons: [] };
  }

  let sanitized  = text;
  let isFlagged  = false;
  const reasons  = [];

  MODERATION_RULES.forEach(({ pattern, reason }) => {
    // Reset lastIndex for global patterns
    pattern.lastIndex = 0;
    if (pattern.test(sanitized)) {
      isFlagged = true;
      reasons.push(reason);
      pattern.lastIndex = 0;
      sanitized = sanitized.replace(pattern, '[Content blocked by Core Z moderation]');
    }
  });

  return {
    isValid:       !isFlagged,
    sanitizedText: sanitized,
    isFlagged,
    reasons
  };
}

module.exports = { moderateMessage };
