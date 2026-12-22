import { AlertCircle, CheckCircle2, Download, FileCode2, FileJson, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { apiClient } from '../../lib/apiClient';
import {
  buildTemplateLayeredSvg,
  buildTemplateRigJson,
  CHARACTER_SCHEMA_VERSION,
  parseStructuredRigSvg,
  validateCharacterRigPackage,
} from '../../lib/characterSchema';
import type { CharacterRigSpec, RigValidationResult } from '../../types/character';
import { downloadTextFile } from '../../utils/formatters';

interface CharacterImportPanelProps {
  activeRig: CharacterRigSpec;
  onImportComplete: (rig: CharacterRigSpec) => Promise<CharacterRigSpec>;
}

export function CharacterImportPanel({
  activeRig,
  onImportComplete,
}: CharacterImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [validation, setValidation] = useState<RigValidationResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setSaveSuccess(null);
    setSaveError(null);
    setFileName(file.name);
    const text = await file.text();

    let result: RigValidationResult;
    if (file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml') {
      result = parseStructuredRigSvg(text, file.name);
    } else {
      try {
        const parsed = JSON.parse(text);
        result = validateCharacterRigPackage(parsed);
      } catch {
        result = {
          valid: false,
          issues: [{ level: 'error', field: 'json', message: '无法解析 JSON 文件语法' }],
          detectedSlots: [],
        };
      }
    }

    // Run backend schema verification if frontend check passes
    if (result.valid && result.rig) {
      try {
        const pyReport = await apiClient.validateCharacterRig(result.rig);
        if (!pyReport.valid) {
          result = {
            ...result,
            valid: false,
            issues: [
              ...result.issues,
              ...pyReport.issues.map((i) => ({
                level: i.level,
                field: i.field,
                message: `[Python Schema] ${i.message}`,
              })),
            ],
          };
        }
      } catch {
        // Non-blocking if backend temporarily unavailable
      }
    }

    setValidation(result);
  };

  const handleCommitImport = async () => {
    if (!validation?.valid || !validation.rig) return;
    setIsSubmitting(true);
    setSaveError(null);
    try {
      const saved = await onImportComplete(validation.rig);
      setSaveSuccess(`已通过 Schema 校验并导入角色「${saved.name}」，可直接驱动工作台动画。`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '导入角色失败');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--vd-ink)]">
            导入自定义角色（{CHARACTER_SCHEMA_VERSION} / 结构化 SVG）
          </h3>
          <p className="text-xs text-[var(--vd-ink-muted)] mt-0.5">
            任意平铺 SVG 无法自动绑定骨骼；请上传符合 Schema 的角色包或含 #vd-head / #vd-torso 语义图层的 SVG。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => downloadTextFile('character_rig_template.json', buildTemplateRigJson(activeRig))}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>JSON 模板</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => downloadTextFile('character_rig_layered_template.svg', buildTemplateLayeredSvg(), 'image/svg+xml')}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>分层 SVG 模板</span>
          </Button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className={`p-5 rounded-lg border border-dashed text-center transition-colors ${
          dragActive
            ? 'border-[var(--vd-accent)] bg-[var(--vd-accent-soft)]'
            : 'border-[var(--vd-border)] bg-[var(--vd-canvas)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.svg,application/json,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <p className="text-xs text-[var(--vd-ink)] font-medium">
          {fileName ? `已读取文件：${fileName}` : '拖拽 .json 角色配置或分层 .svg 文件至此'}
        </p>
        <p className="text-[11px] text-[var(--vd-ink-muted)] mt-1">
          自动执行路径 XSS 清洗、骨骼比例边界检查与 12 自由度限位校验
        </p>
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" />
            <span>选择角色文件 (.json / .svg)</span>
          </Button>
        </div>
      </div>

      {/* Validation Diagnostics */}
      {validation && (
        <div className="p-4 rounded-lg border border-[var(--vd-border)] bg-[var(--vd-canvas)] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {validation.valid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[var(--vd-success)] shrink-0" />
                  <span className="text-[var(--vd-ink)]">
                    校验通过 · {validation.rig?.name}
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-[var(--vd-danger)] shrink-0" />
                  <span className="text-[var(--vd-danger)]">Schema 校验未通过</span>
                </>
              )}
            </div>

            {validation.detectedSlots.length > 0 && (
              <span className="font-mono-tabular text-[11px] text-[var(--vd-ink-muted)]">
                槽位：{validation.detectedSlots.join(', ')}
              </span>
            )}
          </div>

          {validation.issues.length > 0 && (
            <ul className="space-y-1.5 text-xs">
              {validation.issues.map((issue, idx) => (
                <li
                  key={idx}
                  className={
                    issue.level === 'error' ? 'text-[var(--vd-danger)]' : 'text-[var(--vd-warning)]'
                  }
                >
                  <span className="font-mono-tabular">[{issue.field}]</span> {issue.message}
                </li>
              ))}
            </ul>
          )}

          {validation.valid && validation.rig && (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--vd-border)]">
              <span className="text-[11px] text-[var(--vd-ink-muted)]">
                策略 {validation.rig.retarget_profile} · 躯干 {validation.rig.proportions.torsoHeight}px · 手型倍率{' '}
                {(validation.rig.appearance?.handScale ?? 1.15).toFixed(2)}x
              </span>
              <Button
                variant="primary"
                size="sm"
                disabled={isSubmitting}
                onClick={handleCommitImport}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isSubmitting ? '保存中…' : '导入并应用角色'}</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {saveSuccess && (
        <p className="text-xs text-[var(--vd-success)] font-medium">{saveSuccess}</p>
      )}
      {saveError && (
        <p className="text-xs text-[var(--vd-danger)] font-medium">{saveError}</p>
      )}
    </div>
  );
}
