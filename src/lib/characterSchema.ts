import type {
  CharacterRigSpec,
  CharacterSlotName,
  GarmentStyle,
  HairStyle,
  RetargetProfile,
  RigValidationIssue,
  RigValidationResult,
  SvgSlotPart,
  SvgSlotPathPrimitive,
} from '../types/character';
import type { JointName } from '../types/motion';

export const CHARACTER_SCHEMA_VERSION = 'vd-character-rig/1.0';

const REQUIRED_JOINTS: JointName[] = [
  'spine_tilt',
  'head_tilt',
  'left_shoulder',
  'left_elbow',
  'right_shoulder',
  'right_elbow',
  'left_hip',
  'left_knee',
  'left_ankle',
  'right_hip',
  'right_knee',
  'right_ankle',
];

const DEFAULT_JOINT_LIMITS: Record<JointName, [number, number]> = {
  spine_tilt: [-45, 45],
  head_tilt: [-38, 38],
  left_shoulder: [-175, 175],
  left_elbow: [-155, 155],
  right_shoulder: [-175, 175],
  right_elbow: [-155, 155],
  left_hip: [-145, 145],
  left_knee: [-150, 150],
  left_ankle: [-135, 135],
  right_hip: [-145, 145],
  right_knee: [-150, 150],
  right_ankle: [-135, 135],
};

const PROPORTION_BOUNDS: Record<keyof CharacterRigSpec['proportions'], [number, number]> = {
  headRadius: [12, 54],
  torsoHeight: [42, 135],
  shoulderWidth: [26, 86],
  hipWidth: [20, 68],
  upperArmLength: [26, 80],
  forearmLength: [24, 76],
  thighLength: [30, 96],
  shinLength: [28, 92],
  limbThickness: [6, 24],
};

const VALID_SLOTS: CharacterSlotName[] = [
  'head',
  'torso',
  'upper_arm',
  'forearm',
  'thigh',
  'shin',
  'shoe',
  'accessory',
  'hand_relaxed',
  'hand_open',
  'hand_orchid',
  'hand_point',
  'hand_fist',
];

const CORE_RIG_SVG_SLOTS: CharacterSlotName[] = ['head', 'torso'];
const GARMENT_STYLES: GarmentStyle[] = ['cropped_studio', 'street_jacket', 'silk_hanfu', 'mandarin_suit', 'chibi_tunic', 'mecha_chassis'];
const HAIR_STYLES: HairStyle[] = ['high_ponytail', 'short_layered', 'classic_bun', 'bob_bangs', 'twin_braids', 'mecha_crest'];
const RETARGET_PROFILES: RetargetProfile[] = ['standard', 'chibi', 'mecha'];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_PATH_DATA_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9.,+\-\sEe]+$/;

function isValidColor(v: unknown): v is string {
  return typeof v === 'string' && (HEX_COLOR_RE.test(v.trim()) || v.trim() === 'none');
}

function sanitizeSvgPathData(d: string | null | undefined): string | null {
  if (!d) return null;
  const trimmed = d.trim();
  if (!trimmed || trimmed.length > 16000) return null;
  if (!SAFE_PATH_DATA_RE.test(trimmed)) return null;
  return trimmed;
}

function elementToPathData(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'path') {
    return sanitizeSvgPathData(el.getAttribute('d'));
  }
  if (tag === 'rect') {
    const x = Number(el.getAttribute('x') ?? 0);
    const y = Number(el.getAttribute('y') ?? 0);
    const w = Number(el.getAttribute('width') ?? 0);
    const h = Number(el.getAttribute('height') ?? 0);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
    return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
  }
  if (tag === 'circle') {
    const cx = Number(el.getAttribute('cx') ?? 0);
    const cy = Number(el.getAttribute('cy') ?? 0);
    const r = Number(el.getAttribute('r') ?? 0);
    if (!Number.isFinite(r) || r <= 0) return null;
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  }
  if (tag === 'ellipse') {
    const cx = Number(el.getAttribute('cx') ?? 0);
    const cy = Number(el.getAttribute('cy') ?? 0);
    const rx = Number(el.getAttribute('rx') ?? 0);
    const ry = Number(el.getAttribute('ry') ?? 0);
    if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx <= 0 || ry <= 0) return null;
    return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
  }
  if (tag === 'polygon' || tag === 'polyline') {
    const pts = (el.getAttribute('points') || '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (pts.length < 4) return null;
    const cmds = [`M ${pts[0]} ${pts[1]}`];
    for (let i = 2; i + 1 < pts.length; i += 2) {
      cmds.push(`L ${pts[i]} ${pts[i + 1]}`);
    }
    if (tag === 'polygon') cmds.push('Z');
    return cmds.join(' ');
  }
  if (tag === 'line') {
    const x1 = Number(el.getAttribute('x1') ?? 0);
    const y1 = Number(el.getAttribute('y1') ?? 0);
    const x2 = Number(el.getAttribute('x2') ?? 0);
    const y2 = Number(el.getAttribute('y2') ?? 0);
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  return null;
}

function validateSlotPart(
  slotName: CharacterSlotName,
  raw: unknown,
  issues: RigValidationIssue[]
): SvgSlotPart | undefined {
  if (!raw || typeof raw !== 'object') {
    issues.push({ level: 'error', field: `custom_slots.${slotName}`, message: '槽位对象格式无效' });
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const vb = Array.isArray(obj.viewBox) && obj.viewBox.length === 2
    ? [Number(obj.viewBox[0]), Number(obj.viewBox[1])] as [number, number]
    : [100, 100] as [number, number];
  const pivot = Array.isArray(obj.pivot) && obj.pivot.length === 2
    ? [Number(obj.pivot[0]), Number(obj.pivot[1])] as [number, number]
    : [vb[0] / 2, vb[1] / 2] as [number, number];

  if (!Number.isFinite(vb[0]) || !Number.isFinite(vb[1]) || vb[0] <= 0 || vb[1] <= 0) {
    issues.push({ level: 'error', field: `custom_slots.${slotName}.viewBox`, message: 'viewBox 必须为正数 [w, h]' });
    return undefined;
  }

  const rawPaths = Array.isArray(obj.paths) ? obj.paths : [];
  if (rawPaths.length === 0) {
    issues.push({ level: 'error', field: `custom_slots.${slotName}.paths`, message: '槽位至少需要 1 条合法矢量路径' });
    return undefined;
  }

  const safePaths: SvgSlotPathPrimitive[] = [];
  rawPaths.forEach((p, idx) => {
    if (!p || typeof p !== 'object') return;
    const item = p as Record<string, unknown>;
    const cleanD = sanitizeSvgPathData(typeof item.d === 'string' ? item.d : '');
    if (!cleanD) {
      issues.push({
        level: 'error',
        field: `custom_slots.${slotName}.paths[${idx}].d`,
        message: '包含不支持或危险的 SVG 路径指令（仅允许标准矢量 Path 数据）',
      });
      return;
    }
    safePaths.push({
      d: cleanD,
      fill: isValidColor(item.fill) ? item.fill : undefined,
      stroke: isValidColor(item.stroke) ? item.stroke : undefined,
      strokeWidth:
        typeof item.strokeWidth === 'number' && Number.isFinite(item.strokeWidth)
          ? Math.max(0, Math.min(20, item.strokeWidth))
          : undefined,
      opacity:
        typeof item.opacity === 'number' && Number.isFinite(item.opacity)
          ? Math.max(0, Math.min(1, item.opacity))
          : undefined,
    });
  });

  if (safePaths.length === 0) return undefined;

  return {
    viewBox: vb,
    pivot,
    scale:
      typeof obj.scale === 'number' && Number.isFinite(obj.scale)
        ? Math.max(0.3, Math.min(2.5, obj.scale))
        : 1.0,
    paths: safePaths,
  };
}

/**
 * Validates and normalizes a CharacterRigSpec JSON package against vd-character-rig/1.0 schema.
 */
export function validateCharacterRigPackage(input: unknown): RigValidationResult {
  const issues: RigValidationIssue[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      valid: false,
      issues: [{ level: 'error', field: 'root', message: '角色 JSON 必须为合法对象' }],
      detectedSlots: [],
    };
  }

  const raw = input as Record<string, unknown>;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '';
  if (!name) {
    issues.push({ level: 'error', field: 'name', message: '缺少角色名称 name' });
  }

  const profileRaw = raw.retarget_profile;
  const retarget_profile: RetargetProfile =
    typeof profileRaw === 'string' && RETARGET_PROFILES.includes(profileRaw as RetargetProfile)
      ? (profileRaw as RetargetProfile)
      : 'standard';
  if (profileRaw && !RETARGET_PROFILES.includes(profileRaw as RetargetProfile)) {
    issues.push({
      level: 'warning',
      field: 'retarget_profile',
      message: `未识别的重定向策略 "${String(profileRaw)}"，已回退为 standard`,
    });
  }

  const rawProps = (raw.proportions && typeof raw.proportions === 'object' ? raw.proportions : {}) as Record<string, unknown>;
  const proportions = {
    headRadius: 21,
    torsoHeight: 84,
    shoulderWidth: 46,
    hipWidth: 32,
    upperArmLength: 48,
    forearmLength: 45,
    thighLength: 64,
    shinLength: 60,
    limbThickness: 12,
  };

  (Object.keys(PROPORTION_BOUNDS) as Array<keyof typeof PROPORTION_BOUNDS>).forEach((key) => {
    const val = rawProps[key];
    const [lo, hi] = PROPORTION_BOUNDS[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      issues.push({ level: 'error', field: `proportions.${key}`, message: `缺少数值比例 proportions.${key}` });
    } else if (val < lo || val > hi) {
      issues.push({
        level: 'error',
        field: `proportions.${key}`,
        message: `proportions.${key}=${val} 超出安全骨骼范围 [${lo}, ${hi}]`,
      });
    } else {
      proportions[key] = val;
    }
  });

  const rawPalette = (raw.palette && typeof raw.palette === 'object' ? raw.palette : {}) as Record<string, unknown>;
  const palette = {
    skin: '#F3D2BE',
    primary: '#222834',
    secondary: '#C94C38',
    accent: '#D9A74A',
    hair: '#1D1B1A',
    ink: '#151514',
    footwear: '#222834',
  };
  (['skin', 'primary', 'secondary', 'accent', 'hair', 'ink', 'footwear'] as const).forEach((cKey) => {
    const cVal = rawPalette[cKey];
    if (typeof cVal === 'string' && HEX_COLOR_RE.test(cVal.trim())) {
      palette[cKey] = cVal.trim();
    } else if (cVal !== undefined) {
      issues.push({
        level: 'warning',
        field: `palette.${cKey}`,
        message: `配色 palette.${cKey} 建议使用 #RRGGBB 格式，已保留默认色`,
      });
    }
  });

  const rawLimits = (raw.joint_limits && typeof raw.joint_limits === 'object' ? raw.joint_limits : {}) as Record<string, unknown>;
  const joint_limits: Record<JointName, [number, number]> = { ...DEFAULT_JOINT_LIMITS };
  REQUIRED_JOINTS.forEach((j) => {
    const lim = rawLimits[j];
    if (Array.isArray(lim) && lim.length === 2) {
      const a = Number(lim[0]);
      const b = Number(lim[1]);
      if (!Number.isFinite(a) || !Number.isFinite(b) || a >= b || a < -180 || b > 180) {
        issues.push({
          level: 'error',
          field: `joint_limits.${j}`,
          message: `关节限位 ${j} 必须满足 -180 <= min < max <= 180`,
        });
      } else {
        joint_limits[j] = [a, b];
      }
    }
  });

  const custom_slots: Partial<Record<CharacterSlotName, SvgSlotPart>> = {};
  const detectedSlots: CharacterSlotName[] = [];
  if (raw.custom_slots && typeof raw.custom_slots === 'object') {
    Object.entries(raw.custom_slots as Record<string, unknown>).forEach(([slotKey, slotVal]) => {
      if (!VALID_SLOTS.includes(slotKey as CharacterSlotName)) {
        issues.push({
          level: 'warning',
          field: `custom_slots.${slotKey}`,
          message: `已忽略未注册骨骼槽位 "${slotKey}"（支持: ${VALID_SLOTS.join(', ')}）`,
        });
        return;
      }
      const typedSlot = slotKey as CharacterSlotName;
      const validated = validateSlotPart(typedSlot, slotVal, issues);
      if (validated) {
        custom_slots[typedSlot] = validated;
        detectedSlots.push(typedSlot);
      }
    });
  }

  const rawApp = (raw.appearance && typeof raw.appearance === 'object' ? raw.appearance : {}) as Record<string, unknown>;
  const garment: GarmentStyle =
    typeof rawApp.garment === 'string' && GARMENT_STYLES.includes(rawApp.garment as GarmentStyle)
      ? (rawApp.garment as GarmentStyle)
      : 'cropped_studio';
  const hairStyle: HairStyle =
    typeof rawApp.hairStyle === 'string' && HAIR_STYLES.includes(rawApp.hairStyle as HairStyle)
      ? (rawApp.hairStyle as HairStyle)
      : 'high_ponytail';

  const rawSpring = (raw.spring && typeof raw.spring === 'object' ? raw.spring : {}) as Record<string, unknown>;
  const feature =
    rawSpring.feature === 'ponytail' ||
    rawSpring.feature === 'skirt' ||
    rawSpring.feature === 'scarf' ||
    rawSpring.feature === 'antenna'
      ? rawSpring.feature
      : 'ponytail';

  const hasErrors = issues.some((i) => i.level === 'error');
  if (hasErrors) {
    return { valid: false, issues, detectedSlots };
  }

  const rig: CharacterRigSpec = {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
        : `custom_${Date.now()}`,
    schema_version: CHARACTER_SCHEMA_VERSION,
    isCustom: true,
    name,
    subtitle:
      typeof raw.subtitle === 'string' && raw.subtitle.trim()
        ? raw.subtitle.trim()
        : `自定义导入角色 · ${retarget_profile}`,
    styleTag:
      typeof raw.styleTag === 'string' && raw.styleTag.trim()
        ? raw.styleTag.trim()
        : '自定义 Rig',
    retarget_profile,
    root_motion_scale:
      typeof raw.root_motion_scale === 'number' && Number.isFinite(raw.root_motion_scale)
        ? Math.max(0.6, Math.min(1.3, raw.root_motion_scale))
        : 1.0,
    proportions,
    palette,
    appearance: {
      garment,
      hairStyle,
      handScale:
        typeof rawApp.handScale === 'number' && Number.isFinite(rawApp.handScale)
          ? Math.max(0.8, Math.min(1.5, rawApp.handScale))
          : 1.1,
      trouserLength:
        typeof rawApp.trouserLength === 'number' && Number.isFinite(rawApp.trouserLength)
          ? Math.max(0.45, Math.min(1.0, rawApp.trouserLength))
          : 0.92,
      showFaceDetails: rawApp.showFaceDetails !== false,
    },
    joint_limits,
    spring: {
      enabled: rawSpring.enabled !== false,
      stiffness:
        typeof rawSpring.stiffness === 'number' && Number.isFinite(rawSpring.stiffness)
          ? Math.max(40, Math.min(220, rawSpring.stiffness))
          : 110,
      damping:
        typeof rawSpring.damping === 'number' && Number.isFinite(rawSpring.damping)
          ? Math.max(4, Math.min(25, rawSpring.damping))
          : 10,
      feature,
    },
    custom_slots: Object.keys(custom_slots).length > 0 ? custom_slots : undefined,
    extensions:
      raw.extensions && typeof raw.extensions === 'object'
        ? (raw.extensions as CharacterRigSpec['extensions'])
        : undefined,
    zOrderRules: Array.isArray(raw.zOrderRules)
      ? raw.zOrderRules.map(String).slice(0, 6)
      : ['通过 Schema v1.0 校验的自定义矢量角色', '支持 12 自由度骨骼驱动与 5 类手势矢量切图'],
    notes:
      typeof raw.notes === 'string' && raw.notes.trim()
        ? raw.notes.trim()
        : '通过 vd-character-rig/1.0 Schema 验证导入。',
  };

  return { valid: true, issues, rig, detectedSlots };
}

/**
 * Parses and validates a structured layered SVG file following the VectorDance Rig convention:
 * Groups/elements named `vd-head`, `vd-torso`, `vd-upper-arm`, `vd-forearm`, `vd-thigh`, `vd-shin`, `vd-shoe`, etc.
 * Arbitrary un-rigged SVGs without semantic bone slots are rejected with clear guidance.
 */
export function parseStructuredRigSvg(svgText: string, fileName: string): RigValidationResult {
  const issues: RigValidationIssue[] = [];
  if (/<script|<foreignObject|onload=|onerror=|javascript:/i.test(svgText)) {
    return {
      valid: false,
      issues: [
        {
          level: 'error',
          field: 'security',
          message: 'SVG 包含脚本、foreignObject 或事件处理器，已被安全策略拦截',
        },
      ],
      detectedSlots: [],
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const parseError = doc.querySelector('parsererror');
  const svgEl = doc.querySelector('svg');
  if (parseError || !svgEl) {
    return {
      valid: false,
      issues: [{ level: 'error', field: 'svg', message: '无法解析 SVG XML 结构' }],
      detectedSlots: [],
    };
  }

  const slotMap: Array<[string, CharacterSlotName]> = [
    ['vd-head', 'head'],
    ['vd-torso', 'torso'],
    ['vd-upper-arm', 'upper_arm'],
    ['vd-forearm', 'forearm'],
    ['vd-thigh', 'thigh'],
    ['vd-shin', 'shin'],
    ['vd-shoe', 'shoe'],
    ['vd-accessory', 'accessory'],
    ['vd-hand-relaxed', 'hand_relaxed'],
    ['vd-hand-open', 'hand_open'],
    ['vd-hand-orchid', 'hand_orchid'],
    ['vd-hand-point', 'hand_point'],
    ['vd-hand-fist', 'hand_fist'],
  ];

  const custom_slots: Partial<Record<CharacterSlotName, SvgSlotPart>> = {};
  const detectedSlots: CharacterSlotName[] = [];

  // Build fallback color map from <linearGradient> / <radialGradient> / <pattern>
  // so url(#...) fills resolve to their dominant real color instead of collapsing to #222834.
  const defsColorMap: Record<string, string> = {};
  svgEl.querySelectorAll('linearGradient[id], radialGradient[id]').forEach((grad) => {
    const stops = Array.from(grad.querySelectorAll('stop'));
    const mid = stops[Math.floor(stops.length / 2)] ?? stops[0];
    const col = mid?.getAttribute('stop-color')?.trim();
    if (col && isValidColor(col)) {
      defsColorMap[grad.id] = col;
    }
  });
  svgEl.querySelectorAll('pattern[id]').forEach((pat) => {
    const shape = pat.querySelector('path, circle, rect, ellipse');
    const col = shape?.getAttribute('fill') || shape?.getAttribute('stroke');
    if (col && isValidColor(col)) {
      defsColorMap[pat.id] = col;
    }
  });

  const resolvePaintColor = (rawColor: string | null | undefined, fallback: string): string => {
    if (!rawColor) return fallback;
    const trimmed = rawColor.trim();
    if (isValidColor(trimmed)) return trimmed;
    const urlMatch = /^url\(#([^)]+)\)$/.exec(trimmed);
    if (urlMatch && defsColorMap[urlMatch[1]]) {
      return defsColorMap[urlMatch[1]];
    }
    return fallback;
  };

  let usedUrlPaint = false;
  let usedTransforms = false;

  for (const [idName, slotName] of slotMap) {
    const node = doc.getElementById(idName) ?? svgEl.querySelector(`[data-vd-slot="${slotName}"]`);
    if (!node) continue;

    if (node.getAttribute('transform') || node.querySelector('[transform]')) {
      usedTransforms = true;
    }

    const vbAttr = node.getAttribute('data-viewbox') || svgEl.getAttribute('viewBox') || '0 0 100 100';
    const vbNums = vbAttr.trim().split(/[\s,]+/).map(Number);
    const w = vbNums.length >= 4 && vbNums[2] > 0 ? vbNums[2] : 100;
    const h = vbNums.length >= 4 && vbNums[3] > 0 ? vbNums[3] : 100;

    const pivotAttr = node.getAttribute('data-pivot');
    const pivotNums = pivotAttr ? pivotAttr.trim().split(/[\s,]+/).map(Number) : [];
    const px = pivotNums.length >= 2 && Number.isFinite(pivotNums[0]) ? pivotNums[0] : w * 0.5;
    const py = pivotNums.length >= 2 && Number.isFinite(pivotNums[1]) ? pivotNums[1] : h * 0.5;

    const shapeEls = node.matches('path,rect,circle,ellipse,polygon,polyline,line')
      ? [node]
      : Array.from(node.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line'));

    const paths: SvgSlotPathPrimitive[] = [];
    for (const shape of shapeEls) {
      const d = elementToPathData(shape);
      if (!d) continue;
      const rawFill = shape.getAttribute('fill') || node.getAttribute('fill');
      const rawStroke = shape.getAttribute('stroke') || node.getAttribute('stroke');
      if ((rawFill && rawFill.includes('url(')) || (rawStroke && rawStroke.includes('url('))) {
        usedUrlPaint = true;
      }
      const swAttr = Number(shape.getAttribute('stroke-width') || node.getAttribute('stroke-width') || 1.5);
      const opAttr = Number(shape.getAttribute('opacity') ?? node.getAttribute('opacity') ?? 1);
      paths.push({
        d,
        fill: resolvePaintColor(rawFill, '#222834'),
        stroke: resolvePaintColor(rawStroke, '#141413'),
        strokeWidth: Number.isFinite(swAttr) ? Math.max(0, Math.min(12, swAttr)) : 1.5,
        opacity: Number.isFinite(opAttr) ? Math.max(0, Math.min(1, opAttr)) : 1,
      });
    }

    if (paths.length > 0) {
      custom_slots[slotName] = {
        viewBox: [w, h],
        pivot: [px, py],
        scale: Number(node.getAttribute('data-scale') || 1) || 1,
        paths,
      };
      detectedSlots.push(slotName);
    }
  }

  if (usedUrlPaint) {
    issues.push({
      level: 'warning',
      field: 'custom_slots.paint',
      message: '检测到 SVG 使用了 url(#渐变/图案)，已自动提取渐变主色以兼容离线 Canvas Path2D 导出。',
    });
  }
  if (usedTransforms) {
    issues.push({
      level: 'warning',
      field: 'custom_slots.transform',
      message: '槽位内部包含 transform 属性，建议在设计软件中“拼合变换/归零枢轴”后再导出以避免偏移。',
    });
  }

  const missingCore = CORE_RIG_SVG_SLOTS.filter((s) => !detectedSlots.includes(s));
  if (missingCore.length > 0) {
    const isEditorialAsset = Boolean(
      svgEl.querySelector('[data-plane], [data-block], [data-tryon-hand-asset], [data-editorial-model]')
    );
    issues.push({
      level: 'error',
      field: 'custom_slots',
      message: isEditorialAsset
        ? `检测到静态分层插画 SVG（含 data-plane / data-block / data-tryon-hand-asset），缺少骨骼绑定槽位 (${missingCore.map((m) => `#vd-${m}`).join(', ')})。需先转换为对称 A-Pose 并按上臂/前臂、大腿/小腿/鞋履拆分关节枢轴。`
        : `检测到非绑定平铺 SVG：缺少必需骨骼槽位 (${missingCore.map((m) => `#vd-${m}`).join(', ')})。请使用标准分层 SVG 模板命名图层。`,
    });
    return { valid: false, issues, detectedSlots };
  }

  let metadataObj: Record<string, unknown> = {};
  const metaNode = svgEl.querySelector('metadata');
  if (metaNode?.textContent) {
    try {
      metadataObj = JSON.parse(metaNode.textContent) as Record<string, unknown>;
    } catch {
      issues.push({
        level: 'warning',
        field: 'metadata',
        message: 'SVG <metadata> 非 JSON 格式，已使用默认 1:7 人体比例装载槽位',
      });
    }
  }

  const baseTitle = fileName.replace(/\.svg$/i, '');
  const composedInput: Record<string, unknown> = {
    schema_version: CHARACTER_SCHEMA_VERSION,
    name: typeof metadataObj.name === 'string' ? metadataObj.name : `${baseTitle} (SVG 绑定)`,
    subtitle: `规范 SVG 槽位绑定 · 已识别 ${detectedSlots.length} 个骨骼部件`,
    styleTag: 'SVG 槽位扩展',
    retarget_profile: metadataObj.retarget_profile ?? 'standard',
    root_motion_scale: metadataObj.root_motion_scale ?? 1.0,
    proportions: metadataObj.proportions ?? {
      headRadius: 21,
      torsoHeight: 84,
      shoulderWidth: 46,
      hipWidth: 32,
      upperArmLength: 48,
      forearmLength: 45,
      thighLength: 64,
      shinLength: 60,
      limbThickness: 12,
    },
    palette: metadataObj.palette ?? {
      skin: '#F3D2BE',
      primary: '#232933',
      secondary: '#C94C38',
      accent: '#D9A74A',
      hair: '#1D1B1A',
      ink: '#141413',
      footwear: '#232933',
    },
    appearance: metadataObj.appearance ?? {
      garment: 'cropped_studio',
      hairStyle: 'high_ponytail',
      handScale: 1.15,
      trouserLength: 0.92,
      showFaceDetails: true,
    },
    joint_limits: metadataObj.joint_limits ?? DEFAULT_JOINT_LIMITS,
    spring: metadataObj.spring ?? { enabled: true, stiffness: 110, damping: 10, feature: 'ponytail' },
    custom_slots,
    zOrderRules: [
      `通过 SVG 语义槽位解析：已挂载 ${detectedSlots.join(', ')}`,
      '未提供自定义槽位的四肢与手势自动回退到标准矢量组件',
    ],
    notes: `由结构化 SVG (${fileName}) 安全解析并剥离潜在脚本后生成。`,
  };

  const result = validateCharacterRigPackage(composedInput);
  return {
    ...result,
    issues: [...issues, ...result.issues],
    detectedSlots,
  };
}

export function buildTemplateRigJson(baseRig?: CharacterRigSpec): string {
  const sample = {
    schema_version: CHARACTER_SCHEMA_VERSION,
    id: 'custom_studio_dancer',
    name: baseRig ? `${baseRig.name} · 改版` : '自定义舞台舞者',
    subtitle: '1:7.2 真人比例 · 自定义配色与服装扩展',
    styleTag: '自定义模板',
    retarget_profile: baseRig?.retarget_profile ?? 'standard',
    root_motion_scale: baseRig?.root_motion_scale ?? 1.0,
    proportions: baseRig?.proportions ?? {
      headRadius: 20,
      torsoHeight: 86,
      shoulderWidth: 46,
      hipWidth: 32,
      upperArmLength: 49,
      forearmLength: 46,
      thighLength: 64,
      shinLength: 60,
      limbThickness: 11,
    },
    palette: baseRig?.palette ?? {
      skin: '#F3D2BE',
      primary: '#242B35',
      secondary: '#B84A39',
      accent: '#D9A441',
      hair: '#1C1918',
      ink: '#141413',
      footwear: '#242B35',
    },
    appearance: baseRig?.appearance ?? {
      garment: 'cropped_studio',
      hairStyle: 'high_ponytail',
      handScale: 1.15,
      trouserLength: 0.9,
      showFaceDetails: true,
    },
    joint_limits: baseRig?.joint_limits ?? DEFAULT_JOINT_LIMITS,
    spring: baseRig?.spring ?? {
      enabled: true,
      stiffness: 112,
      damping: 10,
      feature: 'ponytail',
    },
    extensions: {
      joint_gain: {
        left_shoulder: 1.05,
        right_shoulder: 1.05,
      },
    },
    notes: '可修改 proportions / palette / appearance / custom_slots 后直接导入 VectorDance。',
  };
  return JSON.stringify(sample, null, 2);
}

export function buildTemplateLayeredSvg(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <metadata>
    {
      "name": "示例 · 领结西装舞者 (SVG 槽位)",
      "retarget_profile": "standard",
      "appearance": { "garment": "cropped_studio", "hairStyle": "short_layered", "handScale": 1.15 }
    }
  </metadata>
  <!-- 必需槽位 1: #vd-head (data-viewbox="w h", data-pivot="cx cy") -->
  <g id="vd-head" data-viewbox="80 80" data-pivot="40 42" data-scale="1">
    <path d="M 18 40 C 18 22 62 22 62 40 C 62 58 50 66 40 66 C 30 66 18 58 18 40 Z" fill="#F2D0BA" stroke="#141413" stroke-width="2" />
    <path d="M 16 36 C 18 14 62 14 64 36 C 54 26 26 26 16 36 Z" fill="#1F242D" stroke="#141413" stroke-width="1.5" />
    <circle cx="32" cy="43" r="2.2" fill="#141413" />
    <circle cx="48" cy="43" r="2.2" fill="#141413" />
  </g>
  <!-- 必需槽位 2: #vd-torso (从肩中心到底部髋中心拉伸对齐) -->
  <g id="vd-torso" data-viewbox="80 100" data-pivot="40 10" data-scale="1">
    <path d="M 16 10 L 64 10 L 56 92 L 24 92 Z" fill="#2A3A4A" stroke="#141413" stroke-width="2" />
    <path d="M 32 10 L 40 36 L 48 10 Z" fill="#F6F4EE" stroke="#141413" stroke-width="1.5" />
    <path d="M 34 20 L 40 25 L 46 20 L 40 16 Z" fill="#D44824" />
  </g>
</svg>`;
}
