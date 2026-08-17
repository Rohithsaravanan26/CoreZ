/**
 * CORE Z — Reactive Central Store
 * Manages active session, projects state, empty states, and local caching.
 */

import { isSupabaseConfigured, api } from './supabaseClient.js';

export const CORE_CATEGORIES = [
  { id: 'events', name: '🎉 Event Edits', desc: 'Concerts, After-movies, Festivals & Corporate Events' },
  { id: 'realestate', name: '🏡 Real Estate Edits', desc: 'Property Walkthroughs, Luxury Listings & Drone Tours' },
  { id: 'captions', name: '💬 Caption Edits', desc: 'Hormozi-style Captions, Kinetic Typography & Subtitles' },
  { id: 'reels', name: '⚡ Trendy Reels & Shorts', desc: 'High-Retention TikToks, Instagram Reels & YouTube Shorts' },
  { id: 'wedding', name: '💍 College & Wedding Events', desc: 'Highlights, Ceremonies, Pre-wedding & Fest Reels' },
  { id: 'decor', name: '🌸 Event Decoration Edits', desc: 'Venue Transformations, Decor Reveals & Aesthetic Lighting' },
  { id: 'youtube', name: '🍿 YouTube & VSL Edits', desc: 'Talking Head, Explainer Videos & SaaS Demos' },
  { id: 'motion', name: '🎨 Motion Graphics & VFX', desc: '3D Motion, Logo Animations & Intro/Outro Stings' }
];

const STORAGE_KEYS = {
  USER: 'corez_user_session',
  PROJECTS: 'corez_projects',
  PROPOSALS: 'corez_proposals',
  DELIVERABLES: 'corez_deliverables',
  PAYOUTS: 'corez_payouts',
  PAYOUT_REQUESTS: 'corez_payout_requests',
  TOP_EDITS: 'corez_top_edits',
  PREFERENCES: 'corez_user_prefs'
};

class Store {
  constructor() {
    this.listeners = [];
    const savedUser = this.loadFromStorage(STORAGE_KEYS.USER) || this.loadFromStorage('corez_user') || null;
    const rawProjects = this.loadFromStorage(STORAGE_KEYS.PROJECTS) || [];
    const cleanProjects = rawProjects.filter(p => !p.id?.startsWith('proj_sample_'));
    if (cleanProjects.length !== rawProjects.length) {
      this.saveToStorage(STORAGE_KEYS.PROJECTS, cleanProjects);
    }

    this.state = {
      user: savedUser,
      projects: cleanProjects,
      marketplaceBriefs: [],
      proposals: this.loadFromStorage(STORAGE_KEYS.PROPOSALS) || [],
      deliverables: this.loadFromStorage(STORAGE_KEYS.DELIVERABLES) || [],
      payouts: this.loadFromStorage(STORAGE_KEYS.PAYOUTS) || [],
      payoutRequests: this.loadFromStorage(STORAGE_KEYS.PAYOUT_REQUESTS) || [],
      topEdits: this.loadFromStorage(STORAGE_KEYS.TOP_EDITS) || [],
      preferences: this.loadFromStorage(STORAGE_KEYS.PREFERENCES) || { selectedCategory: 'events' },
      isLoading: false
    };
  }

  normalizeCategory(categoryValue = '') {
    const raw = String(categoryValue || '').trim().toLowerCase();
    const normalized = raw.replace(/[\s/_-]+/g, '');
    const byId = CORE_CATEGORIES.find(c => c.id === normalized);
    if (byId) return byId.id;

    const aliases = {
      shortformreels: 'reels',
      instagramtiktokreels: 'reels',
      instagramreels: 'reels',
      tiktokreels: 'reels',
      eventedits: 'events',
      realestateedits: 'realestate',
      captionedits: 'captions',
      trendyreelsshorts: 'reels',
      collegeweddingevents: 'wedding',
      eventdecorationedits: 'decor',
      youtubevsledits: 'youtube',
      motiongraphicsvfx: 'motion'
    };
    return aliases[normalized] || 'reels';
  }

  normalizeProject(project = {}) {
    const editorPayout = Number(project.editor_payout_inr || project.budget_inr || 0);
    return {
      ...project,
      category_id: project.category_id || this.normalizeCategory(project.category),
      category: project.category || project.category_id || 'reels',
      category_key: project.category_key || project.category_id || this.normalizeCategory(project.category),
      turnaround: project.turnaround || project.turnaround_sla || 'Standard (48 hrs)',
      footage_url: project.footage_url || project.raw_footage_url || '',
      raw_footage_url: project.raw_footage_url || project.footage_url || '',
      budget_inr: Number(project.client_budget_local || project.budget_inr || editorPayout || 0),
      editor_payout_inr: editorPayout,
      client_name: project.client_name || project.client?.full_name || 'Brand Creator',
      assigned_editor_name: project.assigned_editor_name || project.editor?.full_name || null
    };
  }

  // REMOVED: seedSampleProjects() and _legacySamples() — Zero Static Mock Data rule
  // All data must come from Supabase via syncProjects()
  seedSampleProjects() {
    return [];
  }


  getDefaultTopEdits() {
    return [
      { id: 'edit_1', title: 'Wedding / Event Highlight Video', category: 'events', videoUrl: 'assets/cinematic_footage.png', thumbnail: 'assets/cinematic_footage.png', editorName: 'Atti25.studios', editorAvatar: 'assets/atti25_logo.png', rating: '4.9 ★' },
      { id: 'edit_2', title: 'Luxury Villa Drone Walkthrough', category: 'realestate', videoUrl: 'assets/hero_studio.png', thumbnail: 'assets/hero_studio.png', editorName: 'Atti25.studios', editorAvatar: 'assets/atti25_logo.png', rating: '5.0 ★' },
      { id: 'edit_3', title: 'Hormozi-Style Retention Reel', category: 'captions', videoUrl: 'assets/raw_footage.png', thumbnail: 'assets/raw_footage.png', editorName: 'Atti25.studios', editorAvatar: 'assets/atti25_logo.png', rating: '4.8 ★' }
    ];
  }

  setCategoryPreference(category) {
    this.state.preferences.selectedCategory = category;
    this.saveToStorage(STORAGE_KEYS.PREFERENCES, this.state.preferences);
    this.notify();
  }

  getTopEdits(categoryFilter = null) {
    if (!categoryFilter || categoryFilter === 'all') {
      return this.state.topEdits;
    }
    return this.state.topEdits.filter(e => e.category === categoryFilter);
  }

  saveTopEdit(index, editData) {
    if (index >= 0 && index < 3) {
      this.state.topEdits[index] = { ...this.state.topEdits[index], ...editData };
      this.saveToStorage(STORAGE_KEYS.TOP_EDITS, this.state.topEdits);
      this.notify();
    }
  }


  loadFromStorage(key) {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : null;
    } catch (e) {
      return null;
    }
  }

  saveToStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(l => l(this.state));
  }

  // --- Auth & User State ---
  setUser(user) {
    this.state.user = user;
    if (user) {
      this.saveToStorage(STORAGE_KEYS.USER, user);
      this.saveToStorage('corez_user', user);
    } else {
      localStorage.removeItem(STORAGE_KEYS.USER);
      localStorage.removeItem('corez_user');
    }
    this.notify();
  }

  getUser() {
    return this.state.user || this.loadFromStorage(STORAGE_KEYS.USER) || this.loadFromStorage('corez_user');
  }

  getUserRole() {
    return this.state.user?.role || this.getUser()?.role || 'guest';
  }

  // --- Projects API & Storage ---
  async syncProjects() {
    this.state.isLoading = true;
    this.notify();

    if (isSupabaseConfigured()) {
      const fetched = await api.fetchProjects();
      this.state.projects = (fetched || []).map(p => this.normalizeProject(p));
      this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
    }
    
    this.state.isLoading = false;
    this.notify();
    return this.state.projects;
  }

  async syncMarketplace() {
    if (!isSupabaseConfigured() || this.getUserRole() !== 'editor') return this.state.marketplaceBriefs;

    this.state.marketplaceBriefs = (await api.fetchMarketplace())
      .map(project => this.normalizeProject(project));
    this.notify();
    return this.state.marketplaceBriefs;
  }

  async addProject(projectData) {
    const categoryId = this.normalizeCategory(projectData.category || projectData.category_id);
    const newProject = this.normalizeProject({
      id: 'proj_' + Date.now().toString(36),
      created_at: new Date().toISOString(),
      status: 'SUBMITTED',
      client_id: this.state.user?.id || 'client_anon',
      client_name: this.state.user?.full_name || 'Brand Creator',
      ...projectData,
      category_id: categoryId
    });

    if (isSupabaseConfigured()) {
      try {
        const payload = {
          title: newProject.title || 'New Creative Reel',
          category_id: categoryId,
          aspect_ratio: newProject.aspect_ratio || '9:16',
          turnaround_sla: newProject.turnaround || 'Standard (48 hrs)',
          raw_footage_url: newProject.footage_url || newProject.raw_footage_url || 'https://example.com/raw-footage',
          style_reference_url: newProject.style_reference_url || undefined,
          guidelines: newProject.guidelines || '',
          video_count: Number(newProject.video_count || 1),
          client_budget_local: Number(newProject.client_budget_local || newProject.budget_inr || 50),
          client_budget_currency: newProject.client_budget_currency || 'USD',
          deadline_hours: 48
        };
        const saved = await api.createProject(payload);
        if (saved) {
          const normalizedSaved = this.normalizeProject(saved);
          this.state.projects.unshift(normalizedSaved);
          this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
          this.notify();
          return normalizedSaved;
        }
      } catch (err) {
        console.error('Supabase project creation error:', err);
        throw err;
      }
    }

    this.state.projects.unshift(newProject);
    this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
    this.notify();
    return newProject;
  }

  async updateProjectState(projectId, status, extra = {}) {
    if (isSupabaseConfigured()) {
      const saved = await api.updateProjectStatus(projectId, status, extra);
      if (!saved) throw new Error('Project update was not accepted by the server.');

      const projIndex = this.state.projects.findIndex(p => p.id === projectId);
      if (projIndex !== -1) {
        this.state.projects[projIndex] = this.normalizeProject(saved);
        this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
        this.notify();
      }
      return saved;
    }

    const projIndex = this.state.projects.findIndex(p => p.id === projectId);
    if (projIndex !== -1) {
      this.state.projects[projIndex] = this.normalizeProject({
        ...this.state.projects[projIndex],
        status,
        ...extra,
        updated_at: new Date().toISOString()
      });
      this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
      this.notify();
    }

    return this.state.projects[projIndex] || null;
  }

  getProjectById(id) {
    return this.state.projects.find(p => p.id === id) || null;
  }

  getClientProjects(clientId) {
    const targetId = clientId || this.state.user?.id;
    return this.state.projects.filter(p => !targetId || p.client_id === targetId);
  }

  getEditorProjects(editorId) {
    const targetId = editorId || this.state.user?.id;
    if (!targetId) return [];
    // Only return projects explicitly assigned to this editor
    return this.state.projects.filter(p =>
      p.assigned_editor_id === targetId
    );
  }

  // Marketplace briefs — projects in BIDDING/SUBMITTED status, not yet assigned to this editor
  getMarketplaceBriefs(editorId) {
    if (isSupabaseConfigured()) return this.state.marketplaceBriefs || [];
    const targetId = editorId || this.state.user?.id;
    return this.state.projects.filter(p =>
      ['SUBMITTED', 'BIDDING'].includes(p.status) &&
      p.assigned_editor_id !== targetId
    );
  }

  getProposals() {
    return this.state.proposals || [];
  }

  async addProposal(proposalData) {
    const proposal = {
      id: 'prop_' + Date.now().toString(36),
      created_at: new Date().toISOString(),
      ...proposalData
    };

    if (isSupabaseConfigured()) {
      try {
        const saved = await api.submitProposal({
          project_id: proposal.project_id,
          pitch_text: proposal.pitch || proposal.pitch_text || 'Editor proposal'
        });
        if (saved) {
          proposal.id = saved.id;
          proposal.bid_score = saved.bid_score;
          proposal.is_assigned = saved.is_assigned;
        }
      } catch (err) {
        console.error('Proposal submit error:', err);
        throw err;
      }
    }

    const existingIndex = this.state.proposals.findIndex(p =>
      p.project_id === proposal.project_id && p.editor_id === proposal.editor_id
    );
    if (existingIndex >= 0) {
      this.state.proposals[existingIndex] = { ...this.state.proposals[existingIndex], ...proposal };
    } else {
      this.state.proposals.unshift(proposal);
    }

    this.saveToStorage(STORAGE_KEYS.PROPOSALS, this.state.proposals);
    this.notify();
    return proposal;
  }

  // --- Deliverables & Revision Feedback ---
  async addDeliverable(projectId, deliverableData) {
    const newDeliverable = {
      id: 'deliv_' + Date.now().toString(36),
      project_id: projectId,
      created_at: new Date().toISOString(),
      ...deliverableData
    };

    if (isSupabaseConfigured()) {
      try {
        const submitted = await api.submitDeliverable(projectId, newDeliverable);
        if (submitted?.id) {
          newDeliverable.id = submitted.id;
        }
      } catch (e) { console.error(e); }
    }

    this.state.deliverables.unshift(newDeliverable);
    this.saveToStorage(STORAGE_KEYS.DELIVERABLES, this.state.deliverables);
    await this.updateProjectState(projectId, 'OPS_REVIEW');
    return newDeliverable;
  }

  getProjectDeliverables(projectId) {
    return this.state.deliverables.filter(d => d.project_id === projectId);
  }

  // ============================================================
  // 🧮 1. DYNAMIC MANAGED PRICING & MARGIN ENGINE
  // ============================================================
  calculateEditorGigPayout(budgetAmount = 25, currencyCode = 'USD', videoCount = 1) {
    const rates = {
      USD: { rate: 83.0, symbol: '$' },
      EUR: { rate: 90.0, symbol: '€' },
      GBP: { rate: 105.0, symbol: '£' },
      INR: { rate: 1.0, symbol: '₹' },
      AUD: { rate: 54.0, symbol: '$' },
      CAD: { rate: 61.0, symbol: '$' }
    };

    const curr = rates[currencyCode?.toUpperCase()] || rates.USD;
    const safeCount = Math.max(1, parseInt(videoCount) || 1);
    const safeAmount = Math.max(1, parseFloat(budgetAmount) || 25);

    // Convert local currency amount to USD base for formula evaluation
    const grossInr = safeAmount * curr.rate;
    const grossUsd = grossInr / rates.USD.rate;
    const perVideoUsd = grossUsd / safeCount;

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
    const marginInr = Math.max(0, Math.round(grossInr - totalPayoutInr));

    return {
      currencyCode: currencyCode?.toUpperCase() || 'USD',
      currencySymbol: curr.symbol,
      clientBudgetFormatted: `${curr.symbol}${safeAmount.toLocaleString('en-US')}`,
      perVideoBudgetUsd: perVideoUsd,
      payoutInr,
      totalPayoutInr,
      marginInr,
      grossInr
    };
  }

  // Like reel & boost editor bid ranking
  likeReel(reelId) {
    if (!this.state.reelLikes) this.state.reelLikes = {};
    const currentLikes = this.state.reelLikes[reelId] || 1420;
    this.state.reelLikes[reelId] = currentLikes + 1;
    this.saveToStorage('corez_reel_likes', this.state.reelLikes);
    this.notify();
    return this.state.reelLikes[reelId];
  }

  // ============================================================
  // 🧮 2. BID SCORING & AUTOMATED MATCHING ENGINE
  // ============================================================
  computeBidScore(editor = {}, briefCategory = '') {
    const ratingRatio = (parseFloat(editor.rating) || 4.8) / 5.0;
    const slaRatio = (parseFloat(editor.sla_rate) || 98.0) / 100.0;
    const trustRatio = (parseFloat(editor.trust_score) || 90.0) / 100.0;
    const expRatio = Math.min(1.0, (parseInt(editor.years_exp) || 3) / 10.0);

    let rawScore = (0.30 * ratingRatio + 0.30 * slaRatio + 0.25 * trustRatio + 0.15 * expRatio) * 100;
    
    // Client Discover Likes Bonus (+5 pts max)
    const reelLikesBonus = Math.min(5, ((parseInt(editor.likesCount) || 1200) / 1000) * 2.5);
    rawScore += reelLikesBonus;

    if (editor.specialization && briefCategory && editor.specialization.toLowerCase().includes(briefCategory.toLowerCase())) {
      rawScore += 5;
    }

    return Math.min(100, Math.round(rawScore));
  }

  // ============================================================
  // 🧮 3. TRUST SCORE & REPUTATION TIER ENGINE
  // ============================================================
  recalculateTrustScore(editor = {}) {
    const qualityAvg = (parseFloat(editor.quality_score) || 4.8) / 5.0;
    const deadlineAvg = (parseFloat(editor.deadline_score) || 4.9) / 5.0;
    const revPenalty = Math.max(0, 1.0 - (parseInt(editor.revisions_count) || 0) * 0.05);
    const slaPenalty = Math.max(0, 1.0 - (parseInt(editor.sla_breaches) || 0) * 0.15);

    const score = Math.round((0.30 * qualityAvg + 0.30 * deadlineAvg + 0.25 * revPenalty + 0.15 * slaPenalty) * 100);

    let tier = '🟡 Verified Tier';
    let badgeColor = 'text-yellow-400';
    if (score >= 90) {
      tier = '🟢 Elite Tier';
      badgeColor = 'acid-text';
    } else if (score < 70) {
      tier = '🔴 Probation Tier';
      badgeColor = 'text-red-400';
    }

    return { score, tier, badgeColor };
  }

  // ============================================================
  // 💬 4. NATURAL LANGUAGE CHAT & ESCROW MODERATION ENGINE
  // ============================================================
  moderateMessage(text = '') {
    if (!text) return { isValid: true, text: '' };

    const rules = [
      /\b(\+91[\s-]?)?[6-9]\d{9}\b/g, // Phone numbers
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, // Email addresses
      /\b(whatsapp|telegram|instagram dm|direct message|dm me)\b/gi, // Off-platform socials
      /\b(pay me|gpay|paytm|upi|neft|bank transfer|account number)\b/gi, // Direct payments
      /\b(my rate|bypass|outside corezone|direct payment)\b/gi // Bypass
    ];

    let sanitized = text;
    let isFlagged = false;

    rules.forEach(rule => {
      if (rule.test(sanitized)) {
        isFlagged = true;
        sanitized = sanitized.replace(rule, '[Message blocked by Core Z moderation]');
      }
    });

    return {
      isValid: !isFlagged,
      sanitizedText: sanitized,
      isFlagged
    };
  }

  // --- Payout Requests Management ---

  getPayoutRequests() {
    return this.state.payoutRequests || [];
  }

  addPayoutRequest(reqData) {
    const newReq = {
      id: 'preq_' + Math.random().toString(36).substr(2, 9),
      created_at: new Date().toISOString(),
      status: 'REQUESTED',
      ...reqData
    };
    this.state.payoutRequests.push(newReq);
    
    // Mark associated projects as payout requested so they don't show up again
    if (reqData.project_ids && reqData.project_ids.length > 0) {
      this.state.projects = this.state.projects.map(p => {
        if (reqData.project_ids.includes(p.id)) {
          return { ...p, payout_status: 'REQUESTED' };
        }
        return p;
      });
      this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
    }

    this.saveToStorage(STORAGE_KEYS.PAYOUT_REQUESTS, this.state.payoutRequests);
    this.notify();
    return newReq;
  }

  async submitPayoutRequest(reqData) {
    if (isSupabaseConfigured()) {
      try {
        const saved = await api.requestPayout({
          project_ids: reqData.project_ids || [],
          amount_inr: reqData.amount_inr || 0,
          upi_id: reqData.upi_id || ''
        });
        if (saved) {
          return this.addPayoutRequest({
            ...reqData,
            id: saved.id,
            amount_inr: saved.amount_inr,
            status: saved.status || 'REQUESTED'
          });
        }
      } catch (err) {
        console.error('Payout request error:', err);
      }
    }
    return this.addPayoutRequest(reqData);
  }

  async syncEditorPayoutRequests() {
    const user = this.getUser();
    if (!user?.id || !isSupabaseConfigured()) return this.getPayoutRequests();
    try {
      const earnings = await api.fetchEditorEarnings();
      this.state.payoutRequests = earnings.payout_requests || [];
      this.saveToStorage(STORAGE_KEYS.PAYOUT_REQUESTS, this.state.payoutRequests);
      this.notify();
      return this.state.payoutRequests;
    } catch (err) {
      console.error('Editor payout sync error:', err);
      return this.getPayoutRequests();
    }
  }

  async syncOpsPayoutRequests() {
    if (!isSupabaseConfigured()) return this.getPayoutRequests();
    try {
      const pending = await api.fetchPendingPayoutRequests();
      this.state.payoutRequests = (pending || []).map(req => ({
        ...req,
        editor_name: req.editor?.full_name || req.editor_name || 'Editor',
        projects_included: req.projects_included || req.project_ids || []
      }));
      this.saveToStorage(STORAGE_KEYS.PAYOUT_REQUESTS, this.state.payoutRequests);
      this.notify();
      return this.state.payoutRequests;
    } catch (err) {
      console.error('Ops payout sync error:', err);
      return this.getPayoutRequests();
    }
  }

  updatePayoutRequestStatus(id, newStatus) {
    const req = this.state.payoutRequests.find(r => r.id === id);
    if (req) {
      req.status = newStatus;
      
      // If PAID, mark projects as PAID
      if (newStatus === 'PAID' && req.project_ids) {
        this.state.projects = this.state.projects.map(p => {
          if (req.project_ids.includes(p.id)) {
            return { ...p, payout_status: 'PAID' };
          }
          return p;
        });
        this.saveToStorage(STORAGE_KEYS.PROJECTS, this.state.projects);
        
        // Add a mock payout record for history
        const newPayout = {
          id: 'pay_' + Math.random().toString(36).substr(2, 9),
          request_id: id,
          amount_inr: req.amount_inr,
          created_at: new Date().toISOString(),
          status: 'PAID',
          editor_id: req.editor_id,
          projects_included: req.projects_included
        };
        this.state.payouts.push(newPayout);
        this.saveToStorage(STORAGE_KEYS.PAYOUTS, this.state.payouts);
      }
      
      this.saveToStorage(STORAGE_KEYS.PAYOUT_REQUESTS, this.state.payoutRequests);
      this.notify();
      return true;
    }
    return false;
  }

  async markPayoutPaid(id) {
    if (isSupabaseConfigured()) {
      try {
        await api.releasePayout(id);
      } catch (err) {
        console.error('Ops release payout error:', err);
      }
    }
    return this.updatePayoutRequestStatus(id, 'PAID');
  }

  async rejectPayoutRequest(id, reason = 'Rejected by Ops') {
    if (isSupabaseConfigured()) {
      try {
        await api.rejectPayout(id, reason);
      } catch (err) {
        console.error('Ops reject payout error:', err);
      }
    }
    return this.updatePayoutRequestStatus(id, 'FAILED');
  }
}

export const store = new Store();
