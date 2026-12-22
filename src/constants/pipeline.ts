import type { PipelineStageId, PipelineStageStatuses } from '../types/pipeline';

export interface PipelineNodeDef {
  id: PipelineStageId;
  step: string;
  title: string;
  subtitle: string;
  optional: boolean;
  /** Node position on the normalized 1080x226 DAG canvas */
  x: number;
  y: number;
}

export interface PipelineEdgeDef {
  id: string;
  from: PipelineStageId;
  to: PipelineStageId;
  label?: string;
  dashed?: boolean;
}

export const PIPELINE_GRAPH_NODES: PipelineNodeDef[] = [
  {
    id: 'video',
    step: '01',
    title: '源视频输入',
    subtitle: '上传本地视频或选用样片',
    optional: true,
    x: 16,
    y: 74,
  },
  {
    id: 'pose',
    step: '02',
    title: '姿态识别提取',
    subtitle: 'MediaPipe 33点 + 可选手势',
    optional: true,
    x: 218,
    y: 20,
  },
  {
    id: 'vlm',
    step: '03',
    title: 'VLM 动作理解',
    subtitle: '段落强度与顿点事件',
    optional: true,
    x: 218,
    y: 126,
  },
  {
    id: 'motion',
    step: '04',
    title: '标准动作数据',
    subtitle: 'OneEuro 滤波 / Motion JSON',
    optional: false,
    x: 446,
    y: 20,
  },
  {
    id: 'retarget',
    step: '05',
    title: '角色驱动引擎',
    subtitle: '跨比例骨骼重定向 + 限位',
    optional: false,
    x: 668,
    y: 20,
  },
  {
    id: 'export',
    step: '06',
    title: '合成渲染输出',
    subtitle: 'FFmpeg MP4 / WebM / 归档',
    optional: false,
    x: 890,
    y: 20,
  },
];

export const PIPELINE_GRAPH_EDGES: PipelineEdgeDef[] = [
  { id: 'video-pose', from: 'video', to: 'pose', label: '视频帧' },
  { id: 'video-vlm', from: 'video', to: 'vlm', label: '关键帧', dashed: true },
  { id: 'pose-motion', from: 'pose', to: 'motion', label: 'RawPoseFrame[]' },
  { id: 'vlm-motion', from: 'vlm', to: 'motion', label: '语义闭环调优', dashed: true },
  { id: 'motion-retarget', from: 'motion', to: 'retarget', label: 'Motion v1.0' },
  { id: 'retarget-export', from: 'retarget', to: 'export', label: 'Vector Frames' },
];

export function getStatusDisplayLabel(status: PipelineStageStatuses[PipelineStageId]): string {
  switch (status) {
    case 'ready':
      return '已就绪';
    case 'running':
      return '执行中';
    case 'skipped':
      return '已旁路';
    case 'error':
      return '需处理';
    default:
      return '待运行';
  }
}
