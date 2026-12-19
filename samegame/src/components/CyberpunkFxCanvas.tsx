import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';

export interface ExplosionFxPayload {
  /** Grid coordinates (col/row in cell units) of each removed ball */
  readonly balls: ReadonlyArray<{ col: number; row: number; color: string }>;
  readonly epicenterCol: number;
  readonly epicenterRow: number;
  readonly mainColor: string;
  readonly brightColor: string;
  readonly groupSize: number;
  readonly streak: number;
  readonly chainDepth: number;
  readonly isBoardCleared: boolean;
  readonly arcFrom?: { col: number; row: number };
}

export interface FireworkBurstPayload {
  readonly col: number;
  readonly row: number;
  readonly color: string;
}

export interface CyberpunkFxHandle {
  spawnExplosion: (payload: ExplosionFxPayload) => void;
  spawnFirework: (payload: FireworkBurstPayload) => void;
  clear: () => void;
}

interface CanvasParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  prevX: number;
  prevY: number;
  color: string;
  size: number;
  age: number;
  life: number;
  kind: 'spark' | 'orb';
}

interface CanvasShockwave {
  x: number;
  y: number;
  color: string;
  maxRadius: number;
  age: number;
  life: number;
  lineWidth: number;
  delay: number;
}

interface CanvasFlash {
  x: number;
  y: number;
  color: string;
  maxRadius: number;
  age: number;
  life: number;
}

interface CanvasLightning {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  age: number;
  life: number;
  seed: number;
}

interface CanvasScreenFlash {
  color: string;
  age: number;
  life: number;
  intensity: number;
}

interface CyberpunkFxCanvasProps {
  width: number;
  height: number;
  cellSize: number;
  active: boolean;
}

const MAX_PARTICLES = 180;

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  bolt: CanvasLightning,
  progress: number,
) {
  const dx = bolt.x2 - bolt.x1;
  const dy = bolt.y2 - bolt.y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = Math.max(5, Math.min(10, Math.round(dist / 32)));
  // Re-jitter slightly 3 times during bolt life for crackling electric energy
  const phase = Math.floor(progress * 4);

  const pts: Array<[number, number]> = [[bolt.x1, bolt.y1]];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const pseudo = Math.sin(bolt.seed * 12.9898 + i * 78.233 + phase * 31.7) * 43758.5453;
    const jitter = (pseudo - Math.floor(pseudo) - 0.5) * 2;
    const amp = Math.min(22, dist * 0.16) * (1 - Math.abs(t - 0.5) * 1.1);
    pts.push([bolt.x1 + dx * t + nx * jitter * amp, bolt.y1 + dy * t + ny * jitter * amp]);
  }
  pts.push([bolt.x2, bolt.y2]);

  const flicker = progress < 0.2 ? 1 : progress < 0.35 ? 0.55 : Math.max(0, 1 - (progress - 0.25) / 0.75);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer wide plasma glow
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.globalAlpha = flicker * 0.38;
  ctx.strokeStyle = bolt.color;
  ctx.lineWidth = 10;
  ctx.stroke();

  // Mid electric neon beam
  ctx.globalAlpha = flicker * 0.88;
  ctx.lineWidth = 4;
  ctx.stroke();

  // White-hot core
  ctx.globalAlpha = flicker;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

export const CyberpunkFxCanvas = forwardRef<CyberpunkFxHandle, CyberpunkFxCanvasProps>(
  function CyberpunkFxCanvas({ width, height, cellSize, active }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const cellSizeRef = useRef(cellSize);
    const dimsRef = useRef({ width, height });

    const particlesRef = useRef<CanvasParticle[]>([]);
    const wavesRef = useRef<CanvasShockwave[]>([]);
    const flashesRef = useRef<CanvasFlash[]>([]);
    const boltsRef = useRef<CanvasLightning[]>([]);
    const screenFlashesRef = useRef<CanvasScreenFlash[]>([]);
    const rafIdRef = useRef<number | null>(null);
    const lastTimeRef = useRef<number>(0);
    const seedCounterRef = useRef<number>(1);

    useEffect(() => {
      cellSizeRef.current = cellSize;
      dimsRef.current = { width, height };
    }, [cellSize, width, height]);

    // Configure crisp canvas backing store (capped at DPR 2 for blazing mobile speed)
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || !active) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }, [width, height, active]);

    const startLoopIfNeeded = () => {
      if (rafIdRef.current !== null) return;
      lastTimeRef.current = performance.now();

      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
        lastTimeRef.current = now;

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) {
          rafIdRef.current = null;
          return;
        }

        const { width: w, height: h } = dimsRef.current;
        ctx.clearRect(0, 0, w, h);

        // Additive blending gives real glowing neon light with zero CSS blur cost!
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // 1. Subtle radial blast bloom across board
        const sFlashes = screenFlashesRef.current;
        for (let i = sFlashes.length - 1; i >= 0; i--) {
          const sf = sFlashes[i];
          sf.age += dt;
          if (sf.age >= sf.life) {
            sFlashes.splice(i, 1);
            continue;
          }
          const t = sf.age / sf.life;
          const alpha = (1 - t) * (1 - t) * sf.intensity;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = sf.color;
          ctx.fillRect(0, 0, w, h);
        }

        // 2. Core detonation flashes
        const flashes = flashesRef.current;
        for (let i = flashes.length - 1; i >= 0; i--) {
          const f = flashes[i];
          f.age += dt;
          if (f.age >= f.life) {
            flashes.splice(i, 1);
            continue;
          }
          const t = f.age / f.life;
          const easeOut = 1 - Math.pow(1 - t, 3);
          const radius = Math.max(4, f.maxRadius * (0.25 + easeOut * 0.95));
          const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, radius);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.35, f.color);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = (1 - t) * 0.9;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(f.x, f.y, radius, 0, Math.PI * 2);
          ctx.fill();
        }

        // 3. Expanding double neon shockwaves
        const waves = wavesRef.current;
        for (let i = waves.length - 1; i >= 0; i--) {
          const wave = waves[i];
          if (wave.delay > 0) {
            wave.delay -= dt;
            continue;
          }
          wave.age += dt;
          if (wave.age >= wave.life) {
            waves.splice(i, 1);
            continue;
          }
          const t = wave.age / wave.life;
          const ease = 1 - Math.pow(1 - t, 3);
          const r = Math.max(4, wave.maxRadius * (0.18 + ease * 0.92));
          ctx.globalAlpha = (1 - t) * 0.92;
          ctx.strokeStyle = wave.color;
          ctx.lineWidth = Math.max(1, wave.lineWidth * (1 - t * 0.55));
          ctx.beginPath();
          ctx.arc(wave.x, wave.y, r, 0, Math.PI * 2);
          ctx.stroke();

          // Soft inner halo ring
          ctx.globalAlpha = (1 - t) * 0.32;
          ctx.lineWidth = wave.lineWidth * 3.2 * (1 - t * 0.5);
          ctx.stroke();
        }

        // 4. High-voltage plasma lightning arcs
        const bolts = boltsRef.current;
        for (let i = bolts.length - 1; i >= 0; i--) {
          const bolt = bolts[i];
          bolt.age += dt;
          if (bolt.age >= bolt.life) {
            bolts.splice(i, 1);
            continue;
          }
          drawLightningBolt(ctx, bolt, bolt.age / bolt.life);
        }

        // 5. High-velocity sparks (motion streaks) & glowing plasma orbs
        const particles = particlesRef.current;
        const drag = Math.pow(0.06, dt); // snappy arcade deceleration
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.age += dt;
          if (p.age >= p.life) {
            particles.splice(i, 1);
            continue;
          }
          p.prevX = p.x;
          p.prevY = p.y;
          p.vx *= drag;
          p.vy = p.vy * drag + 85 * dt; // light gravity pull
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          const t = p.age / p.life;
          const alpha = 1 - t * t;

          if (p.kind === 'spark') {
            const tailX = p.x - p.vx * 0.032;
            const tailY = p.y - p.vy * 0.032;
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = Math.max(1.2, p.size * (1 - t * 0.45));
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tailX, tailY);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          } else {
            const r = Math.max(1.2, p.size * (1 - t * 0.65));
            ctx.globalAlpha = alpha * 0.4;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
            ctx.fill();

            ctx.globalAlpha = alpha;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(p.x, p.y, r * 0.75, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.restore();

        const hasWork =
          particles.length > 0 ||
          waves.length > 0 ||
          flashes.length > 0 ||
          bolts.length > 0 ||
          sFlashes.length > 0;

        if (hasWork) {
          rafIdRef.current = window.requestAnimationFrame(tick);
        } else {
          rafIdRef.current = null;
        }
      };

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    useEffect(() => {
      return () => {
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        spawnExplosion(payload: ExplosionFxPayload) {
          const cs = cellSizeRef.current;
          const cx = payload.epicenterCol * cs;
          const cy = payload.epicenterRow * cs;
          const isMega =
            payload.groupSize >= 6 ||
            payload.chainDepth >= 1 ||
            payload.streak >= 5;

          // Core detonation flash
          flashesRef.current.push({
            x: cx,
            y: cy,
            color: payload.brightColor,
            maxRadius:
              cs *
              Math.min(
                4.2,
                (isMega ? 1.85 : 1.15) + payload.groupSize * 0.14,
              ),
            age: 0,
            life: isMega ? 0.3 : 0.22,
          });

          // Primary + secondary expanding shockwaves
          const waveRadius =
            cs *
            Math.min(
              4.6,
              (isMega ? 1.8 : 1.25) +
                payload.groupSize * 0.18 +
                payload.chainDepth * 0.35,
            );
          wavesRef.current.push({
            x: cx,
            y: cy,
            color: payload.mainColor,
            maxRadius: waveRadius,
            age: 0,
            life: 0.42,
            lineWidth: isMega ? 3.5 : 2.4,
            delay: 0,
          });
          if (isMega) {
            wavesRef.current.push({
              x: cx,
              y: cy,
              color: payload.brightColor,
              maxRadius: waveRadius * 1.38,
              age: 0,
              life: 0.48,
              lineWidth: 2,
              delay: 0.045,
            });
            screenFlashesRef.current.push({
              color: payload.mainColor,
              age: 0,
              life: 0.24,
              intensity: payload.chainDepth >= 1 ? 0.22 : 0.15,
            });
          }

          // Plasma lightning arc from previous epicenter
          if (payload.arcFrom) {
            boltsRef.current.push({
              x1: payload.arcFrom.col * cs,
              y1: payload.arcFrom.row * cs,
              x2: cx,
              y2: cy,
              color: payload.mainColor,
              age: 0,
              life: 0.38,
              seed: seedCounterRef.current++,
            });
          }

          // Particles (sparks + glowing orbs), capped cleanly for locked 60fps
          const sampled =
            payload.balls.length > 14
              ? payload.balls.slice(0, 14)
              : payload.balls;
          const perBall = isMega
            ? sampled.length > 8
              ? 3
              : 4
            : sampled.length > 6
              ? 2
              : 3;

          const particles = particlesRef.current;
          for (const b of sampled) {
            const bx = (b.col + 0.5) * cs;
            const by = (b.row + 0.5) * cs;
            for (let i = 0; i < perBall; i++) {
              const angle = Math.random() * Math.PI * 2;
              const speed = isMega
                ? 170 + Math.random() * 260
                : 110 + Math.random() * 165;
              const isSpark = i % 2 === 0;
              particles.push({
                x: bx,
                y: by,
                prevX: bx,
                prevY: by,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - (isMega ? 35 : 18),
                color: isSpark && Math.random() > 0.55 ? '#ffffff' : b.color,
                size: isSpark ? 2.2 + Math.random() * 1.8 : 2.6 + Math.random() * 2.4,
                age: 0,
                life: 0.34 + Math.random() * 0.2,
                kind: isSpark ? 'spark' : 'orb',
              });
            }
          }
          if (particles.length > MAX_PARTICLES) {
            particles.splice(0, particles.length - MAX_PARTICLES);
          }

          startLoopIfNeeded();
        },

        spawnFirework(payload: FireworkBurstPayload) {
          const cs = cellSizeRef.current;
          const cx = payload.col * cs;
          const cy = payload.row * cs;
          flashesRef.current.push({
            x: cx,
            y: cy,
            color: payload.color,
            maxRadius: cs * 2.4,
            age: 0,
            life: 0.32,
          });
          wavesRef.current.push({
            x: cx,
            y: cy,
            color: payload.color,
            maxRadius: cs * 3.4,
            age: 0,
            life: 0.48,
            lineWidth: 3,
            delay: 0,
          });
          const particles = particlesRef.current;
          for (let i = 0; i < 20; i++) {
            const angle = (Math.PI * 2 * i) / 20 + Math.random() * 0.18;
            const speed = 150 + Math.random() * 210;
            particles.push({
              x: cx,
              y: cy,
              prevX: cx,
              prevY: cy,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              color: i % 3 === 0 ? '#ffffff' : payload.color,
              size: 2.5 + Math.random() * 2,
              age: 0,
              life: 0.45 + Math.random() * 0.2,
              kind: i % 2 === 0 ? 'spark' : 'orb',
            });
          }
          if (particles.length > MAX_PARTICLES) {
            particles.splice(0, particles.length - MAX_PARTICLES);
          }
          startLoopIfNeeded();
        },

        clear() {
          particlesRef.current = [];
          wavesRef.current = [];
          flashesRef.current = [];
          boltsRef.current = [];
          screenFlashesRef.current = [];
          if (rafIdRef.current !== null) {
            window.cancelAnimationFrame(rafIdRef.current);
            rafIdRef.current = null;
          }
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext('2d');
          if (canvas && ctx) {
            ctx.clearRect(0, 0, dimsRef.current.width, dimsRef.current.height);
          }
        },
      }),
      [],
    );

    if (!active) return null;

    return (
      <canvas
        ref={canvasRef}
        className="fx-canvas-layer"
        style={{ width, height }}
        aria-hidden="true"
      />
    );
  },
);
