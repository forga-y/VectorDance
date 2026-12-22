import { clamp } from '../math/transform2d';
import type { ParameterId, ParameterValues } from '../types/engine';
import type { ParameterPinMap } from './parameterBus';

interface PendulumLink {
  angleDeg: number;
  omegaDeg: number;
  length: number;
  stiffness: number;
  damping: number;
  inertia: number;
  maxDeg: number;
}

interface Spring1D {
  pos: number;
  vel: number;
  stiffness: number;
  damping: number;
  min: number;
  max: number;
}

/**
 * Fixed-timestep (120Hz) Multi-Segment Angular Pendulum Chain Physics Solver.
 * Inspired by iki (`physics-motion.ts`) and banana-live2d-player (`physicsChains.ts`).
 *
 * CRITICAL GUARANTEE:
 * Both live WebGL2 preview and offline deterministic video export step this exact
 * state machine with identical fixed `dt = 1/120` substeps — eliminating the old
 * stateless-lookback vs stateful-spring mismatch.
 */
export class SecondaryPhysicsSolver {
  private readonly fixedDt = 1 / 120;
  private accumulator = 0;

  private prevHipX = 0;
  private prevHipY = 0;
  private prevHeadYaw = 0;
  private prevHeadRoll = 0;
  private prevBodyYaw = 0;
  private initialized = false;

  private braidL: [PendulumLink, PendulumLink] = [
    { angleDeg: 0, omegaDeg: 0, length: 0.48, stiffness: 52, damping: 6.4, inertia: 1.0, maxDeg: 32 },
    { angleDeg: 0, omegaDeg: 0, length: 0.52, stiffness: 40, damping: 5.5, inertia: 0.9, maxDeg: 42 },
  ];
  private braidR: [PendulumLink, PendulumLink] = [
    { angleDeg: 0, omegaDeg: 0, length: 0.48, stiffness: 52, damping: 6.4, inertia: 1.0, maxDeg: 32 },
    { angleDeg: 0, omegaDeg: 0, length: 0.52, stiffness: 40, damping: 5.5, inertia: 0.9, maxDeg: 42 },
  ];
  private hairBack: Spring1D = { pos: 0, vel: 0, stiffness: 58, damping: 7.2, min: -1, max: 1 };
  private hairBackAng: Spring1D = { pos: 0, vel: 0, stiffness: 44, damping: 5.8, min: -24, max: 24 };
  private skirtSway: Spring1D = { pos: 0, vel: 0, stiffness: 36, damping: 5.1, min: -1, max: 1 };
  private skirtFlare: Spring1D = { pos: 0, vel: 0, stiffness: 42, damping: 6.5, min: -0.35, max: 1.0 };

  public reset(initial?: ParameterValues): void {
    this.accumulator = 0;
    this.initialized = Boolean(initial);
    this.prevHipX = initial?.ParamHipX ?? 0;
    this.prevHipY = initial?.ParamHipY ?? 0;
    this.prevHeadYaw = initial?.ParamHeadYaw ?? 0;
    this.prevHeadRoll = initial?.ParamHeadRoll ?? 0;
    this.prevBodyYaw = initial?.ParamBodyYaw ?? 0;
    for (const chain of [this.braidL, this.braidR]) {
      for (const link of chain) {
        link.angleDeg = 0;
        link.omegaDeg = 0;
      }
    }
    this.hairBack.pos = 0;
    this.hairBack.vel = 0;
    this.hairBackAng.pos = 0;
    this.hairBackAng.vel = 0;
    this.skirtSway.pos = 0;
    this.skirtSway.vel = 0;
    this.skirtFlare.pos = 0;
    this.skirtFlare.vel = 0;
  }

  /**
   * Advances coupled secondary chains and writes results onto non-pinned parameters.
   */
  public step(
    params: ParameterValues,
    pins: ParameterPinMap,
    frameDt: number,
    enabled = true
  ): void {
    if (!enabled) return;

    if (!this.initialized) {
      this.reset(params);
      return;
    }

    const safeDt = clamp(frameDt, 0, 0.08);
    if (safeDt <= 1e-6) {
      this.applyOutputs(params, pins);
      return;
    }

    // Driver velocities (normalized per second)
    const vHipX = (params.ParamHipX - this.prevHipX) / safeDt;
    const vHipY = (params.ParamHipY - this.prevHipY) / safeDt;
    const vHeadYaw = (params.ParamHeadYaw - this.prevHeadYaw) / safeDt;
    const vHeadRoll = (params.ParamHeadRoll - this.prevHeadRoll) / safeDt;
    const vBodyYaw = (params.ParamBodyYaw - this.prevBodyYaw) / safeDt;

    this.prevHipX = params.ParamHipX;
    this.prevHipY = params.ParamHipY;
    this.prevHeadYaw = params.ParamHeadYaw;
    this.prevHeadRoll = params.ParamHeadRoll;
    this.prevBodyYaw = params.ParamBodyYaw;

    // Lateral impulse combines hip translation, head turn whip, and body spin centrifugal lag
    const headAccelX = clamp(-vHipX * 1.4 - vHeadYaw * 0.045 - vBodyYaw * 0.015, -4.5, 4.5);
    const bodyAccelX = clamp(-vHipX * 1.7 - vBodyYaw * 0.022, -4.5, 4.5);
    const gravityFlare = clamp(Math.abs(vHipX) * 0.22 + Math.abs(vBodyYaw) * 0.0045 + Math.max(0, -vHipY) * 0.45, 0, 0.88);
    const restRollBraid = -params.ParamHeadRoll * 0.72 - params.ParamBodyRoll * 0.35;

    this.accumulator += safeDt;
    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < 12) {
      this.stepChain(this.braidL, restRollBraid + 0.08 * params.ParamHeadYaw, headAccelX * 16 + vHeadRoll * 0.14);
      this.stepChain(this.braidR, restRollBraid - 0.08 * params.ParamHeadYaw, headAccelX * 16 + vHeadRoll * 0.14);
      this.stepSpring1D(this.hairBack, -params.ParamHeadYaw * 0.015, headAccelX * 3.8);
      this.stepSpring1D(this.hairBackAng, restRollBraid * 0.65, headAccelX * 18);
      this.stepSpring1D(this.skirtSway, -params.ParamBodyRoll * 0.012, bodyAccelX * 3.6);
      this.stepSpring1D(this.skirtFlare, gravityFlare, 0);
      this.accumulator -= this.fixedDt;
      steps += 1;
    }

    this.applyOutputs(params, pins);
  }

  private stepChain(chain: [PendulumLink, PendulumLink], targetBaseDeg: number, impulseDeg: number): void {
    const dt = this.fixedDt;
    // Upper link hangs relative to world vertical, responding to gravity + head impulse
    const l0 = chain[0];
    const torque0 =
      (targetBaseDeg - l0.angleDeg) * l0.stiffness - l0.omegaDeg * l0.damping + impulseDeg * 24;
    l0.omegaDeg += (torque0 / l0.inertia) * dt;
    l0.angleDeg = clamp(l0.angleDeg + l0.omegaDeg * dt, -l0.maxDeg, l0.maxDeg);

    // Lower link couples to upper link velocity (whiplash follow-through!)
    const l1 = chain[1];
    const whipTarget = l0.angleDeg * 0.9 - l0.omegaDeg * 0.065;
    const torque1 =
      (whipTarget - l1.angleDeg) * l1.stiffness - l1.omegaDeg * l1.damping + impulseDeg * 14;
    l1.omegaDeg += (torque1 / l1.inertia) * dt;
    l1.angleDeg = clamp(l1.angleDeg + l1.omegaDeg * dt, -l1.maxDeg, l1.maxDeg);
  }

  private stepSpring1D(sp: Spring1D, target: number, impulse: number): void {
    const dt = this.fixedDt;
    const accel = (target - sp.pos) * sp.stiffness - sp.vel * sp.damping + impulse * 6.5;
    sp.vel += accel * dt;
    sp.pos = clamp(sp.pos + sp.vel * dt, sp.min, sp.max);
  }

  private applyOutputs(params: ParameterValues, pins: ParameterPinMap): void {
    const setIfUnpinned = (id: ParameterId, value: number) => {
      if (pins[id] === undefined) {
        params[id] = value;
      }
    };
    setIfUnpinned('ParamBraidL1', this.braidL[0].angleDeg);
    setIfUnpinned('ParamBraidL2', this.braidL[1].angleDeg);
    setIfUnpinned('ParamBraidR1', this.braidR[0].angleDeg);
    setIfUnpinned('ParamBraidR2', this.braidR[1].angleDeg);
    setIfUnpinned('ParamHairBackX', this.hairBack.pos);
    setIfUnpinned('ParamHairBackAngle', this.hairBackAng.pos);
    setIfUnpinned('ParamSkirtSwayX', this.skirtSway.pos);
    setIfUnpinned('ParamSkirtFlare', this.skirtFlare.pos);
  }
}
