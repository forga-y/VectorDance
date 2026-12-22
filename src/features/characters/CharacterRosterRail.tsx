import { Trash2, Upload } from 'lucide-react';
import { useMemo } from 'react';
import { getCharacterColorTokens } from '@vectordance/character-assets';
import { Button } from '../../components/ui/Button';
import type { CharacterRigSpec } from '../../types/character';

interface CharacterRosterRailProps {
  characters: CharacterRigSpec[];
  activeRigId: string;
  onSelect: (id: string) => void;
  onDeleteCustom: (id: string) => Promise<void>;
  onOpenImport: () => void;
}

export function CharacterRosterRail({
  characters,
  activeRigId,
  onSelect,
  onDeleteCustom,
  onOpenImport,
}: CharacterRosterRailProps) {
  const { layeredChars, proceduralChars, customChars } = useMemo(() => {
    const layered: CharacterRigSpec[] = [];
    const procedural: CharacterRigSpec[] = [];
    const custom: CharacterRigSpec[] = [];
    for (const c of characters) {
      if (c.isCustom) custom.push(c);
      else if (c.layered_svg_url) layered.push(c);
      else procedural.push(c);
    }
    return { layeredChars: layered, proceduralChars: procedural, customChars: custom };
  }, [characters]);

  const renderGroup = (title: string, items: CharacterRigSpec[]) => {
    if (items.length === 0) return null;
    return (
      <div className="py-2">
        <div className="px-4 py-1.5 text-[11px] font-medium text-[var(--vd-ink-muted)] tracking-wide">
          {title}
        </div>
        <div className="divide-y divide-[var(--vd-border)]/50">
          {items.map((char) => {
            const active = char.id === activeRigId;
            const tokens = getCharacterColorTokens(char.id);
            const swatches = tokens
              ? [tokens.skin, tokens.garmentPrimary, tokens.garmentSecondary, tokens.garmentTrim]
              : [char.palette.skin, char.palette.primary, char.palette.secondary, char.palette.accent];

            return (
              <div
                key={char.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(char.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(char.id);
                  }
                }}
                className={`group relative px-4 py-3 border-l-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-l-[var(--vd-accent)] bg-[var(--vd-accent-soft)]/55'
                    : 'border-l-transparent hover:bg-[var(--vd-surface-muted)]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className={`text-[13px] font-semibold truncate ${
                        active ? 'text-[var(--vd-ink)]' : 'text-[var(--vd-ink)]/90'
                      }`}
                    >
                      {char.name}
                    </div>
                    <div className="text-[11px] text-[var(--vd-ink-muted)] mt-0.5 truncate">
                      {char.styleTag} · {char.retarget_profile}
                    </div>
                  </div>
                  {char.isCustom && (
                    <button
                      type="button"
                      aria-label={`删除自定义角色 ${char.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustom(char.id);
                      }}
                      className="p-1 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-danger)] opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 mt-2">
                  {swatches.map((hex, i) => (
                    <span
                      key={`${char.id}-sw-${i}`}
                      style={{ backgroundColor: hex }}
                      className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                      title={hex}
                    />
                  ))}
                  <span className="ml-1 text-[10px] font-mono-tabular text-[var(--vd-ink-muted)] truncate">
                    {char.layered_svg_url ? '2.5D 蒙皮' : '矢量精修'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="角色资产清单"
      className="hidden md:flex w-[240px] lg:w-[252px] xl:w-[268px] shrink-0 h-full border-r border-[var(--vd-border)] bg-[var(--vd-surface)] flex-col overflow-hidden"
    >
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--vd-border)]">
        {renderGroup('原画分层蒙皮角色', layeredChars)}
        {renderGroup('参数化精修角色', proceduralChars)}
        {renderGroup('自定义导入角色', customChars)}
      </div>

      <div className="shrink-0 p-3 border-t border-[var(--vd-border)] bg-[var(--vd-surface)]">
        <Button
          variant="secondary"
          size="sm"
          className="w-full h-8 text-xs whitespace-nowrap"
          onClick={onOpenImport}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>导入角色 (JSON/SVG)</span>
        </Button>
      </div>
    </aside>
  );
}
