import type { AppPage } from '../types/pipeline';

export interface NavItemDef {
  id: AppPage;
  label: string;
}

export const STUDIO_NAV_ITEMS: NavItemDef[] = [
  { id: 'studio', label: '工作台' },
  { id: 'motion-lab', label: '动作数据' },
  { id: 'characters', label: '角色模板' },
  { id: 'architecture', label: '系统架构' },
];
