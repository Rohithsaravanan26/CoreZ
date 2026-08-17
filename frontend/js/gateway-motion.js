/**
 * CORE Z — Ultra Gen-Z Motion & Visual Effects Engine
 * 3D Parallax depth layers, dynamic particle canvas, live audio spectrum, animated counter metrics
 */

class GatewayMotionEngine {
  constructor() {
    this.init();
  }

  init() {
    document.addEventListener('DOMContentLoaded', () => {
      this.setup3DParallax();
      this.setupParticleBackground();
      this.setupSoundwaveCanvas();
      this.setupVideoThumbnails();
      this.setupAnimatedCounters();
    });
  }

  // --- 3D Depth Layer Parallax ---
  setup3DParallax() {
    const panels = document.querySelectorAll('.gateway-panel-card');
    
    panels.forEach(panel => {
      const headline = panel.querySelector('.panel-headline');
      const ctaBtn = panel.querySelector('.cyber-cta-btn');
      const carousel = panel.querySelector('.gw-video-carousel, .gw-editor-preview');

      panel.addEventListener('mousemove', (e) => {
        const rect = panel.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        
        const rotateX = ((y - centerY) / centerY) * -12; // 12deg max tilt
        const rotateY = ((x - centerX) / centerX) * 12;
        
        panel.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.03, 1.03, 1.03)`;
        
        // 3D Depth translation for inner layers
        if (headline) headline.style.transform = `translateZ(40px)`;
        if (carousel) carousel.style.transform = `translateZ(30px)`;
        if (ctaBtn) ctaBtn.style.transform = `translateZ(50px)`;

        // Cursor Spotlight Glow
        const glow = panel.querySelector('.panel-cursor-spotlight');
        if (glow) {
          glow.style.left = `${x}px`;
          glow.style.top = `${y}px`;
          glow.style.opacity = '1';
        }
      });

      panel.addEventListener('mouseleave', () => {
        panel.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
        if (headline) headline.style.transform = `translateZ(0px)`;
        if (carousel) carousel.style.transform = `translateZ(0px)`;
        if (ctaBtn) ctaBtn.style.transform = `translateZ(0px)`;
        
        const glow = panel.querySelector('.panel-cursor-spotlight');
        if (glow) glow.style.opacity = '0';
      });
    });
  }

  // --- Dynamic Particle Background Canvas ---
  setupParticleBackground() {
    const canvas = document.getElementById('particle-canvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    const particles = [];
    const particleCount = 45;

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 2 + 1,
        color: Math.random() > 0.4 ? '#cbf300' : '#a855f7',
        vx: (Math.random() - 0.5) * 0.4,
        vy: -Math.random() * 0.8 - 0.2, // Upward float
        alpha: Math.random() * 0.7 + 0.3
      });
    }

    const animateParticles = () => {
      ctx.clearRect(0, 0, width, height);

      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;

        if (p.y < 0) {
          p.y = height;
          p.x = Math.random() * width;
        }
        if (p.x < 0 || p.x > width) p.vx *= -1;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fill();
      });

      requestAnimationFrame(animateParticles);
    };

    animateParticles();
  }

  // --- Live Soundwave Equalizer Canvas ---
  setupSoundwaveCanvas() {
    const canvas = document.getElementById('soundwave-canvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    let phase = 0;

    const resize = () => {
      canvas.width = canvas.parentElement.offsetWidth || 280;
      canvas.height = 55;
    };
    resize();
    window.addEventListener('resize', resize);

    let isHovered = false;
    canvas.parentElement.addEventListener('mouseenter', () => isHovered = true);
    canvas.parentElement.addEventListener('mouseleave', () => isHovered = false);

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const barCount = 38;
      const barWidth = 3;
      const gap = (canvas.width - barCount * barWidth) / (barCount - 1);
      
      phase += isHovered ? 0.14 : 0.07;

      for (let i = 0; i < barCount; i++) {
        const multiplier = isHovered ? 1.8 : 1.0;
        const height = Math.abs(
          Math.sin(phase + i * 0.22) * 22 * multiplier + 
          Math.cos(phase * 0.6 + i * 0.15) * 14
        ) + 4;

        const clampedHeight = Math.min(height, canvas.height - 4);
        const x = i * (barWidth + gap);
        const y = (canvas.height - clampedHeight) / 2;

        const gradient = ctx.createLinearGradient(0, y, 0, y + clampedHeight);
        if (i % 4 === 0) {
          gradient.addColorStop(0, '#a855f7');
          gradient.addColorStop(1, '#6366f1');
        } else {
          gradient.addColorStop(0, '#cbf300');
          gradient.addColorStop(1, '#84cc16');
        }

        ctx.fillStyle = gradient;
        ctx.shadowColor = '#cbf300';
        ctx.shadowBlur = isHovered ? 12 : 6;
        ctx.fillRect(x, y, barWidth, clampedHeight);
      }

      requestAnimationFrame(render);
    };

    render();
  }

  // --- Interactive Video Thumbnail Carousel ---
  setupVideoThumbnails() {
    const thumbs = document.querySelectorAll('.gw-thumb-item');
    const labelBadge = document.getElementById('gw-active-category-label');

    thumbs.forEach(thumb => {
      thumb.addEventListener('mouseenter', () => {
        thumbs.forEach(t => t.classList.remove('active'));
        thumb.classList.add('active');
        
        const cat = thumb.dataset.category || 'Video Edit';
        if (labelBadge) labelBadge.textContent = cat.toUpperCase();
      });
    });
  }

  // --- Smooth Count-Up Metric Numbers ---
  setupAnimatedCounters() {
    const counters = document.querySelectorAll('[data-counter]');
    
    counters.forEach(counter => {
      const target = parseInt(counter.dataset.counter || 0);
      const prefix = counter.dataset.prefix || '';
      const suffix = counter.dataset.suffix || '';
      let current = 0;
      const step = Math.max(1, Math.ceil(target / 40));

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

export const gatewayMotion = new GatewayMotionEngine();
