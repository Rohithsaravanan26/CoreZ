/**
 * CORE Z — Supabase Client Module
 * Browser-safe: reads VITE_* env vars injected by Vite at build time.
 * Server-side secrets (SERVICE_ROLE_KEY, CF_API_TOKEN) never appear here.
 */

import { createClient } from '@supabase/supabase-js';

// Vite injects import.meta.env at build time from .env VITE_* variables
const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = () =>
  !!SUPABASE_URL &&
  !!SUPABASE_ANON_KEY &&
  !SUPABASE_URL.includes('your-project-id');

export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession:   true,
        detectSessionInUrl: true
      }
    })
  : null;

export const getApiBaseUrl = () => {
  const configuredBase = import.meta.env?.VITE_API_BASE_URL;
  if (configuredBase) {
    return configuredBase.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${protocol}//${hostname}:3001`;
    }
  }
  return '';
};

async function getAccessToken() {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch (_) {
    return null;
  }
}

async function callApi(path, options = {}) {
  const token = await getAccessToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...options,
    headers,
    credentials: 'include'
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch (_) {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || `API request failed: ${response.status}`);
  }

  return payload;
}

/**
 * Thin client-side API helper.
 * All write operations that need the pricing/scoring engines
 * should go through Express (/api/*) instead of calling Supabase directly.
 */
export const api = {

  // ── Profiles ──────────────────────────────────────────────────────────────
  async getProfile(userId) {
    if (!isSupabaseConfigured()) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) console.error('[supabaseClient] getProfile:', error.message);
    return data;
  },

  async updateProfile(userId, updates) {
    if (!isSupabaseConfigured()) return null;
    try {
      const payload = await callApi('/api/me', {
        method: 'PATCH',
        body: JSON.stringify(updates)
      });
      return payload?.user || null;
    } catch (apiErr) {
      const { data, error } = await supabase
        .from('profiles')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select()
        .single();
      if (error) console.error('[supabaseClient] updateProfile:', error.message, apiErr.message);
      return data;
    }
  },

  // ── Projects ──────────────────────────────────────────────────────────────
  async fetchProjects(filters = {}) {
    if (!isSupabaseConfigured()) return [];
    // Column names aligned with schema.sql:
    // profiles.company_name (not 'company')
    let query = supabase
      .from('projects')
      .select(`
        *,
        client:client_id(id, full_name, avatar_url, company_name),
        editor:assigned_editor_id(id, full_name, avatar_url, trust_score, reputation_tier)
      `);

    if (filters.status)   query = query.eq('status', filters.status);
    if (filters.clientId) query = query.eq('client_id', filters.clientId);
    if (filters.editorId) query = query.eq('assigned_editor_id', filters.editorId);
    if (filters.category) query = query.eq('category_id', filters.category);

    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) { console.error('[supabaseClient] fetchProjects:', error.message); return []; }
    return data || [];
  },

  async fetchEditorReels(editorId) {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('showcase_reels')
      .select('*')
      .eq('editor_id', editorId)
      .eq('is_live', true)
      .order('slot_number', { ascending: true });
    if (error) { console.error('[supabaseClient] fetchEditorReels:', error.message); return []; }
    return data || [];
  },

  async fetchEditorReelsByName(editorName) {
    if (!isSupabaseConfigured() || !editorName) return [];
    
    // First, find the editor by name
    const cleanName = editorName.startsWith('@') ? editorName.substring(1) : editorName;
    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .or(`full_name.ilike.%${cleanName.trim()}%,company_name.ilike.%${cleanName.trim()}%`)
      .limit(1)
      .maybeSingle();
      
    if (profileError || !profileData) {
      if (profileError) console.error('[supabaseClient] fetchEditorReelsByName profile lookup:', profileError.message);
      else console.warn(`[supabaseClient] fetchEditorReelsByName: Editor profile not found for name: "${cleanName}"`);
      return [];
    }

    return this.fetchEditorReels(profileData.id);
  },

  async toggleReelLike(reelId, userId) {
    if (!isSupabaseConfigured() || !userId) return null;
    try {
      const { data: existing } = await supabase.from('reel_likes').select('id').eq('reel_id', reelId).eq('user_id', userId).maybeSingle();
      if (existing) {
        const { error: delErr } = await supabase.from('reel_likes').delete().eq('id', existing.id);
        if (delErr) throw delErr;
        return { liked: false };
      } else {
        const { error: insErr } = await supabase.from('reel_likes').insert({ reel_id: reelId, user_id: userId });
        if (insErr) throw insErr;
        return { liked: true };
      }
    } catch(err) {
      console.error('[supabaseClient] toggleReelLike:', err.message);
      return null;
    }
  },

  async fetchChatMessages(projectId) {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('project_messages')
      .select(`
        id, original_text, sanitized_text, created_at,
        sender:sender_id(id, full_name, avatar_url, role)
      `)
      .eq('project_id', projectId)
      .order('created_at', { ascending: true });
    if (error) { console.error('[supabaseClient] fetchChatMessages:', error.message); return []; }
    return data || [];
  },

  async sendChatMessage(projectId, senderId, text) {
    if (!isSupabaseConfigured()) return null;
    const { data, error } = await supabase
      .from('project_messages')
      .insert({
        project_id: projectId,
        sender_id: senderId,
        original_text: text,
        sanitized_text: text, // Assuming no backend sanitizer here for demo
        is_blocked: false
      })
      .select(`
        id, original_text, sanitized_text, created_at,
        sender:sender_id(id, full_name, avatar_url, role)
      `)
      .single();
    if (error) { console.error('[supabaseClient] sendChatMessage:', error.message); return null; }
    return data;
  },

  async createProject(projectData) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/projects', {
      method: 'POST',
      body: JSON.stringify(projectData)
    });
    return payload?.project || null;
  },

  async updateProjectStatus(projectId, status, extra = {}) {
    if (!isSupabaseConfigured()) return null;
    if (status === 'COMPLETED') {
      const approved = await callApi(`/api/projects/${projectId}/approve`, {
        method: 'PATCH'
      });
      return approved?.project || null;
    }

    const payload = await callApi(`/api/projects/${projectId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extra })
    });
    return payload?.project || null;
  },

  // ── Proposals ─────────────────────────────────────────────────────────────
  async fetchProposals(projectId) {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('proposals')
      .select(`
        id, pitch_text, bid_score, is_assigned, created_at,
        editor:editor_id(id, full_name, avatar_url, trust_score, reputation_tier, software_stack)
      `)
      .eq('project_id', projectId)
      .order('bid_score', { ascending: false });
    if (error) console.error('[supabaseClient] fetchProposals:', error.message);
    return data || [];
  },

  async submitProposal({ project_id, pitch_text }) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/proposals', {
      method: 'POST',
      body: JSON.stringify({ project_id, pitch_text })
    });
    return payload?.proposal || null;
  },

  async fetchMarketplace({ category = null, search = null } = {}) {
    if (!isSupabaseConfigured()) return [];
    const params = new URLSearchParams();
    if (category && category !== 'all') params.set('category', category);
    if (search) params.set('search', search);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const payload = await callApi(`/api/marketplace${suffix}`, { method: 'GET' });
    return payload?.briefs || [];
  },

  // ── Deliverables ──────────────────────────────────────────────────────────
  async fetchDeliverables(projectId) {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('deliverables')
      .select(`
        id, version, cdn_watermarked_url, master_download_url,
        cf_video_uid, ops_approved, ops_notes, created_at,
        video_feedback(id, timestamp_marker, comment_text, created_at,
          author:author_id(id, role)
        )
      `)
      .eq('project_id', projectId)
      .order('version', { ascending: false });
    if (error) console.error('[supabaseClient] fetchDeliverables:', error.message);
    return data || [];
  },

  async submitDeliverable(projectId, deliverable) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi(`/api/projects/${projectId}/deliverables`, {
      method: 'POST',
      body: JSON.stringify(deliverable)
    });
    return payload?.deliverable || null;
  },

  // ── Messages ─────────────────────────────────────────────────────────────
  async fetchMessages(projectId) {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('project_messages')
      .select(`
        id, sanitized_text, is_blocked, created_at,
        sender:sender_id(id, role, full_name, avatar_url)
      `)
      .eq('project_id', projectId)
      .order('created_at', { ascending: true });
    if (error) console.error('[supabaseClient] fetchMessages:', error.message);
    return data || [];
  },

  // ── Showcase Reels ────────────────────────────────────────────────────────
  async fetchPortfolio(editorId) {
    if (!isSupabaseConfigured()) return [];
    const payload = await callApi('/api/editor/portfolio', { method: 'GET' });
    return payload?.portfolio || [];
  },

  async savePortfolioReel(reel) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/editor/portfolio', {
      method: 'POST',
      body: JSON.stringify(reel)
    });
    return payload?.reel || null;
  },

  // ── Discover Feed (via view) ──────────────────────────────────────────────
  async fetchDiscoverFeed(category = null, limit = 24) {
    if (!isSupabaseConfigured()) return [];
    let query = supabase
      .from('v_discover_feed')
      .select('*')
      .order('published_at', { ascending: false })
      .limit(limit);
    if (category && category !== 'all') query = query.eq('category', category);
    const { data, error } = await query;
    if (error) console.error('[supabaseClient] fetchDiscoverFeed:', error.message);
    return data || [];
  },

  // ── Payout Requests ───────────────────────────────────────────────────────
  async fetchPayoutRequests(editorId) {
    if (!isSupabaseConfigured()) return [];
    const { data, error } = await supabase
      .from('payout_requests')
      .select('*')
      .eq('editor_id', editorId)
      .order('created_at', { ascending: false });
    if (error) console.error('[supabaseClient] fetchPayoutRequests:', error.message);
    return data || [];
  },

  async requestPayout({ project_ids, amount_inr, upi_id }) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/editor/payout-request', {
      method: 'POST',
      body: JSON.stringify({ project_ids, amount_inr, upi_id })
    });
    return payload?.payout_request || null;
  },

  async fetchEditorEarnings() {
    if (!isSupabaseConfigured()) return { projects: [], payout_requests: [] };
    const payload = await callApi('/api/editor/earnings', { method: 'GET' });
    return {
      projects: payload?.projects || [],
      payout_requests: payload?.payout_requests || [],
      pending_inr: payload?.pending_inr || 0
    };
  },

  async fetchPendingPayoutRequests() {
    if (!isSupabaseConfigured()) return [];
    const payload = await callApi('/api/ops/payouts/pending', { method: 'GET' });
    return payload?.payout_requests || [];
  },

  async releasePayout(payout_request_id) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/ops/payouts/release', {
      method: 'POST',
      body: JSON.stringify({ payout_request_id })
    });
    return payload;
  },

  async rejectPayout(payout_request_id, reason = 'Rejected by Ops') {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/ops/payouts/reject', {
      method: 'POST',
      body: JSON.stringify({ payout_request_id, reason })
    });
    return payload;
  },

  async fetchOpsBids() {
    if (!isSupabaseConfigured()) return [];
    const payload = await callApi('/api/ops/bids', { method: 'GET' });
    return payload?.projects || [];
  },

  async assignOpsEditor({ project_id, editor_id, proposal_id }) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/ops/assign', {
      method: 'POST',
      body: JSON.stringify({ project_id, editor_id, proposal_id })
    });
    return payload?.project || null;
  },

  async fetchPendingQADeliverables() {
    if (!isSupabaseConfigured()) return [];
    const payload = await callApi('/api/ops/deliverables/pending', { method: 'GET' });
    return payload?.deliverables || [];
  },

  async approveDeliverableQA({ deliverable_id, project_id }) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/ops/qa/approve', {
      method: 'POST',
      body: JSON.stringify({ deliverable_id, project_id })
    });
    return payload?.project || null;
  },

  async rejectDeliverableQA({ deliverable_id, project_id, reason }) {
    if (!isSupabaseConfigured()) return null;
    const payload = await callApi('/api/ops/qa/reject', {
      method: 'POST',
      body: JSON.stringify({ deliverable_id, project_id, reason })
    });
    return payload;
  },

  // ── Realtime subscription helper ──────────────────────────────────────────
  subscribeToProject(projectId, onUpdate) {
    if (!isSupabaseConfigured() || !supabase) return null;
    return supabase
      .channel(`project:${projectId}`)
      .on('postgres_changes', {
        event:  '*',
        schema: 'public',
        table:  'projects',
        filter: `id=eq.${projectId}`
      }, onUpdate)
      .on('postgres_changes', {
        event:  'INSERT',
        schema: 'public',
        table:  'project_messages',
        filter: `project_id=eq.${projectId}`
      }, onUpdate)
      .on('postgres_changes', {
        event:  'INSERT',
        schema: 'public',
        table:  'deliverables',
        filter: `project_id=eq.${projectId}`
      }, onUpdate)
      .subscribe();
  },

  unsubscribe(channel) {
    if (channel && supabase) supabase.removeChannel(channel);
  }
};
