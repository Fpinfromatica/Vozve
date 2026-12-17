export type ReportCategoryId =
  | 'luz'
  | 'agua'
  | 'gasolina'
  | 'internet'
  | 'vialidad'
  | 'noticias'
  | 'seguridad';

export type ReportStatus = 'published' | 'held' | 'removed';

export interface ReportCategory {
  id: ReportCategoryId;
  label: string;
  icon: string;
  color: string;
}

export const REPORT_CATEGORIES: ReportCategory[] = [
  { id: 'luz', label: 'Electricidad', icon: '⚡', color: '#facc15' },
  { id: 'agua', label: 'Agua Potable', icon: '💧', color: '#38bdf8' },
  { id: 'gasolina', label: 'Combustible', icon: '⛽', color: '#f97316' },
  { id: 'internet', label: 'Telecom / CANTV', icon: '🌐', color: '#a78bfa' },
  { id: 'vialidad', label: 'Vialidad', icon: '🚗', color: '#f472b6' },
  { id: 'noticias', label: 'Noticias', icon: '📰', color: '#eab308' },
  { id: 'seguridad', label: 'Seguridad', icon: '🛡️', color: '#ef4444' },
];

export function getReportCategory(category: string): ReportCategory {
  return (
    REPORT_CATEGORIES.find((item) => item.id === category) ?? {
      id: 'noticias',
      label: 'Noticias',
      icon: '📰',
      color: '#eab308',
    }
  );
}

export interface Report {
  id: string;
  author_id: string;
  author_alias: string;
  author_is_verified: boolean;
  category: ReportCategoryId;
  title: string;
  description: string;
  location: string;
  photo_url: string | null;
  status: ReportStatus;
  risk_score: number;
  risk_reasons: string[];
  confirmations_count: number;
  flags_count: number;
  created_at: string;
  updated_at: string;
  confirmedByUser: boolean;
  flaggedByUser: boolean;
}

export interface CreateReportInput {
  category: ReportCategoryId;
  title: string;
  description: string;
  location: string;
}

export type CreatedReport = Pick<
  Report,
  'id' | 'status' | 'risk_score' | 'risk_reasons' | 'created_at'
>;
