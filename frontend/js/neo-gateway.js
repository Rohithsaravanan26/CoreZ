/**
 * CORE Z — Neo-Editorial Tech Luxury Motion Engine
 * Cursor spotlight tracking, 3D perspective tilt, animated counters & thumbnail switcher
 */

class NeoGatewayEngine {
  constructor() {
    this.init();
  }

  init() {
    document.addEventListener('DOMContentLoaded', () => {
      this.setupSpotlightAndTilt();
      this.setupVideoThumbnails();
      this.setupAnimatedCounters();
    });
  }

  // --- Cursor Spotlight Glow & 3D Tilt ---
  setupSpotlightAndTilt() {
    const cards = document.querySelectorAll('.neo-glass-card');
    
    cards.forEach(card => {
      card.addEventListener('mousemove', (e) => {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        
        const rotateX = ((y - centerY) / centerY) * -6; // Subtle 6deg max tilt
        const rotateY = ((x - centerX) / centerX) * 6;
        
        card.style.transform = `perspective(1200px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.015, 1.015, 1.015)`;
        
        // Spotlight glow element
        const glow = card.querySelector('.neo-cursor-glow');
        if (glow) {
          glow.style.left = `${x}px`;
          glow.style.top = `${y}px`;
          glow.style.opacity = '1';
        }
      });

      card.addEventListener('mouseleave', () => {
        card.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
        const glow = card.querySelector('.neo-cursor-glow');
        if (glow) glow.style.opacity = '0';
      });
    });
  }

  // --- Interactive Video Thumbnail Selector ---
  setupVideoThumbnails() {
    const thumbs = document.querySelectorAll('.neo-thumb-item');
    thumbs.forEach(thumb => {
      thumb.addEventListener('mouseenter', () => {
        thumbs.forEach(t => t.classList.remove('active'));
        thumb.classList.add('active');
      });
    });
  }

  // --- Animated Count-Up Numbers ---
  setupAnimatedCounters() {
    const counters = document.querySelectorAll('[data-neo-counter]');
    
    counters.forEach(counter => {
      const target = parseInt(counter.dataset.neoCounter || 0);
      const prefix = counter.dataset.prefix || '';
      const suffix = counter.dataset.suffix || '';
      let current = 0;
      const step = Math.max(1, Math.ceil(target / 35));

      const updateCounter = () => {
        current += step;
        if (current >= target) {
          counter.textContent = `${prefix}${target.toLocaleString()}${suffix}`;
        } else {
          counter.textContent = `${prefix}${current.toLocaleString()}${suffix}`;
          requestAnimationFrame(updateCounter);
        }
      };

      updateCounter();
    });
  }
}

export const neoGateway = new NeoGatewayEngine();
