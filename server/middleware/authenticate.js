/**
 * CORE Z — JWT Authentication Middleware
 * Validates the Supabase JWT from Authorization header.
 * Attaches the decoded user to req.user for downstream route handlers.
 */

const { createClient } = require('@supabase/supabase-js');

// Use service role key for server-side JWT validation
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

/**
 * Middleware: authenticate(req, res, next)
 * Expects:  Authorization: Bearer <supabase_access_token>
 * Sets:     req.user = { id, email, role, ... }
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Missing or invalid Authorization header.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    // Verify JWT with Supabase Auth
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
    }

    // Fetch full profile from DB to get role and is_ops flag
    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('id, role, full_name, email, is_ops, trust_score, reputation_tier, currency_code')
      .eq('id', user.id)
      .single();

    if (profileErr || !profile) {
      return res.status(401).json({ success: false, message: 'User profile not found.' });
    }

    req.user   = profile;
    req.userId = profile.id;
    next();
  } catch (err) {
    console.error('[Auth Middleware]', err.message);
    return res.status(500).json({ success: false, message: 'Authentication error.' });
  }
}

/**
 * Optional middleware: allows unauthenticated requests but attaches user if token present.
 */
async function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }
  return authenticate(req, res, next);
}

module.exports = { authenticate, optionalAuth };
