import { evaluateRigDeformers } from '../core/deformerGraph';
import { driveParametersFromMotionFrame } from '../core/motionDriver';
import {
  applyParameterPins,
  createAutoLifeState,
  createDefaultParameters,
  stepAutoLife,
  type AutoLifeState,
  type ParameterPinMap,
} from '../core/parameterBus';
import { SecondaryPhysicsSolver } from '../core/physicsSolver';
import { clamp, DEG2RAD, wrapDeg180 } from '../math/transform2d';
import type {
  CompiledRigAssets,
  CompiledTextureLayer,
  EvaluatedRigFrame,
  ExpressionMood,
  MeshGeometry,
  MotionPoseInput,
  ParameterValues,
  RenderTelemetry,
  ViewportDebugOptions,
} from '../types/engine';

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_svgSize;
uniform vec2 u_canvasSize;
uniform float u_fitScale;
uniform vec2 u_fitOffset;
uniform float u_explodeOffsetX;
uniform float u_explodeOffsetY;

out vec2 v_uv;

void main() {
  vec2 world = a_pos + vec2(u_explodeOffsetX, u_explodeOffsetY);
  vec2 px = world * u_fitScale + u_fitOffset;
  vec2 clip = vec2(
    (px.x / u_canvasSize.x) * 2.0 - 1.0,
    1.0 - (px.y / u_canvasSize.y) * 2.0
  );
  gl_Position = vec4(clip, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;

uniform sampler2D u_tex;
uniform int u_mode; // 0: textured mesh, 1: solid/untextured, 2: stencil write mask
uniform float u_opacity;
uniform vec4 u_solidColor;
uniform vec3 u_backTint;
uniform float u_backBlend;
uniform int u_backMode; // 0: none, 1: garment tailored (bodice seam + darts), 2: hair dome (parting + satin sheen), 3: garment simple (sleeves/skirts/collar ink-preserving)
uniform float u_depthDim;
uniform float u_shadeWeight;
uniform float u_lightDirX;
uniform float u_keyIntensity;
uniform float u_rimStrength;
uniform int u_volume3D;

out vec4 outColor;

float gauss(float x, float sigma) {
  float t = x / max(sigma, 0.0001);
  return exp(-(t * t));
}

void main() {
  if (u_mode == 1) {
    float a = u_solidColor.a * u_opacity;
    outColor = vec4(u_solidColor.rgb * a, a);
    return;
  }

  vec4 tex = texture(u_tex, v_uv);
  if (u_mode == 2) {
    if (tex.a < 0.25) discard;
    outColor = vec4(0.0);
    return;
  }

  float a = tex.a;
  if (a < 0.004) discard;
  vec3 rgb = tex.rgb / max(a, 0.0001);

  if (u_backBlend > 0.01 && u_backMode > 0) {
    float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
    if (u_backMode == 2) {
      // Sculpted back-of-head hair dome: deep radial gradient + satin highlight arc + center parting
      vec2 d = (v_uv - vec2(0.5, 0.42)) * vec2(1.15, 1.0);
      float r = length(d);
      vec3 crown = u_backTint + vec3(0.18, 0.16, 0.20);
      vec3 mid = u_backTint * 1.18;
      vec3 edge = u_backTint * 0.62;
      vec3 dome = mix(crown, mid, smoothstep(0.08, 0.44, r));
      dome = mix(dome, edge, smoothstep(0.42, 0.86, r));

      // Satin anime hair sheen arc (safe gauss without pow on negative base)
      float sheenBand = gauss(r - 0.27, 0.048) * smoothstep(0.54, 0.28, v_uv.y);
      dome += vec3(0.32, 0.29, 0.35) * sheenBand * 0.68;

      // Subtle soft center crown parting line
      float part = gauss(v_uv.x - 0.5, 0.011) * smoothstep(0.14, 0.28, v_uv.y) * smoothstep(0.58, 0.38, v_uv.y);
      dome = mix(dome, vec3(0.05, 0.04, 0.06), part * 0.28);

      // Soft dark silhouette ink preservation around outer hair rim
      float rimInk = 1.0 - smoothstep(0.10, 0.24, lum);
      dome = mix(dome, rgb, rimInk * 0.28);

      rgb = mix(rgb, dome, clamp(u_backBlend, 0.0, 0.96));
    } else if (u_backMode == 1) {
      // Tailored back-of-bodice: preserve ONLY outer silhouette ink border (hides front buttons/placket!)
      vec2 tx = 1.5 / vec2(textureSize(u_tex, 0));
      float aL = texture(u_tex, v_uv - vec2(tx.x, 0.0)).a;
      float aR = texture(u_tex, v_uv + vec2(tx.x, 0.0)).a;
      float aU = texture(u_tex, v_uv - vec2(0.0, tx.y)).a;
      float aD = texture(u_tex, v_uv + vec2(0.0, tx.y)).a;
      float silEdge = clamp((1.0 - min(min(aL, aR), min(aU, aD))) * 2.2, 0.0, 1.0);
      float inkMask = (1.0 - smoothstep(0.18, 0.42, lum)) * silEdge;

      float vGrad = mix(1.04, 0.85, v_uv.y);
      vec3 backBase = u_backTint * vGrad;

      // Center-back tailoring seam
      float seam = gauss(v_uv.x - 0.505, 0.0055) * smoothstep(0.06, 0.14, v_uv.y) * smoothstep(0.95, 0.86, v_uv.y);
      backBase = mix(backBase, backBase * 0.74, seam * 0.48);

      // Gentle shoulder-blade princess darts
      float dartOffset = sin(v_uv.y * 3.14159) * 0.032;
      float dartFade = smoothstep(0.20, 0.34, v_uv.y) * smoothstep(0.84, 0.68, v_uv.y);
      float dartL = gauss(v_uv.x - (0.31 + dartOffset), 0.005) * dartFade;
      float dartR = gauss(v_uv.x - (0.69 - dartOffset), 0.005) * dartFade;
      backBase = mix(backBase, backBase * 0.82, (dartL + dartR) * 0.30);

      vec3 blended = mix(backBase, rgb, inkMask * 0.94);
      rgb = mix(rgb, blended, clamp(u_backBlend, 0.0, 0.98));
    } else {
      // Simple outline-preserving back-of-garment tint for sleeves, collar, and skirts (no torso darts)
      float inkMask = 1.0 - smoothstep(0.18, 0.44, lum);
      float vGrad = mix(1.02, 0.86, v_uv.y);
      vec3 backBase = mix(rgb, u_backTint * vGrad, 0.68);
      vec3 blended = mix(backBase, rgb, inkMask * 0.90);
      rgb = mix(rgb, blended, clamp(u_backBlend, 0.0, 0.90));
    }
  }

  if (u_volume3D == 1 && u_shadeWeight > 0.01) {
    float xCentered = (v_uv.x - 0.5) * 2.0; // -1..1 across layer
    float keyN = clamp(xCentered * u_lightDirX * 0.5 + 0.5, 0.0, 1.0);
    float rim = pow(clamp(abs(xCentered), 0.0, 1.0), 3.0) * u_rimStrength * 0.22 * u_shadeWeight;
    float keyBoost = (keyN - 0.48) * 0.24 * u_keyIntensity * u_shadeWeight;
    vec3 warm = vec3(1.0, 0.96, 0.89);
    vec3 coolRim = vec3(0.84, 0.90, 1.0);
    rgb = rgb * (1.0 - max(0.0, -keyBoost)) + warm * max(0.0, keyBoost) * 0.45 + coolRim * rim;
  }

  if (u_depthDim > 0.004) {
    rgb = mix(rgb, vec3(0.11, 0.10, 0.16), clamp(u_depthDim, 0.0, 0.45));
  }

  float outA = a * u_opacity;
  outColor = vec4(clamp(rgb, 0.0, 1.0) * outA, outA);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL2 createShader failed');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL2 createProgram failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown program link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

/**
 * Shared Stateful Rig Evaluation Runtime.
 * Used IDENTICALLY by BOTH the live WebGL2 Studio viewport AND the deterministic
 * offline Video Exporter so preview === exported video 100%.
 */
export class CharacterRigRuntime {
  public readonly physics = new SecondaryPhysicsSolver();
  public readonly autoLife: AutoLifeState = createAutoLifeState();
  public params: ParameterValues = createDefaultParameters();
  private smoothedPins: ParameterPinMap = {};
  private elapsed = 0;

  public reset(): void {
    this.elapsed = 0;
    this.params = createDefaultParameters();
    this.smoothedPins = {};
    this.physics.reset(this.params);
  }

  public setGazeTarget(normX: number, normY: number): void {
    this.autoLife.gazeTargetX = clamp(normX, -1, 1);
    this.autoLife.gazeTargetY = clamp(normY, -1, 1);
  }

  /**
   * Executes the strict 8-stage deterministic per-frame evaluation pipeline:
   *   1. MotionPoseInput -> base ParameterValues
   *   2. Auto-Life (Breath / Blink / Gaze) & Expression preset
   *   3. Pin / Manual Override layer
   *   4. Fixed-timestep 120Hz Secondary Physics Chains
   *   5-7. Deformer DAG + SE(2) Skinning + Skirt Drape + Face/Eye/Brow/Mouth Rig
   */
  public evaluateFrame(
    assets: CompiledRigAssets,
    options: {
      dt: number;
      motionFrame?: MotionPoseInput | null;
      pins: ParameterPinMap;
      mood?: ExpressionMood;
      autoBreath: boolean;
      autoBlink: boolean;
      gazeFollow: boolean;
      physicsEnabled: boolean;
      exploded?: boolean;
    }
  ): EvaluatedRigFrame {
    const safeDt = clamp(options.dt, 0, 0.08);
    this.elapsed += safeDt;

    // Reset dynamic driver base to defaults (preserving optics values unless pinned)
    const next = createDefaultParameters();
    if (options.motionFrame) {
      driveParametersFromMotionFrame(options.motionFrame, next);
    }

    // Stage 2: Expression & Auto-Life (Breath / Blink / Gaze)
    stepAutoLife(next, this.autoLife, this.elapsed, safeDt, {
      autoBreath: options.autoBreath,
      autoBlink: options.autoBlink,
      gazeFollow: options.gazeFollow,
      mood: options.mood,
    });

    if (options.exploded) {
      next.ParamExplode = 1.0;
    }

    // Stage 3: Smoothly damped pin overrides so stance presets glide organically & drive secondary physics
    const effectivePins: ParameterPinMap = {};
    const activePinKeys = new Set(Object.keys(options.pins) as Array<keyof ParameterValues>);
    for (const k of Object.keys(this.smoothedPins) as Array<keyof ParameterValues>) {
      if (!activePinKeys.has(k)) {
        delete this.smoothedPins[k];
      }
    }
    const pinRate = safeDt > 0 ? 1 - Math.exp(-safeDt * 12.5) : 1;
    for (const k of activePinKeys) {
      const target = options.pins[k];
      if (target === undefined || !Number.isFinite(target)) continue;
      const prev = this.smoothedPins[k];
      if (prev === undefined || safeDt <= 0) {
        const seed = this.params[k];
        this.smoothedPins[k] = Number.isFinite(seed) ? seed + (k === 'ParamBodyYaw' ? wrapDeg180(target - seed) : target - seed) * pinRate : target;
      } else {
        const delta = k === 'ParamBodyYaw' ? wrapDeg180(target - prev) : target - prev;
        this.smoothedPins[k] = Math.abs(delta) < 0.002 ? target : prev + delta * pinRate;
      }
      effectivePins[k] = this.smoothedPins[k];
    }

    applyParameterPins(next, effectivePins);

    // Stage 4: Fixed-timestep 120Hz Physics Chains (respects pinned physics params!)
    this.physics.step(next, effectivePins, safeDt, options.physicsEnabled);

    this.params = next;

    // Stage 5–7: Deformer DAG & Skinning
    return evaluateRigDeformers(assets, next);
  }
}

/**
 * Hardware-accelerated Native WebGL2 2.5D Renderer.
 * - Premultiplied Alpha blending (`gl.ONE, gl.ONE_MINUS_SRC_ALPHA`)
 * - Hardware Stencil Buffer masking for gaze-tracking iris clipping
 * - Cylindrical Key/Core/Rim lighting shader with back-face tinting
 * - Built-in Exploded 3D layer projection + Wireframe & Bone debug overlays
 */
export class WebGL2RigRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private posBuf: WebGLBuffer;
  private uvBuf: WebGLBuffer;
  private idxBuf: WebGLBuffer;
  private textures = new Map<string, WebGLTexture>();
  private uniforms: Record<string, WebGLUniformLocation | null>;

  // Shadow quad scratch buffers
  private shadowPos = new Float32Array(26 * 2);
  private shadowUv = new Float32Array(26 * 2);
  private shadowIdx = new Uint16Array(24 * 3);

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      stencil: true,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is not available in this browser context.');
    }
    this.gl = gl;
    this.program = createProgram(gl, VERT_SRC, FRAG_SRC);

    const vao = gl.createVertexArray();
    const posBuf = gl.createBuffer();
    const uvBuf = gl.createBuffer();
    const idxBuf = gl.createBuffer();
    if (!vao || !posBuf || !uvBuf || !idxBuf) {
      throw new Error('Failed to allocate WebGL2 buffers');
    }
    this.vao = vao;
    this.posBuf = posBuf;
    this.uvBuf = uvBuf;
    this.idxBuf = idxBuf;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bindVertexArray(null);

    const loc = (name: string) => gl.getUniformLocation(this.program, name);
    this.uniforms = {
      u_tex: loc('u_tex'),
      u_mode: loc('u_mode'),
      u_svgSize: loc('u_svgSize'),
      u_canvasSize: loc('u_canvasSize'),
      u_fitScale: loc('u_fitScale'),
      u_fitOffset: loc('u_fitOffset'),
      u_explodeOffsetX: loc('u_explodeOffsetX'),
      u_explodeOffsetY: loc('u_explodeOffsetY'),
      u_opacity: loc('u_opacity'),
      u_solidColor: loc('u_solidColor'),
      u_backTint: loc('u_backTint'),
      u_backBlend: loc('u_backBlend'),
      u_backMode: loc('u_backMode'),
      u_depthDim: loc('u_depthDim'),
      u_shadeWeight: loc('u_shadeWeight'),
      u_lightDirX: loc('u_lightDirX'),
      u_keyIntensity: loc('u_keyIntensity'),
      u_rimStrength: loc('u_rimStrength'),
      u_volume3D: loc('u_volume3D'),
    };
  }

  private getOrUploadTexture(layer: CompiledTextureLayer): WebGLTexture {
    const cacheKey = `${layer.id}:${layer.texW}x${layer.texH}`;
    const existing = this.textures.get(cacheKey);
    if (existing) return existing;

    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('WebGL2 createTexture failed');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer.canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.textures.set(cacheKey, tex);
    return tex;
  }

  public clearTextures(): void {
    const gl = this.gl;
    for (const tex of this.textures.values()) {
      gl.deleteTexture(tex);
    }
    this.textures.clear();
  }

  public render(
    frame: EvaluatedRigFrame,
    assets: CompiledRigAssets,
    debugCanvas: HTMLCanvasElement | null,
    opts: ViewportDebugOptions,
    bgColor: [number, number, number, number] = [0, 0, 0, 0]
  ): RenderTelemetry {
    const gl = this.gl;
    const cw = Math.max(2, this.canvas.width);
    const ch = Math.max(2, this.canvas.height);
    const { svgW, svgH } = assets.manifest;

    const explodeAmount = clamp(frame.params.ParamExplode, 0, 1);
    const padX = explodeAmount > 0.05 ? 0.72 : 0.92;
    const fitScale = Math.min((cw * padX) / svgW, (ch * 0.92) / svgH);
    const fitOffsetX = (cw - svgW * fitScale) * 0.5;
    const fitOffsetY = (ch - svgH * fitScale) * 0.5;

    gl.viewport(0, 0, cw, ch);
    gl.clearColor(bgColor[0], bgColor[1], bgColor[2], bgColor[3]);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.uniform2f(this.uniforms.u_svgSize, svgW, svgH);
    gl.uniform2f(this.uniforms.u_canvasSize, cw, ch);
    gl.uniform1f(this.uniforms.u_fitScale, fitScale);
    gl.uniform2f(this.uniforms.u_fitOffset, fitOffsetX, fitOffsetY);
    gl.uniform1f(this.uniforms.u_lightDirX, Math.sin(frame.params.ParamLightAngle * DEG2RAD));
    gl.uniform1f(this.uniforms.u_keyIntensity, frame.params.ParamKeyIntensity);
    gl.uniform1f(this.uniforms.u_rimStrength, frame.params.ParamRimStrength);
    gl.uniform1i(this.uniforms.u_volume3D, opts.volume3D ? 1 : 0);
    gl.uniform1i(this.uniforms.u_tex, 0);

    // Draw ground contact shadow
    if (frame.groundShadow.alpha > 0.005) {
      this.drawGroundShadow(frame.groundShadow, explodeAmount);
    }

    // Render ordered mesh layers with hardware Stencil mask support
    for (const mesh of frame.meshes) {
      const expX = explodeAmount * mesh.explodeZ * 1.45;
      const expY = -explodeAmount * mesh.explodeZ * 0.16;
      this.drawMesh(mesh, expX, expY);
    }

    gl.disable(gl.STENCIL_TEST);
    gl.bindVertexArray(null);

    // Crisp 2D debug overlay for Wireframe / Bones / Exploded Layer Depth annotations
    if (debugCanvas) {
      this.renderDebugOverlay(debugCanvas, frame, fitScale, fitOffsetX, fitOffsetY, explodeAmount, opts);
    }

    return {
      backend: 'webgl2',
      fps: 60,
      vertices: frame.vertexCount,
      triangles: frame.triangleCount,
      layers: frame.layerCount,
      foldedFixed: frame.foldedTrianglesFixed,
    };
  }

  private drawGroundShadow(
    shadow: { cx: number; cy: number; rx: number; ry: number; alpha: number },
    explodeAmount: number
  ): void {
    const gl = this.gl;
    const segs = 24;
    this.shadowPos[0] = shadow.cx;
    this.shadowPos[1] = shadow.cy;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      this.shadowPos[(i + 1) * 2] = shadow.cx + Math.cos(a) * shadow.rx;
      this.shadowPos[(i + 1) * 2 + 1] = shadow.cy + Math.sin(a) * shadow.ry;
      if (i < segs) {
        this.shadowIdx[i * 3] = 0;
        this.shadowIdx[i * 3 + 1] = i + 1;
        this.shadowIdx[i * 3 + 2] = i + 2;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.shadowPos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.shadowUv, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.shadowIdx, gl.DYNAMIC_DRAW);

    gl.uniform1i(this.uniforms.u_mode, 1);
    gl.uniform1f(this.uniforms.u_opacity, 1);
    gl.uniform4f(this.uniforms.u_solidColor, 0.08, 0.07, 0.1, shadow.alpha * (1 - explodeAmount * 0.5));
    gl.uniform1f(this.uniforms.u_explodeOffsetX, -explodeAmount * 45);
    gl.uniform1f(this.uniforms.u_explodeOffsetY, 0);
    gl.drawElements(gl.TRIANGLES, this.shadowIdx.length, gl.UNSIGNED_SHORT, 0);
  }

  private drawMesh(mesh: MeshGeometry, expX: number, expY: number): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);

    gl.uniform1f(this.uniforms.u_explodeOffsetX, expX);
    gl.uniform1f(this.uniforms.u_explodeOffsetY, expY);
    gl.uniform1f(this.uniforms.u_opacity, mesh.opacity);
    gl.uniform1f(this.uniforms.u_shadeWeight, mesh.shadeWeight);
    gl.uniform1f(this.uniforms.u_depthDim, mesh.depthDim);
    gl.uniform1f(this.uniforms.u_backBlend, mesh.backBlend);
    const backModeInt =
      mesh.backMode === 'hair'
        ? 2
        : mesh.backMode === 'garment'
        ? 1
        : mesh.backMode === 'garment-simple'
        ? 3
        : 0;
    gl.uniform1i(this.uniforms.u_backMode, backModeInt);
    const bt = mesh.backTint ?? [0.85, 0.82, 0.76];
    gl.uniform3f(this.uniforms.u_backTint, bt[0], bt[1], bt[2]);

    if (mesh.stencilRole === 'write') {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.ALWAYS, mesh.stencilRef ?? 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.colorMask(false, false, false, false);
      const tex = this.getOrUploadTexture(mesh.layer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.uniforms.u_mode, 2);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.STENCIL_TEST);
      return;
    }

    if (mesh.stencilRole === 'test') {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, mesh.stencilRef ?? 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    } else {
      gl.disable(gl.STENCIL_TEST);
    }

    if (mesh.untextured) {
      const col = mesh.solidColor ?? [1, 1, 1, 1];
      gl.uniform1i(this.uniforms.u_mode, 1);
      gl.uniform4f(this.uniforms.u_solidColor, col[0], col[1], col[2], col[3]);
    } else {
      const tex = this.getOrUploadTexture(mesh.layer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.uniforms.u_mode, 0);
    }

    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
  }

  private renderDebugOverlay(
    canvas: HTMLCanvasElement,
    frame: EvaluatedRigFrame,
    fitScale: number,
    offX: number,
    offY: number,
    explodeAmount: number,
    opts: ViewportDebugOptions
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!opts.wireframe && !opts.showBones && explodeAmount < 0.08) return;

    const toPx = (x: number, y: number, expZ = 0): [number, number] => [
      (x + explodeAmount * expZ * 1.45) * fitScale + offX,
      (y - explodeAmount * expZ * 0.16) * fitScale + offY,
    ];

    if (opts.wireframe) {
      ctx.save();
      ctx.strokeStyle = opts.stageBg === 'obsidian' ? 'rgba(96, 165, 250, 0.45)' : 'rgba(37, 99, 235, 0.35)';
      ctx.lineWidth = Math.max(0.8, window.devicePixelRatio * 0.65);
      for (const m of frame.meshes) {
        if (m.untextured) continue;
        const pos = m.positions;
        const idx = m.indices;
        ctx.beginPath();
        for (let i = 0; i < idx.length; i += 3) {
          const [x0, y0] = toPx(pos[idx[i] * 2], pos[idx[i] * 2 + 1], m.explodeZ);
          const [x1, y1] = toPx(pos[idx[i + 1] * 2], pos[idx[i + 1] * 2 + 1], m.explodeZ);
          const [x2, y2] = toPx(pos[idx[i + 2] * 2], pos[idx[i + 2] * 2 + 1], m.explodeZ);
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.closePath();
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    if (opts.showBones) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const b of frame.bones) {
        const [x0, y0] = toPx(b.from.x, b.from.y, 0);
        const [x1, y1] = toPx(b.to.x, b.to.y, 0);
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x0, y0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x1, y1, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    if (explodeAmount >= 0.08) {
      ctx.save();
      ctx.font = `${Math.max(10, Math.round(canvas.width * 0.015))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = opts.stageBg === 'obsidian' ? 'rgba(226,232,240,0.75)' : 'rgba(30,41,59,0.72)';
      for (const m of frame.meshes) {
        if (m.untextured || m.stencilRole === 'write') continue;
        if (!['hair-back', 'skirt-back', 'leg-left-skin', 'bodice', 'arm-left-sleeve', 'head-base', 'head-front-hair', 'braid-right'].includes(m.id)) {
          continue;
        }
        const [lx, ly] = toPx(m.positions[0], m.positions[1], m.explodeZ);
        ctx.fillText(`z${m.zOrder} · ${m.id}`, lx, ly - 6);
      }
      ctx.restore();
    }
  }

  public dispose(): void {
    this.clearTextures();
    const gl = this.gl;
    gl.deleteBuffer(this.posBuf);
    gl.deleteBuffer(this.uvBuf);
    gl.deleteBuffer(this.idxBuf);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
