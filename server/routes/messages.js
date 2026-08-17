/**
 * CORE Z — Messages Routes
 * GET  /api/projects/:id/messages   — get all messages for a project
 * POST /api/projects/:id/messages   — send a message (runs moderation engine)
 * GET  /api/ops/messages/flagged    — get all flagged messages (ops only)
 */

const { Router }    = require('express');
const { z }         = require('zod');
const { createClient } = require('@supabase/supabase-js');
const { authenticate }  = require('../middleware/authenticate');
const { requireOps }    = require('../middleware/requireOps');
const { moderateMessage } = require('../engines/moderationEngine');

const router = Router({ mergeParams: true });

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const MessageSchema = z.object({
  text: z.string().min(1).max(2000)
});

// GET /api/projects/:id/messages
router.get('/', authenticate, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('project_messages')
      .select(`
        id, sanitized_text, is_blocked, created_at,
        sender:sender_id(id, role, full_name, avatar_url)
      `)
      .eq('project_id', req.params.id)
      .order('created_at', { ascending: true });

    if (error) throw error;
    return res.json({ success: true, messages: data || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/projects/:id/messages
router.post('/', authenticate, async (req, res) => {
  try {
    const { text } = MessageSchema.parse(req.body);

    // Run moderation engine BEFORE insert
    const modResult = moderateMessage(text);

    const { data, error } = await supabase
      .from('project_messages')
      .insert([{
        project_id:     req.params.id,
        sender_id:      req.userId,
        original_text:  text,
        sanitized_text: modResult.sanitizedText,
        is_blocked:     modResult.isFlagged,
        created_at:     new Date().toISOString()
      }])
      .select(`
        id, sanitized_text, is_blocked, created_at,
        sender:sender_id(id, role, full_name)
      `)
      .single();

    if (error) throw error;

    return res.status(201).json({
      success:    true,
      message:    data,
      moderation: {
        flagged: modResult.isFlagged,
        reasons: modResult.reasons
      }
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ success: false, errors: err.errors });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/ops/messages/flagged — ops only
router.get('/flagged', authenticate, requireOps, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('project_messages')
      .select(`
        id, original_text, sanitized_text, is_blocked, created_at,
        sender:sender_id(id, full_name, role),
        project:project_id(id, title)
      `)
      .eq('is_blocked', true)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;
    return res.json({ success: true, messages: data || [], count: (data || []).length });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
