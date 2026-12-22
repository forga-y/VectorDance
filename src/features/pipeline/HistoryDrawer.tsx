import { Clock, FileJson, Film, FolderOpen, Plus, Trash2, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import type { StudioProjectRecord } from '../../types/pipeline';

interface HistoryDrawerProps {
  open: boolean;
  records: StudioProjectRecord[];
  onClose: () => void;
  onLoadRecord: (proj: StudioProjectRecord) => void;
  onDeleteRecord: (id: string) => void;
  onStartNewBlank: () => void;
}

function formatRecordTime(ts: number): string {
  if (!ts) return '刚刚';
  try {
    return new Date(ts * 1000).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '最近';
  }
}

function sourceBadgeLabel(src?: string): string {
  if (src === 'uploaded_video') return '上传视频提取';
  if (src === 'imported_json') return 'Motion JSON 直驱';
  return '实测/样片流程';
}

export function HistoryDrawer({
  open,
  records,
  onClose,
  onLoadRecord,
  onDeleteRecord,
  onStartNewBlank,
}: HistoryDrawerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="管线运行历史记录"
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full bg-[var(--vd-surface)] border-l border-[var(--vd-border)] flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--vd-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[var(--vd-accent)]" />
            <h2 className="text-sm font-semibold text-[var(--vd-ink)]">
              运行与资产历史记录 ({records.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭历史记录"
            className="p-1.5 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-ink)] hover:bg-[var(--vd-surface-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[var(--vd-border)] bg-[var(--vd-canvas)]/60 flex items-center justify-between gap-3 text-xs">
          <span className="text-[var(--vd-ink-muted)]">
            每次上传新视频或导入 JSON 都会自动归档标准 Motion Data，可随时载入重新驱动任意角色。
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onStartNewBlank();
              onClose();
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建空白</span>
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--vd-border)]">
          {records.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-[var(--vd-ink-muted)]/50 mx-auto" />
              <p className="text-sm font-medium text-[var(--vd-ink)]">暂无历史运行记录</p>
              <p className="text-xs text-[var(--vd-ink-muted)]">
                上传舞蹈视频、导入 Motion Data JSON 或点击「保存到历史」后，记录会保留在这里。
              </p>
            </div>
          ) : (
            records.map((rec) => {
              const framesCount = rec.frame_count ?? rec.motion_data?.frames?.length ?? 0;
              const dur = rec.source_duration || rec.motion_data?.source?.duration || 0;
              return (
                <div key={rec.id} className="px-5 py-3.5 hover:bg-[var(--vd-canvas)]/60 transition-colors space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--vd-ink)] truncate">
                        {rec.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--vd-ink-muted)] mt-1">
                        <span className="inline-flex items-center gap-1">
                          {rec.source_type === 'imported_json' ? (
                            <FileJson className="w-3 h-3" />
                          ) : (
                            <Film className="w-3 h-3" />
                          )}
                          {sourceBadgeLabel(rec.source_type)}
                        </span>
                        <span>·</span>
                        <span className="font-mono-tabular">{framesCount} 帧</span>
                        {dur > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono-tabular">{dur.toFixed(1)}s</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{formatRecordTime(rec.updated_at)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label={`删除 ${rec.name}`}
                      className="p-1.5 rounded-md text-[var(--vd-ink-muted)] hover:text-[var(--vd-danger)] hover:bg-[var(--vd-surface-muted)] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        onLoadRecord(rec);
                        onClose();
                      }}
                    >
                      载入并驱动角色
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
