import { CharacterBlueprintView } from '../features/characters/CharacterBlueprintView';
import type { useDismissibleTips } from '../hooks/useDismissibleTips';
import type { useMotionPipeline } from '../hooks/useMotionPipeline';
import type { AppPage, MotionLabTab } from '../types/pipeline';

interface CharacterLibraryPageProps {
  pipeline: ReturnType<typeof useMotionPipeline>;
  tips: ReturnType<typeof useDismissibleTips>;
  onNavigate: (page: AppPage, tab?: MotionLabTab) => void;
}

export function CharacterLibraryPage({
  pipeline,
  onNavigate,
}: CharacterLibraryPageProps) {
  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden bg-[var(--vd-canvas)]">
      <CharacterBlueprintView
        characters={pipeline.availableCharacters}
        selectedCharacterId={pipeline.selectedCharacterId}
        onSelectAndUse={pipeline.setSelectedCharacterId}
        onSaveCustomCharacter={pipeline.saveCustomCharacter}
        onDeleteCustomCharacter={pipeline.deleteCustomCharacter}
        onNavigate={onNavigate}
      />
    </div>
  );
}
