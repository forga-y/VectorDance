import type { GuideTipItem } from '../types/ui';

export const GUIDE_TIPS: Record<string, GuideTipItem> = {
  studio_pipeline: {
    id: 'studio_pipeline',
    title: '核心链路分离原则',
    body: '左画布采集姿态与动作语义，中间生成独立于引擎的 Motion Data v1.0，右画布由 SVG 角色引擎实时驱动。更换右侧角色无需重新分析视频。',
    context: 'studio',
  },
  motion_vfr: {
    id: 'motion_vfr',
    title: '为何以时间戳而非固定 FPS 为基准',
    body: '真实舞蹈视频常为可变帧率（VFR）。Motion Data 以精确秒级时间戳 t 记录姿态并标记转折关键帧，与具体角色引擎解耦存储，可随时载入工作台驱动任意角色。',
    context: 'motion-lab',
  },
  character_retarget: {
    id: 'character_retarget',
    title: '独立角色规范与内置标准动作自检',
    body: '角色模板遵循 vd-character-rig/1.0 协议，右侧可直接使用内置手势、脚尖与 360° 转身测试动作校验体型与遮挡层级，无需依赖工作台当前舞蹈数据。',
    context: 'characters',
  },
  arch_blueprint: {
    id: 'arch_blueprint',
    title: 'VLM 与 Pose 模型各司其职',
    body: 'Pose 模型负责逐帧测量关节位置与置信度，VLM 仅负责识别动作阶段、重拍事件与遮挡风险，程序在中间层完成归一化与角度求解。',
    context: 'architecture',
  },
};
