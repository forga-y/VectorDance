import { ChevronDown, ChevronRight, Download, Palette, Upload } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getCharacterColorTokens, HE_RAN_MANIFEST } from '@vectordance/character-assets';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { SliderField } from '../../components/ui/SliderField';
import { buildTemplateRigJson, CHARACTER_SCHEMA_VERSION } from '../../lib/characterSchema';
import type { CharacterRigSpec, GarmentStyle, HairStyle } from '../../types/character';
import { downloadTextFile } from '../../utils/formatters';

const SEMANTIC_LAYER_SLOTS = [
  { slot: 'head', label: 'head-base / face / front-hair', required: true },
  { slot: 'eyes', label: 'eyes-sclera / iris-left / iris-right', required: true },
  { slot: 'torso', label: 'bodice / neckCollar / pelvis', required: true },
  { slot: 'arms', label: 'sleeve-left / right + hand-left / right', required: true },
  { slot: 'legs', label: 'leg-left / right + shoe-left / right', required: true },
  { slot: 'cloth', label: 'skirt-front / skirt-back', required: false },
  { slot: 'hair', label: 'hair-back / braid-left / braid-right', required: false },
];

const GARMENT_LABELS: Record<GarmentStyle, string> = {
  cropped_studio: '现代舞修身舞衣',
  street_jacket: '街头夹克工装裤',
  silk_hanfu: '古典交领舞裙',
  mandarin_suit: '竹节盘扣立领衫',
  chibi_tunic: '舞台翻领短裙',
  mecha_chassis: '几何机械装甲',
};

const HAIR_LABELS: Record<HairStyle, string> = {
  high_ponytail: '利落高马尾',
  short_layered: '层次短发',
  classic_bun: '盘发步摇',
  bob_bangs: '齐刘海波波头',
  twin_braids: '垂胸双麻花辫',
  mecha_crest: '几何阻尼天线',
};

const TOKEN_LABELS: Record<string, string> = {
  skin: '肤色',
  skinShadow: '暗部肤色',
  cheekBlush: '颊彩',
  sclera: '眼白',
  iris: '瞳色',
  lip: '唇色',
  hair: '发色',
  hairHighlight: '发丝高光',
  hairRibbon: '发带/玉饰',
  garmentPrimary: '主服装色',
  garmentSecondary: '辅服装色',
  garmentTrim: '滚边金线',
  inkSkin: '肤色墨线',
  inkGarment: '服装墨线',
  footwear: '鞋履',
};

function InspectorSection({
  title,
  meta,
  open,
  onToggle,
  children,
}: {
  title: string;
  meta?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-[var(--vd-border)]">
      <button
        type="button"
        onClick={onToggle}
        className="w-full h-10 px-4 flex items-center justify-between gap-2 text-left hover:bg-[var(--vd-surface-muted)]/60 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--vd-ink-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--vd-ink-muted)] shrink-0" />
          )}
          <span className="text-xs font-semibold text-[var(--vd-ink)] truncate">{title}</span>
        </div>
        {meta && (
          <span className="font-mono-tabular text-[11px] text-[var(--vd-ink-muted)] shrink-0">
            {meta}
          </span>
        )}
      </button>
      {open && <div className="px-4 pb-4 pt-1 space-y-3">{children}</div>}
    </section>
  );
}

interface CharacterInspectorPanelProps {
  activeRig: CharacterRigSpec;
  onSaveCustomCharacter: (rig: CharacterRigSpec) => Promise<CharacterRigSpec>;
  onOpenImport: () => void;
}

export function CharacterInspectorPanel({
  activeRig,
  onSaveCustomCharacter,
  onOpenImport,
}: CharacterInspectorPanelProps) {
  const isLayeredAsset = Boolean(activeRig.layered_svg_url);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [openSections, setOpenSections] = useState({
    colors: true,
    proportions: true,
    rules: true,
    extensions: false,
  });

  const [customName, setCustomName] = useState(`${activeRig.name} · 定制版`);
  const [customGarment, setCustomGarment] = useState<GarmentStyle>(
    activeRig.appearance?.garment ?? 'cropped_studio'
  );
  const [customHair, setCustomHair] = useState<HairStyle>(
    activeRig.appearance?.hairStyle ?? 'high_ponytail'
  );
  const [customPrimary, setCustomPrimary] = useState(activeRig.palette.primary);
  const [customSecondary, setCustomSecondary] = useState(activeRig.palette.secondary);
  const [customHairColor, setCustomHairColor] = useState(activeRig.palette.hair);
  const [customHandScale, setCustomHandScale] = useState(activeRig.appearance?.handScale ?? 1.15);
  const [isSavingCustom, setIsSavingCustom] = useState(false);

  useEffect(() => {
    setCustomName(`${activeRig.name.replace(/ · 定制版$/, '')} · 定制版`);
    setCustomGarment(activeRig.appearance?.garment ?? 'cropped_studio');
    setCustomHair(activeRig.appearance?.hairStyle ?? 'high_ponytail');
    setCustomPrimary(activeRig.palette.primary);
    setCustomSecondary(activeRig.palette.secondary);
    setCustomHairColor(activeRig.palette.hair);
    setCustomHandScale(activeRig.appearance?.handScale ?? 1.15);
  }, [activeRig]);

  const swatchEntries = useMemo(() => {
    const tokens = getCharacterColorTokens(activeRig.id);
    if (tokens) {
      return Object.entries(tokens).map(([key, hex]) => ({
        key,
        label: TOKEN_LABELS[key] ?? key,
        hex,
      }));
    }
    return [
      { key: 'skin', label: '肤色', hex: activeRig.palette.skin },
      { key: 'primary', label: '主服装色', hex: activeRig.palette.primary },
      { key: 'secondary', label: '辅服装色', hex: activeRig.palette.secondary },
      { key: 'accent', label: '饰品金线', hex: activeRig.palette.accent },
      { key: 'hair', label: '发色', hex: activeRig.palette.hair },
      { key: 'ink', label: '墨线', hex: activeRig.palette.ink },
      { key: 'footwear', label: '鞋履', hex: activeRig.palette.footwear },
    ];
  }, [activeRig.id, activeRig.palette]);

  const handleSaveCustomized = async () => {
    setIsSavingCustom(true);
    try {
      await onSaveCustomCharacter({
        ...activeRig,
        layered_svg_url: activeRig.layered_svg_url,
        id: `custom_${Date.now()}`,
        schema_version: CHARACTER_SCHEMA_VERSION,
        isCustom: true,
        name: customName.trim() || `${activeRig.name} · 定制版`,
        subtitle: `${GARMENT_LABELS[customGarment]} · ${HAIR_LABELS[customHair]}`,
        styleTag: '自定义造型',
        palette: {
          ...activeRig.palette,
          primary: customPrimary,
          secondary: customSecondary,
          hair: customHairColor,
        },
        appearance: {
          ...activeRig.appearance,
          garment: customGarment,
          hairStyle: customHair,
          handScale: customHandScale,
          showFaceDetails: customGarment !== 'mecha_chassis',
        },
      });
      setCustomizerOpen(false);
    } finally {
      setIsSavingCustom(false);
    }
  };

  const toggle = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="px-4 py-3.5 border-b border-[var(--vd-border)] space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold text-[var(--vd-ink)] truncate">
            {activeRig.name}
          </h2>
          <span className="font-mono-tabular text-[10px] text-[var(--vd-ink-muted)] shrink-0">
            {isLayeredAsset ? '2.5D 蒙皮' : '参数化 Rig'}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--vd-ink-muted)]">
          {activeRig.notes}
        </p>
      </div>

      <InspectorSection
        title="色彩与材质令牌"
        meta={`${swatchEntries.length} 项`}
        open={openSections.colors}
        onToggle={() => toggle('colors')}
      >
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {swatchEntries.map((item) => (
            <div key={item.key} className="flex items-center gap-2 min-w-0">
              <span
                style={{ backgroundColor: item.hex }}
                className="w-4 h-4 rounded-sm border border-black/15 shrink-0"
              />
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] text-[var(--vd-ink)] truncate">{item.label}</div>
                <div className="font-mono-tabular text-[10px] text-[var(--vd-ink-muted)] uppercase">
                  {item.hex}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-[var(--vd-border)]/70">
          <button
            type="button"
            onClick={() => setCustomizerOpen((v) => !v)}
            className="w-full h-8 px-2.5 rounded-md border border-[var(--vd-border)] bg-[var(--vd-canvas)] hover:bg-[var(--vd-surface-muted)] text-[11px] font-medium text-[var(--vd-ink)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-[var(--vd-ink-muted)]" />
            <span>{customizerOpen ? '收起换色定制' : '基于骨骼快速换色定制'}</span>
          </button>

          {customizerOpen && (
            <div className="mt-3 space-y-2.5 text-xs">
              {isLayeredAsset && (
                <p className="text-[11px] text-[var(--vd-warning)] leading-relaxed">
                  当前为原画 SVG 蒙皮资产，另存将生成同骨骼比例的参数化矢量变体。
                </p>
              )}
              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--vd-ink-muted)]">新角色名称</span>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md bg-[var(--vd-canvas)] border border-[var(--vd-border)] text-xs text-[var(--vd-ink)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-[var(--vd-ink-muted)] block">服装版型</span>
                  <Select
                    ariaLabel="选择服装版型"
                    className="w-full"
                    menuMinWidth={160}
                    value={customGarment}
                    onChange={(g) => setCustomGarment(g as GarmentStyle)}
                    options={[
                      { value: 'cropped_studio', label: GARMENT_LABELS.cropped_studio },
                      { value: 'silk_hanfu', label: GARMENT_LABELS.silk_hanfu },
                      { value: 'mandarin_suit', label: GARMENT_LABELS.mandarin_suit },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-[var(--vd-ink-muted)] block">发型首饰</span>
                  <Select
                    ariaLabel="选择发型设计"
                    className="w-full"
                    menuMinWidth={160}
                    value={customHair}
                    onChange={(h) => setCustomHair(h as HairStyle)}
                    options={[
                      { value: 'high_ponytail', label: HAIR_LABELS.high_ponytail },
                      { value: 'classic_bun', label: HAIR_LABELS.classic_bun },
                      { value: 'twin_braids', label: HAIR_LABELS.twin_braids },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-0.5">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--vd-ink-muted)]">
                  <input type="color" value={customPrimary} onChange={(e) => setCustomPrimary(e.target.value)} className="w-5 h-5 rounded border border-[var(--vd-border)] cursor-pointer" />
                  主色
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--vd-ink-muted)]">
                  <input type="color" value={customSecondary} onChange={(e) => setCustomSecondary(e.target.value)} className="w-5 h-5 rounded border border-[var(--vd-border)] cursor-pointer" />
                  辅色
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--vd-ink-muted)]">
                  <input type="color" value={customHairColor} onChange={(e) => setCustomHairColor(e.target.value)} className="w-5 h-5 rounded border border-[var(--vd-border)] cursor-pointer" />
                  发色
                </label>
              </div>

              <SliderField
                id="inspector-hand-scale"
                label="手型放大倍率"
                value={customHandScale}
                min={0.9}
                max={1.45}
                step={0.05}
                displayValue={`${customHandScale.toFixed(2)}x`}
                onChange={setCustomHandScale}
              />

              <Button variant="secondary" size="sm" className="w-full h-8 text-xs" disabled={isSavingCustom} onClick={handleSaveCustomized}>
                {isSavingCustom ? '保存中…' : '另存为新角色资产'}
              </Button>
            </div>
          )}
        </div>
      </InspectorSection>

      <InspectorSection title="骨骼与比例" meta={activeRig.retarget_profile} open={openSections.proportions} onToggle={() => toggle('proportions')}>
        <dl className="divide-y divide-[var(--vd-border)]/60 text-xs">
          {[
            ['头部半径', `${activeRig.proportions.headRadius} px`],
            ['躯干长度', `${activeRig.proportions.torsoHeight} px`],
            ['肩宽 / 髋宽', `${activeRig.proportions.shoulderWidth} / ${activeRig.proportions.hipWidth} px`],
            ['上肢总长', `${activeRig.proportions.upperArmLength + activeRig.proportions.forearmLength} px`],
            ['下肢总长', `${activeRig.proportions.thighLength + activeRig.proportions.shinLength} px`],
            ['手势清晰倍率', `${(activeRig.appearance?.handScale ?? 1.15).toFixed(2)}x`],
            ['弹簧刚度 / 阻尼', `${activeRig.spring.stiffness} / ${activeRig.spring.damping}`],
          ].map(([k, v]) => (
            <div key={k} className="py-1.5 flex items-center justify-between gap-3">
              <dt className="text-[var(--vd-ink-muted)]">{k}</dt>
              <dd className="font-mono-tabular font-medium text-[var(--vd-ink)]">{v}</dd>
            </div>
          ))}
        </dl>
      </InspectorSection>

      <InspectorSection title="层级与 2.5D 布料" open={openSections.rules} onToggle={() => toggle('rules')}>
        {activeRig.id === HE_RAN_MANIFEST.id && (
          <div className="grid grid-cols-2 gap-2 pb-2 mb-1 border-b border-[var(--vd-border)]/60 text-[11px]">
            <div>
              <div className="text-[var(--vd-ink-muted)]">前/后裙网格</div>
              <div className="font-mono-tabular font-medium text-[var(--vd-ink)]">
                {HE_RAN_MANIFEST.skirt.rowsFront}×{HE_RAN_MANIFEST.skirt.colsFront} / {HE_RAN_MANIFEST.skirt.rowsBack}×{HE_RAN_MANIFEST.skirt.colsBack}
              </div>
            </div>
            <div>
              <div className="text-[var(--vd-ink-muted)]">自然眨眼周期</div>
              <div className="font-mono-tabular font-medium text-[var(--vd-ink)]">
                {HE_RAN_MANIFEST.expression.blinkPeriodSec.toFixed(1)} s
              </div>
            </div>
          </div>
        )}
        <ul className="space-y-1.5 text-[11px] leading-relaxed text-[var(--vd-ink)]">
          {activeRig.zOrderRules.map((rule, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="font-mono-tabular text-[var(--vd-ink-muted)] shrink-0">0{i + 1}</span>
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </InspectorSection>

      <InspectorSection title="扩展槽位与导入" meta={activeRig.schema_version ?? CHARACTER_SCHEMA_VERSION} open={openSections.extensions} onToggle={() => toggle('extensions')}>
        <div className="divide-y divide-[var(--vd-border)]/60 text-[11px] max-h-48 overflow-y-auto">
          {SEMANTIC_LAYER_SLOTS.map((item) => (
            <div key={item.slot} className="py-1.5 flex items-center justify-between gap-2">
              <span className="font-mono-tabular text-[var(--vd-ink)] truncate">{item.label}</span>
              <span className="text-[var(--vd-ink-muted)] shrink-0">{item.required ? '必需' : '可选'}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <Button variant="secondary" size="sm" className="flex-1 h-8 text-xs" onClick={() => downloadTextFile(`${activeRig.id}.rig.json`, buildTemplateRigJson(activeRig))}>
            <Download className="w-3.5 h-3.5" />
            <span>导出 Rig</span>
          </Button>
          <Button variant="secondary" size="sm" className="flex-1 h-8 text-xs" onClick={onOpenImport}>
            <Upload className="w-3.5 h-3.5" />
            <span>导入资产</span>
          </Button>
        </div>
      </InspectorSection>
    </div>
  );
}
