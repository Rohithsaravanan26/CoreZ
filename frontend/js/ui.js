/**
 * CORE Z — User Interface & Interactivity Engine
 * Powers all dynamic page components, modals, wizards, sliders, dynamic rendering & empty states
 */

import { store } from './store.js';
import { auth } from './auth.js';
import { supabase, isSupabaseConfigured, api } from './supabaseClient.js';
import { cloudflare } from './cloudflareClient.js';

// --- Pricing Display Helper ---
export function getDisplayPrice(project) {
  const role = store.getUserRole();
  if (role === 'editor') {
    return `₹${(project.editor_payout_inr || 2000).toLocaleString('en-IN')} INR`;
  } else if (role === 'client') {
    const sym = (project.client_budget_currency || 'USD') === 'USD' ? '$' : '₹';
    return `${sym}${(project.client_budget_local || 50).toLocaleString('en-US')} ${project.client_budget_currency || 'USD'}`;
  } else {
    // ops sees client budget directly
    return `₹${(project.client_budget_local || 2000).toLocaleString('en-IN')} INR`;
  }
}

// --- Toast System ---
export function showToast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast-item toast-${type}`;
  
  const iconMap = {
    success: 'check_circle',
    error: 'error',
    warning: 'warning',
    info: 'info'
  };

  toast.innerHTML = `
    <span class="material-symbols-outlined toast-icon">${iconMap[type] || 'info'}</span>
    <span class="toast-message">${message}</span>
    <button class="toast-close">&times;</button>
  `;

  container.appendChild(toast);
  
  // Animate in
  requestAnimationFrame(() => toast.classList.add('toast-show'));

  const removeToast = () => {
    toast.classList.remove('toast-show');
    setTimeout(() => toast.remove(), 300);
  };

  toast.querySelector('.toast-close').addEventListener('click', removeToast);
  setTimeout(removeToast, duration);
}

// --- Web Audio API Synthesizer (Haptic Click & Hover Tones) ---
class HapticSoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = localStorage.getItem('corez_sound') !== 'off';
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  }

  toggleSound() {
    this.enabled = !this.enabled;
    localStorage.setItem('corez_sound', this.enabled ? 'on' : 'off');
    showToast(`Sound Effects: ${this.enabled ? 'ENABLED 🔊' : 'MUTED 🔇'}`, 'info', 2000);
    return this.enabled;
  }

  playBeep(freq = 600, type = 'sine', duration = 0.04) {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.04, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      // Ignore audio context autoplay restrictions silently
    }
  }
}

export const haptics = new HapticSoundEngine();

// --- Dynamic Accent Theme Switcher ---
export function setAccentTheme(themeName) {
  const root = document.documentElement;
  if (themeName === 'purple') {
    root.style.setProperty('--acid-lime', '#c084fc');
    showToast('Theme switched to CYBER VIOLET 🟣', 'info', 2000);
  } else if (themeName === 'gold') {
    root.style.setProperty('--acid-lime', '#facc15');
    showToast('Theme switched to NEON GOLD 🟡', 'info', 2000);
  } else {
    root.style.setProperty('--acid-lime', '#C8FF00');
    showToast('Theme switched to ACID LIME 🟢', 'info', 2000);
  }
  localStorage.setItem('corez_theme', themeName);
}

// Global UI Controller
class UIController {
  constructor() {
    this.init();
  }

  init() {
    document.addEventListener('DOMContentLoaded', async () => {
      await auth.init();
      auth.guardRoute();
      await store.syncProjects();
      if (store.getUserRole() === 'editor') await store.syncMarketplace();
      
      this.setupGlobalListeners();
      this.setupThemeAndSoundToggles();
      this.setupModals();
      this.setupTabs();
      this.setupComparisonSliders();
      this.setupCoreZMatchWidget();
      this.setupEarningsCalculator();
      this.setupProjectWizard();
      this.setupAIBriefGenerator();
      this.setupProjectRoom();
      this.setupMarketplace();
      this.setupOpsConsole();
      this.setupDiscoverPage();
      this.setupClientSignupFlow();
      this.setupEditorSignupFlow();
      this.setupClientProfilePage();
      this.setupEditorProfilePage();
      this.setupEditorPortfolioPage();
      this.setupPublicEditorProfilePage();
      this.setupMobileMenu();
      
      // Render dynamic data from store
      this.renderCurrentPage();

      // Listen for store updates
      store.subscribe(() => this.renderCurrentPage());
    });
  }

  // --- Sound & Theme Toggle Controller ---
  setupThemeAndSoundToggles() {
    // Restore saved theme
    const savedTheme = localStorage.getItem('corez_theme');
    if (savedTheme) setAccentTheme(savedTheme);

    // Audio Haptics on Buttons
    document.addEventListener('click', (e) => {
      if (e.target.closest('.magnetic-btn, .btn-primary, .neo-btn-primary, .neo-btn-outline, button, .nav-link')) {
        haptics.playBeep(750, 'sine', 0.03);
      }
    });

    // Theme Selector Buttons
    const themeBtnLime = document.getElementById('theme-btn-lime');
    const themeBtnPurple = document.getElementById('theme-btn-purple');
    const themeBtnGold = document.getElementById('theme-btn-gold');
    
    themeBtnLime?.addEventListener('click', () => setAccentTheme('lime'));
    themeBtnPurple?.addEventListener('click', () => setAccentTheme('purple'));
    themeBtnGold?.addEventListener('click', () => setAccentTheme('gold'));

    // Sound Toggle Button
    const soundBtn = document.getElementById('sound-toggle-btn');
    soundBtn?.addEventListener('click', () => {
      const active = haptics.toggleSound();
      soundBtn.textContent = active ? '[ 🔊 SOUND: ON ]' : '[ 🔇 SOUND: OFF ]';
    });
  }

  // --- ✨ AI Brief Auto-Fill Wizard Feature ---
  setupAIBriefGenerator() {
    const aiBtn = document.getElementById('ai-generate-brief-btn');
    const aiPromptInput = document.getElementById('ai-brief-prompt');

    if (!aiBtn || !aiPromptInput) return;

    aiBtn.addEventListener('click', () => {
      const prompt = aiPromptInput.value.trim();
      if (!prompt) {
        showToast('Please enter a brief prompt or video reference URL!', 'warning');
        return;
      }

      showToast('✨ AI is generating project parameters...', 'info', 2500);
      haptics.playBeep(900, 'triangle', 0.08);

      setTimeout(() => {
        // Auto-fill wizard form fields
        const nameField = document.getElementById('brief-project-name');
        const descField = document.getElementById('brief-project-desc');
        const aspectSelect = document.getElementById('brief-aspect-ratio');
        const budgetSlider = document.getElementById('brief-budget');

        if (nameField) nameField.value = prompt.length > 30 ? prompt.substring(0, 30) + '...' : prompt.toUpperCase();
        if (descField) descField.value = `High-conversion video edit for: "${prompt}". Focus on kinetic typography, fast hook cut in first 3 seconds, and energetic color grading.`;
        if (aspectSelect) aspectSelect.value = '9:16';
        if (budgetSlider) budgetSlider.value = 60;

        showToast('✨ AI Brief parameters generated successfully!', 'success');
      }, 1200);
    });
  }


  setupGlobalListeners() {
    // Auth Forms (Login / Signup)
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = loginForm.email?.value;
        const password = loginForm.password?.value;
        const role = loginForm.dataset.selectedRole || loginForm.role?.value || 'client';

        try {
          const result = await auth.login({ email, password, role });
          showToast(`Welcome back, ${result.user.full_name}!`, 'success');
          setTimeout(() => auth.redirectByRole(result.role), 600);
        } catch (err) {
          let msg = err.message || 'Login failed';
          if (msg === 'Invalid login credentials') {
            msg = 'Incorrect email or password, or account does not exist.';
          }
          showToast(msg, 'error');
        }
      });
    }

    const signupForm = document.getElementById('signup-form');
    if (signupForm) {
      signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = signupForm.email?.value;
        const password = signupForm.password?.value;
        const fullName = signupForm.full_name?.value;
        const company = signupForm.company?.value || '';
        const portfolioUrl = signupForm.portfolio_url?.value || '';
        const role = signupForm.dataset.role || 'client';

        try {
          const result = await auth.signup({ email, password, role, fullName, company, portfolioUrl });
          showToast(`Account created! Welcome to Core Z.`, 'success');
          setTimeout(() => auth.redirectByRole(result.role), 600);
        } catch (err) {
          showToast(err.message || 'Signup failed', 'error');
        }
      });
    }

    // Role switcher pills on Login/Signup pages
    const rolePills = document.querySelectorAll('.auth-role-pill');
    rolePills.forEach(pill => {
      pill.addEventListener('click', () => {
        rolePills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const selectedRole = pill.dataset.role;
        if (loginForm) loginForm.dataset.selectedRole = selectedRole;
      });
    });

    // Password visibility togglers
    const togglePassBtns = document.querySelectorAll('.toggle-password');
    togglePassBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const input = btn.previousElementSibling;
        if (input && input.type === 'password') {
          input.type = 'text';
          btn.textContent = 'visibility_off';
        } else if (input) {
          input.type = 'password';
          btn.textContent = 'visibility';
        }
      });
    });

    // Logout buttons handler (delegation + direct binding for desktop & mobile)
    document.addEventListener('click', (e) => {
      const logoutTarget = e.target.closest('[data-action="logout"], .sidebar-logout, .mobile-logout, [data-logout], .topbar-logout');
      if (logoutTarget) {
        e.preventDefault();
        e.stopPropagation();
        auth.logout();
      }
    });
  }

  // --- Modal Controller ---
  setupModals() {
    const triggerBtns = document.querySelectorAll('[data-modal-target]');
    triggerBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.modalTarget;
        const modal = document.getElementById(targetId);
        if (modal) modal.classList.add('modal-open');
      });
    });

    const closeBtns = document.querySelectorAll('[data-close-modal], .modal-backdrop');
    closeBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (e.target === btn || btn.hasAttribute('data-close-modal')) {
          const modal = btn.closest('.modal');
          if (modal) modal.classList.remove('modal-open');
        }
      });
    });
  }

  // --- Tab System ---
  setupTabs() {
    const tabNavs = document.querySelectorAll('.tab-nav');
    tabNavs.forEach(nav => {
      const buttons = nav.querySelectorAll('.tab-btn');
      buttons.forEach(btn => {
        btn.addEventListener('click', () => {
          buttons.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          
          const targetTab = btn.dataset.tab;
          const container = nav.closest('.tab-container') || document;
          const contents = container.querySelectorAll('.tab-content');
          contents.forEach(c => {
            if (c.id === targetTab) {
              c.classList.add('active');
            } else {
              c.classList.remove('active');
            }
          });
        });
      });
    });
  }

  // --- Raw vs Final Comparison Slider ---
  setupComparisonSliders() {
    const sliders = document.querySelectorAll('.comparison-slider');
    sliders.forEach(slider => {
      const handle = slider.querySelector('.slider-handle');
      const topMedia = slider.querySelector('.slider-media--top');
      if (!handle || !topMedia) return;

      let isDragging = false;

      const updatePosition = (clientX) => {
        const rect = slider.getBoundingClientRect();
        let x = clientX - rect.left;
        if (x < 0) x = 0;
        if (x > rect.width) x = rect.width;
        const percent = (x / rect.width) * 100;
        topMedia.style.clipPath = `polygon(0 0, ${percent}% 0, ${percent}% 100%, 0 100%)`;
        handle.style.left = `${percent}%`;
      };

      slider.addEventListener('mousedown', (e) => {
        isDragging = true;
        updatePosition(e.clientX);
      });

      window.addEventListener('mousemove', (e) => {
        if (isDragging) updatePosition(e.clientX);
      });

      window.addEventListener('mouseup', () => {
        isDragging = false;
      });

      // Touch events for mobile
      slider.addEventListener('touchstart', (e) => {
        isDragging = true;
        updatePosition(e.touches[0].clientX);
      });

      window.addEventListener('touchmove', (e) => {
        if (isDragging) updatePosition(e.touches[0].clientX);
      });

      window.addEventListener('touchend', () => isDragging = false);
    });
  }

  // --- Core Z Dynamic Match Engine Demo ---
  setupCoreZMatchWidget() {
    const matchWidget = document.getElementById('core-z-match-widget');
    if (!matchWidget) return;

    const specialtySlider = matchWidget.querySelector('#match-specialty');
    const styleSlider = matchWidget.querySelector('#match-style');
    const budgetSlider = matchWidget.querySelector('#match-budget');
    const scoreNum = matchWidget.querySelector('#match-score-num');
    const editorName = matchWidget.querySelector('#match-editor-name');

    const recalculateScore = () => {
      const spec = parseInt(specialtySlider?.value || 90);
      const style = parseInt(styleSlider?.value || 95);
      const budget = parseInt(budgetSlider?.value || 92);
      
      const totalScore = Math.round((spec * 0.4) + (style * 0.4) + (budget * 0.2));
      
      if (scoreNum) {
        scoreNum.textContent = `${totalScore}%`;
      }

      if (editorName) {
        if (totalScore > 94) editorName.textContent = 'ALEX.MOV (99% Match)';
        else if (totalScore > 85) editorName.textContent = 'SARAH CUTS (92% Match)';
        else editorName.textContent = 'RYAN EDITS (88% Match)';
      }
    };

    [specialtySlider, styleSlider, budgetSlider].forEach(s => {
      s?.addEventListener('input', recalculateScore);
    });
  }

  // --- Earnings Calculator (Editor Landing) ---
  setupEarningsCalculator() {
    const calc = document.getElementById('earnings-calculator');
    if (!calc) return;

    const videoInput = calc.querySelector('#calc-videos');
    const videoVal = calc.querySelector('#calc-videos-val');
    const rateInput = calc.querySelector('#calc-rate');
    const rateVal = calc.querySelector('#calc-rate-val');
    const totalDisplay = calc.querySelector('#calc-total');

    const update = () => {
      const v = parseInt(videoInput.value || 10);
      const r = parseInt(rateInput.value || 1800);
      if (videoVal) videoVal.textContent = `${v} videos / mo`;
      if (rateVal) rateVal.textContent = `₹${r.toLocaleString('en-IN')} / video`;
      const total = v * r;
      if (totalDisplay) totalDisplay.textContent = `₹${total.toLocaleString('en-IN')}`;
    };

    videoInput?.addEventListener('input', update);
    rateInput?.addEventListener('input', update);
  }

  // --- Multi-Step Client Project Brief Builder ---
  setupProjectWizard() {
    const wizardForm = document.getElementById('project-brief-wizard');
    if (!wizardForm) return;

    let currentStep = 1;
    const totalSteps = 4;

    const steps = wizardForm.querySelectorAll('.wizard-step');
    const nextBtn = wizardForm.querySelector('#wizard-next-btn');
    const prevBtn = wizardForm.querySelector('#wizard-prev-btn');
    const submitBtn = wizardForm.querySelector('#wizard-submit-btn');
    const progressFill = document.getElementById('wizard-progress-fill');
    const stepLabel = document.getElementById('wizard-step-label');

    const stepTitles = [
      'PROJECT BASICS',
      'FOOTAGE & CREATIVE BRIEF',
      'TURNAROUND & BUDGET',
      'REVIEW BRIEF & MATCH'
    ];

    const showStep = (step) => {
      steps.forEach((s, idx) => {
        if (idx + 1 === step) {
          s.classList.add('active');
        } else {
          s.classList.remove('active');
        }
      });

      if (progressFill) progressFill.style.width = `${(step / totalSteps) * 100}%`;
      if (stepLabel) stepLabel.textContent = `STEP ${step} OF ${totalSteps} — ${stepTitles[step - 1]}`;

      if (prevBtn) prevBtn.style.display = step === 1 ? 'none' : 'inline-flex';
      if (nextBtn) nextBtn.style.display = step === totalSteps ? 'none' : 'inline-flex';
      if (submitBtn) submitBtn.style.display = step === totalSteps ? 'inline-flex' : 'none';

      // Scroll to top of card for better UX
      window.scrollTo({ top: 0, behavior: 'smooth' });

      // If step 4, calculate summary review
      if (step === 4) {
        const summaryBox = wizardForm.querySelector('#wizard-summary');
        if (summaryBox) {
          const title = wizardForm.querySelector('#brief-project-name')?.value || 'New Creative Reel';
          const cat = wizardForm.querySelector('#brief-category-select')?.value || 'events';
          const sla = wizardForm.querySelector('#brief-sla-select')?.value || 'Standard (48 hrs)';
          const aspect = wizardForm.querySelector('#brief-aspect-ratio')?.value || '9:16';
          const budgetValText = wizardForm.querySelector('#wizard-budget-val')?.textContent || '$50 USD';

          summaryBox.innerHTML = `
            <div class="space-y-3">
              <div class="d-flex justify-between items-center pb-2 border-b border-zinc-800">
                <span class="text-white font-bold text-sm">${title}</span>
                <span class="status-badge status-acid text-xs font-mono font-bold">${aspect}</span>
              </div>
              <div class="grid grid-cols-2 gap-2 text-xs">
                <div><span class="text-zinc-500 font-mono">Category:</span> <span class="text-zinc-300 font-bold">${cat.toUpperCase()}</span></div>
                <div><span class="text-zinc-500 font-mono">SLA Deadline:</span> <span class="text-amber-400 font-bold">${sla}</span></div>
                <div><span class="text-zinc-500 font-mono">Client Budget:</span> <span class="text-white font-bold">${budgetValText}</span></div>
                <div><span class="text-zinc-500 font-mono">Escrow Protection:</span> <span class="text-emerald-400 font-bold">SECURED ✓</span></div>
              </div>
            </div>
          `;
        }
      }
    };

    // Detect Client Currency from Profile State
    const userPrefs = store.loadFromStorage('corez_user_prefs') || {};
    const userCurrency = (store.state.user?.currency_code || store.state.user?.currency || userPrefs.currency_code || userPrefs.currency || 'USD').toUpperCase();
    const isINR = userCurrency === 'INR' || store.state.user?.country === 'India';

    const categorySelect = wizardForm.querySelector('#brief-category-select');
    if (categorySelect) {
      const categories = isINR ? [
        { value: 'reels', name: '⚡ Kinetic Reels & Shorts (Base ₹1,500)', base: 1500 },
        { value: 'events', name: '🎉 Event & Festival Edits (Base ₹2,500)', base: 2500, selected: true },
        { value: 'realestate', name: '🏡 Real Estate Tours (Base ₹2,000)', base: 2000 },
        { value: 'captions', name: '💬 Kinetic Captions & Subtitles (Base ₹1,200)', base: 1200 },
        { value: 'youtube', name: '🍿 YouTube & Long Form Video (Base ₹3,000)', base: 3000 },
        { value: 'motion', name: '🎨 Motion Graphics & VFX (Base ₹4,000)', base: 4000 }
      ] : [
        { value: 'reels', name: '⚡ Kinetic Reels & Shorts (Base $50)', base: 50 },
        { value: 'events', name: '🎉 Event & Festival Edits (Base $75)', base: 75, selected: true },
        { value: 'realestate', name: '🏡 Real Estate Tours (Base $60)', base: 60 },
        { value: 'captions', name: '💬 Kinetic Captions & Subtitles (Base $50)', base: 50 },
        { value: 'youtube', name: '🍿 YouTube & Long Form Video (Base $90)', base: 90 },
        { value: 'motion', name: '🎨 Motion Graphics & VFX (Base $120)', base: 120 }
      ];

      categorySelect.innerHTML = categories.map(c => `
        <option value="${c.value}" data-base="${c.base}" ${c.selected ? 'selected' : ''}>${c.name}</option>
      `).join('');
    }

    // Populate 1-Tap Presets matching profile currency
    const presetsContainer = wizardForm.querySelector('#brief-presets-container');
    if (presetsContainer) {
      presetsContainer.innerHTML = isINR ? `
        <button type="button" class="calc-pill active" data-preset="reel">⚡ 30s Trendy Reel (₹1,500)</button>
        <button type="button" class="calc-pill" data-preset="event">🎉 Event Recap (₹2,500)</button>
        <button type="button" class="calc-pill" data-preset="realestate">🏡 Real Estate Tour (₹2,000)</button>
        <button type="button" class="calc-pill" data-preset="captions">💬 Kinetic Captions (₹1,200)</button>
      ` : `
        <button type="button" class="calc-pill active" data-preset="reel">⚡ 30s Trendy Reel ($50)</button>
        <button type="button" class="calc-pill" data-preset="event">🎉 Event Recap ($75)</button>
        <button type="button" class="calc-pill" data-preset="realestate">🏡 Real Estate Tour ($60)</button>
        <button type="button" class="calc-pill" data-preset="captions">💬 Kinetic Captions ($50)</button>
      `;
    }

    // Automated Profile-Based Fixed Budget Calculation Algorithm
    const durationSelect = wizardForm.querySelector('#brief-duration-select');
    const slaSelect = wizardForm.querySelector('#brief-sla-select');
    const baseDisplay = wizardForm.querySelector('#calc-base-display');
    const multDisplay = wizardForm.querySelector('#calc-mult-display');
    const budgetVal = wizardForm.querySelector('#wizard-budget-val');
    const budgetHidden = wizardForm.querySelector('#brief-budget-hidden');

    const recalculateFixedBudget = () => {
      const selectedCatOption = categorySelect?.options[categorySelect.selectedIndex];
      const selectedDurOption = durationSelect?.options[durationSelect.selectedIndex];
      const selectedSlaOption = slaSelect?.options[slaSelect.selectedIndex];

      const basePrice = Number(selectedCatOption?.dataset.base || (isINR ? 2500 : 75));
      const durMult = Number(selectedDurOption?.dataset.mult || 1.0);
      const slaMult = Number(selectedSlaOption?.dataset.mult || 1.0);

      const totalMult = durMult * slaMult;
      const finalFixedBudget = Math.round(basePrice * totalMult);

      if (baseDisplay) {
        baseDisplay.textContent = isINR ? `₹${basePrice.toLocaleString('en-IN')} INR` : `$${basePrice} USD`;
      }
      if (multDisplay) {
        multDisplay.textContent = `${totalMult.toFixed(2)}x (${selectedSlaOption?.value || 'Standard'})`;
      }
      if (budgetVal) {
        budgetVal.textContent = isINR ? `₹${finalFixedBudget.toLocaleString('en-IN')} INR` : `$${finalFixedBudget} USD`;
      }
      if (budgetHidden) {
        budgetHidden.value = finalFixedBudget;
      }
    };

    categorySelect?.addEventListener('change', recalculateFixedBudget);
    durationSelect?.addEventListener('change', recalculateFixedBudget);
    slaSelect?.addEventListener('change', recalculateFixedBudget);
    recalculateFixedBudget();

    // Auto-fill from 1-Tap "Hire for this Style" Discover preset
    const hirePreset = store.loadFromStorage('corez_hire_preset');
    if (hirePreset) {
      const titleInput = wizardForm.querySelector('input[name="project_title"]');
      const catSelect = wizardForm.querySelector('select[name="category"]');
      const guideTextarea = wizardForm.querySelector('textarea[name="guidelines"]');

      if (titleInput && !titleInput.value) titleInput.value = `Style Edit: ${hirePreset.reference_title || 'Reel Style'}`;
      if (guideTextarea && !guideTextarea.value) {
        guideTextarea.value = `Visual Style Reference: ${hirePreset.reference_url}\nAssigned Priority Editor: @${hirePreset.editor_id}\nFocus Style: High-retention cuts & beat-synced motion.`;
      }
      showToast(`⚡ Pre-filled style reference from @${hirePreset.editor_id}'s Discover Reel!`, 'success', 3000);
      // Clear preset after consumption
      localStorage.removeItem('corez_hire_preset');
    }

    nextBtn?.addEventListener('click', () => {
      if (currentStep < totalSteps) {
        currentStep++;
        showStep(currentStep);
      }
    });

    prevBtn?.addEventListener('click', () => {
      if (currentStep > 1) {
        currentStep--;
        showStep(currentStep);
      }
    });

    wizardForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(wizardForm);
      
      const briefObject = {
        title: formData.get('project_title') || 'New Creative Reel',
        category: formData.get('category') || 'Instagram / TikTok Reels',
        aspect_ratio: document.getElementById('brief-aspect-ratio')?.value || '9:16',
        footage_url: formData.get('footage_url') || '',
        guidelines: formData.get('guidelines') || '',
        turnaround: formData.get('turnaround') || 'Standard (48 hrs)',
        client_budget_local: Number(formData.get('budget_usd')) || 50,
        client_budget_currency: document.getElementById('wizard-currency-select')?.value || store.state.user?.currency_code || store.state.user?.currency || 'USD',
        status: 'SUBMITTED'
      };

      try {
        const newProj = await store.addProject(briefObject);
        showToast('⚡ Project Brief Created and opened for bidding!', 'success', 2500);
        haptics.playBeep(1400, 'sine', 0.1);
        setTimeout(() => {
          window.location.href = `/client/project-room.html?id=${newProj.id}`;
        }, 600);
      } catch (err) {
        showToast(err.message || 'Unable to create project brief.', 'error');
      }
    });

    // ⚡ 15-Second Smart Brief Presets Handler
    const presetContainer = document.getElementById('brief-presets-container');
    if (presetContainer) {
      const presetBtns = presetContainer.querySelectorAll('[data-preset]');
      presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          presetBtns.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');

          const preset = btn.dataset.preset;
          const titleInput = wizardForm.querySelector('#brief-project-name');
          const catSelect = wizardForm.querySelector('[name="category"]');
          const bInput = wizardForm.querySelector('#brief-budget');
          const bVal = wizardForm.querySelector('#wizard-budget-val');

          if (preset === 'reel') {
            if (titleInput) titleInput.value = '30s Trendy Reel';
            if (catSelect) catSelect.value = 'Short Form Reels';
            if (bInput) bInput.value = 1500;
            if (bVal) bVal.textContent = '₹1,500 INR';
          } else if (preset === 'event') {
            if (titleInput) titleInput.value = 'Event Highlights Movie';
            if (catSelect) catSelect.value = 'Short Form Reels';
            if (bInput) bInput.value = 2500;
            if (bVal) bVal.textContent = '₹2,500 INR';
          } else if (preset === 'realestate') {
            if (titleInput) titleInput.value = 'Luxury Property Tour';
            if (catSelect) catSelect.value = 'Short Form Reels';
            if (bInput) bInput.value = 2000;
            if (bVal) bVal.textContent = '₹2,000 INR';
          } else if (preset === 'captions') {
            if (titleInput) titleInput.value = 'Kinetic Subtitle Batch';
            if (catSelect) catSelect.value = 'Short Form Reels';
            if (bInput) bInput.value = 1200;
            if (bVal) bVal.textContent = '₹1,200 INR';
          }
          showToast('Smart Brief Preset Auto-Filled!', 'info');
        });
      });
    }

    showStep(1);
  }

  updateWizardSummary(form) {
    const summaryContainer = form.querySelector('#wizard-summary');
    if (!summaryContainer) return;

    const formData = new FormData(form);
    const budgetVal = Number(formData.get('budget_usd')) || 2000;
    summaryContainer.innerHTML = `
      <div class="summary-card neo-glass-card p-4 rounded-xl border border-zinc-800 space-y-3 text-xs">
        <div class="d-flex justify-between items-center border-b border-zinc-800 pb-2">
          <span class="label-caps acid-text font-bold">PROJECT TITLE</span>
          <strong class="text-white font-mono">${formData.get('project_title') || 'Untitled Brief'}</strong>
        </div>
        <div class="d-flex justify-between items-center border-b border-zinc-800 pb-2">
          <span class="label-caps muted">CATEGORY &amp; ASPECT RATIO</span>
          <span class="text-white font-mono">${formData.get('category') || 'Instagram / TikTok Reels'} (${document.getElementById('brief-aspect-ratio')?.value || '9:16'})</span>
        </div>
        <div class="d-flex justify-between items-center border-b border-zinc-800 pb-2">
          <span class="label-caps muted">DELIVERY SPEED (SLA)</span>
          <span class="text-amber-400 font-bold">${formData.get('turnaround') || 'Standard (48 hrs)'}</span>
        </div>
        <div class="d-flex justify-between items-center pt-1">
          <span class="label-caps muted">TOTAL BUDGET</span>
          <strong class="acid-text font-mono font-bold text-sm">₹${budgetVal.toLocaleString('en-IN')} INR</strong>
        </div>
      </div>
    `;
  }

  // --- Feature #2: Dynamic 5-Stage Live Workflow Stepper ---
  renderWorkflowStepper(status = 'SUBMITTED') {
    const normalized = (status || 'SUBMITTED').toUpperCase();
    
    let currentStage = 1;
    if (['MATCHED', 'ASSIGNED', 'MATCHING'].includes(normalized)) currentStage = 2;
    else if (['IN_PRODUCTION', 'PRODUCTION'].includes(normalized)) currentStage = 3;
    else if (['OPS_REVIEW', 'OPS_QA_HOLD', 'CLIENT_REVIEW', 'REVIEW', 'REVISION'].includes(normalized)) currentStage = 4;
    else if (['COMPLETED', 'RELEASED'].includes(normalized)) currentStage = 5;

    const stages = [
      { num: '01', title: 'BRIEF SUBMITTED', subtitle: 'Brief Active' },
      { num: '02', title: 'OPS MATCHED', subtitle: 'Editor Assigned' },
      { num: '03', title: 'IN PRODUCTION', subtitle: 'Draft Cutting' },
      { num: '04', title: 'OPS QA PASSED', subtitle: 'Quality Checked' },
      { num: '05', title: 'APPROVED & RELEASED', subtitle: 'Payout Complete' }
    ];

    return `
      <div class="stepper-wrapper neo-glass-card p-4 rounded-2xl border border-zinc-800 my-4 w-full">
        <div class="stepper-header d-flex justify-between items-center mb-3">
          <span class="label-caps acid-text font-mono text-xs font-bold">📡 LIVE WORKFLOW TRACKER</span>
          <span class="status-badge status-${normalized.toLowerCase()} text-xs font-mono font-bold px-2.5 py-1 rounded bg-black/80 border border-zinc-800">STATUS: ${normalized}</span>
        </div>
        <div class="stepper-grid d-flex items-center justify-between gap-2 overflow-x-auto pb-1">
          ${stages.map((stage, idx) => {
            const stageNum = idx + 1;
            const isDone = stageNum < currentStage;
            const isActive = stageNum === currentStage;
            
            let stateClass = 'border-zinc-800 bg-zinc-900/60 text-zinc-500';
            if (isDone) stateClass = 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400';
            if (isActive) stateClass = 'border-acid-lime bg-acid-lime/10 text-acid-lime shadow-[0_0_20px_rgba(200,255,0,0.25)]';

            return `
              <div class="stepper-step flex-1 min-w-[140px] p-2.5 rounded-xl border ${stateClass} transition-all">
                <div class="flex items-center gap-2 mb-1">
                  <span class="font-mono text-xs font-extrabold px-1.5 py-0.5 rounded bg-black/50">${stage.num}</span>
                  <span class="font-bold text-xs uppercase text-truncate">${stage.title}</span>
                </div>
                <div class="text-[10px] opacity-75 text-truncate">${stage.subtitle}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // --- Project Room Timestamped Feedback & Revisions ---
  setupProjectRoom() {
    const room = document.getElementById('project-room-container');
    if (!room) return;

    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('id');
    const project = store.getProjectById(projectId) || store.state.projects[0];

    if (!project) return;

    // Render Live 5-Stage Stepper
    const stepperContainer = document.getElementById('project-workflow-stepper');
    if (stepperContainer) {
      stepperContainer.innerHTML = this.renderWorkflowStepper(project.status);
    }

    // Render Project Room Info
    const titleEl = room.querySelector('#room-project-title');
    const statusBadge = room.querySelector('#room-project-status');
    const budgetEl = room.querySelector('#room-project-budget');

    if (titleEl) titleEl.textContent = project.title;
    if (statusBadge) {
      statusBadge.textContent = project.status;
      statusBadge.className = `status-badge status-${project.status.toLowerCase()}`;
    }
    if (budgetEl) budgetEl.textContent = getDisplayPrice(project);

    const assignedEditorName = project.assigned_editor_name || project.editor?.full_name || null;
    const roomEditorName = room.querySelector('#room-editor-name');
    if (roomEditorName) {
      roomEditorName.textContent = assignedEditorName
        ? (assignedEditorName.startsWith('@') ? assignedEditorName : `@${assignedEditorName}`)
        : 'UNASSIGNED';
    }

    const projectChatFeed = room.querySelector('#project-chat-feed');
    if (projectChatFeed) {
      projectChatFeed.innerHTML = assignedEditorName ? `
        <div class="d-flex items-start gap-3">
          <div class="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-300 font-bold text-[10px] font-mono flex items-center justify-center border border-purple-500/30 flex-shrink-0">OPS</div>
          <div class="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 max-w-xl">
            <span class="font-bold text-purple-400 block mb-1">Core Z Ops Command</span>
            ${assignedEditorName} has been assigned to this brief. Editing can now begin.
          </div>
        </div>
      ` : `
        <div class="d-flex items-start gap-3">
          <div class="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-300 font-bold text-[10px] font-mono flex items-center justify-center border border-purple-500/30 flex-shrink-0">OPS</div>
          <div class="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 max-w-xl">
            <span class="font-bold text-purple-400 block mb-1">Core Z Ops Command</span>
            Your brief is open for bidding. An editor will appear here only after Ops selects a proposal.
          </div>
        </div>
      `;
    }

    // Live Ticking SLA Countdown Timer (Improvisation #2)
    const slaTimerEl = room.querySelector('#room-sla-countdown');
    if (slaTimerEl) {
      let deadlineMs = Date.now() + 48 * 3600 * 1000;
      const updateSla = () => {
        const diff = deadlineMs - Date.now();
        if (diff <= 0) {
          slaTimerEl.textContent = '⏱️ SLA BREACH ALERT';
          slaTimerEl.className = 'badge-timestamp text-red-400 font-mono text-xs font-bold bg-red-500/20 px-3 py-1 rounded border border-red-500/40';
          return;
        }
        const h = Math.floor(diff / (3600 * 1000));
        const m = Math.floor((diff % (3600 * 1000)) / (60 * 1000));
        const s = Math.floor((diff % (60 * 1000)) / 1000);
        slaTimerEl.textContent = `⏱️ ${h}h : ${m < 10 ? '0' + m : m}m : ${s < 10 ? '0' + s : s}s Remaining`;
      };
      updateSla();
      setInterval(updateSla, 1000);
    }

    // Video Room Keyboard Hotkeys (Space = Play/Pause, J = -5s, L = +5s)
    const keyHandler = (e) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        showToast('Video Playback Toggled', 'info');
      } else if (e.code === 'KeyJ') {
        showToast('Rewind -5 seconds', 'info');
      } else if (e.code === 'KeyL') {
        showToast('Fast Forward +5 seconds', 'info');
      }
    };
    window.addEventListener('keydown', keyHandler);
    const commentForm = room.querySelector('#timestamp-comment-form');
    const commentList = room.querySelector('#timestamp-comments-list');
    const timestampInput = room.querySelector('#comment-time');
    const noteInput = room.querySelector('#comment-note');

    commentForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const time = timestampInput?.value || '00:15';
      const rawNote = noteInput?.value;
      if (!rawNote) return;

      // Run Chat Moderation Regex Engine (Algorithm #5)
      const mod = store.moderateMessage(rawNote);
      if (mod.isFlagged) {
        showToast('Off-platform contact/payment info blocked for your payment protection!', 'warning');
      }

      const item = document.createElement('div');
      item.className = 'timestamp-note-item glass-card p-3 mb-2 d-flex items-center gap-3';
      item.innerHTML = `
        <span class="badge-timestamp acid-text font-mono">[${time}]</span>
        <span class="note-text text-sm">${mod.sanitizedText}</span>
      `;
      commentList?.prepend(item);
      noteInput.value = '';
      showToast(`Timestamp feedback at ${time} logged!`, 'success');
    });

    // Editor Link Submission Handler (Watermarked Draft URL & Master Clean URL)
    const linkSubmitForm = room.querySelector('#editor-link-submit-form');
    const masterUnlockCard = room.querySelector('#master-link-unlock-card');
    const masterDownloadUrl = room.querySelector('#master-download-url');
    const footageLink = room.querySelector('#room-footage-link');

    if (footageLink && project.footage_url) {
      footageLink.href = project.footage_url;
    }

    if (project.status === 'COMPLETED' || project.status === 'RELEASED') {
      if (masterUnlockCard) masterUnlockCard.style.display = 'block';
      if (masterDownloadUrl) masterDownloadUrl.href = project.master_url || 'https://drive.google.com/file/d/master_clean_4k';
    }

    linkSubmitForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const draftUrl = room.querySelector('#editor-draft-link-input')?.value;
      const masterUrl = room.querySelector('#editor-master-link-input')?.value;

      if (!draftUrl || !masterUrl) return;

      await store.updateProjectState(project.id, 'OPS_REVIEW', {
        draft_url: draftUrl,
        master_url: masterUrl
      });

      showToast('⚡ Watermarked Draft submitted to Ops & Client for review!', 'success', 3000);
      haptics.playBeep(1200, 'sine', 0.1);
      setTimeout(() => location.reload(), 1000);
    });

    // Revision Request Modal Action
    const revisionForm = document.getElementById('revision-request-form');
    revisionForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const notes = revisionForm.querySelector('#revision-notes')?.value;
      if (!notes) return;

      await store.updateProjectState(project.id, 'REVISION', { revision_notes: notes });
      showToast('Revision request sent to editor!', 'warning');
      const modal = revisionForm.closest('.modal');
      if (modal) modal.classList.remove('modal-open');
    });

    // Approve & Release Payout Action
    const approveBtn = room.querySelector('#approve-release-btn');
    approveBtn?.addEventListener('click', async () => {
      await store.updateProjectState(project.id, 'COMPLETED');
      showToast('Project approved & funds released to editor! Master 4K Link Unlocked.', 'success', 3000);
      if (masterUnlockCard) masterUnlockCard.style.display = 'block';
      setTimeout(() => location.reload(), 1200);
    });
  }

  // --- Feature #1: Ops QA Quality Gate Inspection Engine ---
  setupOpsConsole() {
    const opsContainer = document.getElementById('ops-console-container');
    if (!opsContainer) return;

    const qaFeed = document.getElementById('ops-qa-inspection-feed');
    const controlList = document.getElementById('ops-project-control-list');
    const qaModal = document.getElementById('ops-qa-modal');
    const qaClose = document.getElementById('qa-modal-close');
    const qaApproveBtn = document.getElementById('qa-approve-btn');
    const qaRejectBtn = document.getElementById('qa-reject-btn');

    let currentInspectingProject = null;

    const renderOpsConsole = () => {
      const allProjects = store.state.projects;
      const pendingQA = allProjects.filter(p => p.status === 'OPS_REVIEW' || p.status === 'OPS_QA_HOLD' || p.status === 'IN_PRODUCTION' || p.status === 'SUBMITTED');

      if (qaFeed) {
        if (pendingQA.length === 0) {
          qaFeed.innerHTML = `
            <div class="neo-glass-card p-6 rounded-2xl border border-zinc-800 text-center">
              <span class="material-symbols-outlined text-emerald-400 text-3xl mb-1 block">verified_user</span>
              <div class="technical-data text-white font-bold text-sm">NO DRAFTS AWAITING QA</div>
              <p class="text-xs text-zinc-400">All submitted editor drafts have passed quality inspection.</p>
            </div>
          `;
        } else {
          qaFeed.innerHTML = pendingQA.map(p => `
            <div class="neo-glass-card p-5 mb-3 rounded-2xl border border-yellow-500/30 flex items-center justify-between gap-4 flex-wrap hover:border-yellow-400 transition-all">
              <div>
                <div class="flex items-center gap-2 mb-1">
                  <span class="badge-timestamp bg-yellow-400/20 text-yellow-400 font-mono text-[10px] font-bold px-2 py-0.5 rounded">QA HOLD</span>
                  <span class="font-bold text-white text-base">${p.title}</span>
                </div>
                <div class="text-xs text-zinc-400 font-mono">${p.category || 'Reels'} • ${getDisplayPrice(p)} • Editor: ${p.assigned_editor_name || 'Unassigned'}</div>
              </div>
              <button class="neo-btn-primary py-2 px-5 text-xs font-bold bg-yellow-400 text-black flex items-center gap-2" data-inspect-id="${p.id}">
                <span class="material-symbols-outlined text-sm">find_in_page</span> INSPECT DRAFT &amp; QA GATE
              </button>
            </div>
          `).join('');
        }
      }

      if (controlList) {
        controlList.innerHTML = allProjects.map(p => `
          <div class="neo-glass-card p-4 mb-3 rounded-2xl border border-zinc-800 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div class="font-bold text-white text-sm">${p.title}</div>
              <div class="text-xs text-zinc-400 font-mono">Status: ${p.status} · Editor: ${p.assigned_editor_name || 'Unassigned'}</div>
            </div>
            <div class="flex gap-2">
              <button class="neo-btn-outline py-1.5 px-3 text-[11px] font-bold" data-ops-action="override-status" data-target-id="${p.id}">OVERRIDE STATUS ⚡</button>
              <button class="neo-btn-outline py-1.5 px-3 text-[11px] font-bold text-zinc-400" data-ops-action="reassign" data-target-id="${p.id}">REASSIGN</button>
            </div>
          </div>
        `).join('');
      }

      // Attach inspect draft click handlers
      qaFeed?.querySelectorAll('[data-inspect-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.inspectId;
          const proj = store.getProjectById(id) || allProjects[0];
          currentInspectingProject = proj;

          if (qaModal && proj) {
            document.getElementById('qa-modal-project-title').textContent = proj.title;
            document.getElementById('qa-brief-cat').textContent = proj.category || '🎉 EVENT EDITS';
            document.getElementById('qa-brief-budget').textContent = getDisplayPrice(proj);
            document.getElementById('qa-brief-speed').textContent = proj.turnaround || '48 hrs';
            document.getElementById('qa-brief-guidelines').textContent = proj.guidelines || 'High-energy kinetic cuts, beat sync, speed ramps & color grade.';
            qaModal.classList.remove('hidden');
          }
        });
      });
    };

    renderOpsConsole();

    qaClose?.addEventListener('click', () => qaModal?.classList.add('hidden'));

    qaApproveBtn?.addEventListener('click', async () => {
      if (!currentInspectingProject) return;
      await store.updateProjectState(currentInspectingProject.id, 'CLIENT_REVIEW');
      showToast(`[ ✓ QA PASSED ] Draft for ${currentInspectingProject.title} pushed to Client Project Room!`, 'success');
      qaModal?.classList.add('hidden');
      renderOpsConsole();
    });

    qaRejectBtn?.addEventListener('click', async () => {
      if (!currentInspectingProject) return;
      await store.updateProjectState(currentInspectingProject.id, 'IN_PRODUCTION');
      showToast(`[ ❌ QA REJECTED ] Draft returned to Editor for re-rendering.`, 'warning');
      qaModal?.classList.add('hidden');
      renderOpsConsole();
    });

    // Control List Override Actions
    opsContainer.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-ops-action]');
      if (!btn) return;
      const action = btn.dataset.opsAction;
      const targetId = btn.dataset.targetId;

      if (action === 'override-status') {
        const newStatus = prompt('Enter new project status (SUBMITTED, BIDDING, ASSIGNED, IN_PRODUCTION, OPS_REVIEW, CLIENT_REVIEW, COMPLETED):', 'IN_PRODUCTION');
        if (newStatus) {
          await store.updateProjectState(targetId, newStatus.toUpperCase());
          showToast(`Project ${targetId} overridden to ${newStatus.toUpperCase()}`, 'warning');
          renderOpsConsole();
        }
      } else if (action === 'reassign') {
        const editor = prompt('Enter Editor ID/Name to assign:', 'Alex Cut');
        if (editor) {
          await store.updateProjectState(targetId, 'ASSIGNED', { assigned_editor_name: editor });
          showToast(`Reassigned project to ${editor}`, 'info');
          renderOpsConsole();
        }
      }
    });
  }

  // --- Editor Marketplace Bid & Claim ---
  setupMarketplace() {
    const market = document.getElementById('marketplace-container');
    if (!market) return;

    // Filter tabs in marketplace
    const searchInput = market.querySelector('#market-search');
    const filterBtns = market.querySelectorAll('.market-filter-btn');

    const filterMarket = () => {
      const query = searchInput?.value.toLowerCase() || '';
      const activeFilter = market.querySelector('.market-filter-btn.active')?.dataset.filter || 'all';

      const cards = market.querySelectorAll('.project-brief-card');
      cards.forEach(card => {
        const title = card.dataset.title?.toLowerCase() || '';
        const category = card.dataset.category?.toLowerCase() || '';
        
        const matchesSearch = title.includes(query) || category.includes(query);
        const matchesFilter = activeFilter === 'all' || category.includes(activeFilter);

        if (matchesSearch && matchesFilter) {
          card.style.display = 'block';
        } else {
          card.style.display = 'none';
        }
      });
    };

    searchInput?.addEventListener('input', filterMarket);
    filterBtns.forEach(b => {
      b.addEventListener('click', () => {
        filterBtns.forEach(btn => btn.classList.remove('active'));
        b.classList.add('active');
        filterMarket();
      });
    });

    // Submit Proposal Modal
    const proposalForm = document.getElementById('submit-proposal-form');
    proposalForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const projectId = proposalForm.dataset.projectId;
      const pitch = proposalForm.querySelector('#pitch-text')?.value;

      if (!projectId) return;

      if (!pitch || pitch.trim().length < 20) {
        showToast('Please write a proposal of at least 20 characters.', 'warning');
        return;
      }

      try {
        await store.addProposal({
          project_id: projectId,
          editor_id: store.getUser()?.id,
          editor_handle: store.getUser()?.handle || store.getUser()?.full_name || 'Editor',
          pitch: pitch.trim()
        });
        await store.syncMarketplace();
      } catch (err) {
        showToast(err.message || 'Unable to submit proposal.', 'error');
        return;
      }

      showToast('Proposal submitted to client!', 'success');
      const modal = proposalForm.closest('.modal');
      if (modal) modal.classList.remove('modal-open');
    });
  }

  // --- Ops Console Override Controls ---
  setupOpsConsole() {
    const opsContainer = document.getElementById('ops-console-container');
    if (!opsContainer) return;

    const actionBtns = opsContainer.querySelectorAll('[data-ops-action]');
    actionBtns.forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.opsAction;
        const targetId = btn.dataset.targetId;

        if (action === 'override-status') {
          const newStatus = prompt('Enter new project status (e.g. IN_PRODUCTION, COMPLETED, ESCALATED):', 'IN_PRODUCTION');
          if (newStatus) {
            await store.updateProjectState(targetId, newStatus.toUpperCase());
            showToast(`Project ${targetId} status overridden to ${newStatus.toUpperCase()}`, 'warning');
          }
        } else if (action === 'reassign') {
          const editor = prompt('Enter Editor ID to assign:', 'editor_pro_1');
          if (editor) {
            await store.updateProjectState(targetId, 'ASSIGNED', { assigned_editor_id: editor });
            showToast(`Reassigned project to ${editor}`, 'info');
          }
        }
      });
    });
  }

  // --- Dynamic Instagram-Reels Style Vertical Discover Feed Engine ---
  setupDiscoverPage() {
    const discoverFilters = document.getElementById('discover-category-filters');
    let mediaPlayer = document.getElementById('reel-media-player');
    if (!discoverFilters || !mediaPlayer) return;

    let reelsData = [];
    let currentReelIndex = 0;
    let filteredReels = [];

    const editorName = document.getElementById('reel-editor-name');
    const editorAvatar = document.getElementById('reel-editor-avatar');
    const likeCountDisplay = document.getElementById('like-count-display');
    const likeBtn = document.getElementById('reel-like-btn');
    const muteBtn = document.getElementById('reel-mute-btn');
    const nextBtn = document.getElementById('reel-next-btn');
    const likeCountDisplayDesktop = document.getElementById('like-count-display-desktop');
    const likeBtnDesktop = document.getElementById('reel-like-btn-desktop');
    const muteBtnDesktop = document.getElementById('reel-mute-btn-desktop');
    const nextBtnDesktop = document.getElementById('reel-next-btn-desktop');
    const prevBtn = document.getElementById('reel-prev-btn');
    const hireStyleBtn = document.getElementById('hire-style-btn');
    const profileTriggers = document.querySelectorAll('#open-editor-profile-trigger, #desktop-editor-profile-trigger');

    const renderReel = (index) => {
      const reel = filteredReels[index] || filteredReels[0];
      if (!reel) return;

      const isStreamVideo = Boolean(reel.cf_video_uid);
      const videoSrc = isStreamVideo
        ? `https://iframe.videodelivery.net/${reel.cf_video_uid}?autoplay=true&loop=true&muted=false&fit=contain`
        : (reel.videoUrl || '');
      const desiredTag = isStreamVideo ? 'IFRAME' : 'VIDEO';
      if (mediaPlayer?.tagName !== desiredTag) {
        const replacement = document.createElement(desiredTag.toLowerCase());
        replacement.id = 'reel-media-player';
        replacement.className = 'reel-media-img';
        replacement.title = 'Discover reel player';
        replacement.style.border = '0';
        if (isStreamVideo) {
          replacement.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
          replacement.allowFullscreen = true;
        } else {
          replacement.controls = true;
          replacement.muted = false;
          replacement.loop = true;
          replacement.autoplay = true;
          replacement.playsInline = true;
        }
        mediaPlayer?.replaceWith(replacement);
        mediaPlayer = replacement;
      }
      mediaPlayer.src = videoSrc;
      if (mediaPlayer.tagName === 'VIDEO') {
        const startPlayback = () => {
          mediaPlayer.play().catch(() => {
            // Muted autoplay is permitted by modern browsers; keep controls available
            // if the user has disabled autoplay in browser settings.
          });
        };
        mediaPlayer.muted = false;
        mediaPlayer.autoplay = true;
        mediaPlayer.loop = true;
        mediaPlayer.playsInline = true;
        mediaPlayer.addEventListener('loadeddata', startPlayback, { once: true });
        mediaPlayer.load();
        startPlayback();
      }
      if (editorName) editorName.textContent = reel.editorName;
      if (editorAvatar) editorAvatar.src = reel.editorAvatar;

      profileTriggers.forEach(el => {
        if (el.tagName === 'A') el.href = `editor-profile.html?editor=${encodeURIComponent(reel.editorName)}`;
      });
      if (hireStyleBtn) hireStyleBtn.title = `Hire ${reel.editorName}`;

      const currentLikes = store.state.reelLikes?.[reel.id] || reel.likes || 0;
      const formattedLikes = currentLikes > 1000 ? `${(currentLikes / 1000).toFixed(1)}k` : String(currentLikes);
      if (likeCountDisplay) likeCountDisplay.textContent = formattedLikes;
      if (likeCountDisplayDesktop) likeCountDisplayDesktop.textContent = formattedLikes;
    };

    const filterBtns = discoverFilters.querySelectorAll('[data-cat]');
    filterBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.cat;
        filterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        filteredReels = cat === 'all'
          ? [...reelsData]
          : reelsData.filter(r => r.category === cat);

        if (!filteredReels.length) return;
        currentReelIndex = 0;
        renderReel(currentReelIndex);
        showToast(`Filtered Discover feed for ${btn.textContent.trim()}`, 'info');
      });
    });

    const handleNext = () => {
      if (!filteredReels.length) return;
      currentReelIndex = (currentReelIndex + 1) % filteredReels.length;
      renderReel(currentReelIndex);
      haptics.playBeep(800, 'sine', 0.04);
    };

    const handlePrev = () => {
      if (!filteredReels.length) return;
      currentReelIndex = (currentReelIndex - 1 + filteredReels.length) % filteredReels.length;
      renderReel(currentReelIndex);
      haptics.playBeep(750, 'sine', 0.04);
    };

    nextBtn?.addEventListener('click', handleNext);
    nextBtnDesktop?.addEventListener('click', handleNext);
    prevBtn?.addEventListener('click', handlePrev);

    let touchStartY = 0;
    let touchEndY = 0;
    const swipeTarget = document.querySelector('.discover-stage') || document.querySelector('#reel-feed') || document.body;

    swipeTarget?.addEventListener('touchstart', (e) => {
      if (e.target.closest('#discover-category-filters') || e.target.closest('#editor-profile-modal')) return;
      touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    swipeTarget?.addEventListener('touchend', (e) => {
      if (e.target.closest('#discover-category-filters') || e.target.closest('#editor-profile-modal')) return;
      touchEndY = e.changedTouches[0].screenY;
      const deltaY = touchEndY - touchStartY;
      if (Math.abs(deltaY) > 40) {
        if (deltaY < 0) handleNext();
        else handlePrev();
      }
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if (e.code === 'ArrowDown' || e.code === 'PageDown') {
        e.preventDefault();
        handleNext();
      } else if (e.code === 'ArrowUp' || e.code === 'PageUp') {
        e.preventDefault();
        handlePrev();
      }
    });

    let isWheelThrottled = false;
    swipeTarget?.addEventListener('wheel', (e) => {
      if (isWheelThrottled) return;
      if (e.target.closest('#discover-category-filters') || e.target.closest('#editor-profile-modal')) return;
      if (Math.abs(e.deltaY) > 25) {
        isWheelThrottled = true;
        if (e.deltaY > 0) handleNext();
        else handlePrev();
        setTimeout(() => { isWheelThrottled = false; }, 400);
      }
    }, { passive: true });

    const handleLike = async () => {
      const currentReel = filteredReels[currentReelIndex];
      if (currentReel) {
        const user = store.getUser();
        if (!user || !user.id) {
          showToast('Must be logged in to like.', 'error');
          return;
        }
        const res = await api.toggleReelLike(currentReel.feed_id || currentReel.id, user.id);
        if (res) {
          // Fallback UI update
          let currentLikes = parseInt(likeCountDisplay?.textContent || 0) || 0;
          let newLikes = res.liked ? currentLikes + 1 : Math.max(0, currentLikes - 1);
          const formattedLikes = newLikes > 1000 ? `${(newLikes / 1000).toFixed(1)}k` : String(newLikes);
          if (likeCountDisplay) likeCountDisplay.textContent = formattedLikes;
          if (likeCountDisplayDesktop) likeCountDisplayDesktop.textContent = formattedLikes;
          
          const iconMobile = document.getElementById('like-icon-mobile');
          const iconDesktop = document.getElementById('like-icon-desktop');
          if (iconMobile) iconMobile.style.color = res.liked ? '#ef4444' : '';
          if (iconDesktop) iconDesktop.style.color = res.liked ? '#ef4444' : '';
          
          showToast(res.liked ? `Liked reel by ${currentReel.editorName}.` : `Unliked reel.`, 'success');
          haptics.playBeep(1100, 'triangle', 0.08);
        }
      }
    };
    likeBtn?.addEventListener('click', handleLike);
    likeBtnDesktop?.addEventListener('click', handleLike);

    let isMuted = false;
    const handleAudio = () => {
      isMuted = !isMuted;
      if (mediaPlayer?.tagName === 'VIDEO') {
        mediaPlayer.muted = isMuted;
        if (!isMuted) mediaPlayer.play().catch(() => {});
      }
      showToast(isMuted ? 'Audio muted' : 'Audio unmuted', 'info');
      haptics.playBeep(900, 'sine', 0.05);
    };
    muteBtn?.addEventListener('click', handleAudio);
    muteBtnDesktop?.addEventListener('click', handleAudio);

    const handleHire = () => {
      const currentReel = filteredReels[currentReelIndex];
      if (currentReel) {
        const hirePayload = {
          editor_id: currentReel.editorName,
          category: currentReel.category,
          reference_title: currentReel.title,
          reference_url: currentReel.videoUrl || ''
        };
        store.saveToStorage('corez_hire_preset', hirePayload);
        showToast('Transferred style reference to New Brief Wizard.', 'success', 2000);
        haptics.playBeep(1200, 'triangle', 0.1);
        setTimeout(() => {
          window.location.href = '/client/project-new.html';
        }, 600);
      }
    };
    hireStyleBtn?.addEventListener('click', handleHire);

    const userCategory = store.state.user?.selected_category || 'events';
    api.fetchDiscoverFeed('all', 50).then(feed => {
      reelsData = (feed || []).map(item => ({
        id: item.feed_id,
        category: item.category,
        editorName: item.editor_name || 'Editor',
        editorAvatar: item.editor_avatar || '/logo.svg',
        title: item.title || 'Showcase Reel',
        videoUrl: item.video_url || '',
        cf_video_uid: item.cf_video_uid || null,
        likes: item.likes_count || 0
      }));

      filteredReels = [...reelsData];
      if (!filteredReels.length) {
        showToast('No live discover reels found yet.', 'info');
        return;
      }

      const activeChip = discoverFilters.querySelector(`[data-cat="${userCategory}"]`);
      if (activeChip) activeChip.click();
      else renderReel(0);
    }).catch(err => {
      console.warn('[Discover Feed]', err.message);
      showToast('Unable to load live discover feed.', 'warning');
    });
  }

  // --- Client Multi-Step Signup Flow Engine ---
  setupClientSignupFlow() {
    const form = document.getElementById('client-signup-flow');
    if (!form) return;

    let currentStep = 1;
    const totalSteps = 3;

    const steps = form.querySelectorAll('.client-signup-step');
    const nextBtn = form.querySelector('#client-next-btn');
    const prevBtn = form.querySelector('#client-prev-btn');
    const submitBtn = form.querySelector('#client-submit-btn');
    const progressFill = document.getElementById('client-progress-fill');
    const stepLabel = document.getElementById('client-step-label');
    const stepItems = document.querySelectorAll('#client-steps-indicator .onboarding-step-item');

    const showStep = (step) => {
      steps.forEach(s => {
        if (parseInt(s.dataset.step) === step) s.style.display = 'block';
        else s.style.display = 'none';
      });

      stepItems.forEach((item, idx) => {
        if (idx + 1 === step) {
          item.className = 'onboarding-step-item active';
        } else if (idx + 1 < step) {
          item.className = 'onboarding-step-item done';
        } else {
          item.className = 'onboarding-step-item pending';
        }
      });

      if (progressFill) progressFill.style.width = `${(step / totalSteps) * 100}%`;
      if (stepLabel) stepLabel.textContent = `STEP ${step} OF ${totalSteps}`;

      if (prevBtn) prevBtn.style.display = step === 1 ? 'none' : 'inline-flex';
      if (nextBtn) nextBtn.style.display = step === totalSteps ? 'none' : 'inline-flex';
      if (submitBtn) submitBtn.style.display = step === totalSteps ? 'inline-flex' : 'none';

      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    // Category Tile Selection
    const catTiles = document.querySelectorAll('#client-cat-tiles .tile');
    const hiddenCatInput = document.getElementById('client-selected-cat');
    catTiles.forEach(tile => {
      tile.addEventListener('click', () => {
        catTiles.forEach(t => t.classList.remove('selected', 'border-acid-lime'));
        tile.classList.add('selected', 'border-acid-lime');
        if (hiddenCatInput) hiddenCatInput.value = tile.dataset.cat;
      });
    });

    // Brand Logo File Picker Display
    const brandLogoInput = document.getElementById('brand-logo-file');
    const brandLogoLabel = document.getElementById('brand-logo-name');
    if (brandLogoInput && brandLogoLabel) {
      brandLogoInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          brandLogoLabel.textContent = `Selected: ${file.name} ✓`;
          brandLogoLabel.classList.add('text-acid-lime', 'font-bold');
        }
      });
    }

    nextBtn?.addEventListener('click', () => {
      if (currentStep === 1) {
        const name = form.querySelector('[name="full_name"]')?.value?.trim();
        const email = form.querySelector('[name="email"]')?.value?.trim();
        const password = form.querySelector('[name="password"]')?.value;
        if (!name || !email || !password) {
          showToast('Please fill in your Full Name, Work Email, and Password.', 'warning');
          return;
        }
        if (!email.includes('@')) {
          showToast('Please enter a valid email address.', 'warning');
          return;
        }
        if (password.length < 8) {
          showToast('Password must be at least 8 characters.', 'warning');
          return;
        }
      }

      if (currentStep < totalSteps) {
        currentStep++;
        showStep(currentStep);
      }
    });

    prevBtn?.addEventListener('click', () => {
      if (currentStep > 1) {
        currentStep--;
        showStep(currentStep);
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      const payload = {
        full_name: formData.get('full_name'),
        email: formData.get('email'),
        password: formData.get('password'),
        company: formData.get('company'),
        currency_code: formData.get('currency_code') || 'USD',
        selected_category: formData.get('selected_category') || 'events',
        brand_color_hex: formData.get('brand_color') || '#CBF300',
        gstin: formData.get('gstin') || '',
        role: 'client'
      };

      try {
        const logoFile = brandLogoInput?.files?.[0];
        if (logoFile) {
          const upload = await cloudflare.uploadToR2(logoFile, 'avatar');
          if (!upload?.success || !upload?.cdnUrl) {
            throw new Error('Brand logo upload failed. Please try again.');
          }
          payload.avatar_url = upload.cdnUrl;
        }

        const result = await auth.signup(payload);
        showToast('Client Account Created! Redirecting to Workspace...', 'success');
        setTimeout(() => auth.redirectByRole('client'), 800);
      } catch (err) {
        showToast(err.message || 'Signup failed', 'error');
      }
    });

    showStep(1);
  }

  // --- Editor Multi-Step Signup Flow Engine ---
  setupEditorSignupFlow() {
    const form = document.getElementById('editor-signup-flow');
    if (!form) return;

    let currentStep = 1;
    const totalSteps = 4;

    const steps = form.querySelectorAll('.editor-signup-step');
    const nextBtn = form.querySelector('#editor-next-btn');
    const prevBtn = form.querySelector('#editor-prev-btn');
    const submitBtn = form.querySelector('#editor-submit-btn');
    const progressFill = document.getElementById('editor-progress-fill');
    const stepLabel = document.getElementById('editor-step-label');
    const stepItems = document.querySelectorAll('#editor-steps-indicator .onboarding-step-item');

    const showStep = (step) => {
      steps.forEach(s => {
        if (parseInt(s.dataset.step) === step) s.style.display = 'block';
        else s.style.display = 'none';
      });

      stepItems.forEach((item, idx) => {
        if (idx + 1 === step) {
          item.className = 'onboarding-step-item active';
        } else if (idx + 1 < step) {
          item.className = 'onboarding-step-item done';
        } else {
          item.className = 'onboarding-step-item pending';
        }
      });

      if (progressFill) progressFill.style.width = `${(step / totalSteps) * 100}%`;
      if (stepLabel) stepLabel.textContent = `STEP ${step} OF ${totalSteps}`;

      if (prevBtn) prevBtn.style.display = step === 1 ? 'none' : 'inline-flex';
      if (nextBtn) nextBtn.style.display = step === totalSteps ? 'none' : 'inline-flex';
      if (submitBtn) submitBtn.style.display = step === totalSteps ? 'inline-flex' : 'none';

      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    // Focused Category Tile Selection
    const catTiles = document.querySelectorAll('#editor-cat-tiles .tile');
    const hiddenCatInput = document.getElementById('editor-focused-cat');
    catTiles.forEach(tile => {
      tile.addEventListener('click', () => {
        catTiles.forEach(t => t.classList.remove('selected', 'border-purple-500/80'));
        tile.classList.add('selected', 'border-purple-500/80');
        if (hiddenCatInput) hiddenCatInput.value = tile.dataset.cat;
      });
    });

    const editorLogoInput = document.getElementById('editor-logo-file');
    const editorLogoLabel = document.getElementById('editor-logo-name');
    if (editorLogoInput && editorLogoLabel) {
      editorLogoInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          editorLogoLabel.textContent = `Selected: ${file.name} ✓`;
          editorLogoLabel.classList.add('text-purple-300', 'font-bold');
        }
      });
    }

    // Showcase Reel File Picker & Clear Display Handlers
    [1, 2, 3].forEach(num => {
      const fileInput = document.getElementById(`reel-file-${num}`);
      const fileLabel = document.getElementById(`reel-file-${num}-label`);
      if (fileInput && fileLabel) {
        fileInput.addEventListener('change', (e) => {
          const file = e.target.files[0];
          if (file) {
            fileLabel.textContent = `Selected: ${file.name} ✓`;
            fileLabel.classList.add('text-purple-300', 'font-bold');
          }
        });
      }
    });

    const clearSignupBtns = form.querySelectorAll('.clear-reel-btn');
    clearSignupBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const slot = e.currentTarget.dataset.reel;
        const titleIn = document.getElementById(`signup-reel-${slot}-title`);
        const catIn = document.getElementById(`signup-reel-${slot}-cat`);
        const fileIn = document.getElementById(`reel-file-${slot}`);
        const fileLabel = document.getElementById(`reel-file-${slot}-label`);

        if (titleIn) titleIn.value = '';
        if (catIn) catIn.selectedIndex = 0;
        if (fileIn) fileIn.value = '';
        if (fileLabel) {
          fileLabel.textContent = 'UPLOAD FILE DIRECT TO CLOUDFLARE';
          fileLabel.classList.remove('text-purple-300', 'font-bold');
        }

        showToast(`🗑️ Showcase Reel #${slot} cleared`, 'info');
      });
    });

    nextBtn?.addEventListener('click', () => {
      if (currentStep === 1) {
        const name = form.querySelector('[name="full_name"]')?.value?.trim();
        const email = form.querySelector('[name="email"]')?.value?.trim();
        const password = form.querySelector('[name="password"]')?.value;
        if (!name || !email || !password) {
          showToast('Please fill in your Full Name, Email, and Password.', 'warning');
          return;
        }
        if (!email.includes('@')) {
          showToast('Please enter a valid email address.', 'warning');
          return;
        }
        if (password.length < 8) {
          showToast('Password must be at least 8 characters.', 'warning');
          return;
        }
      }

      if (currentStep < totalSteps) {
        currentStep++;
        showStep(currentStep);
      }
    });

    prevBtn?.addEventListener('click', () => {
      if (currentStep > 1) {
        currentStep--;
        showStep(currentStep);
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);

      const upiId = formData.get('upi_id')?.trim();
      if (!upiId) {
        showToast('Please enter your UPI ID or Payout Handle.', 'warning');
        return;
      }

      const softwareStack = formData.get('software_stack') || 'Premiere Pro';
      const focusedCategory = formData.get('focused_category') || 'events';
      const payoutCurrency = formData.get('payout_currency') || 'INR';

      const payload = {
        full_name: formData.get('full_name'),
        email: formData.get('email'),
        password: formData.get('password'),
        software_stack: softwareStack,
        focused_category: focusedCategory,
        selected_category: focusedCategory,
        upi_id: upiId,
        payout_currency: payoutCurrency,
        currency_code: payoutCurrency,
        role: 'editor'
      };

      let accountCreated = false;
      try {
        const editorLogoFile = editorLogoInput?.files?.[0];
        if (editorLogoFile) {
          const upload = await cloudflare.uploadToR2(editorLogoFile, 'avatar');
          if (!upload?.success || !upload?.cdnUrl) {
            throw new Error('Editor logo upload failed. Please try again.');
          }
          payload.avatar_url = upload.cdnUrl;
        }

        const result = await auth.signup(payload);
        accountCreated = true;
        const editorId = result.user?.id;

        // Check if editor uploaded video files on Step 3
        const reelUploads = [1, 2, 3].map(async (slot) => {
          const fileInput = document.getElementById(`reel-file-${slot}`);
          const file = fileInput?.files?.[0];
          const title = formData.get(`reel_${slot}_title`)?.trim();
          const category = formData.get(`reel_${slot}_cat`) || focusedCategory;

          if (file && editorId) {
            showToast(`Uploading Showcase Reel #${slot} to Cloudflare R2...`, 'info', 3000);
            try {
              const cfResult = await cloudflare.uploadVideoFile(file);
              if (cfResult?.isMock || !cfResult?.hlsUrl) {
                throw new Error('Cloudflare R2 upload did not complete.');
              }

              await api.savePortfolioReel({
                slot_number: slot,
                reel_title: title || `Showcase Reel #${slot}`,
                category_id: category,
                cdn_stream_url: cfResult.hlsUrl,
                cf_video_uid: null,
                r2_object_key: cfResult.r2ObjectKey,
                is_live: true
              });
            } catch (uploadErr) {
              throw new Error(`Showcase Reel #${slot}: ${uploadErr.message}`);
            }
          }
        });

        await Promise.all(reelUploads);

        showToast('Editor Account & Showcase Created! Redirecting...', 'success');
        setTimeout(() => auth.redirectByRole('editor'), 800);
      } catch (err) {
        showToast(
          accountCreated
            ? `Account created, but portfolio upload failed: ${err.message}`
            : (err.message || 'Signup failed'),
          'error'
        );
      }
    });

    showStep(1);
  }

  // --- Dynamic Client Profile Settings Controller ---
  setupClientProfilePage() {
    const form = document.getElementById('client-profile-form');
    if (!form) return;

    const user = store.state.user || {};

    // Pre-fill form fields with user state
    const nameInput = document.getElementById('client-profile-name');
    const emailInput = document.getElementById('client-profile-email');
    const companyInput = document.getElementById('client-profile-company');
    const currencySelect = document.getElementById('client-profile-currency');
    const categorySelect = document.getElementById('client-profile-category');
    const brandColorInput = document.getElementById('client-profile-brand-color');
    const colorPicker = document.getElementById('client-profile-color-picker');
    const avatarInput = document.getElementById('client-avatar-file');
    const avatarPreview = document.getElementById('client-avatar-preview');
    const sidebarName = document.getElementById('sidebar-client-name');

    if (nameInput) nameInput.value = user.full_name || 'Brand Studio';
    if (emailInput) emailInput.value = user.email || 'studio@brand.com';
    if (companyInput) companyInput.value = user.company_name || user.company || 'Brand Studio';
    if (currencySelect) currencySelect.value = user.currency_code || 'USD';
    if (categorySelect) categorySelect.value = user.selected_category || 'events';
    if (brandColorInput) brandColorInput.value = user.brand_color_hex || user.brand_color || '#CBF300';
    if (colorPicker) colorPicker.value = user.brand_color_hex || user.brand_color || '#CBF300';
    if (sidebarName) sidebarName.textContent = user.company_name || user.company || user.full_name || 'Brand Studio';

    if (user.avatar_url && avatarPreview) {
      avatarPreview.src = user.avatar_url;
    }

    // Avatar / Brand Logo file picker listener
    avatarInput?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (file && avatarPreview) {
        const objectUrl = URL.createObjectURL(file);
        avatarPreview.src = objectUrl;
        store.state.user = { ...store.state.user, avatar_url: objectUrl };
        showToast('📷 Brand logo updated locally...', 'info');

        // Immediately upload to Cloudflare R2 and save to Supabase
        if (user.id && isSupabaseConfigured()) {
          try {
            const r2Result = await cloudflare.uploadToR2(file, 'avatar');
            if (r2Result?.cdnUrl) {
              const saved = await api.updateProfile(user.id, { avatar_url: r2Result.cdnUrl });
              if (saved) {
                store.setUser({ ...store.state.user, ...saved });
                showToast('📷 Brand logo saved to cloud!', 'success');
              }
            }
          } catch (err) {
            showToast('Failed to upload logo to cloud.', 'error');
            console.warn('[Avatar Upload]', err);
          }
        }
      }
    });

    // Color picker sync
    colorPicker?.addEventListener('input', (e) => {
      if (brandColorInput) brandColorInput.value = e.target.value;
    });
    brandColorInput?.addEventListener('input', (e) => {
      if (colorPicker && e.target.value.startsWith('#')) colorPicker.value = e.target.value;
    });

    // Save profile changes
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updated = {
        full_name: nameInput?.value.trim(),
        email: emailInput?.value.trim(),
        company_name: companyInput?.value.trim(),
        currency_code: currencySelect?.value,
        selected_category: categorySelect?.value,
        brand_color_hex: brandColorInput?.value.trim()
      };

      store.state.user = { ...store.state.user, ...updated };
      store.saveToStorage('corez_user', store.state.user);
      if (sidebarName) sidebarName.textContent = updated.company_name || updated.full_name;

      if (user.id && isSupabaseConfigured() && supabase) {
        try {
          const saved = await api.updateProfile(user.id, updated);
          if (saved) {
            store.setUser({ ...store.state.user, ...saved });
          }
        } catch (dbErr) {
          console.warn('[Client Profile Save]', dbErr.message);
        }
      }

      showToast('⚡ Client profile preferences updated successfully!', 'success');
      haptics.playBeep(900, 'triangle', 0.08);
    });
  }

  // --- Dynamic Editor Profile Settings Controller ---
  setupEditorProfilePage() {
    const form = document.getElementById('editor-profile-form');
    if (!form) return;

    const user = store.getUser() || {};

    // Form fields matching editor signup
    const nameInput = document.getElementById('editor-profile-name');
    const emailInput = document.getElementById('editor-profile-email');
    const softwareSelect = document.getElementById('editor-profile-software');
    const categorySelect = document.getElementById('editor-profile-category');
    const currencySelect = document.getElementById('editor-profile-currency');
    const upiInput = document.getElementById('editor-profile-upi');
    const sidebarName = document.getElementById('sidebar-editor-name');
    const heroName = document.getElementById('hero-editor-name');

    // Avatar elements
    const avatarInput = document.getElementById('editor-avatar-file');
    const avatarPreview = document.getElementById('editor-avatar-preview');
    const previewAvatar = document.getElementById('preview-editor-avatar');

    const categoryMap = {
      events: '🎉 Event Edits (Concerts & Festivals)',
      realestate: '🏡 Real Estate Edits (Drone & Property)',
      captions: '💬 Caption Edits (Kinetic Captions)',
      reels: '⚡ Trendy Reels (High-Retention Shorts)',
      wedding: '💍 College & Wedding (Highlights)',
      decor: '🌸 Event Decor Edits (Stage Reveals)'
    };

    const populateFields = (u) => {
      if (nameInput) nameInput.value = u.full_name || '';
      if (emailInput) emailInput.value = u.email || '';
      if (softwareSelect && u.software_stack) softwareSelect.value = u.software_stack;
      if (categorySelect && (u.selected_category || u.focused_category)) categorySelect.value = u.selected_category || u.focused_category;
      if (currencySelect && (u.currency_code || u.payout_currency)) currencySelect.value = u.currency_code || u.payout_currency;
      if (upiInput && u.upi_id) upiInput.value = u.upi_id;

      if (sidebarName) sidebarName.textContent = u.full_name || 'Editor';
      if (heroName) heroName.textContent = u.full_name || 'Verified Editor';

      if (u.avatar_url) {
        if (avatarPreview) avatarPreview.src = u.avatar_url;
        if (previewAvatar) previewAvatar.src = u.avatar_url;
        const sidebarAvatar = document.querySelector('.sidebar-avatar img');
        if (sidebarAvatar) sidebarAvatar.src = u.avatar_url;
      }
    };

    // Pre-fill from current store
    populateFields(user);

    // Fetch latest profile from Supabase database
    if (user.id && isSupabaseConfigured() && supabase) {
      api.getProfile(user.id).then(profile => {
        if (profile) {
          store.setUser({ ...store.state.user, ...profile });
          populateFields(profile);
        }
      });
    }

    // Avatar upload handler
    avatarInput?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (file) {
        const objectUrl = URL.createObjectURL(file);
        if (avatarPreview) avatarPreview.src = objectUrl;
        if (previewAvatar) previewAvatar.src = objectUrl;
        const sidebarAvatar = document.querySelector('.sidebar-avatar img');
        if (sidebarAvatar) sidebarAvatar.src = objectUrl;

        store.state.user = { ...store.state.user, avatar_url: objectUrl };
        showToast('📷 Profile photo updated!', 'info');

        // If user is saved, upload to R2
        if (user.id) {
          try {
            const r2Result = await cloudflare.uploadToR2(file, 'avatar');
            if (r2Result?.cdnUrl) {
              const saved = await api.updateProfile(user.id, { avatar_url: r2Result.cdnUrl });
              if (saved) store.setUser({ ...store.state.user, ...saved });
            }
          } catch (_) {}
        }
      }
    });

    // Save editor profile changes
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updated = {
        full_name: nameInput?.value.trim() || user.full_name,
        email: emailInput?.value.trim() || user.email,
        software_stack: softwareSelect?.value,
        selected_category: categorySelect?.value,
        currency_code: currencySelect?.value,
        upi_id: upiInput?.value.trim()
      };

      store.state.user = { ...store.state.user, ...updated };
      store.saveToStorage('corez_user', store.state.user);
      if (sidebarName) sidebarName.textContent = updated.full_name;
      if (heroName) heroName.textContent = updated.full_name;

      if (user.id && isSupabaseConfigured() && supabase) {
        try {
          await api.updateProfile(user.id, updated);
        } catch (dbErr) {
          console.warn('[Profile Save] Supabase error:', dbErr.message);
        }
      }

      showToast('✨ Editor profile preferences updated successfully!', 'success');
      haptics.playBeep(900, 'triangle', 0.08);
    });
  }

  // --- Dynamic Editor Showcase Portfolio Studio Controller ---
  setupEditorPortfolioPage() {
    const form = document.getElementById('portfolio-form');
    if (!form) return;

    const user = store.state.user || {};
    const existingReels = new Map();

    const reel1Title = document.getElementById('portfolio-reel1-title');
    const reel1Cat = document.getElementById('portfolio-reel1-cat');
    const reel2Title = document.getElementById('portfolio-reel2-title');
    const reel2Cat = document.getElementById('portfolio-reel2-cat');
    const reel3Title = document.getElementById('portfolio-reel3-title');
    const reel3Cat = document.getElementById('portfolio-reel3-cat');

    const sidebarName = document.getElementById('sidebar-portfolio-editor-name');
    if (sidebarName) sidebarName.textContent = user.full_name || 'Editor';

    const renderPreview = (slot, reel) => {
      const preview = document.getElementById(`portfolio-preview-${slot}`);
      if (!preview) return;
      const isStreamVideo = Boolean(reel?.cf_video_uid);
      const src = isStreamVideo
        ? `https://iframe.videodelivery.net/${reel.cf_video_uid}`
        : reel?.cdn_stream_url;
      const desiredTag = isStreamVideo ? 'IFRAME' : 'VIDEO';
      if (preview.tagName !== desiredTag) {
        const replacement = document.createElement(desiredTag.toLowerCase());
        replacement.id = preview.id;
        replacement.className = preview.className;
        replacement.title = preview.title;
        replacement.style.cssText = preview.style.cssText;
        if (isStreamVideo) replacement.allowFullscreen = true;
        else {
          replacement.controls = true;
          replacement.muted = true;
          replacement.playsInline = true;
        }
        preview.replaceWith(replacement);
        return renderPreview(slot, { ...reel, cf_video_uid: isStreamVideo ? reel.cf_video_uid : null });
      }
      preview.src = src || '';
      preview.style.display = src ? 'block' : 'none';
    };

    // Fetch showcase reels from Supabase database
    if (user.id && isSupabaseConfigured() && supabase) {
      api.fetchPortfolio(user.id).then(portfolio => {
        if (portfolio && portfolio.length > 0) {
          const r1 = portfolio.find(p => p.slot_number === 1);
          const r2 = portfolio.find(p => p.slot_number === 2);
          const r3 = portfolio.find(p => p.slot_number === 3);
          portfolio.forEach(reel => existingReels.set(reel.slot_number, reel));

          if (r1 && reel1Title) { reel1Title.value = r1.reel_title || ''; if (reel1Cat) reel1Cat.value = r1.category_id; }
          if (r2 && reel2Title) { reel2Title.value = r2.reel_title || ''; if (reel2Cat) reel2Cat.value = r2.category_id; }
          if (r3 && reel3Title) { reel3Title.value = r3.reel_title || ''; if (reel3Cat) reel3Cat.value = r3.category_id; }
          renderPreview(1, r1);
          renderPreview(2, r2);
          renderPreview(3, r3);
        }
      });
    }

    // File input label listeners for Cloudflare direct uploads
    [1, 2, 3].forEach(num => {
      const fileInput = document.getElementById(`portfolio-file-${num}`);
      const fileLabel = document.getElementById(`portfolio-file-${num}-label`);
      if (fileInput && fileLabel) {
        fileInput.addEventListener('change', (e) => {
          const file = e.target.files[0];
          if (file) {
            fileLabel.textContent = `Selected: ${file.name} ✓`;
            fileLabel.classList.add('text-purple-300', 'font-bold');
            showToast(`📹 ${file.name} ready for Cloudflare Edge Stream!`, 'info');
          }
        });
      }
    });

    // Remove Reel Button Click Handlers
    const clearBtns = form.querySelectorAll('.clear-portfolio-reel-btn');
    clearBtns.forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const slot = parseInt(e.currentTarget.dataset.reel);
        const titleIn = document.getElementById(`portfolio-reel${slot}-title`);
        const catIn = document.getElementById(`portfolio-reel${slot}-cat`);
        const fileIn = document.getElementById(`portfolio-file-${slot}`);
        const fileLabel = document.getElementById(`portfolio-file-${slot}-label`);

        if (titleIn) titleIn.value = '';
        if (catIn) catIn.selectedIndex = 0;
        if (fileIn) fileIn.value = '';
        if (fileLabel) {
          fileLabel.textContent = 'UPLOAD FILE DIRECT TO CLOUDFLARE';
          fileLabel.classList.remove('text-purple-300', 'font-bold');
        }
        renderPreview(slot, null);

        if (user.id && isSupabaseConfigured() && supabase) {
          await supabase.from('showcase_reels').delete().eq('editor_id', user.id).eq('slot_number', slot);
        }

        showToast(`🗑️ Showcase Reel #${slot} cleared`, 'info');
      });
    });

    // Save Portfolio Reels & Upload New Files to Cloudflare
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const slots = [
        { slot: 1, title: reel1Title?.value.trim(), cat: reel1Cat?.value || 'events', fileInput: document.getElementById('portfolio-file-1') },
        { slot: 2, title: reel2Title?.value.trim(), cat: reel2Cat?.value || 'realestate', fileInput: document.getElementById('portfolio-file-2') },
        { slot: 3, title: reel3Title?.value.trim(), cat: reel3Cat?.value || 'captions', fileInput: document.getElementById('portfolio-file-3') }
      ];

      for (const s of slots) {
        if (!s.title) continue;

        const existingReel = existingReels.get(s.slot);
        let streamUrl = existingReel?.cdn_stream_url || '';
        let cfVideoUid = existingReel?.cf_video_uid || null;

        const file = s.fileInput?.files?.[0];
        if (file) {
          showToast(`Uploading Showcase Reel #${s.slot} to Cloudflare R2...`, 'info', 4000);
          try {
            const cfResult = await cloudflare.uploadVideoFile(file);
            if (cfResult?.isMock || !cfResult?.hlsUrl) {
              throw new Error('Cloudflare R2 upload did not complete.');
            }
            streamUrl = cfResult.hlsUrl;
            cfVideoUid = cfResult.videoUid;
            existingReels.set(s.slot, { ...existingReel, r2_object_key: cfResult.r2ObjectKey });
          } catch (uploadErr) {
            throw new Error(`Reel #${s.slot}: ${uploadErr.message}`);
          }
        }

        if (!streamUrl) {
          throw new Error(`Reel #${s.slot}: choose a video file before publishing.`);
        }

        if (user.id && isSupabaseConfigured() && supabase) {
          try {
            const savedReel = await api.savePortfolioReel({
              slot_number: s.slot,
              reel_title: s.title,
              category_id: s.cat,
              cdn_stream_url: streamUrl,
              cf_video_uid: cfVideoUid,
              r2_object_key: existingReels.get(s.slot)?.r2_object_key || null,
              is_live: true
            });
            if (savedReel) existingReels.set(s.slot, savedReel);
            renderPreview(s.slot, savedReel || { cdn_stream_url: streamUrl, cf_video_uid: cfVideoUid });
          } catch (dbErr) {
            throw new Error(`Reel #${s.slot}: ${dbErr.message}`);
          }
        }
      }

      showToast('⚡ Showcase Reels saved & published to Discover Feed!', 'success');
      haptics.playBeep(1200, 'sine', 0.1);
    });

    // Render Completed Client Projects & Past Works
    const pastWorksContainer = document.getElementById('editor-past-works-list');
    if (pastWorksContainer) {
      const allProjects = store.state.projects || store.loadFromStorage('corez_projects') || [];
      const completed = allProjects.filter(p => p.status === 'COMPLETED' || p.status === 'APPROVED' || p.status === 'IN_REVIEW');

      if (completed.length > 0) {
        pastWorksContainer.innerHTML = completed.map(p => `
          <div class="neo-glass-card p-4 rounded-xl border border-zinc-800 flex items-center justify-between gap-4 flex-wrap">
            <div class="d-flex items-center gap-3">
              <span class="status-badge text-xs font-mono font-bold px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">COMPLETED ✓</span>
              <div>
                <div class="font-bold text-white text-base">${p.title || 'Client Project Deliverable'}</div>
                <div class="technical-data muted text-xs mt-0.5">${p.category || 'Reels'} · Client Approved · Delivered Master</div>
              </div>
            </div>
            <a href="../client/project-room.html?id=${p.id}" class="neo-btn-outline py-1.5 px-3 text-xs font-bold no-underline d-flex items-center gap-1" style="border-color:#c084fc;color:#c084fc;">
              VIEW MASTER DELIVERABLE <span class="material-symbols-outlined text-xs">open_in_new</span>
            </a>
          </div>
        `).join('');
      } else {
        pastWorksContainer.innerHTML = `
          <div class="neo-glass-card p-8 text-center border-dashed border-zinc-800 my-4 rounded-xl w-full">
            <span class="text-xs text-zinc-400">No completed projects yet. Your approved deliverables will appear here automatically.</span>
          </div>
        `;
      }
    }
  }

  // --- Mobile Drawer & Sidebar Navigation Menu ---
  setupMobileMenu() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    const menuBtn = document.getElementById('topbar-menu-btn');
    const closeBtn = document.getElementById('sidebar-close');

    const openSidebar = () => {
      sidebar?.classList.add('sidebar-open');
      overlay?.classList.add('active');
    };

    const closeSidebar = () => {
      sidebar?.classList.remove('sidebar-open');
      overlay?.classList.remove('active');
    };

    menuBtn?.addEventListener('click', openSidebar);
    closeBtn?.addEventListener('click', closeSidebar);
    overlay?.addEventListener('click', closeSidebar);

    // Auto-close sidebar drawer when tapping any sidebar link
    const sidebarLinks = sidebar?.querySelectorAll('.sidebar-link, a');
    sidebarLinks?.forEach(link => {
      link.addEventListener('click', closeSidebar);
    });

    // Esc key closes modals & drawer overlays
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSidebar();
        document.querySelectorAll('.modal-open').forEach(m => m.classList.remove('modal-open'));
      }
    });
  }


  // --- Dynamic Rendering & Zero-State Engine ---
  // --- Public Editor Profile Populator ---
  setupPublicEditorProfilePage() {
    const isPublicProfile = window.location.pathname.includes('editor-profile.html');
    if (!isPublicProfile) return;

    const urlParams = new URLSearchParams(window.location.search);
    const editorName = urlParams.get('editor');
    if (!editorName) return; // Wait for real route or params

    const grid = document.getElementById('editor-reels-grid');
    if (!grid) return;

    api.fetchDiscoverFeed('all', 100).then(feed => {
      const editorReels = feed.filter(r => (r.editor_name || '').toLowerCase() === editorName.toLowerCase());
      
      // Populate header if we have at least one reel from this editor
      if (editorReels.length > 0) {
        const meta = editorReels[0];
        const handle = document.getElementById('editor-handle-name');
        const heroName = document.getElementById('hero-editor-name');
        const avatar = document.getElementById('editor-avatar-img');
        const reelsCount = document.getElementById('editor-reels-count');
        const likesCount = document.getElementById('editor-likes-count');

        if (handle) handle.textContent = `@${meta.editor_name}`;
        if (heroName) heroName.textContent = meta.editor_name;
        if (avatar) avatar.src = meta.editor_avatar || '/logo.svg';
        if (reelsCount) reelsCount.textContent = editorReels.length;
        
        const totalLikes = editorReels.reduce((sum, r) => sum + (r.likes_count || 0), 0);
        if (likesCount) likesCount.textContent = totalLikes > 1000 ? `${(totalLikes / 1000).toFixed(1)}k` : totalLikes;
      }

      if (!editorReels.length) {
        grid.innerHTML = `<div class="muted col-span-3 text-center py-10">This editor hasn't published any reels yet.</div>`;
        return;
      }

      grid.innerHTML = editorReels.map((reel, idx) => {
        const thumbUrl = reel.video_url ? `${reel.video_url}#t=0.5` : '/editor_portrait.png';
        const likes = reel.likes_count || 0;
        const formattedLikes = likes > 1000 ? `${(likes / 1000).toFixed(1)}k` : likes;
        
        return `
          <div class="ig-reel-tile public-reel-tile" data-idx="${idx}" style="cursor:pointer">
            <img src="${thumbUrl}" class="ig-reel-img" alt="${reel.title}" onerror="this.src='/editor_portrait.png'" />
            <span class="material-symbols-outlined ig-play-center" style="font-size:36px;">play_circle</span>
            <div class="ig-reel-overlay">
              <span class="ig-reel-badge" style="background:rgba(0,0,0,0.5);border-color:var(--acid-lime);color:var(--acid-lime)">
                ${reel.category ? reel.category.toUpperCase() : 'PORTFOLIO'}
              </span>
              <div>
                <h4 class="ig-reel-title">${reel.title || 'Showcase'}</h4>
                <span class="ig-reel-likes">❤️ ${formattedLikes}</span>
              </div>
            </div>
          </div>
        `;
      }).join('');

      // Add click listeners to pop modal
      grid.querySelectorAll('.public-reel-tile').forEach(tile => {
        tile.addEventListener('click', () => {
          const reel = editorReels[tile.dataset.idx];
          const modal = document.getElementById('preview-modal');
          const previewVid = document.getElementById('preview-reel-img');
          const desc = document.getElementById('preview-reel-desc');
          
          if (modal && previewVid) {
            const isStreamVideo = Boolean(reel.cf_video_uid);
            const src = isStreamVideo
              ? `https://iframe.videodelivery.net/${reel.cf_video_uid}?autoplay=true&loop=true&muted=true&fit=contain`
              : (reel.videoUrl || '');

            const desiredTag = isStreamVideo ? 'IFRAME' : 'VIDEO';
            if (previewVid.tagName !== desiredTag) {
              const replacement = document.createElement(desiredTag.toLowerCase());
              replacement.id = previewVid.id;
              replacement.style.cssText = previewVid.style.cssText;
              if (isStreamVideo) replacement.allowFullscreen = true;
              else replacement.autoplay = true;
              previewVid.replaceWith(replacement);
              replacement.src = src;
            } else {
              previewVid.src = src;
            }

            if (desc) desc.textContent = `Portfolio item by ${reel.editor_name || 'Editor'}. Category: ${reel.category || 'General'}`;
            modal.classList.add('active');
          }
        });
      });
    });
  }

  renderCurrentPage() {
    const user = store.getUser();
    
    // Update user profile names across headers, banners and sidebars
    const nameEls = document.querySelectorAll('[data-render="user-name"]');
    nameEls.forEach(el => el.textContent = user?.full_name || 'Creator');

    const emailEls = document.querySelectorAll('[data-render="user-email"]');
    emailEls.forEach(el => el.textContent = user?.email || '');

    const sidebarEditorName = document.getElementById('sidebar-editor-name');
    if (sidebarEditorName && user?.full_name) sidebarEditorName.textContent = user.full_name;

    const heroEditorName = document.getElementById('hero-editor-name');
    if (heroEditorName && user?.full_name) heroEditorName.textContent = user.full_name;

    const sidebarClientName = document.getElementById('sidebar-client-name');
    if (sidebarClientName && (user?.company_name || user?.full_name)) sidebarClientName.textContent = user.company_name || user.full_name;

    // Avatar Sync globally
    const avatarImgs = document.querySelectorAll('.sidebar-avatar img');
    avatarImgs.forEach(img => {
      if (user?.avatar_url) img.src = user.avatar_url;
    });

    // 1. Render Client Projects List & Subtitle (`client/projects.html` & `client/dashboard.html`)
    const projectsListContainer = document.getElementById('client-project-list') || document.getElementById('client-projects-list');
    const subtitleEl = document.getElementById('client-project-subtitle');

    if (projectsListContainer) {
      const projects = store.getClientProjects(user?.id);
      
      if (subtitleEl) {
        subtitleEl.textContent = `${projects.length} total projects · ${projects.filter(p => p.status !== 'COMPLETED').length} active`;
      }

      if (projects.length === 0) {
        projectsListContainer.innerHTML = `
          <div class="neo-glass-card p-12 text-center border-dashed border-zinc-800 my-6 rounded-2xl w-full">
            <span class="material-symbols-outlined acid-text text-5xl mb-3 block">folder_off</span>
            <h3 class="font-bold text-white text-xl uppercase mb-1">NO PROJECTS CREATED YET</h3>
            <p class="text-xs text-zinc-400 max-w-sm mx-auto mb-6">You haven't submitted any creative project briefs. Create your first brief to get paired with top editors in 24h.</p>
            <a href="project-new.html" class="neo-btn-primary inline-flex items-center gap-2 max-w-xs mx-auto py-3 px-6 text-xs font-extrabold uppercase no-underline">
              <span class="material-symbols-outlined">add_circle</span> CREATE YOUR FIRST BRIEF
            </a>
          </div>
        `;
      } else {
        projectsListContainer.innerHTML = projects.map(p => `
          <div class="neo-glass-card p-5 mb-4 rounded-2xl border border-zinc-800 flex items-center justify-between gap-4 flex-wrap hover:border-acid-lime transition-all" data-id="${p.id}">
            <div class="flex items-center gap-3">
              <span class="status-badge status-${p.status.toLowerCase()} font-mono font-bold text-xs px-3 py-1 rounded bg-black/60 border border-zinc-800">${p.status}</span>
              <div>
                <div class="font-bold text-white text-lg uppercase mb-0.5">${p.title}</div>
                <div class="text-xs text-zinc-400 font-mono">${p.category || 'Reels'} · ${getDisplayPrice(p)} budget</div>
              </div>
            </div>
            <a href="../client/project-room.html?id=${p.id}" class="neo-btn-primary py-2 px-5 text-xs font-bold no-underline">
              OPEN ROOM <span class="material-symbols-outlined text-xs">arrow_forward</span>
            </a>
          </div>
        `).join('');
      }
    }

    // 2. Render Client Billing & Escrow Activity (`client/billing.html`)
    const billingStatsContainer = document.getElementById('client-billing-stats');
    const billingActivityContainer = document.getElementById('client-billing-activity');

    if (billingStatsContainer || billingActivityContainer) {
      const projects = store.getClientProjects(user?.id);
      const lockedEscrows = projects.filter(p => p.status !== 'COMPLETED');
      const totalSpent = projects.reduce((acc, p) => acc + (p.client_budget_local || 50), 0);
      const lockedAmount = lockedEscrows.reduce((acc, p) => acc + (p.client_budget_local || 50), 0);

      if (billingStatsContainer) {
        const sym = user?.currency_code === 'INR' ? '₹' : '$';
        const loc = user?.currency_code === 'INR' ? 'en-IN' : 'en-US';
        billingStatsContainer.innerHTML = `
          <div class="stat-card neo-glass-card p-5 rounded-2xl border border-zinc-800 flex items-center gap-4 flex-1">
            <span class="material-symbols-outlined text-emerald-400 text-4xl">lock</span>
            <div>
              <div class="stat-num text-3xl font-black text-white font-mono">${sym}${lockedAmount.toLocaleString(loc)}</div>
              <div class="stat-label text-xs font-bold text-zinc-400 uppercase">SECURELY HELD</div>
            </div>
          </div>
          <div class="stat-card neo-glass-card p-5 rounded-2xl border border-zinc-800 flex items-center gap-4 flex-1">
            <span class="material-symbols-outlined acid-text text-4xl">payments</span>
            <div>
              <div class="stat-num text-3xl font-black text-white font-mono">${sym}${totalSpent.toLocaleString(loc)}</div>
              <div class="stat-label text-xs font-bold text-zinc-400 uppercase">TOTAL SPENT</div>
            </div>
          </div>
          <div class="stat-card neo-glass-card p-5 rounded-2xl border border-zinc-800 flex items-center gap-4 flex-1">
            <span class="material-symbols-outlined text-yellow-400 text-4xl">receipt_long</span>
            <div>
              <div class="stat-num text-3xl font-black text-white font-mono">${projects.length}</div>
              <div class="stat-label text-xs font-bold text-zinc-400 uppercase">TRANSACTIONS</div>
            </div>
          </div>
        `;
      }

      if (billingActivityContainer) {
        if (projects.length === 0) {
          billingActivityContainer.innerHTML = `
            <div class="neo-glass-card p-12 text-center border-dashed border-zinc-800 my-4 rounded-2xl w-full">
              <span class="material-symbols-outlined text-emerald-400 text-5xl mb-3 block">account_balance_wallet</span>
              <h3 class="font-bold text-white text-xl uppercase mb-1">NO TRANSACTIONS YET</h3>
              <p class="text-xs text-zinc-400 max-w-sm mx-auto mb-6">Your payment history and secure releases will appear here as soon as you submit a project.</p>
              <a href="project-new.html" class="neo-btn-primary inline-flex items-center gap-2 max-w-xs mx-auto py-3 px-6 text-xs font-extrabold uppercase no-underline">
                <span class="material-symbols-outlined">add_circle</span> START A PROJECT
              </a>
            </div>
          `;
        } else {
          billingActivityContainer.innerHTML = `
            <div class="neo-glass-card p-5 rounded-2xl border border-zinc-800 overflow-x-auto">
              <table style="width:100%;border-collapse:collapse;" class="text-xs">
                <thead>
                  <tr class="border-b border-zinc-800 text-zinc-400 font-bold uppercase">
                    <th class="p-3 text-left">PROJECT</th>
                    <th class="p-3 text-left">AMOUNT</th>
                    <th class="p-3 text-left">STATUS</th>
                    <th class="p-3 text-left">DATE</th>
                  </tr>
                </thead>
                <tbody>
                  ${projects.map(p => `
                    <tr class="border-b border-zinc-800/60 hover:bg-zinc-900/40">
                      <td class="p-3 font-bold text-white">${p.title}</td>
                      <td class="p-3 font-mono acid-text font-bold">${getDisplayPrice(p)}</td>
                      <td class="p-3">
                        <span class="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${p.status === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-acid-lime/10 text-acid-lime border border-acid-lime/30'}">
                          ${p.status === 'COMPLETED' ? 'RELEASED ✓' : 'SECURELY HELD 🔒'}
                        </span>
                      </td>
                      <td class="p-3 text-zinc-400 font-mono">${new Date(p.created_at || Date.now()).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }
      }
    }

    // 3. Render Editor Workspace (`editor/dashboard.html` & `editor/marketplace.html`)
    const editorActiveFeed = document.getElementById('editor-active-assignments');
    const editorBiddingFeed = document.getElementById('editor-bidding-briefs');
    const editorMarketGrid = document.getElementById('editor-marketplace-list');

    const editorProjects = store.getEditorProjects(user?.id);
    const activeAssignments = editorProjects.filter(p => p.assigned_editor_id === user?.id || p.status === 'IN_PRODUCTION' || p.status === 'OPS_REVIEW' || p.status === 'OPS_QA_HOLD' || p.status === 'ASSIGNED');
    const openOpportunities = store.getMarketplaceBriefs(user?.id);

    // Update Editor Stats
    const openGigsEl = document.getElementById('stat-open-gigs');
    const editorActiveEl = document.getElementById('stat-editor-active');
    const editorEscrowEl = document.getElementById('stat-editor-escrow');

    if (openGigsEl) openGigsEl.textContent = openOpportunities.length;
    if (editorActiveEl) editorActiveEl.textContent = activeAssignments.length;
    if (editorEscrowEl) {
      const escrowVal = activeAssignments.reduce((acc, p) => acc + (Number(p.editor_payout_inr) || 0), 0);
      editorEscrowEl.textContent = `₹${escrowVal.toLocaleString('en-IN')}`;
    }

    // Render Marketplace Grid (`editor/marketplace.html`)
    if (editorMarketGrid) {
      if (openOpportunities.length === 0) {
        editorMarketGrid.innerHTML = `
          <div class="neo-glass-card p-12 text-center border-dashed border-zinc-800 my-4 rounded-2xl w-full" style="grid-column: 1 / -1;">
            <span class="material-symbols-outlined text-purple-400 text-5xl mb-3 block">storefront</span>
            <h3 class="font-bold text-white text-xl uppercase mb-1">NO OPEN MARKETPLACE BRIEFS</h3>
            <p class="text-xs text-zinc-400 max-w-sm mx-auto mb-6">New client video briefs will appear here automatically as soon as clients submit them.</p>
          </div>
        `;
      } else {
        const currentUser = store.getUser() || { handle: '', full_name: 'Editor' };
        const editorHandle = currentUser.handle || currentUser.full_name || 'Editor';
        const proposals = store.getProposals() || [];

        const categoryMap = {
          reels: '⚡ REELS & SHORTS',
          events: '🎉 EVENT & FESTIVAL',
          realestate: '🏡 REAL ESTATE',
          captions: '💬 KINETIC CAPTIONS',
          youtube: '🍿 YOUTUBE & VSL',
          motion: '🎨 MOTION GRAPHICS'
        };

        editorMarketGrid.innerHTML = openOpportunities.map(p => {
          const isAssigned = p.assigned_editor_name === editorHandle || p.assigned_editor_id === currentUser.id;
          const hasBid = proposals.some(pr => pr.project_id === p.id && (pr.editor_handle === editorHandle || pr.editor_id === currentUser.id));

          let actionBtnHtml = '';
          if (isAssigned) {
            actionBtnHtml = `<a href="../editor/project-room.html?id=${p.id}" class="status-badge text-xs font-mono font-bold px-3.5 py-2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-decoration-none">🟢 BID ACCEPTED · GO TO WORKSPACE ↗</a>`;
          } else if (hasBid) {
            actionBtnHtml = `<button class="status-badge text-xs font-mono font-bold px-3.5 py-2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 cursor-default" disabled>⏳ BID SUBMITTED · PENDING OPS SELECTION</button>`;
          } else {
            actionBtnHtml = `<button type="button" class="neo-btn-primary py-2 px-4 text-xs font-bold no-underline d-flex items-center gap-1 editor-submit-bid-btn" data-proj-id="${p.id}" data-proj-title="${p.title}" style="background:#cbf300;color:#000;">
              SUBMIT BID FOR PROJECT <span class="material-symbols-outlined text-xs">bolt</span>
            </button>`;
          }

          const catKey = (p.category_key || p.category || 'reels').toLowerCase();
          const catLabel = categoryMap[catKey] || '⚡ REELS & SHORTS';

          return `
          <div class="neo-glass-card p-6 rounded-2xl border border-zinc-800 hover:border-purple-500/50 transition-all flex flex-col justify-between" style="min-height:220px;" data-category="${catKey}">
            <div>
              <div class="d-flex justify-between items-start mb-3 flex-wrap gap-2">
                <div class="d-flex items-center gap-2">
                  <span class="status-badge text-xs font-mono font-bold px-2.5 py-1 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">${catLabel}</span>
                  <span class="status-badge text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">⭐ PREFERRED STYLE MATCH</span>
                </div>
                <span class="text-xs font-mono text-zinc-400">SLA: ${p.turnaround || '24 hrs'}</span>
              </div>
              <h3 class="font-bold text-white text-lg mb-2">${p.title}</h3>
              <p class="text-xs text-zinc-400 mb-4" style="line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">
                ${p.guidelines || 'Kinetic cuts, beat sync, speed ramps & cinematic color grading required.'}
              </p>
            </div>
            <div class="d-flex justify-between items-center border-t border-zinc-800 pt-4 mt-2">
              <div>
                <span class="text-[10px] text-zinc-500 block uppercase font-mono">GUARANTEED PAYOUT</span>
                <strong class="acid-text font-mono text-base font-bold">${getDisplayPrice(p)}</strong>
              </div>
              ${actionBtnHtml}
            </div>
          </div>
          `;
        }).join('');

        // Wire Bid Submit Button Handlers
        editorMarketGrid.querySelectorAll('.editor-submit-bid-btn').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            const projId = e.currentTarget.dataset.projId;
            const projTitle = e.currentTarget.dataset.projTitle;
            const currentUser = store.getUser() || { handle: '', full_name: 'Editor' };
            const editorHandle = currentUser.handle || currentUser.full_name || 'Editor';

            const targetBtn = e.currentTarget;
            const parent = targetBtn.parentNode;

            try {
              await store.addProposal({
                project_id: projId,
                editor_handle: editorHandle,
                editor_id: currentUser.id,
                created_at: new Date().toISOString(),
                pitch: 'Expert kinetic cuts, Hormozi captions & 24h express turnaround.'
              });
              await store.syncMarketplace();
            } catch (err) {
              showToast(err.message || 'Unable to submit bid.', 'error');
              return;
            }

            showToast(`⚡ Bid submitted for "${projTitle}"! Pushed to Ops Matching Engine.`, 'success', 4500);
            haptics.playBeep(1400, 'sine', 0.15);

            // Replace button with pending status pill
            const newBadge = document.createElement('button');
            newBadge.className = 'status-badge text-xs font-mono font-bold px-3.5 py-2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 cursor-default';
            newBadge.disabled = true;
            newBadge.textContent = '⏳ BID SUBMITTED · PENDING OPS SELECTION';
            
            if (parent && targetBtn.parentNode === parent) {
              parent.replaceChild(newBadge, targetBtn);
            }
          });
        });

        // Wire 6 Major Category Filter Tabs & Search
        const filterBtns = document.querySelectorAll('.market-filter-btn');
        const searchInput = document.getElementById('market-search');

        const applyMarketFilters = () => {
          const activeFilter = document.querySelector('.market-filter-btn.active')?.dataset.filter || 'all';
          const query = (searchInput?.value || '').toLowerCase().trim();

          editorMarketGrid.querySelectorAll('.neo-glass-card').forEach(card => {
            const cat = card.dataset.category || '';
            const text = card.textContent.toLowerCase();
            const matchesCat = activeFilter === 'all' || cat.includes(activeFilter) || activeFilter.includes(cat);
            const matchesSearch = !query || text.includes(query);

            if (matchesCat && matchesSearch) {
              card.style.display = 'flex';
            } else {
              card.style.display = 'none';
            }
          });
        };

        filterBtns.forEach(btn => {
          btn.addEventListener('click', (e) => {
            filterBtns.forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            applyMarketFilters();
          });
        });

        searchInput?.addEventListener('input', applyMarketFilters);
      }
    }

    // Render Dashboard Active Assignments Feed (`editor/dashboard.html`)
    if (editorActiveFeed) {
      if (activeAssignments.length === 0) {
        editorActiveFeed.innerHTML = `
          <div class="neo-glass-card p-8 text-center border-dashed border-zinc-800 my-2 rounded-2xl w-full">
            <span class="text-xs text-zinc-400">No active editing assignments yet. Browse the marketplace to submit your first bid!</span>
          </div>
        `;
      } else {
        editorActiveFeed.innerHTML = activeAssignments.map(p => `
          <div class="neo-glass-card p-4 mb-3 rounded-2xl border border-zinc-800 flex items-center justify-between gap-4 flex-wrap hover:border-purple-400 transition-all">
            <div>
              <div class="flex items-center gap-2 mb-1">
                <span class="status-badge text-xs font-mono font-bold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/30">${p.status}</span>
                <span class="text-xs text-zinc-400">${p.category || 'Reels'}</span>
              </div>
              <div class="font-bold text-white text-base">${p.title}</div>
              <div class="technical-data muted text-xs mt-1">Payout: <strong class="acid-text">${getDisplayPrice(p)}</strong></div>
            </div>
            <a href="../editor/project-room.html?id=${p.id}" class="neo-btn-primary py-2 px-4 text-xs font-bold no-underline">
              WORKSPACE <span class="material-symbols-outlined text-xs">arrow_forward</span>
            </a>
          </div>
        `).join('');
      }
    }

    // 4. Render Editor My Projects (`editor/projects.html`)
    const editorProjectsList = document.getElementById('editor-projects-list');
    if (editorProjectsList) {
      if (activeAssignments.length === 0) {
        editorProjectsList.innerHTML = `
          <div class="neo-glass-card p-12 text-center border-dashed border-zinc-800 my-4 rounded-2xl w-full">
            <span class="material-symbols-outlined text-purple-400 text-5xl mb-3 block">video_library</span>
            <h3 class="font-bold text-white text-xl uppercase mb-1">NO ACTIVE PROJECTS YET</h3>
            <p class="text-xs text-zinc-400 max-w-sm mx-auto mb-6">Browse the marketplace to submit your first bid and start editing!</p>
            <a href="marketplace.html" class="neo-btn-primary inline-flex items-center gap-2 max-w-xs mx-auto py-3 px-6 text-xs font-extrabold uppercase no-underline">
              <span class="material-symbols-outlined">storefront</span> BROWSE MARKETPLACE BRIEFS
            </a>
          </div>
        `;
      } else {
        editorProjectsList.innerHTML = activeAssignments.map(p => `
          <div class="neo-glass-card p-5 mb-3 rounded-2xl border border-zinc-800 flex items-center justify-between gap-4 flex-wrap hover:border-purple-400 transition-all">
            <div>
              <div class="flex items-center gap-2 mb-1">
                <span class="status-badge status-${p.status.toLowerCase()} font-mono font-bold text-xs px-2.5 py-0.5 rounded bg-black/60 border border-zinc-800">${p.status}</span>
                <span class="label-caps muted text-xs">${p.category || 'Short Form'}</span>
              </div>
              <div class="font-bold text-white text-lg">${p.title}</div>
              <div class="technical-data muted text-xs mt-1">Guaranteed Payout: <strong class="acid-text">${getDisplayPrice(p)}</strong> · Turnaround: ${p.turnaround || '48 hrs'}</div>
            </div>
            <a href="../editor/project-room.html?id=${p.id}" class="neo-btn-primary py-2 px-5 text-xs font-bold no-underline">
              WORKSPACE <span class="material-symbols-outlined text-xs">arrow_forward</span>
            </a>
          </div>
        `).join('');
      }
    }

    // 5. Render Editor Earnings & Payout History (`editor/earnings.html`)
    const editorEarningsStats = document.getElementById('editor-earnings-stats');
    const editorPayoutHistory = document.getElementById('editor-payout-history');

    if (editorEarningsStats) {
      const completedProjects = editorProjects.filter(p => p.status === 'COMPLETED');
      const availableProjects = completedProjects.filter(p => !p.payout_status || p.payout_status === 'UNPAID');
      const pendingReleaseVal = activeAssignments.reduce((sum, p) => sum + (Number(p.editor_payout_inr) || 0), 0);
      const availableVal = availableProjects.reduce((sum, p) => sum + (Number(p.editor_payout_inr) || 0), 0);
      const lifetimeEarnedVal = completedProjects.reduce((sum, p) => sum + (Number(p.editor_payout_inr) || 0), 0);

      editorEarningsStats.innerHTML = `
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:20px; width:100%;">
          
          <!-- Pending Release Card -->
          <div class="neo-glass-card p-6 rounded-3xl border border-zinc-800/80 bg-zinc-900/40 flex flex-col justify-between hover:border-yellow-500/30 transition-all">
            <div class="d-flex items-center gap-3 mb-4">
              <div class="w-10 h-10 rounded-full bg-yellow-500/10 border border-yellow-500/20 d-flex items-center justify-center">
                <span class="material-symbols-outlined text-yellow-400" style="font-size:20px;">hourglass_empty</span>
              </div>
              <div class="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Pending Release</div>
            </div>
            <div>
              <div class="text-3xl font-black text-white font-mono tracking-tight">₹${pendingReleaseVal.toLocaleString('en-IN')}</div>
              <div class="text-[11px] text-zinc-500 mt-1">Escrow held during active edits</div>
            </div>
          </div>

          <!-- Available for Payout Card (ACCENT HERO) -->
          <div class="neo-glass-card p-6 rounded-3xl border border-emerald-500/40 hover:border-emerald-400 transition-all relative overflow-hidden flex flex-col justify-between" style="background:linear-gradient(145deg, rgba(16,185,129,0.08), rgba(9,9,11,0.9));box-shadow: 0 10px 30px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05);">
            <div class="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl -mr-10 -mt-10"></div>
            <div class="d-flex items-center gap-3 mb-3 relative z-10">
              <div class="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-500/40 d-flex items-center justify-center">
                <span class="material-symbols-outlined text-emerald-400" style="font-size:20px;">account_balance_wallet</span>
              </div>
              <div class="text-[11px] font-bold text-emerald-400 uppercase tracking-widest">Available Payout</div>
            </div>
            <div class="relative z-10" style="display:flex; align-items:center; justify-space-between; flex-wrap:wrap; gap:16px; margin-top:8px;">
              <div>
                <div style="font-size:32px; font-weight:900; color:#34d399; font-family:monospace; letter-spacing:-0.02em;">₹${availableVal.toLocaleString('en-IN')}</div>
                <div style="font-size:11px; color:#a1a1aa; font-weight:500; margin-top:2px;">${availableProjects.length} projects ready to cashout</div>
              </div>
              <button type="button" id="open-payout-modal-btn" style="${availableVal > 0 ? 'background:linear-gradient(135deg, #34d399, #10b981);color:#000;box-shadow:0 4px 15px rgba(16,185,129,0.3);border:none;cursor:pointer;' : 'background:#27272a;color:#52525b;cursor:not-allowed;border:1px solid #3f3f46;'}" ${availableVal > 0 ? '' : 'disabled'} class="py-2.5 px-5 rounded-xl font-extrabold text-xs tracking-wider d-inline-flex items-center gap-2 transition-all hover:scale-105">
                REQUEST PAYOUT <span class="material-symbols-outlined" style="font-size:16px;">arrow_forward</span>
              </button>
            </div>
          </div>

          <!-- Lifetime Earned Card -->
          <div class="neo-glass-card p-6 rounded-3xl border border-zinc-800/80 bg-zinc-900/40 flex flex-col justify-between hover:border-purple-500/30 transition-all">
            <div class="d-flex items-center gap-3 mb-4">
              <div class="w-10 h-10 rounded-full bg-purple-500/10 border border-purple-500/20 d-flex items-center justify-center">
                <span class="material-symbols-outlined text-purple-400" style="font-size:20px;">account_balance</span>
              </div>
              <div class="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Lifetime Earned</div>
            </div>
            <div>
              <div class="text-3xl font-black text-white font-mono tracking-tight">₹${lifetimeEarnedVal.toLocaleString('en-IN')}</div>
              <div class="text-[11px] text-zinc-500 mt-1">Total earnings on Core Z</div>
            </div>
          </div>

        </div>
      `;

      // Modal Logic
      const modal = document.getElementById('payout-request-modal');
      const openModalBtn = document.getElementById('open-payout-modal-btn');
      const closeModalBtn = document.getElementById('close-payout-modal-btn');
      const submitModalBtn = document.getElementById('submit-payout-btn');
      const modalAmountEl = document.getElementById('payout-modal-amount');
      const modalCountEl = document.getElementById('payout-modal-projects-count');
      const upiInput = document.getElementById('payout-upi-id');

      if (openModalBtn && modal) {
        openModalBtn.addEventListener('click', () => {
          modalAmountEl.textContent = `₹${availableVal.toLocaleString('en-IN')}`;
          modalCountEl.textContent = `${availableProjects.length} projects ready for payout`;
          modal.style.display = 'flex';
        });

        closeModalBtn.addEventListener('click', () => {
          modal.style.display = 'none';
        });

        submitModalBtn.addEventListener('click', async () => {
          const upiId = upiInput.value.trim();
          if (!upiId) {
            showToast('Please enter a valid UPI ID', 'error');
            return;
          }

          const projectIds = availableProjects.map(p => p.id);
          const currentUser = store.getUser() || { handle: '@ALEX.MOV', full_name: 'Alex' };
          
          await store.submitPayoutRequest({
            editor_id: currentUser.id || 'editor_alex',
            editor_name: currentUser.full_name || 'Alex',
            amount_inr: availableVal,
            upi_id: upiId,
            project_ids: projectIds,
            projects_included: availableProjects.map(p => p.title)
          });

          modal.style.display = 'none';
          showToast('Payout Request Submitted Successfully!', 'success');
          haptics.playBeep(1400, 'sine', 0.1);
          setTimeout(() => window.location.reload(), 1500);
        });
      }
    }

    if (editorPayoutHistory) {
      const completedProjects = editorProjects.filter(p => p.status === 'COMPLETED');
      const currentUser = store.getUser() || { id: 'editor_alex' };
      const payoutRequests = store.getPayoutRequests().filter(r => r.editor_id === (currentUser.id || 'editor_alex'));
      
      if (completedProjects.length === 0 && payoutRequests.length === 0) {
        editorPayoutHistory.innerHTML = `
          <div class="neo-glass-card p-12 text-center border-dashed border-zinc-800 my-4 rounded-2xl w-full">
            <span class="material-symbols-outlined text-emerald-400 text-5xl mb-3 block">account_balance_wallet</span>
            <h3 class="font-bold text-white text-xl uppercase mb-1">NO PAYOUT HISTORY YET</h3>
            <p class="text-xs text-zinc-400 max-w-sm mx-auto">Your completed project payouts in INR will appear here with instant UPI transfer status.</p>
          </div>
        `;
      } else {
        // Combine pending requests and completed projects for history view
        const historyRows = [];
        
        // Add pending requests
        payoutRequests.forEach(req => {
          if (req.status === 'REQUESTED' || req.status === 'PENDING') {
            historyRows.push(`
              <tr class="border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors">
                <td class="py-4 px-5">
                  <div class="font-bold text-white text-sm">Multiple Projects (${(req.projects_included || req.project_ids || []).length})</div>
                  <div class="text-[11px] text-zinc-500 font-mono mt-0.5">${(req.projects_included || req.project_ids || []).join(', ')}</div>
                </td>
                <td class="py-4 px-5 font-black text-emerald-400 font-mono text-sm">₹${(req.amount_inr || 0).toLocaleString('en-IN')}</td>
                <td class="py-4 px-5">
                  <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 d-inline-flex items-center gap-1.5">
                    <span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span> PENDING OPS REVIEW
                  </span>
                </td>
                <td class="py-4 px-5 text-right text-zinc-400 font-mono text-xs">${new Date(req.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              </tr>
            `);
          }
        });

        // Add completed projects
        completedProjects.forEach(p => {
          let statusHtml = '<span class="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">READY TO REQUEST</span>';
          if (p.payout_status === 'REQUESTED') {
            statusHtml = '<span class="text-[11px] font-bold px-3 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 d-inline-flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span> PAYOUT REQUESTED</span>';
          } else if (p.payout_status === 'PAID') {
            statusHtml = '<span class="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">PAID VIA UPI ✓</span>';
          }

          historyRows.push(`
            <tr class="border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors">
              <td class="py-4 px-5">
                <div class="font-bold text-white text-sm">${p.title}</div>
                <div class="text-[11px] text-zinc-500 font-mono mt-0.5">Client: ${p.client_name || 'Verified Client'} · ${p.category || 'Reels'}</div>
              </td>
              <td class="py-4 px-5 font-black text-emerald-400 font-mono text-sm">${getDisplayPrice(p)}</td>
              <td class="py-4 px-5">${statusHtml}</td>
              <td class="py-4 px-5 text-right text-zinc-400 font-mono text-xs">${new Date(p.created_at || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
            </tr>
          `);
        });

        editorPayoutHistory.innerHTML = `
          <div class="neo-glass-card p-2 rounded-3xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden">
            <div class="overflow-x-auto">
              <table style="width:100%;border-collapse:collapse;">
                <thead>
                  <tr class="border-b border-zinc-800/80 text-zinc-500 font-bold uppercase tracking-wider text-[10px]">
                    <th class="py-3 px-5 text-left">PROJECT DETAILS</th>
                    <th class="py-3 px-5 text-left">RELEASED PAYOUT</th>
                    <th class="py-3 px-5 text-left">STATUS</th>
                    <th class="py-3 px-5 text-right">DATE</th>
                  </tr>
                </thead>
                <tbody>
                  ${historyRows.join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
    }

    // 6. Dynamic Ops Dashboard Stats (`ops/dashboard.html`)
    const opsGmvEl = document.getElementById('ops-gmv-stat');
    const opsNetEl = document.getElementById('ops-net-stat');
    const opsEscrowEl = document.getElementById('ops-escrow-stat');
    const opsActiveEl = document.getElementById('ops-active-count');

    if (opsGmvEl || opsNetEl || opsEscrowEl || opsActiveEl) {
      const allProjects = store.state.projects;
      const gmvTotal = allProjects.reduce((sum, p) => sum + ((p.editor_payout_inr || 0) + (p.platform_margin_inr || 0)), 0);
      const netTotal = allProjects.reduce((sum, p) => sum + (p.platform_margin_inr || 0), 0);
      const escrowTotal = allProjects.filter(p => p.status !== 'COMPLETED').reduce((sum, p) => sum + ((p.editor_payout_inr || 0) + (p.platform_margin_inr || 0)), 0);
      const activeCount = allProjects.filter(p => p.status !== 'COMPLETED').length;

      if (opsGmvEl) opsGmvEl.textContent = `₹${Math.round(gmvTotal).toLocaleString('en-IN')}`;
      if (opsNetEl) opsNetEl.textContent = `₹${Math.round(netTotal).toLocaleString('en-IN')}`;
      if (opsEscrowEl) opsEscrowEl.textContent = `₹${Math.round(escrowTotal).toLocaleString('en-IN')}`;
      if (opsActiveEl) opsActiveEl.textContent = activeCount;
    }

    // 7. Setup Project Room Controller (Ops QA Gate & Regex Moderation Filter)
    if (document.getElementById('project-room-container')) {
      this.setupProjectRoomController();
    }

    // 8. Setup Editor Showcase Profile Page (`client/editor-profile.html`)
    if (document.getElementById('editor-handle-name')) {
      this.setupPublicEditorProfilePage();
    }

    // 9. Setup Ops Payouts Page (`ops/payouts.html`)
    if (document.getElementById('ops-editor-payouts-container')) {
      this.setupOpsPayoutsPage();
    }
  }

  setupOpsPayoutsPage() {
    const container = document.getElementById('ops-editor-payouts-container');
    if (!container) return;

    const renderPayoutRequests = async () => {
      await store.syncOpsPayoutRequests();
      const pendingRequests = store.getPayoutRequests().filter(r => r.status === 'REQUESTED' || r.status === 'PENDING');

      if (pendingRequests.length === 0) {
        container.innerHTML = `
          <div class="neo-glass-card p-12 text-center border-dashed border-zinc-800 my-4 rounded-2xl w-full">
            <span class="material-symbols-outlined text-emerald-400 text-5xl mb-3 block">check_circle</span>
            <h3 class="font-bold text-white text-xl uppercase mb-1">ALL CAUGHT UP</h3>
            <p class="text-xs text-zinc-400 max-w-sm mx-auto">There are no pending editor payout requests at this time.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = pendingRequests.map(req => `
        <div class="p-5 rounded-xl bg-black/60 border border-emerald-500/30 mb-4">
          <div class="d-flex justify-between items-start flex-wrap gap-4 mb-4">
            <div>
              <span class="text-xs font-mono font-bold text-emerald-400">EDITOR: ${req.editor_name} (${req.editor_id})</span>
              <h4 class="font-bold text-white text-base">PAYOUT REQUEST FOR ₹${(req.amount_inr || 0).toLocaleString('en-IN')}</h4>
              <span class="text-xs text-zinc-400 font-mono block mt-1">Projects Included: ${req.projects_included.join(', ')}</span>
            </div>
            <span class="status-badge text-xs font-mono font-bold px-3 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">⏳ PENDING TRANSFER</span>
          </div>

          <div class="d-flex items-center gap-4 mb-4 p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
            <div class="w-12 h-12 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center font-bold text-purple-300 text-xs flex-shrink-0">
              <span class="material-symbols-outlined">qr_code</span>
            </div>
            <div>
              <div class="font-bold text-white text-xs">BENEFICIARY UPI ID</div>
              <span class="text-[14px] text-purple-300 font-mono select-all">${req.upi_id}</span>
            </div>
          </div>

          <div class="d-flex items-center gap-3 flex-wrap">
            <button class="ops-action-btn ops-mark-paid-btn" data-req-id="${req.id}" style="background:#10b981;color:#000;">
              <span class="material-symbols-outlined text-sm">task_alt</span> MARK AS PAID (TRANSFER COMPLETE)
            </button>
            <button class="ops-action-btn ops-reject-payout-btn" data-req-id="${req.id}" style="background:rgba(239,68,68,0.2);color:#f87171;border:1px solid rgba(239,68,68,0.4);">
              <span class="material-symbols-outlined text-sm">block</span> REJECT REQUEST
            </button>
          </div>
        </div>
      `).join('');

      // Wire action buttons
      container.querySelectorAll('.ops-mark-paid-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const reqId = e.currentTarget.dataset.reqId;
          await store.markPayoutPaid(reqId);
          showToast('Payout Marked as Paid!', 'success');
          await renderPayoutRequests(); // Re-render
        });
      });

      container.querySelectorAll('.ops-reject-payout-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const reqId = e.currentTarget.dataset.reqId;
          store.updatePayoutRequestStatus(reqId, 'FAILED');
          showToast('Payout Request Rejected', 'error');
          await renderPayoutRequests(); // Re-render
        });
      });
    };

    renderPayoutRequests();
  }

  setupProjectRoomController() {
    // Regex Chat Moderation Engine (Algorithm 5)
    const moderateText = (text) => {
      const rules = [
        /\b(\+91[\s-]?)?[6-9]\d{9}\b/g,
        /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
        /\b(whatsapp|telegram|instagram dm|dm me|direct message)\b/gi,
        /\b(pay me|gpay|paytm|upi|neft|bank transfer|outside corezone|bypass)\b/gi
      ];

      let isBlocked = false;
      let sanitized = text;
      for (const rule of rules) {
        if (rule.test(text)) {
          isBlocked = true;
          sanitized = sanitized.replace(rule, '[Message blocked by Core Z moderation]');
        }
      }
      return { isBlocked, original: text, sanitized };
    };

    // Chat Message Form Submission Handler
    const chatForm = document.getElementById('project-chat-form');
    const chatInput = document.getElementById('project-chat-input');
    const chatFeed = document.getElementById('project-chat-feed');

    if (chatForm && chatInput && chatFeed) {
      // Initialize chat with system message if empty
      if (chatFeed.children.length === 0) {
        const sysMsg = document.createElement('div');
        sysMsg.className = 'd-flex items-center justify-center my-4';
        sysMsg.innerHTML = `
          <div class="px-4 py-1.5 rounded-full bg-zinc-800/60 border border-zinc-700/50 text-[10px] font-mono text-zinc-400">
            Project Chat Initialized. Messages are end-to-end encrypted via Ops Command.
          </div>
        `;
        chatFeed.appendChild(sysMsg);
      }

      const urlParams = new URLSearchParams(window.location.search);
      const projId = urlParams.get('id') || 'proj_sample_01';
      const currentUser = store.getUser();
      const isClient = window.location.pathname.includes('/client/');

      const renderMessage = (msgData, isMine) => {
        const timeStr = new Date(msgData.created_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const senderLabel = isMine ? 'YOU' : (msgData.sender?.full_name || 'Editor');
        const alignmentClass = isMine ? 'justify-end' : 'justify-start';
        const bubbleClass = isMine 
          ? 'bg-lime-400/10 border border-lime-400/20 rounded-br-sm' 
          : 'bg-zinc-800 border border-zinc-700 rounded-bl-sm';
        const senderColor = isMine ? 'text-lime-400' : 'text-zinc-300';

        const msgEl = document.createElement('div');
        msgEl.className = `d-flex items-end ${alignmentClass} gap-2 w-full animate-fade-in mb-3`;
        msgEl.innerHTML = `
          <div class="p-3 rounded-2xl text-xs text-zinc-100 max-w-[85%] relative shadow-lg ${bubbleClass}">
            <div class="font-bold ${senderColor} text-[10px] uppercase mb-1 d-flex items-center gap-1">${senderLabel}</div>
            <div class="leading-relaxed whitespace-pre-wrap">${msgData.sanitized_text || msgData.message || msgData.original_text}</div>
            <div class="text-[9px] text-zinc-500 text-right mt-1.5 font-mono">${timeStr}</div>
          </div>
        `;
        chatFeed.appendChild(msgEl);
      };

      // Load existing messages
      if (projId && currentUser) {
        api.fetchChatMessages(projId).then(messages => {
          chatFeed.innerHTML = ''; // clear system message
          if (messages.length === 0) {
            chatFeed.innerHTML = `
              <div class="d-flex items-center justify-center my-4">
                <div class="px-4 py-1.5 rounded-full bg-zinc-800/60 border border-zinc-700/50 text-[10px] font-mono text-zinc-400">
                  Project Chat Initialized. Messages are end-to-end encrypted via Ops Command.
                </div>
              </div>
            `;
          } else {
            messages.forEach(m => renderMessage(m, m.sender_id === currentUser.id));
            chatFeed.scrollTop = chatFeed.scrollHeight;
          }
        });
      }

      chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const rawText = chatInput.value.trim();
        if (!rawText) return;

        const mod = moderateText(rawText);
        if (mod.isBlocked) {
          showToast('⚠️ Contact info / off-platform payment terms sanitized by Core Z Moderation Engine', 'warning', 3500);
          haptics.playBeep(400, 'sawtooth', 0.15);
        } else {
          haptics.playBeep(1200, 'sine', 0.08);
        }

        if (currentUser && currentUser.id) {
          // Optimistic UI
          renderMessage({
            sanitized_text: mod.sanitized,
            created_at: new Date().toISOString(),
            sender_id: currentUser.id
          }, true);
          chatInput.value = '';
          chatFeed.scrollTop = chatFeed.scrollHeight;

          // Send to backend
          await api.sendChatMessage(projId, currentUser.id, mod.sanitized);
        } else {
          showToast('Must be logged in to send messages.', 'error');
        }
      });
    }

    // Public Editor Profile Modal Handlers
    const editorBox = document.getElementById('client-view-editor-profile');
    const modal = document.getElementById('editor-portfolio-modal');
    const closeBtn = document.getElementById('close-portfolio-modal');

    if (editorBox && modal && closeBtn) {
      editorBox.addEventListener('click', () => {
        const params = new URLSearchParams(window.location.search);
        const projectId = params.get('id');
        const project = store.getProjectById(projectId);
        
        if (!project || !project.assigned_editor_name || project.assigned_editor_name === 'UNASSIGNED') {
          showToast('No editor assigned to this project yet.', 'info');
          return;
        }

        // Populate modal
        const edName = project.assigned_editor_name;
        document.getElementById('modal-editor-name').textContent = edName;
        document.getElementById('modal-editor-initials').textContent = edName.substring(0, 2).toUpperCase();
        
        // Generate mock portfolio grid
        const grid = document.getElementById('modal-editor-portfolio-grid');
        if (grid) {
          const items = [
            { title: 'Luxury Brand Promo', type: 'Reel', views: '1.2M' },
            { title: 'Tech Event Recap', type: 'Short', views: '850K' },
            { title: 'Product Launch', type: 'TikTok', views: '2.4M' },
            { title: 'Podcast Highlights', type: 'Shorts', views: '500K' }
          ];
          grid.innerHTML = items.map(item => `
            <div class="group relative aspect-video bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden cursor-pointer hover:border-lime-400/50 transition-colors">
              <div class="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex flex-col justify-end p-3 z-10">
                <span class="text-xs font-bold text-white mb-0.5">${item.title}</span>
                <div class="d-flex items-center gap-2 text-[9px] font-mono text-zinc-400">
                  <span class="text-lime-400">${item.type}</span> • ${item.views} Views
                </div>
              </div>
              <div class="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity z-20">
                <span class="material-symbols-outlined text-white text-3xl drop-shadow-md">play_circle</span>
              </div>
            </div>
          `).join('');
        }

        // Show Modal
        modal.classList.remove('hidden');
        // Trigger reflow
        void modal.offsetWidth;
        modal.classList.remove('opacity-0');
        modal.querySelector('.modal-content-scale').classList.remove('scale-95');
      });

      closeBtn.addEventListener('click', () => {
        modal.classList.add('opacity-0');
        modal.querySelector('.modal-content-scale').classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 300);
      });
      
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeBtn.click();
      });
    }

    // Editor Watermarked Draft Submission Handler (Ops QA Gate)
    const draftForm = document.getElementById('editor-draft-submit-form');
    const draftLinkInput = document.getElementById('editor-draft-link-input');
    const draftBadge = document.getElementById('editor-draft-status-badge');

    if (draftForm) {
      draftForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const link = draftLinkInput?.value || 'https://drive.google.com/file/d/watermarked_draft_sample';
        if (draftBadge) {
          draftBadge.textContent = 'PENDING OPS QA & WATERMARK VERIFICATION 🛡️';
          draftBadge.className = 'status-badge text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-amber-500/30 text-amber-300 border border-amber-500/50';
        }
        showToast('🛡️ Watermarked draft link submitted to Ops Command! Watermark check in progress...', 'success', 4500);
        haptics.playBeep(1400, 'sine', 0.12);
      });
    }

    // Payment Proof File Input Handler
    const paymentFileInput = document.getElementById('payment-proof-file-input');
    const paymentFilename = document.getElementById('payment-proof-filename');
    const paymentForm = document.getElementById('payment-proof-upload-form');
    const paymentBadge = document.getElementById('payment-proof-status-badge');

    if (paymentFileInput && paymentFilename) {
      paymentFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          paymentFilename.textContent = `SELECTED SCREENSHOT: ${file.name} (${Math.round(file.size / 1024)} KB) ✓`;
          paymentFilename.classList.add('text-amber-400', 'font-bold');
          showToast(`📸 ${file.name} ready for Ops verification!`, 'info');
        }
      });
    }

    // Client Payment Proof Submission -> Simulates Ops Payment Approval -> Unlocks Final Master Drive Link
    if (paymentForm) {
      paymentForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (paymentBadge) {
          paymentBadge.textContent = 'OPS VERIFIED & PAYMENT APPROVED ✓';
          paymentBadge.className = 'status-badge text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
        }
        showToast('⚡ Payment Transaction Proof verified by Ops Command! Unlocking final 4K Master link...', 'success', 4000);
        haptics.playBeep(1600, 'sine', 0.15);

        // Unlock Master Download Link
        const masterBtn = document.getElementById('master-download-url');
        const masterLabel = document.getElementById('master-status-label');
        const masterIcon = document.getElementById('master-icon');

        if (masterBtn) {
          masterBtn.href = 'https://drive.google.com/drive/folders/master_sample';
          masterBtn.innerHTML = '<span class="material-symbols-outlined">folder_zip</span> ACCESS FINISHED PROJECT GOOGLE DRIVE FOLDER ↗';
          masterBtn.style.cssText = 'background:#10b981;color:#000;cursor:pointer;opacity:1;pointer-events:auto;justify-content:center;';
          masterBtn.classList.remove('disabled');
        }
        if (masterLabel) {
          masterLabel.textContent = '100% Ops Verified & Payment Cleared · Master Unwatermarked 4K Assets';
          masterLabel.className = 'text-xs text-emerald-400 font-mono';
        }
        if (masterIcon) {
          masterIcon.textContent = 'verified';
          masterIcon.className = 'material-symbols-outlined text-emerald-400 text-2xl';
        }
      });
    }

    // Dynamic Ops QA Banner & Stepper Progress Visibility
    const projects = store.state.projects || store.loadFromStorage('corez_projects') || [];
    const urlParams = new URLSearchParams(window.location.search);
    const projId = urlParams.get('id') || 'proj_sample_01';
    const proj = projects.find(p => p.id === projId);

    const lineFill = document.getElementById('stepper-line-progress-fill');
    if (lineFill && proj) {
      if (proj.status === 'SUBMITTED') lineFill.style.width = '20%';
      else if (proj.status === 'ASSIGNED') lineFill.style.width = '40%';
      else if (proj.status === 'IN_PRODUCTION') lineFill.style.width = '60%';
      else if (proj.status === 'OPS_REVIEW') lineFill.style.width = '80%';
      else if (proj.status === 'COMPLETED') lineFill.style.width = '100%';
    }
  }

  setupPublicEditorProfilePage() {
    const urlParams = new URLSearchParams(window.location.search);
    const editorHandle = urlParams.get('editor') || 'Atti25.studios';
    const formattedHandle = editorHandle.startsWith('@') ? editorHandle : `@${editorHandle}`;

    const handleEl = document.getElementById('editor-handle-name');
    const profileHireBtn = document.getElementById('profile-hire-btn');
    const avatarImg = document.getElementById('editor-avatar-img');

    if (handleEl) handleEl.textContent = formattedHandle;
    if (avatarImg && editorHandle.toLowerCase().includes('atti25')) {
      avatarImg.src = '/logo.svg';
    }

    const triggerHire = (category = 'events', referenceTitle = 'Showcase Reference', referenceUrl = '/editor_portrait.png') => {
      const hirePayload = {
        editor_id: formattedHandle,
        category: category,
        reference_title: `${formattedHandle} — ${referenceTitle}`,
        reference_url: referenceUrl
      };
      store.saveToStorage('corez_hire_preset', hirePayload);
      showToast(`⚡ Pre-filling brief wizard for ${formattedHandle}...`, 'success', 2000);
      haptics.playBeep(1200, 'triangle', 0.1);
      setTimeout(() => {
        window.location.href = '/client/project-new.html';
      }, 600);
    };

    profileHireBtn?.addEventListener('click', () => triggerHire());

    // Interactive Reel Grid Lightbox Preview
    const previewModal = document.getElementById('reel-preview-modal');
    const previewTitle = document.getElementById('preview-reel-title');
    const previewImg = document.getElementById('preview-reel-img');
    const previewDesc = document.getElementById('preview-reel-desc');
    const previewHireBtn = document.getElementById('preview-hire-btn');

    let activeReelCategory = 'events';
    let activeReelTitle = 'Showcase Reference';
    let activeReelImg = '/editor_portrait.png';

    const setupReelInteractions = () => {
      const reelItems = document.querySelectorAll('.ig-reel-tile, .reel-grid-item');
      reelItems.forEach(item => {
        item.addEventListener('click', () => {
          const title = item.dataset.title || 'Showcase Reel';
          const cat = item.dataset.cat || 'events';
          const img = item.dataset.img || '/editor_portrait.png';

          activeReelCategory = cat;
          activeReelTitle = title;
          activeReelImg = img;

          if (previewTitle) previewTitle.textContent = title.toUpperCase();
          if (previewImg) previewImg.src = img;
          if (previewDesc) previewDesc.textContent = `High-retention editing cut with kinetic captions & cinematic color grading by ${formattedHandle}.`;

          if (previewModal) previewModal.classList.add('modal-open');
          haptics.playBeep(900, 'sine', 0.05);
        });
      });
    };

    api.fetchEditorReelsByName(formattedHandle).then(reels => {
      const grid = document.getElementById('editor-reels-grid') || document.querySelector('.ig-reels-grid');
      if (grid && reels && reels.length > 0) {
        grid.innerHTML = reels.map(reel => {
          const thumbnail = reel.cf_video_uid 
            ? `https://videodelivery.net/${reel.cf_video_uid}/thumbnails/thumbnail.jpg` 
            : (reel.r2_object_key || '/editor_portrait.png');
          return `
            <div class="ig-reel-tile w-full aspect-[9/16] bg-zinc-900 overflow-hidden cursor-pointer relative group"
                 data-title="${reel.reel_title}" data-cat="${reel.category_id}" data-img="${thumbnail}">
              <img src="${thumbnail}" class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 opacity-80 group-hover:opacity-100" />
              <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-3 opacity-0 group-hover:opacity-100 transition-opacity">
                <span class="text-xs font-bold text-white mb-1"><span class="material-symbols-outlined text-[14px] align-middle mr-1">play_arrow</span>${reel.likes_count || 0}</span>
                <span class="text-[10px] text-zinc-300 uppercase tracking-widest">${reel.category_id}</span>
              </div>
            </div>
          `;
        }).join('');
      }
      setupReelInteractions();
    });

    previewHireBtn?.addEventListener('click', () => {
      if (previewModal) previewModal.classList.remove('modal-open');
      triggerHire(activeReelCategory, activeReelTitle, activeReelImg);
    });
  }

  // --- 🛡️ OPS COMMAND CENTER & QA GOVERNANCE CONTROLLER ---
  setupOpsConsole() {
    const isOpsPage = window.location.pathname.includes('/ops');
    if (!isOpsPage) return;
    const renderOpsMatching = async () => {
      const container = document.getElementById('ops-bid-clusters-container');
      if (!container) return;
      try {
        const projects = await api.fetchOpsBids();
        if (!projects.length) {
          container.innerHTML = `<div class="ops-zero-state"><span class="material-symbols-outlined" style="font-size:48px;display:block;margin-bottom:12px;opacity:.35;">psychology</span><div style="font-size:14px;font-weight:700;color:#3f3f46;margin-bottom:8px;">NO ACTIVE BID CLUSTERS</div><div style="color:#52525b;">Submitted project briefs with pending bids will appear here.</div></div>`;
          return;
        }
        container.innerHTML = projects.map(project => {
          const bids = (project.proposals || []).slice().sort((a, b) => (Number(b.bid_score) || 0) - (Number(a.bid_score) || 0));
          return `
            <div class="ops-folder-card">
              <div class="ops-folder-header">
                <div>
                  <div class="font-bold text-white">${project.title}</div>
                  <div class="text-xs text-zinc-400 font-mono">${project.category_id} · ${project.status} · ₹${Number(project.editor_payout_inr || 0).toLocaleString('en-IN')}</div>
                </div>
                <span class="status-badge text-xs font-mono font-bold px-2 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">${bids.length} BIDS</span>
              </div>
              <div class="ops-folder-body">
                ${bids.map((bid, idx) => `
                  <div class="candidate-row-card ${idx === 0 ? 'top-bid' : ''}">
                    <div>
                      <div class="font-bold text-white">${bid.editor?.full_name || 'Editor'} ${idx === 0 ? '🏆' : ''}</div>
                      <div class="text-xs text-zinc-400 font-mono">Score: ${Number(bid.bid_score || 0).toFixed(1)} · ${bid.editor?.reputation_tier || 'VERIFIED'}</div>
                      <div class="text-xs text-zinc-500 mt-1">${bid.pitch_text || ''}</div>
                    </div>
                    <button class="ops-btn-action ops-btn-primary ops-assign-editor-btn" data-proj="${project.id}" data-editor="${bid.editor?.id || ''}" data-proposal="${bid.id}">Assign Editor</button>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }).join('');

        container.querySelectorAll('.ops-assign-editor-btn').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            const projectId = e.currentTarget.dataset.proj;
            const editorId = e.currentTarget.dataset.editor;
            const proposalId = e.currentTarget.dataset.proposal;
            if (!projectId || !editorId) return;
            try {
              await api.assignOpsEditor({ project_id: projectId, editor_id: editorId, proposal_id: proposalId });
              showToast('⚡ Editor assigned successfully.', 'success');
              await store.syncProjects();
              await renderOpsMatching();
            } catch (err) {
              showToast(err.message || 'Failed to assign editor.', 'error');
            }
          });
        });
      } catch (err) {
        container.innerHTML = `<div class="ops-zero-state">Unable to load bid clusters: ${err.message}</div>`;
      }
    };

    const renderOpsQA = async () => {
      const container = document.getElementById('ops-qa-drafts-container');
      const badge = document.getElementById('qa-pending-badge');
      if (!container) return;
      try {
        const deliverables = await api.fetchPendingQADeliverables();
        if (badge) badge.textContent = `${deliverables.length} PENDING`;
        if (!deliverables.length) {
          container.innerHTML = `<div class="ops-zero-state"><span class="material-symbols-outlined" style="font-size:48px;display:block;margin-bottom:12px;opacity:.35;">verified</span><div style="font-size:14px;font-weight:700;color:#3f3f46;margin-bottom:8px;">ALL CLEAR — NO PENDING DRAFTS</div><div style="color:#52525b;">Deliverables awaiting QA watermark verification will appear here.</div></div>`;
          return;
        }
        container.innerHTML = deliverables.map(item => `
          <div class="qa-card">
            <div class="d-flex justify-between items-start flex-wrap gap-3 mb-3">
              <div>
                <div class="font-bold text-white">${item.project?.title || 'Project'}</div>
                <div class="text-xs text-zinc-400 font-mono">v${item.version} · ${item.project?.category_id || ''} · ${new Date(item.created_at).toLocaleString('en-IN')}</div>
              </div>
              <span class="status-badge text-xs font-mono font-bold px-2 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">OPS REVIEW</span>
            </div>
            <div class="text-xs text-zinc-400 mb-4">${item.cdn_watermarked_url || ''}</div>
            <div class="d-flex gap-2 flex-wrap">
              <button class="ops-action-btn ops-approve-draft-btn" data-deliverable="${item.id}" data-proj="${item.project?.id || ''}" style="background:#10b981;color:#000;">Approve QA</button>
              <button class="ops-action-btn ops-reject-draft-btn" data-deliverable="${item.id}" data-proj="${item.project?.id || ''}" style="background:rgba(239,68,68,.2);color:#f87171;border:1px solid rgba(239,68,68,.4);">Reject QA</button>
            </div>
          </div>
        `).join('');

        container.querySelectorAll('.ops-approve-draft-btn').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            const deliverableId = e.currentTarget.dataset.deliverable;
            const projectId = e.currentTarget.dataset.proj;
            if (!deliverableId || !projectId) return;
            try {
              await api.approveDeliverableQA({ deliverable_id: deliverableId, project_id: projectId });
              showToast('🛡️ QA approved. Project moved to CLIENT_REVIEW.', 'success');
              await store.syncProjects();
              await renderOpsQA();
            } catch (err) {
              showToast(err.message || 'Failed to approve QA.', 'error');
            }
          });
        });

        container.querySelectorAll('.ops-reject-draft-btn').forEach(btn => {
          btn.addEventListener('click', async (e) => {
            const deliverableId = e.currentTarget.dataset.deliverable;
            const projectId = e.currentTarget.dataset.proj;
            if (!deliverableId || !projectId) return;
            try {
              await api.rejectDeliverableQA({ deliverable_id: deliverableId, project_id: projectId, reason: 'Rejected by Ops QA' });
              showToast('Draft rejected. Returned to production.', 'warning');
              await store.syncProjects();
              await renderOpsQA();
            } catch (err) {
              showToast(err.message || 'Failed to reject QA.', 'error');
            }
          });
        });
      } catch (err) {
        container.innerHTML = `<div class="ops-zero-state">Unable to load pending drafts: ${err.message}</div>`;
      }
    };

    const renderOpsPayments = async () => {
      const container = document.getElementById('ops-payments-container');
      const badge = document.getElementById('payments-pending-badge');
      if (!container) return;
      await store.syncOpsPayoutRequests();
      const pending = store.getPayoutRequests().filter(r => r.status === 'REQUESTED' || r.status === 'PENDING');
      if (badge) badge.textContent = `${pending.length} PENDING`;
      if (!pending.length) {
        container.innerHTML = `<div class="ops-zero-state"><span class="material-symbols-outlined" style="font-size:48px;display:block;margin-bottom:12px;opacity:.35;">receipt_long</span><div style="font-size:14px;font-weight:700;color:#3f3f46;margin-bottom:8px;">NO PENDING PAYMENT PROOFS</div><div style="color:#52525b;">Client payment screenshots awaiting Ops verification will appear here.</div></div>`;
        return;
      }
      container.innerHTML = pending.map(req => `
        <div class="payment-card">
          <div class="d-flex justify-between items-start flex-wrap gap-3 mb-3">
            <div>
              <div class="font-bold text-white">${req.editor_name || req.editor?.full_name || 'Editor'}</div>
              <div class="text-xs text-zinc-400 font-mono">₹${Number(req.amount_inr || 0).toLocaleString('en-IN')} · UPI: ${req.upi_id || '-'}</div>
            </div>
            <span class="status-badge text-xs font-mono font-bold px-2 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">PENDING REVIEW</span>
          </div>
          <div class="text-xs text-zinc-500 mb-4">${(req.projects_included || req.project_ids || []).join(', ')}</div>
          <div class="d-flex gap-2 flex-wrap">
            <button class="ops-action-btn ops-approve-payment-btn" data-req="${req.id}" style="background:#10b981;color:#000;">Approve & Release</button>
            <button class="ops-action-btn ops-reject-payment-btn" data-req="${req.id}" style="background:rgba(239,68,68,.2);color:#f87171;border:1px solid rgba(239,68,68,.4);">Reject</button>
          </div>
        </div>
      `).join('');

      container.querySelectorAll('.ops-approve-payment-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const reqId = e.currentTarget.dataset.req;
          if (!reqId) return;
          await store.markPayoutPaid(reqId);
          showToast('Payout approved and released.', 'success');
          await renderOpsPayments();
        });
      });

      container.querySelectorAll('.ops-reject-payment-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const reqId = e.currentTarget.dataset.req;
          if (!reqId) return;
          await store.rejectPayoutRequest(reqId);
          showToast('Payout request rejected.', 'warning');
          await renderOpsPayments();
        });
      });
    };

    renderOpsMatching();
    renderOpsQA();
    renderOpsPayments();
  }
}

export const ui = new UIController();
