/**
 * FlowState — Web Audio Ambient Soundscapes, Confetti FX & Smart Notifications
 */
(function (global) {
  'use strict';

  let audioCtx = null;
  let activeNodes = [];
  let currentSound = 'off';

  function ensureAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function stopAmbient() {
    activeNodes.forEach(n => {
      try { if (n.stop) n.stop(); } catch (_) {}
      try { if (n.disconnect) n.disconnect(); } catch (_) {}
    });
    activeNodes = [];
    currentSound = 'off';
  }

  function startAmbient(mode) {
    stopAmbient();
    if (!mode || mode === 'off') return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;

    currentSound = mode;
    const master = ctx.createGain();
    master.gain.value = 0.08;
    master.connect(ctx.destination);
    activeNodes.push(master);

    if (mode === 'rain' || mode === 'brown') {
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (mode === 'brown') {
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.6;
        } else {
          data[i] = white * 0.45;
        }
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = mode === 'rain' ? 'bandpass' : 'lowpass';
      filter.frequency.value = mode === 'rain' ? 1100 : 340;
      filter.Q.value = mode === 'rain' ? 0.6 : 0.7;

      noise.connect(filter);
      filter.connect(master);
      noise.start();
      activeNodes.push(noise, filter);
    } else if (mode === 'warm') {
      [174, 261.63, 329.63].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.value = idx === 0 ? 0.35 : 0.18;
        osc.connect(g);
        g.connect(master);
        osc.start();
        activeNodes.push(osc, g);
      });
    }
  }

  function playChime() {
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [528, 659.25, 792].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.09 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 1.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 1.5);
    });
  }

  function launchConfetti() {
    const state = global.FS.State.getState();
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (state.settings.reducedMotion || prefersReduced) return;

    const canvas = document.getElementById('confettiCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#4ade80', '#38bdf8', '#a78bfa', '#fbbf24', '#fb7185'];
    const particles = Array.from({ length: 42 }, () => ({
      x: canvas.width * (0.3 + Math.random() * 0.4),
      y: canvas.height * 0.45,
      vx: (Math.random() - 0.5) * 10,
      vy: -Math.random() * 9 - 3,
      size: Math.random() * 6 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      rot: Math.random() * Math.PI
    }));

    let frame = 0;
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28;
        p.rot += 0.1;
        p.alpha -= 0.014;
        if (p.alpha <= 0) return;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        ctx.restore();
      });
      frame++;
      if (frame < 85) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(tick);
  }

  function isQuietHours(state) {
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = (state.settings.quietStart || '22:00').split(':').map(Number);
    const [eh, em] = (state.settings.quietEnd || '07:30').split(':').map(Number);
    const start = sh * 60 + sm;
    const end = eh * 60 + em;
    if (start > end) return cur >= start || cur < end;
    return cur >= start && cur < end;
  }

  function notify(title, body = '', options = {}) {
    const state = global.FS.State.getState();
    const deepShield = document.getElementById('deepWorkLockToggle')?.checked;
    if ((isQuietHours(state) || deepShield) && !options.urgent) {
      return; // Respect quiet hours & deep work shield
    }

    const container = document.getElementById('toastContainer');
    if (container) {
      const toast = document.createElement('div');
      toast.className = 'toast';
      toast.innerHTML = `
        <div>
          <strong>${escapeHtml(title)}</strong>
          ${body ? `<div class="muted-text" style="font-size:0.78rem;margin-top:2px;">${escapeHtml(body)}</div>` : ''}
        </div>
      `;
      if (options.actionLabel && options.onAction) {
        const btn = document.createElement('button');
        btn.className = 'pill-btn xs primary-soft';
        btn.textContent = options.actionLabel;
        btn.onclick = () => {
          options.onAction();
          toast.remove();
        };
        toast.appendChild(btn);
      }
      container.appendChild(toast);
      setTimeout(() => {
        if (toast.parentNode) toast.remove();
      }, options.durationMs || 4200);
    }

    if (state.settings.browserNotifs && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch (_) {}
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  global.FS.FX = {
    startAmbient,
    stopAmbient,
    getCurrentSound: () => currentSound,
    playChime,
    launchConfetti,
    isQuietHours,
    notify,
    escapeHtml
  };
  global.FS.notify = notify;
})(window);
