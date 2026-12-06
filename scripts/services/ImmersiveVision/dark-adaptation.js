const LEVEL_RANK = Object.freeze({ darkness: 0, dim: 1, bright: 2 });
const DARKER_START_EXPOSURE = Object.freeze({ 1: 0.7, 2: 0.45 });
const BRIGHTER_START_EXPOSURE = Object.freeze({ 1: 1.35, 2: 1.8 });
const BRIGHTER_DURATION_FRACTION = 0.25;

function smoothstep(value) {
  const clamped = Math.min(1, Math.max(0, value));
  return clamped * clamped * (3 - 2 * clamped);
}

export class DarkAdaptation {
  constructor({ now = () => performance.now() } = {}) {
    this.now = now;
    this.level = null;
    this.startExposure = 1;
    this.startedAt = 0;
    this.durationMs = 0;
  }

  reset() {
    this.level = null;
    this.startExposure = 1;
    this.durationMs = 0;
  }

  observe(level, { darkSeconds, rate = 1 }) {
    if (!(level in LEVEL_RANK)) return;
    const previous = this.level;
    this.level = level;
    if (previous === null || previous === level) return;
    const steps = LEVEL_RANK[level] - LEVEL_RANK[previous];
    const darker = steps < 0;
    const magnitude = Math.min(2, Math.abs(steps));
    const baseMs = (darkSeconds * 1000) / Math.max(0.1, rate);
    this.startExposure = darker ? DARKER_START_EXPOSURE[magnitude] : BRIGHTER_START_EXPOSURE[magnitude];
    this.durationMs = darker ? baseMs : baseMs * BRIGHTER_DURATION_FRACTION;
    this.startedAt = this.now();
  }

  exposure() {
    if (this.durationMs <= 0) return 1;
    const progress = (this.now() - this.startedAt) / this.durationMs;
    if (progress >= 1) {
      this.durationMs = 0;
      return 1;
    }
    return this.startExposure + (1 - this.startExposure) * smoothstep(progress);
  }
}
