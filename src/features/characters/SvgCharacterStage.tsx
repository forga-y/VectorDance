import {
  characterRegistry,
  CharacterRigRuntime,
  WebGL2RigRenderer,
  type CompiledRigAssets,
  type ExpressionMood,
  type ParameterPinMap,
  type ParameterValues,
  type RenderTelemetry,
  type ViewportDebugOptions,
} from '@vectordance/character-engine';
import { Bone, Camera, Eye, Grid, Layers, Sparkles, Wind } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CharacterRigSpec } from '../../types/character';
import type { MotionFrame } from '../../types/motion';
import type { StageBackgroundMode } from '../../types/pipeline';
import { sampleMotionFrameAtTime } from '../../utils/interpolation';

interface SvgCharacterStageProps {
  rig: CharacterRigSpec;
  frames: MotionFrame[];
  currentTime: number;
  springFollow: boolean;
  stageBg: StageBackgroundMode;
  onChangeStageBg: (bg: StageBackgroundMode) => void;
  /** Optional ref for legacy caller compatibility (no longer serializes SVG DOM) */
  svgRef?: React.RefObject<SVGSVGElement | null>;
  bare?: boolean;
  expressionOverride?: ExpressionMood;
  enableVolume3D?: boolean;
  /** Optional external Parameter Bus pin map for live manual overrides */
  pins?: ParameterPinMap;
  /** Optional throttled live parameter snapshot callback for ParameterPanel */
  onLiveParams?: (params: ParameterValues) => void;
}

export function SvgCharacterStage({
  rig,
  frames,
  currentTime,
  springFollow,
  stageBg,
  onChangeStageBg,
  bare = false,
  expressionOverride,
  enableVolume3D = true,
  pins = {},
  onLiveParams,
}: SvgCharacterStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const debugCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef<CharacterRigRuntime>(new CharacterRigRuntime());
  const rendererRef = useRef<WebGL2RigRenderer | null>(null);

  const [assets, setAssets] = useState<CompiledRigAssets | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<RenderTelemetry | null>(null);

  // Viewport debug & auto-life toolbar toggles (KINETIC2D // STUDIO pattern)
  const [wireframe, setWireframe] = useState(false);
  const [showBones, setShowBones] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [autoBreath, setAutoBreath] = useState(true);
  const [autoBlink, setAutoBlink] = useState(true);
  const [gazeFollow, setGazeFollow] = useState(true);

  // Mutable refs so RAF loop runs at 60Hz WITHOUT re-rendering React on every tick
  const stateRef = useRef({
    frames,
    currentTime,
    springFollow,
    stageBg,
    expressionOverride,
    enableVolume3D,
    pins,
    wireframe,
    showBones,
    exploded,
    autoBreath,
    autoBlink,
    gazeFollow,
    onLiveParams,
  });
  stateRef.current = {
    frames,
    currentTime,
    springFollow,
    stageBg,
    expressionOverride,
    enableVolume3D,
    pins,
    wireframe,
    showBones,
    exploded,
    autoBreath,
    autoBlink,
    gazeFollow,
    onLiveParams,
  };

  // Load compiled layered SVG texture asset into memory
  useEffect(() => {
    const svgUrl = rig.layered_svg_url;
    if (!svgUrl) {
      setAssets(null);
      setLoadError('当前角色未配置 WebGL2 分层 SVG 资产路径');
      return;
    }
    let cancelled = false;
    setLoadError(null);
    characterRegistry
      .loadCompiledAssetsByUrl(svgUrl)
      .then((compiled) => {
        if (!cancelled) {
          runtimeRef.current.reset();
          setAssets(compiled);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '资产编译失败');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rig.layered_svg_url]);

  // Initialize native WebGL2 renderer & run fixed-delta RAF loop
  useEffect(() => {
    const canvas = glCanvasRef.current;
    const debugCanvas = debugCanvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !assets) return;

    let renderer: WebGL2RigRenderer;
    try {
      renderer = new WebGL2RigRenderer(canvas);
      rendererRef.current = renderer;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'WebGL2 初始化失败');
      return;
    }

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(2, Math.floor(rect.width * dpr));
      const h = Math.max(2, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (debugCanvas && (debugCanvas.width !== w || debugCanvas.height !== h)) {
        debugCanvas.width = w;
        debugCanvas.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastMs = performance.now();
    let lastUiSyncMs = 0;
    let fpsAccum = 0;
    let fpsFrames = 0;
    let measuredFps = 60;

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      fpsAccum += dt;
      fpsFrames += 1;
      if (fpsAccum >= 0.5) {
        measuredFps = Math.round(fpsFrames / fpsAccum);
        fpsAccum = 0;
        fpsFrames = 0;
      }

      const s = stateRef.current;
      const motionFrame = s.frames.length > 0 ? sampleMotionFrameAtTime(s.frames, s.currentTime) : null;
      const evaluated = runtimeRef.current.evaluateFrame(assets, {
        dt,
        motionFrame,
        pins: s.pins,
        mood: s.expressionOverride,
        autoBreath: s.autoBreath,
        autoBlink: s.autoBlink,
        gazeFollow: s.gazeFollow,
        physicsEnabled: s.springFollow && rig.spring.enabled,
        exploded: s.exploded,
      });

      const debugOpts: ViewportDebugOptions = {
        wireframe: s.wireframe,
        showBones: s.showBones,
        exploded: s.exploded,
        volume3D: s.enableVolume3D,
        autoLife: s.autoBreath || s.autoBlink,
        autoBreath: s.autoBreath,
        autoBlink: s.autoBlink,
        gazeFollow: s.gazeFollow,
        stageBg: s.stageBg,
      };

      const stats = renderer.render(evaluated, assets, debugCanvas, debugOpts, [0, 0, 0, 0]);

      // Throttle React telemetry + ParameterPanel live value sync to ~12Hz
      if (nowMs - lastUiSyncMs >= 80) {
        lastUiSyncMs = nowMs;
        setTelemetry({ ...stats, fps: measuredFps });
        s.onLiveParams?.(evaluated.params);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [assets, rig.spring.enabled]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.42) * 2;
    runtimeRef.current.setGazeTarget(nx, ny);
  };

  const handlePointerLeave = () => {
    runtimeRef.current.setGazeTarget(0, 0);
  };

  const handleSnapshotPng = () => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `vectordance_${rig.id}_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const stageBgClass =
    stageBg === 'transparent'
      ? 'stage-checkerboard bg-[var(--vd-canvas)]'
      : stageBg === 'obsidian'
      ? 'bg-[#0B0D12]'
      : 'bg-[var(--vd-stage-paper)]';

  const toolbarBtnClass = (active: boolean) =>
    `inline-flex items-center gap-1 h-6 px-2 rounded-md text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[var(--vd-accent)] text-white shadow-xs'
        : 'text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)]'
    }`;

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full h-full min-h-[260px] overflow-hidden select-none ${stageBgClass} ${
        bare ? '' : 'rounded-xl border border-[var(--vd-border)]'
      }`}
    >
      {/* Native WebGL2 Character Canvas */}
      <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />
      {/* Overlay Debug Canvas (Wireframe / Bones / Exploded depth labels) */}
      <canvas ref={debugCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none block" />

      {/* Top Floating Studio Controls Bar */}
      <div className="absolute top-2.5 inset-x-2.5 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--vd-surface)]/88 backdrop-blur-md border border-[var(--vd-border)] shadow-sm">
          <button
            type="button"
            onClick={() => setExploded(false)}
            className={toolbarBtnClass(!exploded)}
          >
            舞台
          </button>
          <button
            type="button"
            onClick={() => setExploded((v) => !v)}
            className={toolbarBtnClass(exploded)}
          >
            <Layers className="w-3 h-3" />
            <span>拆解</span>
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={toolbarBtnClass(wireframe)}
          >
            <Grid className="w-3 h-3" />
            <span>网格</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBones((v) => !v)}
            className={toolbarBtnClass(showBones)}
          >
            <Bone className="w-3 h-3" />
            <span>骨骼</span>
          </button>
        </div>

        <div className="pointer-events-auto inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--vd-surface)]/88 backdrop-blur-md border border-[var(--vd-border)] shadow-sm">
          <button
            type="button"
            onClick={() => setAutoBreath((v) => !v)}
            title="呼吸起伏"
            className={toolbarBtnClass(autoBreath)}
          >
            <Wind className="w-3 h-3" />
            <span className="hidden sm:inline">呼吸</span>
          </button>
          <button
            type="button"
            onClick={() => setAutoBlink((v) => !v)}
            title="自然眨眼"
            className={toolbarBtnClass(autoBlink)}
          >
            <Sparkles className="w-3 h-3" />
            <span className="hidden sm:inline">眨眼</span>
          </button>
          <button
            type="button"
            onClick={() => setGazeFollow((v) => !v)}
            title="鼠标视线追踪"
            className={toolbarBtnClass(gazeFollow)}
          >
            <Eye className="w-3 h-3" />
            <span className="hidden sm:inline">视线</span>
          </button>

          <span aria-hidden="true" className="w-px h-3.5 bg-[var(--vd-border)] mx-0.5" />

          {(['paper', 'obsidian', 'transparent'] as StageBackgroundMode[]).map((bg) => (
            <button
              key={bg}
              type="button"
              onClick={() => onChangeStageBg(bg)}
              aria-label={`背景 ${bg}`}
              className={`w-4 h-4 rounded-sm border cursor-pointer mx-0.5 ${
                stageBg === bg ? 'ring-1 ring-[var(--vd-accent)] ring-offset-1' : 'border-[var(--vd-border)]'
              } ${
                bg === 'paper'
                  ? 'bg-[#F5F3EC]'
                  : bg === 'obsidian'
                  ? 'bg-[#0E1014]'
                  : 'bg-gradient-to-br from-neutral-200 to-neutral-400'
              }`}
            />
          ))}

          <button
            type="button"
            onClick={handleSnapshotPng}
            title="导出当前帧 PNG"
            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] cursor-pointer"
          >
            <Camera className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Subtle Bottom WebGL2 Engine HUD (compact metrics) */}
      {telemetry && (
        <div className="pointer-events-none absolute bottom-2 left-2.5 z-20 inline-flex items-center gap-2.5 px-2.5 py-1 rounded-md bg-[var(--vd-surface)]/80 backdrop-blur-sm border border-[var(--vd-border)]/70 font-mono-tabular text-[10px] text-[var(--vd-ink-muted)]">
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">WebGL2</span>
          <span>{telemetry.fps} FPS</span>
          <span>{telemetry.vertices} VTX</span>
          <span>{telemetry.layers} LAYERS</span>
        </div>
      )}

      {/* Clean Error State */}
      {loadError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--vd-canvas)]/90 p-6 text-center z-30">
          <p className="text-xs text-[var(--vd-danger)] max-w-sm leading-relaxed">{loadError}</p>
        </div>
      )}
    </div>
  );
}
