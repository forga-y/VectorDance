export interface DancePhase {
  name: string;
  start: number;
  end: number;
  intensity: 'low' | 'medium' | 'high';
  note: string;
}

export interface DanceEvent {
  t: number;
  type: string;
  description: string;
}

export interface VlmDanceAnalysis {
  styleLabel: string;
  tempoEstimateBpm: number;
  summary: string;
  phases: DancePhase[];
  events: DanceEvent[];
  occlusionNotes: string[];
  retargetingAdvice: string;
}
