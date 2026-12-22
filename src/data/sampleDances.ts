import type { RawPoseFrame } from '../types/motion';
import type { DanceClipPreset } from '../types/pipeline';

const DEG = Math.PI / 180;

function buildRawFrameFromAngles(
  t: number,
  rootX: number,
  rootY: number,
  angles: {
    spine: number;
    head: number;
    lShoulder: number;
    lElbow: number;
    rShoulder: number;
    rElbow: number;
    lHip: number;
    lKnee: number;
    rHip: number;
    rKnee: number;
  },
  options?: { shoulderWidthFactor?: number; events?: string[]; isKeyframe?: boolean; occludedElbow?: boolean }
): RawPoseFrame {
  const swFactor = options?.shoulderWidthFactor ?? 1;
  const sw = swFactor * 0.065;
  const hw = swFactor * 0.045;
  const torso = 0.21;
  const upperArm = 0.12;
  const forearm = 0.11;
  const thigh = 0.155;
  const shin = 0.15;

  const step = (ox: number, oy: number, len: number, deg: number) => ({
    x: Number((ox + Math.sin(deg * DEG) * len).toFixed(4)),
    y: Number((oy + Math.cos(deg * DEG) * len).toFixed(4)),
  });

  const hipX = rootX;
  const hipY = rootY;
  const shoulderCenter = step(hipX, hipY, torso, angles.spine + 180);
  const nose = step(shoulderCenter.x, shoulderCenter.y, 0.095, angles.spine + angles.head + 180);

  const spineRad = angles.spine * DEG;
  const px = Math.cos(spineRad);
  const py = -Math.sin(spineRad);

  // Match MediaPipe anatomical convention: front view anatomical left is viewer-right (+px)
  const ls = { x: shoulderCenter.x + px * sw, y: shoulderCenter.y + py * sw };
  const rs = { x: shoulderCenter.x - px * sw, y: shoulderCenter.y - py * sw };
  const lh = { x: hipX + px * hw, y: hipY + py * hw };
  const rh = { x: hipX - px * hw, y: hipY - py * hw };

  const lUpper = angles.spine + angles.lShoulder;
  const le = step(ls.x, ls.y, upperArm, lUpper);
  const lw = step(le.x, le.y, forearm, lUpper + angles.lElbow);

  const rUpper = angles.spine + angles.rShoulder;
  const re = step(rs.x, rs.y, upperArm, rUpper);
  const rw = step(re.x, re.y, forearm, rUpper + angles.rElbow);

  const lThigh = angles.spine + angles.lHip;
  const lk = step(lh.x, lh.y, thigh, lThigh);
  const la = step(lk.x, lk.y, shin, lThigh + angles.lKnee);

  const rThigh = angles.spine + angles.rHip;
  const rk = step(rh.x, rh.y, thigh, rThigh);
  const ra = step(rk.x, rk.y, shin, rThigh + angles.rKnee);

  const visLow = options?.occludedElbow ? 0.38 : 0.96;

  return {
    t: Number(t.toFixed(4)),
    is_keyframe: options?.isKeyframe ?? false,
    events: options?.events ?? [],
    keypoints: {
      nose: { ...nose, z: swFactor >= 0 ? -0.08 : 0.08, visibility: 0.98 },
      left_shoulder: { ...ls, z: 0.0, visibility: 0.97 },
      right_shoulder: { ...rs, z: 0.0, visibility: 0.97 },
      left_elbow: { ...le, z: -0.04, visibility: visLow },
      right_elbow: { ...re, z: -0.03, visibility: 0.95 },
      left_wrist: { ...lw, z: -0.07, visibility: visLow },
      right_wrist: { ...rw, z: -0.06, visibility: 0.94 },
      left_hip: { ...lh, z: 0.0, visibility: 0.97 },
      right_hip: { ...rh, z: 0.0, visibility: 0.97 },
      left_knee: { ...lk, z: -0.02, visibility: 0.94 },
      right_knee: { ...rk, z: -0.02, visibility: 0.94 },
      left_ankle: { ...la, z: 0.02, visibility: 0.91 },
      right_ankle: { ...ra, z: 0.02, visibility: 0.91 },
    },
  };
}

function generateContemporaryWaveClip(): RawPoseFrame[] {
  const fps = 30;
  const duration = 6.0;
  const total = Math.floor(fps * duration);
  const frames: RawPoseFrame[] = [];

  for (let i = 0; i <= total; i += 1) {
    const t = i / fps;
    const beat = t * Math.PI * 2 * (112 / 60) * 0.5;
    let spine = Math.sin(beat) * 14;
    const head = -Math.sin(beat * 0.8) * 10;
    // Anatomical left (+deg extends to viewer-right), right (-deg extends to viewer-left)
    let lShoulder = 32 - Math.sin(beat) * 58;
    let lElbow = 48 + Math.cos(beat) * 32;
    let rShoulder = -34 - Math.cos(beat) * 56;
    let rElbow = -46 - Math.sin(beat) * 34;
    const lHip = 12 - Math.sin(beat * 0.5) * 18;
    let lKnee = -14 - Math.max(0, Math.sin(beat)) * 28;
    const rHip = -12 + Math.sin(beat * 0.5) * 18;
    let rKnee = 14 + Math.max(0, -Math.sin(beat)) * 28;
    const rootX = 0.5 + Math.sin(beat * 0.5) * 0.085;
    let rootY = 0.54 + Math.abs(Math.sin(beat)) * 0.032;
    let shoulderWidthFactor = 1.0;
    const events: string[] = [];

    if (t >= 1.8 && t <= 2.7) {
      const p = (t - 1.8) / 0.9;
      shoulderWidthFactor = Math.cos(p * Math.PI);
      lShoulder = 95 + Math.sin(p * Math.PI) * 35;
      rShoulder = -105 - Math.sin(p * Math.PI) * 25;
      spine = Math.sin(p * Math.PI) * 18;
      if (Math.abs(t - 2.25) < 0.02) events.push('turn_peak');
    } else if (t >= 4.2 && t <= 4.9) {
      const p = (t - 4.2) / 0.7;
      const arc = Math.sin(p * Math.PI);
      rootY = 0.54 - arc * 0.11;
      lShoulder = 135 * arc + 25 * (1 - arc);
      rShoulder = -135 * arc - 25 * (1 - arc);
      lElbow = 24;
      rElbow = -24;
      lKnee = -42 * arc - 10;
      rKnee = 42 * arc + 10;
      if (Math.abs(t - 4.55) < 0.02) events.push('jump_apex');
    } else if (t > 5.4) {
      const ease = Math.min(1, (t - 5.4) / 0.3);
      spine = spine * (1 - ease) + 10 * ease;
      lShoulder = lShoulder * (1 - ease) + 118 * ease;
      rShoulder = rShoulder * (1 - ease) - 48 * ease;
      lElbow = 38;
      rElbow = -65;
      if (Math.abs(t - 5.7) < 0.02) events.push('closing_freeze');
    }

    frames.push(
      buildRawFrameFromAngles(
        t,
        rootX,
        rootY,
        {
          spine,
          head,
          lShoulder,
          lElbow,
          rShoulder,
          rElbow,
          lHip,
          lKnee,
          rHip,
          rKnee,
        },
        {
          shoulderWidthFactor,
          events,
          isKeyframe: events.length > 0 || i === 0 || i === total,
          occludedElbow: t >= 2.1 && t <= 2.35,
        }
      )
    );
  }
  return frames;
}

function generateStreetGrooveClip(): RawPoseFrame[] {
  const fps = 30;
  const duration = 5.5;
  const total = Math.floor(fps * duration);
  const frames: RawPoseFrame[] = [];

  for (let i = 0; i <= total; i += 1) {
    const t = i / fps;
    const groove = t * Math.PI * 2 * (124 / 60);
    const bounce = Math.abs(Math.sin(groove * 0.5));

    const spine = Math.sin(groove * 0.25) * 16;
    const head = Math.sin(groove * 0.5) * 12;
    const lShoulder = 48 - Math.sin(groove * 0.5) * 65;
    const lElbow = 78 - Math.cos(groove * 0.5) * 28;
    const rShoulder = -52 + Math.sin(groove * 0.5) * 62;
    const rElbow = -72 + Math.cos(groove * 0.5) * 30;
    const lHip = 18 + bounce * 16 - Math.sin(groove * 0.25) * 14;
    const lKnee = -26 - bounce * 32;
    const rHip = -18 - bounce * 16 + Math.sin(groove * 0.25) * 14;
    const rKnee = 26 + bounce * 32;
    const rootX = 0.5 + Math.sin(groove * 0.25) * 0.09;
    const rootY = 0.53 + bounce * 0.048;

    const events: string[] = [];
    if (Math.abs(t - 1.45) < 0.02) events.push('isolation_hit');
    if (Math.abs(t - 3.4) < 0.02) events.push('cross_step');

    frames.push(
      buildRawFrameFromAngles(
        t,
        rootX,
        rootY,
        {
          spine,
          head,
          lShoulder,
          lElbow,
          rShoulder,
          rElbow,
          lHip,
          lKnee,
          rHip,
          rKnee,
        },
        {
          events,
          isKeyframe: events.length > 0 || i === 0 || i === total,
        }
      )
    );
  }
  return frames;
}

export const SAMPLE_DANCE_CLIPS: DanceClipPreset[] = [
  {
    id: 'contemporary_wave',
    title: '现代舞 · 波浪腾跃',
    style: '现代舞',
    bpm: 112,
    duration: 6.0,
    fps: 30,
    aspectRatio: 1.0,
    description: '包含手臂波浪、侧身旋转（含短暂手臂遮挡）、高点腾跃与定点定格。',
    rawFrames: generateContemporaryWaveClip(),
    defaultVlmAnalysis: {
      styleLabel: '现代舞 · 流体波浪与空间腾跃',
      tempoEstimateBpm: 112,
      summary: '全段以 112 BPM 律动推进，由对称舒展切入侧身半转，再爆发至高点跳跃并以单侧定格收尾。',
      phases: [
        { name: '起势波浪', start: 0.0, end: 1.8, intensity: 'medium', note: '双臂交替带动胸椎侧倾，节奏均匀流畅。' },
        { name: '侧身旋转', start: 1.8, end: 2.7, intensity: 'high', note: '肩宽投影压缩，左肘存在约 0.25s 短暂遮挡。' },
        { name: '重心蓄力', start: 2.7, end: 4.2, intensity: 'low', note: '下盘屈膝沉稳过渡，准备跃起。' },
        { name: '高点腾跃', start: 4.2, end: 4.9, intensity: 'high', note: '髋部垂直位移显著上升，双臂呈 V 字打开。' },
        { name: '收势定格', start: 4.9, end: 6.0, intensity: 'medium', note: '快速制动定格，保留末端弹性余韵。' },
      ],
      events: [
        { t: 2.25, type: 'turn_peak', description: '侧身转向峰值（左肘短暂遮挡修复）' },
        { t: 4.55, type: 'jump_apex', description: '双臂展开腾跃最高点' },
        { t: 5.7, type: 'closing_freeze', description: '收尾定点 Freeze' },
      ],
      occlusionNotes: [
        '2.10s – 2.35s 侧身转身阶段左肘置信度降至 0.38，已由 Python 姿态修复器使用相邻帧插值补全。',
      ],
      retargetingAdvice: '跳跃与定格瞬间具有强爆发力，建议开启「保留节奏波峰」避免过度平滑削弱动作顿挫感。',
    },
  },
  {
    id: 'street_bounce',
    title: '街舞 · 律动交叉步',
    style: '街舞律动',
    bpm: 124,
    duration: 5.5,
    fps: 30,
    aspectRatio: 1.0,
    description: '高节奏下沉弹动（Bounce）配合肘部折角切分与左右交叉步。',
    rawFrames: generateStreetGrooveClip(),
    defaultVlmAnalysis: {
      styleLabel: '街舞律动 · Downbeat Bounce',
      tempoEstimateBpm: 124,
      summary: '124 BPM 明快节拍驱动，以髋膝周期性下沉弹动为核心，上肢伴随利落的折角摆动。',
      phases: [
        { name: '弹动起拍', start: 0.0, end: 1.45, intensity: 'medium', note: '稳定四拍 Bounce，肘关节保持高张力折角。' },
        { name: '切分重拍', start: 1.45, end: 3.4, intensity: 'high', note: '左右手腕交错切分，重心横向大幅移动。' },
        { name: '交叉收尾', start: 3.4, end: 5.5, intensity: 'high', note: '膝髋协同反相交替，节奏感紧凑。' },
      ],
      events: [
        { t: 1.45, type: 'isolation_hit', description: '重拍顿点 Hit' },
        { t: 3.4, type: 'cross_step', description: '横向交叉步切换' },
      ],
      occlusionNotes: ['全段正面朝向稳定，无明显关键点丢失。'],
      retargetingAdvice: 'Q版角色适配此类高频弹动时，可适当提升动作夸张度至 1.15x 以突出短肢节拍感。',
    },
  },
  {
    id: 'silk_solo_real',
    title: '丝绸独舞 · 实测视频 (16.4s)',
    style: '实测长片段',
    bpm: 118,
    duration: 16.42,
    fps: 24,
    aspectRatio: 1080 / 1920,
    videoUrl: '/assets/aistudio/0QSk_NBSoeeacx5v_5f01eb8d.mp4',
    description: '9:16 竖屏实测视频，包含背向转身、高抬腿踢腿（>110°）、正侧 90° 奔跑屈膝与复合手臂绕环。',
    rawFrames: [],
    defaultVlmAnalysis: {
      styleLabel: '丝绸独舞 · 多朝向转身与高抬腿实测',
      tempoEstimateBpm: 118,
      summary: '16.4 秒 9:16 竖屏复杂舞蹈实测片段，包含起始背向转身、单腿高踢（Arabesque）、交叉滑步与侧向跃步。',
      phases: [
        { name: '背向转身起势', start: 0.0, end: 2.0, intensity: 'medium', note: '舞者由背对镜头转向正面，双臂平展滑丝。' },
        { name: '高抬腿踢腿展臂', start: 2.0, end: 4.5, intensity: 'high', note: '右侧单腿侧高踢并伴随双臂大弧度伸展。' },
        { name: '中段绕环与交叉', start: 4.5, end: 9.8, intensity: 'medium', note: '上身绕环配合下肢 Passe 提膝旋转，节奏细腻。' },
        { name: '侧向奔跑屈膝', start: 9.8, end: 13.5, intensity: 'high', note: '90° 正侧位大跨步与向后屈膝，随后高位侧踢接托举。' },
        { name: '兰花指收势提膝', start: 13.5, end: 16.42, intensity: 'medium', note: '单腿提膝平衡配合双肘高抬收势定格。' },
      ],
      events: [
        { t: 0.25, type: 'back_turn', description: '背向转身切入正面视角' },
        { t: 2.15, type: 'high_kick_1', description: '大角度单腿高踢展臂' },
        { t: 11.1, type: 'side_profile_stride', description: '90° 正侧身屈膝推进' },
        { t: 12.2, type: 'arabesque_peak', description: '高难度单手擎天高踢腿' },
      ],
      occlusionNotes: [
        '已启用 MediaPipe Pose Landmarker 全身骨骼实时识别与 9:16 宽高比角度校正，支持背向/侧向深度排序与对称关节限位。',
      ],
      retargetingAdvice: '推荐使用「修长剪影人偶」开启飘带随动，或切换「标准现代人偶」验证复杂踢腿与转体还原度。',
    },
  },
];
