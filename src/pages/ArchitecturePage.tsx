import { DismissibleTip } from '../components/common/DismissibleTip';
import { GUIDE_TIPS } from '../data/guideTips';
import type { useDismissibleTips } from '../hooks/useDismissibleTips';
import type { useMotionPipeline } from '../hooks/useMotionPipeline';

interface ArchitecturePageProps {
  pipeline: ReturnType<typeof useMotionPipeline>;
  tips: ReturnType<typeof useDismissibleTips>;
}

const PIPELINE_MODULES = [
  {
    index: '01',
    name: '视频理解',
    english: 'Video Understanding',
    owner: 'Gemini VLM (Server-Side)',
    summary: '识别舞蹈风格、节拍速度、动作阶段起止时间与遮挡风险；不负责逐帧数值关节坐标。',
  },
  {
    index: '02',
    name: '姿态提取',
    english: 'Pose Extraction',
    owner: 'MediaPipe 关键点层',
    summary: '提取全身 33 点（含脚跟脚尖）与可选 42 点手势坐标及精确时间戳，严格区分归一化与局部坐标系。',
  },
  {
    index: '03',
    name: '参数总线与重定向',
    english: 'Parameter Bus & Motion Driver',
    owner: '统一单向求值流水线',
    summary: '将姿态帧映射为标准化连续参数（BodyYaw / HeadYaw / 肢体角），支持手动 Pin 锁定覆盖、呼吸眨眼视线与联合动作预设。',
  },
  {
    index: '04',
    name: 'WebGL2 变形与物理引擎',
    english: 'Deformer DAG & 120Hz Physics',
    owner: '@vectordance/character-engine',
    summary: '真 SE(2) 双骨连续蒙皮、refuseFold 防自交护栏、120Hz 固定步长多段摆锤链与裙摆垂坠求解，实时预览与导出共用同一状态机。',
  },
  {
    index: '05',
    name: '确定性渲染与导出',
    english: 'WebGL2 Rendering & Encoding',
    owner: 'Premultiplied Alpha + Stencil + FFmpeg',
    summary: '硬件 Stencil 眼眶视线遮罩、柱面光影/轮廓光着色器、拆解/网格/骨骼调试视图，支持透明 Alpha WebM 与 MP4 逐帧步进导出。',
  },
];

const LONG_TERM_PRINCIPLES = [
  '动作理解与角色渲染彻底解耦，避免逐帧重新生成图像导致的闪烁与角色漂移。',
  'VLM 负责语义理解，Pose 模型负责坐标测量，程序在中间层完成角度求解与约束。',
  'Motion Data v1.0 作为独立数字资产，支持跨模型替换、跨角色复用与独立编辑回放。',
  '保留节奏波峰与停顿顿挫，避免全局强平滑破坏舞蹈爆发力。',
];

export function ArchitecturePage({ pipeline, tips }: ArchitecturePageProps) {
  const tip = GUIDE_TIPS.arch_blueprint;

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--vd-ink)]">
          VectorDance AI 系统架构
        </h1>
        <p className="text-sm text-[var(--vd-ink-muted)]">
          Video → Pose Estimation → Motion Data v1.0 → Retargeting → SVG Runtime → Rendering
        </p>
      </div>

      <DismissibleTip
        title={tip.title}
        body={tip.body}
        compact
        visible={tips.isVisible(tip.id)}
        onDismiss={() => tips.dismissTip(tip.id)}
      />

      <section className="divide-y divide-[var(--vd-border)] border border-[var(--vd-border)] rounded-2xl bg-[var(--vd-surface)] overflow-hidden">
        {PIPELINE_MODULES.map((mod) => (
          <div
            key={mod.index}
            className="px-6 py-5 grid md:grid-cols-12 gap-4 items-baseline hover:bg-[var(--vd-surface-subtle)]/60 transition-colors"
          >
            <div className="md:col-span-4 flex items-baseline gap-3">
              <span className="font-mono-tabular text-xs font-medium text-[var(--vd-accent)] shrink-0">
                {mod.index}
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--vd-ink)]">{mod.name}</h2>
                <p className="text-xs text-[var(--vd-ink-muted)] mt-0.5">{mod.english}</p>
              </div>
            </div>
            <div className="md:col-span-3 text-xs text-[var(--vd-ink-secondary)] font-medium">
              {mod.owner}
            </div>
            <p className="md:col-span-5 text-sm text-[var(--vd-ink-muted)] leading-relaxed">
              {mod.summary}
            </p>
          </div>
        ))}
      </section>

      <div className="grid md:grid-cols-2 gap-6">
        <section className="p-6 rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] space-y-4">
          <h2 className="text-sm font-semibold text-[var(--vd-ink)]">长期技术原则</h2>
          <ul className="space-y-3 text-sm text-[var(--vd-ink-muted)] leading-relaxed">
            {LONG_TERM_PRINCIPLES.map((item, idx) => (
              <li
                key={idx}
                className="pb-3 border-b border-[var(--vd-border)] last:border-b-0 last:pb-0 flex gap-3"
              >
                <span className="font-mono-tabular text-xs text-[var(--vd-ink-muted)] shrink-0 mt-1">
                  0{idx + 1}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="p-6 rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] space-y-4">
          <h2 className="text-sm font-semibold text-[var(--vd-ink)]">运行环境能力</h2>
          <dl className="divide-y divide-[var(--vd-border)] text-sm">
            <div className="flex items-center justify-between py-3 first:pt-0">
              <dt className="text-[var(--vd-ink-muted)]">Python 运动学后端</dt>
              <dd className="font-mono-tabular text-[var(--vd-ink)] font-medium">
                {pipeline.backendHealth ? pipeline.backendHealth.runtime : '连接检查中'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-[var(--vd-ink-muted)]">FFmpeg 视频编码器</dt>
              <dd className="font-mono-tabular text-[var(--vd-ink)] font-medium">
                {pipeline.backendHealth?.renderer.ffmpeg_available ? '可用 (MP4 / WebM)' : 'WebM 模式'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3 last:pb-0">
              <dt className="text-[var(--vd-ink-muted)]">VLM 视频语义引擎</dt>
              <dd className="font-mono-tabular text-[var(--vd-ink)] font-medium">
                Gemini Multimodal
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
