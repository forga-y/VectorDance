import { useMemo } from 'react';
import { CHARACTER_RIGS } from '../../data/characters';
import type { MotionData } from '../../types/motion';
import { formatAngle, formatTimecode } from '../../utils/formatters';
import { sampleMotionFrameAtTime } from '../../utils/interpolation';
import { solveCharacterKinematics } from '../../utils/kinematics';

interface CanonicalSkeletonPreviewProps {
  motionData: MotionData | null;
  currentTime: number;
}

/**
 * Engine-neutral Motion Data v1.0 stick skeleton previewer.
 * Demonstrates that Motion Data exists independently of any stylized character template.
 */
export function CanonicalSkeletonPreview({
  motionData,
  currentTime,
}: CanonicalSkeletonPreviewProps) {
  const frames = motionData?.frames ?? [];

  const activeFrame = useMemo(
    () => sampleMotionFrameAtTime(frames, currentTime),
    [frames, currentTime]
  );

  const pose = useMemo(() => {
    if (!activeFrame) return null;
    // Use canonical 1:7 neutral humanoid rig for neutral metric preview
    return solveCharacterKinematics(activeFrame, CHARACTER_RIGS[0], 400, 440);
  }, [activeFrame]);

  return (
    <section className="rounded-2xl bg-[var(--vd-surface)] border border-[var(--vd-border)] overflow-hidden flex flex-col">
      <div className="h-11 px-4 border-b border-[var(--vd-border)] flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-[var(--vd-ink)] truncate">
          中性标准骨架预览
        </h2>
        <span className="font-mono-tabular text-[11px] text-[var(--vd-ink-muted)] shrink-0">
          {formatTimecode(currentTime)}
        </span>
      </div>

      <div className="bg-[var(--vd-stage-dark)] h-[360px] flex items-center justify-center relative">
        {pose && activeFrame ? (
          <svg viewBox="0 0 400 440" className="w-full h-full" aria-label="标准动作中性骨架预览">
            <g stroke="rgba(255,255,255,0.08)" strokeWidth="1">
              <line x1="40" y1="402" x2="360" y2="402" />
              <line x1="200" y1="32" x2="200" y2="402" strokeDasharray="3 6" />
            </g>

            <polygon
              points={`${pose.leftShoulder.x},${pose.leftShoulder.y} ${pose.rightShoulder.x},${pose.rightShoulder.y} ${pose.rightHip.x},${pose.rightHip.y} ${pose.leftHip.x},${pose.leftHip.y}`}
              fill="rgba(255,255,255,0.06)"
              stroke="rgba(243,242,236,0.45)"
              strokeWidth="1.5"
            />

            {[
              [pose.hipCenter, pose.shoulderCenter],
              [pose.shoulderCenter, pose.headCenter],
              [pose.leftShoulder, pose.leftElbow],
              [pose.leftElbow, pose.leftWrist],
              [pose.rightShoulder, pose.rightElbow],
              [pose.rightElbow, pose.rightWrist],
              [pose.leftHip, pose.leftKnee],
              [pose.leftKnee, pose.leftAnkle],
              [pose.leftAnkle, pose.leftFootTip],
              [pose.rightHip, pose.rightKnee],
              [pose.rightKnee, pose.rightAnkle],
              [pose.rightAnkle, pose.rightFootTip],
            ].map(([a, b], i) => (
              <line
                key={i}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="rgba(243,242,236,0.9)"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            ))}

            <circle
              cx={pose.headCenter.x}
              cy={pose.headCenter.y}
              r="14"
              fill="rgba(255,255,255,0.05)"
              stroke="rgba(243,242,236,0.85)"
              strokeWidth="2"
            />

            {[
              pose.hipCenter,
              pose.shoulderCenter,
              pose.leftShoulder,
              pose.leftElbow,
              pose.leftWrist,
              pose.rightShoulder,
              pose.rightElbow,
              pose.rightWrist,
              pose.leftHip,
              pose.leftKnee,
              pose.leftAnkle,
              pose.rightHip,
              pose.rightKnee,
              pose.rightAnkle,
            ].map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r="3.4" fill="#5280FF" stroke="#111317" strokeWidth="1.2" />
            ))}
          </svg>
        ) : (
          <p className="text-xs text-white/60">请从左侧选择动作资产或导入 Motion JSON</p>
        )}

        {activeFrame && (
          <div className="absolute inset-x-3 bottom-3 px-3 py-1.5 rounded-lg bg-black/60 text-white/80 text-[11px] font-mono-tabular flex items-center justify-between gap-2">
            <span>朝向 {activeFrame.root.facing}</span>
            <span>左踝 {formatAngle(activeFrame.joints.left_ankle ?? 0)}</span>
            <span>手型 {activeFrame.hand_gestures?.left ?? 'relaxed'}/{activeFrame.hand_gestures?.right ?? 'relaxed'}</span>
          </div>
        )}
      </div>
    </section>
  );
}
