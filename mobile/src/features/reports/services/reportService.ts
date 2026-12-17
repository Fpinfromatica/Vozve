import { supabase } from '../../../core/supabase';
import type {
  CreateReportInput,
  CreatedReport,
  Report,
  ReportCategoryId,
} from '../types';

const REPORT_COLUMNS =
  'id, author_id, author_alias, author_is_verified, category, title, description, location, photo_url, status, risk_score, risk_reasons, confirmations_count, flags_count, created_at, updated_at';

type ReportRow = Omit<Report, 'confirmedByUser' | 'flaggedByUser'>;

export async function getCurrentUserId(): Promise<string | null> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw error;
  return user?.id ?? null;
}

export async function fetchPublishedReports(
  category: ReportCategoryId | 'all' = 'all',
): Promise<Report[]> {
  let query = supabase
    .from('reports')
    .select(REPORT_COLUMNS)
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(50);

  if (category !== 'all') {
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) throw error;

  const rows = (data ?? []) as ReportRow[];
  const userId = await getCurrentUserId();

  if (!userId || rows.length === 0) {
    return rows.map((row) => ({
      ...row,
      confirmedByUser: false,
      flaggedByUser: false,
    }));
  }

  const reportIds = rows.map((row) => row.id);
  const [confirmationsResult, flagsResult] = await Promise.all([
    supabase
      .from('report_confirmations')
      .select('report_id')
      .eq('user_id', userId)
      .in('report_id', reportIds),
    supabase
      .from('report_flags')
      .select('report_id')
      .eq('user_id', userId)
      .in('report_id', reportIds),
  ]);

  if (confirmationsResult.error) throw confirmationsResult.error;
  if (flagsResult.error) throw flagsResult.error;

  const confirmedIds = new Set(
    (confirmationsResult.data ?? []).map((item) => item.report_id as string),
  );
  const flaggedIds = new Set(
    (flagsResult.data ?? []).map((item) => item.report_id as string),
  );

  return rows.map((row) => ({
    ...row,
    confirmedByUser: confirmedIds.has(row.id),
    flaggedByUser: flaggedIds.has(row.id),
  }));
}

export async function createReport(
  input: CreateReportInput,
): Promise<CreatedReport> {
  const userId = await getCurrentUserId();
  if (!userId) {
    throw new Error('Debes iniciar sesión para publicar un reporte.');
  }

  const { data, error } = await supabase
    .from('reports')
    .insert({
      author_id: userId,
      category: input.category,
      title: input.title.trim(),
      description: input.description.trim(),
      location: input.location.trim(),
    })
    .select('id, status, risk_score, risk_reasons, created_at')
    .single();

  if (error) throw error;
  return data as CreatedReport;
}

export async function setReportConfirmation(
  reportId: string,
  confirmed: boolean,
): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) {
    throw new Error('Debes iniciar sesión para confirmar un reporte.');
  }

  if (confirmed) {
    const { error } = await supabase.from('report_confirmations').insert({
      report_id: reportId,
      user_id: userId,
    });
    // 23505 = ya existía esa confirmación; el estado deseado ya se cumple.
    if (error && error.code !== '23505') throw error;
    return;
  }

  const { error } = await supabase
    .from('report_confirmations')
    .delete()
    .eq('report_id', reportId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function flagReport(reportId: string): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) {
    throw new Error('Debes iniciar sesión para denunciar un reporte.');
  }

  const { error } = await supabase.from('report_flags').insert({
    report_id: reportId,
    user_id: userId,
    reason: 'posible_noticia_falsa',
  });
  // 23505 = este usuario ya había denunciado el reporte.
  if (error && error.code !== '23505') throw error;
}

export function subscribeToReportChanges(onChange: () => void) {
  const channel = supabase
    .channel('vozve-reports-feed')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'reports' },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
