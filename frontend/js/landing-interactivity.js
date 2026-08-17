/**
 * CORE Z — Landing Pages Interactivity Engine
 * Powers Raw vs Final video slider, Core Z Match algorithm calculator, Editor earnings calculator, & scroll reveals
 */

class LandingInteractivityEngine {
  constructor() {
    this.init();
  }

  init() {
    document.addEventListener('DOMContentLoaded', () => {
      this.setupComparisonSliders();
      this.setupMatchCalculator();
      this.setupEarningsCalculator();
      this.setupScrollReveals();
    });
  }

  // --- Interactive Raw vs Final Video Comparison Slider ---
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

  // --- Dynamic Core Z Match Algorithm Engine Widget ---
  setupMatchCalculator() {
    const widget = document.getElementById('core-z-match-widget');
    if (!widget) return;

    const specInput = widget.querySelector('#match-specialty');
    const styleInput = widget.querySelector('#match-style');
    const budgetInput = widget.querySelector('#match-budget');
    
    const specVal = widget.querySelector('#match-specialty-val');
    const styleVal = widget.querySelector('#match-style-val');
    const budgetVal = widget.querySelector('#match-budget-val');
    
    const scoreNum = widget.querySelector('#match-score-num');
    const editorName = widget.querySelector('#match-editor-name');
    const editorRole = widget.querySelector('#match-editor-role');

    const recalculate = () => {
      const spec = parseInt(specInput?.value || 95);
      const style = parseInt(styleInput?.value || 92);
      const budget = parseInt(budgetInput?.value || 96);

      if (specVal) specVal.textContent = `${spec}%`;
      if (styleVal) styleVal.textContent = `${style}%`;
      if (budgetVal) budgetVal.textContent = `${budget}%`;

      const overall = Math.round((spec * 0.4) + (style * 0.4) + (budget * 0.2));
      if (scoreNum) scoreNum.textContent = `${overall}%`;

      if (editorName) {
        if (overall >= 95) {
          editorName.textContent = 'Atti25.studios';
          if (editorRole) editorRole.textContent = 'VERIFIED MATCH · Motion & Short Form (99% On-time)';
        } else if (overall >= 88) {
          editorName.textContent = 'SARAH CUTS';
          if (editorRole) editorRole.textContent = 'VERIFIED MATCH · Brand Ads & VSL (98% On-time)';
        } else {
          editorName.textContent = 'RYAN EDITS';
          if (editorRole) editorRole.textContent = 'VERIFIED MATCH · YouTube & Podcasts (96% On-time)';
        }
      }
    };

    [specInput, styleInput, budgetInput].forEach(inp => {
      inp?.addEventListener('input', recalculate);
    });

    recalculate();
  }

  // --- Interactive Monthly Earnings Calculator (Editor Landing) ---
  setupEarningsCalculator() {
    const calc = document.getElementById('earnings-calculator');
    if (!calc) return;

    const videoInput = calc.querySelector('#calc-videos');
    const rateInput = calc.querySelector('#calc-rate');
    const videoVal = calc.querySelector('#calc-videos-val');
    const rateVal = calc.querySelector('#calc-rate-val');
    const totalDisplay = calc.querySelector('#calc-total');

    const update = () => {
      const v = parseInt(videoInput?.value || 12);
      const r = parseInt(rateInput?.value || 1800);

      if (videoVal) videoVal.textContent = `${v} videos / mo`;
      if (rateVal) rateVal.textContent = `₹${r.toLocaleString('en-IN')} / video`;

      const total = v * r;
      if (totalDisplay) totalDisplay.textContent = `₹${total.toLocaleString('en-IN')}`;
    };

    videoInput?.addEventListener('input', update);
    rateInput?.addEventListener('input', update);
    update();
  }

  // --- Scroll Reveal IntersectionObserver ---
  setupScrollReveals() {
    const reveals = document.querySelectorAll('.reveal-up');
    if (!reveals.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('active');
        }
      });
    }, { threshold: 0.15 });

    reveals.forEach(el => observer.observe(el));
  }
}

export const landingInteractivity = new LandingInteractivityEngine();
