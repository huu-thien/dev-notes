import { Boxes, Cloud, Code2, Database, GraduationCap, Layers, MonitorSmartphone, Server, type LucideIcon } from 'lucide-react';

export const TOPICS: Record<string, { icon: LucideIcon; color: string }> = {
  '01-fundamentals': { icon: Boxes, color: '#8b5cf6' },
  '02-languages': { icon: Code2, color: '#f59e0b' },
  '03-frontend': { icon: MonitorSmartphone, color: '#ec4899' },
  '04-backend': { icon: Server, color: '#10b981' },
  '05-database': { icon: Database, color: '#3b82f6' },
  '06-architecture': { icon: Layers, color: '#ef4444' },
  '07-devops-cloud': { icon: Cloud, color: '#06b6d4' },
  '08-certification': { icon: GraduationCap, color: '#f97316' },
};
