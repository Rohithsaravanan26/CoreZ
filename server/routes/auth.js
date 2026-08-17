/**
 * CORE Z — Auth Routes
 * POST /api/auth/register   — create Supabase user + profile
 * POST /api/auth/login      — sign in and return JWT
 * POST /api/auth/logout     — invalidate session
 * POST /api/auth/ops-login  — validate OPS_MASTER_SECRET and return ops session
 * GET  /api/me              — get current user profile
 * PATCH /api/me             — update current user profile
 */

const { Router } = require('express');
const { z } = require('zod');
const { createClient } = require('@supabase/supabase-js');
const { authenticate } = require('../middleware/authenticate');

const router = Router();

// Use anon key for user-facing auth operations
const supabaseAuth = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

// Use service role for profile writes
const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// --- Validation Schemas ---
const RegisterSchema = z.object({
  email:          z.string().email(),
  password:       z.string().min(8, 'Password must be at least 8 characters'),
  full_name:      z.string().min(2),
  role:           z.enum(['client', 'editor']),
  company_name:   z.string().optional(),
  currency_code:  z.string().length(3).optional().default('USD'),
  software_stack: z.string().optional(),
  upi_id:         z.string().optional(),
  selected_category: z.string().optional().default('events'),
  avatar_url:     z.string().url().optional(),
  brand_color_hex: z.string().optional(),
  country_code:   z.string().optional()
});

const LoginSchema = z.object({
  email:    z.string().email(),
  password: z.string().min(1)
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const body = RegisterSchema.parse(req.body);

    // Create pre-confirmed auth user with service role to bypass email rate limits
    let userRecord = null;
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: body.email,
      password: body.password,
      email_confirm: true,
      user_metadata: {
        role:           body.role,
        full_name:      body.full_name,
        company_name:   body.company_name || '',
        software_stack: body.software_stack || '',
        upi_id:         body.upi_id || '',
        currency_code:  body.currency_code || 'USD',
        selected_category: body.selected_category || 'events',
        avatar_url:     body.avatar_url || '',
        brand_color_hex: body.brand_color_hex || '',
        country_code:   body.country_code || ''
      }
    });

    if (error) {
      if (error.message?.toLowerCase().includes('already') || error.status === 422) {
        // User already registered in auth.users — update their password & profile
        const { data: listData } = await supabaseAdmin.auth.admin.listUsers();
        const existing = listData?.users?.find(u => u.email?.toLowerCase() === body.email.toLowerCase());
        if (existing) {
          userRecord = existing;
          await supabaseAdmin.auth.admin.updateUserById(existing.id, {
            password: body.password,
            email_confirm: true,
            user_metadata: {
              role:           body.role,
              full_name:      body.full_name,
              company_name:   body.company_name || '',
              software_stack: body.software_stack || '',
              upi_id:         body.upi_id || '',
              currency_code:  body.currency_code || 'USD',
              selected_category: body.selected_category || 'events',
              avatar_url:     body.avatar_url || '',
              brand_color_hex: body.brand_color_hex || '',
              country_code:   body.country_code || ''
            }
          });
        } else {
          throw error;
        }
      } else {
        throw error;
      }
    } else {
      userRecord = data.user;
    }

    // Upsert full profile in profiles table
    if (userRecord) {
      await supabaseAdmin.from('profiles').upsert({
        id:             userRecord.id,
        email:          body.email,
        full_name:      body.full_name,
        role:           body.role,
        company_name:   body.company_name || null,
        currency_code:  body.currency_code || 'USD',
        software_stack: body.software_stack || null,
        upi_id:         body.upi_id || null,
        selected_category: body.selected_category || 'events',
        avatar_url:     body.avatar_url || 'assets/logo.svg',
        brand_color_hex: body.brand_color_hex || '#CBF300',
        country_code:   body.country_code || 'US',
        updated_at:     new Date().toISOString()
      }, { onConflict: 'id' });
    }

    return res.status(201).json({
      success: true,
      message: 'Account created. You can now access your workspace.',
      user: {
        id:        userRecord?.id,
        email:     body.email,
        role:      body.role,
        full_name: body.full_name
      }
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: 'Validation error', errors: err.errors });
    }
    console.error('[Auth] Register error:', err.message);
    return res.status(400).json({ success: false, message: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = LoginSchema.parse(req.body);
    const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, role, full_name, email, trust_score, reputation_tier, currency_code, selected_category')
      .eq('id', data.user.id)
      .single();

    return res.json({
      success: true,
      user:    profile || { id: data.user.id, email, role: data.user.user_metadata?.role || 'client' },
      session: data.session,
      access_token: data.session.access_token
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: 'Validation error', errors: err.errors });
    }
    return res.status(401).json({ success: false, message: err.message || 'Login failed' });
  }
});

// POST /api/auth/logout
router.post('/logout', authenticate, async (req, res) => {
  try {
    await supabaseAuth.auth.signOut();
    return res.json({ success: true, message: 'Logged out.' });
  } catch (err) {
    return res.json({ success: true, message: 'Logged out (local).' });
  }
});

// POST /api/auth/ops-login
router.post('/ops-login', async (req, res) => {
  try {
    const { email, password, ops_secret } = req.body;
    if (!ops_secret || ops_secret !== process.env.OPS_MASTER_SECRET) {
      return res.status(403).json({ success: false, message: 'Invalid Ops master secret.' });
    }

    const { data, error } = await supabaseAuth.auth.signInWithPassword({ email, password });
    if (error) throw error;

    // Confirm this account has the ops role
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, role, is_ops, full_name')
      .eq('id', data.user.id)
      .single();

    if (!profile || (profile.role !== 'ops' && !profile.is_ops)) {
      return res.status(403).json({ success: false, message: 'This account does not have Ops privileges.' });
    }

    return res.json({
      success:      true,
      user:         profile,
      access_token: data.session.access_token
    });
  } catch (err) {
    return res.status(401).json({ success: false, message: err.message || 'Ops login failed.' });
  }
});

// GET /api/me
router.get('/me', authenticate, async (req, res) => {
  return res.json({ success: true, user: req.user });
});

// PATCH /api/me
router.patch('/me', authenticate, async (req, res) => {
  try {
    const allowed = [
      'full_name', 'company_name', 'country_code', 'currency_code',
      'selected_category', 'brand_color_hex', 'avatar_url',
      'software_stack', 'upi_id'
    ];
    const updates = {};
    allowed.forEach(key => {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    });
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', req.userId)
      .select()
      .single();

    if (error) throw error;
    return res.json({ success: true, user: data });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
});

module.exports = router;
