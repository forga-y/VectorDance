import { useCallback, useEffect, useRef } from 'react';
import { StudioLayout } from '../components/layouts/StudioLayout';
import { RenderExportDialog } from '../features/export/RenderExportDialog';
import { useDismissibleTips } from '../hooks/useDismissibleTips';
import { useMotionPipeline } from '../hooks/useMotionPipeline';
import { useTimelinePlayback } from '../hooks/useTimelinePlayback';
import { ArchitecturePage } from '../pages/ArchitecturePage';
import { CharacterLibraryPage } from '../pages/CharacterLibraryPage';
import { MotionLabPage } from '../pages/MotionLabPage';
import { StudioPage } from '../pages/StudioPage';
import { useUiStore } from '../stores/useUiStore';
import type { AppPage, MotionLabTab } from '../types/pipeline';

export function AppShell() {
  const activePage = useUiStore((s) => s.activePage);
  const motionLabTab = useUiStore((s) => s.motionLabTab);
  const exportOpen = useUiStore((s) => s.exportDialogOpen);
  const setActivePage = useUiStore((s) => s.setActivePage);
  const setMotionLabTab = useUiStore((s) => s.setMotionLabTab);
  const setExportOpen = useUiStore((s) => s.setExportDialogOpen);

  const pipeline = useMotionPipeline();
  const playback = useTimelinePlayback(pipeline.sourceDuration);
  const tips = useDismissibleTips();
  const stageSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (pipeline.runVersion > 0) {
      playback.seek(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipeline.runVersion]);

  const handleNavigate = useCallback(
    (page: AppPage, tab?: MotionLabTab) => {
      setActivePage(page, tab);
    },
    [setActivePage]
  );

  const activeFrames = pipeline.activeFrames;

  return (
    <StudioLayout
      activePage={activePage}
      onNavigate={(p) => handleNavigate(p)}
      onOpenExport={() => setExportOpen(true)}
    >
      {activePage === 'studio' && (
        <StudioPage
          pipeline={pipeline}
          playback={playback}
          tips={tips}
          svgRef={stageSvgRef}
          onNavigate={handleNavigate}
          onOpenExport={() => setExportOpen(true)}
        />
      )}

      {activePage === 'motion-lab' && (
        <MotionLabPage
          pipeline={pipeline}
          tips={tips}
          activeTab={motionLabTab}
          onChangeTab={setMotionLabTab}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'characters' && (
        <CharacterLibraryPage
          pipeline={pipeline}
          tips={tips}
          onNavigate={handleNavigate}
        />
      )}

      {activePage === 'architecture' && (
        <ArchitecturePage pipeline={pipeline} tips={tips} />
      )}

      <RenderExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        rig={pipeline.activeCharacter}
        frames={activeFrames}
        motionData={pipeline.motionData}
        duration={pipeline.sourceDuration}
        backendHealth={pipeline.backendHealth}
        svgElement={stageSvgRef.current}
      />
    </StudioLayout>
  );
}
