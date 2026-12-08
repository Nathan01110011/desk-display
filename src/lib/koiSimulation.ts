/**
 * Small, stateful koi simulation for the Pi's Canvas2D screensaver.
 *
 * Each fish has its own seeded personality and waypoint decisions. Steering is
 * deliberately smooth; movement comes from a finite amount of actual state,
 * rather than common sine-wave orbits that eventually look choreographed.
 *
 * All coordinates are in logical canvas pixels, not the physical OS viewport.
 * This matters when Pi Frame rotates Chromium for portrait mode.
 */

const TAU = Math.PI * 2;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const signedAngle = (n: number) => Math.atan2(Math.sin(n), Math.cos(n));

export interface KoiAgent {
  id: number;
  x: number;
  y: number;
  heading: number;
  speed: number;
  baseSpeed: number;
  turnRate: number;
  size: number;
  scale: number;
  finPhase: number;
  finRate: number;
  marking: number;
  spots: number;
  rippleOffset: number;
  goalX: number;
  goalY: number;
  nextDecision: number;
  restUntil: number;
}

export class KoiPondSimulation {
  private state: number;
  private agents: KoiAgent[] = [];
  private width = 0;
  private height = 0;
  private lastTime: number | null = null;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x6d2b79f5;
  }

  private random() {
    // xorshift32. Stable within a single pond; seed once on mount.
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return this.state / 4294967296;
  }

  private chooseGoal(fish: KoiAgent, now: number) {
    const inset = Math.min(this.width, this.height) * 0.13;
    let x = fish.x;
    let y = fish.y;
    // Avoid a target almost exactly on top of the fish, which makes it
    // turn in circles. Nearby destinations are still possible.
    for (let attempt = 0; attempt < 5; attempt++) {
      x = inset + this.random() * Math.max(1, this.width - inset * 2);
      y = inset + this.random() * Math.max(1, this.height - inset * 2);
      if (Math.hypot(x - fish.x, y - fish.y) > inset * 1.3) break;
    }
    fish.goalX = x;
    fish.goalY = y;
    // Decisions happen at different times for every fish.
    fish.nextDecision = now + 4 + this.random() * 9;
  }

  private initialize(width: number, height: number, now: number) {
    this.width = width;
    this.height = height;
    this.agents = [];
    const tall = height > width;
    const n = tall ? 5 : 6;
    const unit = Math.min(width, height);
    for (let i = 0; i < n; i++) {
      // Start distributed, but avoid a regimented circle or equal spacing.
      const x = width * (0.13 + this.random() * 0.74);
      const y = height * (0.13 + this.random() * 0.74);
      const baseSpeed = unit * (0.078 + this.random() * 0.066);
      const scale = 0.84 + this.random() * 0.38;
      const fish: KoiAgent = {
        id: i,
        x, y,
        heading: this.random() * TAU,
        speed: baseSpeed * (0.5 + this.random() * 0.6),
        baseSpeed,
        turnRate: 0.65 + this.random() * 0.65,
        size: unit * (tall ? 0.072 : 0.056) * scale,
        scale,
        finPhase: this.random() * TAU,
        finRate: 2.0 + this.random() * 2.2,
        marking: this.random() * TAU,
        spots: 1 + Math.floor(this.random() * 4),
        rippleOffset: this.random() * 110,
        goalX: 0,
        goalY: 0,
        nextDecision: now,
        restUntil: -Infinity,
      };
      this.chooseGoal(fish, now);
      // A few fish begin with a naturally slower, almost-still glide.
      if (this.random() < 0.15) fish.restUntil = now + 0.6 + this.random() * 1.1;
      this.agents.push(fish);
    }
    this.lastTime = now;
  }

  private resize(width: number, height: number, now: number) {
    if (!this.agents.length || (height > width) !== (this.height > this.width)) {
      this.initialize(width, height, now);
      return;
    }
    const sx = width / this.width;
    const sy = height / this.height;
    const unitScale = Math.min(width, height) / Math.min(this.width, this.height);
    for (const fish of this.agents) {
      fish.x *= sx;
      fish.y *= sy;
      fish.goalX *= sx;
      fish.goalY *= sy;
      fish.baseSpeed *= unitScale;
      fish.speed *= unitScale;
      fish.size *= unitScale;
    }
    this.width = width;
    this.height = height;
  }

  private advance(dt: number, now: number) {
    const w = this.width;
    const h = this.height;
    const unit = Math.min(w, h);
    const inset = unit * 0.09;
    const edgeZone = unit * 0.2;
    const personalSpace = unit * 0.17;
    // Read the neighbours' positions from the same instant: no update-order bias.
    const positions = this.agents.map(fish => ({ x: fish.x, y: fish.y }));

    for (const fish of this.agents) {
      const distanceToGoal = Math.hypot(fish.goalX - fish.x, fish.goalY - fish.y);
      let resting = now < fish.restUntil;
      if (!resting && (now >= fish.nextDecision || distanceToGoal < unit * 0.1)) {
        // An occasional brief rest, never synchronized across the pond.
        if (this.random() < 0.14) {
          fish.restUntil = now + 0.55 + this.random() * 1.9;
          fish.nextDecision = fish.restUntil + 1;
          resting = true;
        } else {
          this.chooseGoal(fish, now);
        }
      }
      if (!resting && fish.restUntil >= 0 && now >= fish.restUntil &&
        (now - fish.restUntil) <= dt) {
        this.chooseGoal(fish, now);
      }

      const dx = fish.goalX - fish.x;
      const dy = fish.goalY - fish.y;
      const length = Math.max(1, Math.hypot(dx, dy));
      let steerX = dx / length;
      let steerY = dy / length;

      // Soft, local collision avoidance. Only fish within personal space
      // contribute, so the whole group doesn't swim as a synchronized school.
      for (const other of positions) {
        const ax = fish.x - other.x;
        const ay = fish.y - other.y;
        const distance = Math.hypot(ax, ay);
        if (distance < 1 || distance >= personalSpace) continue;
        const weight = ((personalSpace - distance) / personalSpace) * 2.7;
        steerX += ax / distance * weight;
        steerY += ay / distance * weight;
      }

      // Turn away before reaching the edge rather than reversing abruptly.
      if (fish.x < inset + edgeZone) steerX += (inset + edgeZone - fish.x) / edgeZone * 2.2;
      if (fish.x > w - inset - edgeZone) steerX -= (fish.x - (w - inset - edgeZone)) / edgeZone * 2.2;
      if (fish.y < inset + edgeZone) steerY += (inset + edgeZone - fish.y) / edgeZone * 2.2;
      if (fish.y > h - inset - edgeZone) steerY -= (fish.y - (h - inset - edgeZone)) / edgeZone * 2.2;

      // Very gentle independent meander. Fish react smoothly; this is not
      // frame-by-frame random jitter.
      steerX += Math.sin(now * fish.finRate * 0.21 + fish.marking) * 0.13;
      steerY += Math.cos(now * fish.finRate * 0.16 + fish.marking * 1.7) * 0.13;
      const desired = Math.atan2(steerY, steerX);
      const delta = signedAngle(desired - fish.heading);
      fish.heading += clamp(delta, -fish.turnRate * dt, fish.turnRate * dt);

      const targetSpeed = resting ? fish.baseSpeed * 0.035 :
        fish.baseSpeed * (0.72 + 0.24 * Math.sin(now * 0.27 + fish.marking));
      fish.speed += (targetSpeed - fish.speed) * Math.min(1, dt * (resting ? 1.4 : 0.7));
      fish.x = clamp(fish.x + Math.cos(fish.heading) * fish.speed * dt, inset, w - inset);
      fish.y = clamp(fish.y + Math.sin(fish.heading) * fish.speed * dt, inset, h - inset);
      fish.finPhase += dt * fish.finRate * (resting ? 0.3 : 0.65 + fish.speed / fish.baseSpeed * 0.35);
    }
  }

  /**
   * Move the simulation up to this animation timestamp. Returns the same
   * mutable agents for drawing, avoiding per-frame allocations on the Pi.
   */
  sample(time: number, width: number, height: number): readonly KoiAgent[] {
    if (!Number.isFinite(time) || width < 1 || height < 1) return this.agents;
    if (this.width !== width || this.height !== height) this.resize(width, height, time);
    if (this.lastTime === null) this.lastTime = time;
    // Cap catch-up after switching tabs or waking the display. A pause should
    // not teleport fish into a new arrangement on the next frame.
    const elapsed = clamp(time - this.lastTime, 0, 0.08);
    this.lastTime = time;
    if (elapsed > 0) this.advance(elapsed, time);
    return this.agents;
  }
}
