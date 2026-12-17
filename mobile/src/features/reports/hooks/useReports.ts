import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchPublishedReports,
  flagReport,
  getCurrentUserId,
  setReportConfirmation,
  subscribeToReportChanges,
} from '../services/reportService';
import type { Report, ReportCategoryId } from '../types';

export function useReports(category: ReportCategoryId | 'all') {
  const [reports, setReports] = useState<Report[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const categoryRef = useRef(category);
  categoryRef.current = category;

  const load = useCallback(async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
    if (mode === 'initial') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);

    try {
      const [nextReports, userId] = await Promise.all([
        fetchPublishedReports(categoryRef.current),
        getCurrentUserId(),
      ]);
      setReports(nextReports);
      setCurrentUserId(userId);
      setError(null);
    } catch {
      setError(
        'No pudimos cargar los reportes. Revisa tu conexión y que la migración de Supabase esté aplicada.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load('initial');
  }, [category, load]);

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeToReportChanges(() => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        void load('silent');
      }, 400);
    });

    return () => {
      if (timeout) clearTimeout(timeout);
      unsubscribe();
    };
  }, [load]);

  const refresh = useCallback(async () => {
    await load('refresh');
  }, [load]);

  const toggleConfirmation = useCallback(async (report: Report) => {
    const nextConfirmed = !report.confirmedByUser;
    setBusyReportId(report.id);
    try {
      await setReportConfirmation(report.id, nextConfirmed);
      setReports((previous) =>
        previous.map((item) =>
          item.id === report.id
            ? {
                ...item,
                confirmedByUser: nextConfirmed,
                confirmations_count: Math.max(
                  0,
                  item.confirmations_count + (nextConfirmed ? 1 : -1),
                ),
              }
            : item,
        ),
      );
    } finally {
      setBusyReportId(null);
    }
  }, []);

  const flag = useCallback(async (report: Report) => {
    setBusyReportId(report.id);
    try {
      await flagReport(report.id);
      setReports((previous) =>
        previous.map((item) =>
          item.id === report.id
            ? {
                ...item,
                flaggedByUser: true,
                flags_count: item.flags_count + (item.flaggedByUser ? 0 : 1),
              }
            : item,
        ),
      );
    } finally {
      setBusyReportId(null);
    }
  }, []);

  return {
    reports,
    currentUserId,
    loading,
    refreshing,
    error,
    busyReportId,
    load,
    refresh,
    toggleConfirmation,
    flag,
  };
}
