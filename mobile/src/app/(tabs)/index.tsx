import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { supabase } from '../../core/supabase';
import { useReports } from '../../features/reports/hooks/useReports';
import {
  getReportCategory,
  REPORT_CATEGORIES,
  type Report,
  type ReportCategoryId,
} from '../../features/reports/types';

type Profile = {
  alias?: string | null;
  is_verified?: boolean | null;
} | null;

function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';

  const diffMinutes = Math.max(
    0,
    Math.floor((Date.now() - date.getTime()) / 60000),
  );
  if (diffMinutes < 1) return 'Ahora';
  if (diffMinutes < 60) return `Hace ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `Hace ${diffDays} d`;

  return date.toLocaleDateString('es-VE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function FeedScreen() {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState<
    ReportCategoryId | 'all'
  >('all');
  const [profile, setProfile] = useState<Profile>(null);
  const firstFocusRef = useRef(true);

  const {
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
  } = useReports(selectedCategory);

  const loadProfile = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setProfile(null);
        return;
      }

      const { data } = await supabase
        .from('profiles')
        .select('alias, is_verified')
        .eq('id', user.id)
        .maybeSingle();

      setProfile(
        data ?? {
          alias: user.email?.split('@')[0] ?? 'Ciudadano',
          is_verified: false,
        },
      );
    } catch {
      // El feed puede seguir funcionando aunque el perfil no cargue.
      setProfile(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      void load('silent');
    }, [load, loadProfile]),
  );

  const requireLogin = () => {
    Alert.alert(
      'Inicia sesión',
      'Necesitas una cuenta para confirmar o denunciar reportes.',
      [
        { text: 'Ahora no', style: 'cancel' },
        {
          text: 'Iniciar sesión',
          onPress: () => router.push('/(auth)/login' as any),
        },
      ],
    );
  };

  const handleToggleConfirmation = async (report: Report) => {
    if (!currentUserId) {
      requireLogin();
      return;
    }
    try {
      await toggleConfirmation(report);
    } catch {
      Alert.alert(
        'No se pudo guardar',
        'Revisa tu conexión e inténtalo otra vez.',
      );
    }
  };

  const handleFlag = (report: Report) => {
    if (!currentUserId) {
      requireLogin();
      return;
    }
    if (report.flaggedByUser) return;

    Alert.alert(
      'Denunciar reporte',
      '¿Quieres denunciar este reporte como posible noticia falsa? Con 3 denuncias de usuarios distintos se retirará del feed para revisión.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Denunciar',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await flag(report);
                Alert.alert(
                  'Denuncia registrada',
                  'Gracias. Tu denuncia quedó guardada.',
                );
                void load('silent');
              } catch {
                Alert.alert(
                  'No se pudo denunciar',
                  'Revisa tu conexión e inténtalo otra vez.',
                );
              }
            })();
          },
        },
      ],
    );
  };

  const categories = [
    { id: 'all' as const, label: 'Todos', icon: '🇻🇪' },
    ...REPORT_CATEGORIES,
  ];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#020617" />

      <View style={styles.topHeader}>
        <View>
          <Text style={styles.logoTitle}>VOZVE</Text>
          <Text style={styles.logoSubtitle}>Venezuela en vivo</Text>
        </View>

        <View style={styles.verifiedTag}>
          <Text style={styles.verifiedTagText}>
            {profile?.is_verified ? '✓ Verificado' : '🛡️ Ciudadano'}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor="#eab308"
          />
        }
      >
        <View style={styles.userBanner}>
          <View style={styles.userBannerLeft}>
            <Text style={styles.userGreeting}>
              Hola,{' '}
              <Text style={styles.userAlias}>
                @{profile?.alias || 'Ciudadano'}
              </Text>
            </Text>
            <Text style={styles.userSub}>
              Reportes reales de la comunidad • Filtro antifake activo
            </Text>
          </View>
          <TouchableOpacity
            style={styles.btnCreateMini}
            activeOpacity={0.8}
            onPress={() => router.push('/(tabs)/report' as any)}
          >
            <Text style={styles.btnCreateMiniText}>+ Reportar</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.filterTitle}>NOTICIAS E INCIDENCIAS</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filtersScroll}
        >
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setSelectedCategory(cat.id)}
                style={[
                  styles.filterChip,
                  isSelected && styles.filterChipActive,
                ]}
                activeOpacity={0.8}
              >
                <Text style={styles.filterIcon}>{cat.icon}</Text>
                <Text
                  style={[
                    styles.filterText,
                    isSelected && styles.filterTextActive,
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.reportsHeader}>
          <Text style={styles.reportsTitle}>
            INCIDENCIAS EN CURSO ({reports.length})
          </Text>
          <Text style={styles.liveIndicator}>🟢 Actualizado</Text>
        </View>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color="#eab308" size="large" />
            <Text style={styles.stateText}>Cargando reportes reales…</Text>
          </View>
        ) : error ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateTitle}>No pudimos cargar el feed</Text>
            <Text style={styles.stateText}>{error}</Text>
            <TouchableOpacity
              style={styles.btnRetry}
              activeOpacity={0.8}
              onPress={() => void load('initial')}
            >
              <Text style={styles.btnRetryText}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        ) : reports.length === 0 ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateTitle}>Todavía no hay reportes aquí</Text>
            <Text style={styles.stateText}>
              Cuando la comunidad publique reportes reales en esta categoría,
              aparecerán en este feed.
            </Text>
            <TouchableOpacity
              style={styles.btnRetry}
              activeOpacity={0.8}
              onPress={() => router.push('/(tabs)/report' as any)}
            >
              <Text style={styles.btnRetryText}>Crear el primer reporte</Text>
            </TouchableOpacity>
          </View>
        ) : (
          reports.map((item) => {
            const category = getReportCategory(item.category);
            const isOwnReport = currentUserId === item.author_id;
            const isBusy = busyReportId === item.id;

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View
                    style={[
                      styles.categoryBadge,
                      { borderColor: category.color },
                    ]}
                  >
                    <Text
                      style={[styles.categoryText, { color: category.color }]}
                    >
                      {category.icon} {category.label}
                    </Text>
                  </View>
                  <Text style={styles.timeText}>
                    {formatRelativeTime(item.created_at)}
                  </Text>
                </View>

                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc}>{item.description}</Text>
                <Text style={styles.cardLocation}>📍 {item.location}</Text>

                <View style={styles.cardFooter}>
                  <View style={styles.authorBox}>
                    <Text style={styles.authorText}>
                      Por @{item.author_alias || 'Ciudadano'}
                    </Text>
                    {item.author_is_verified && (
                      <Text style={styles.verifiedCheck}> ✓</Text>
                    )}
                  </View>

                  {isOwnReport ? (
                    <Text style={styles.ownReportText}>Tu reporte</Text>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.btnConfirm,
                        item.confirmedByUser && styles.btnConfirmed,
                        isBusy && styles.btnDisabled,
                      ]}
                      activeOpacity={0.8}
                      disabled={isBusy}
                      onPress={() => void handleToggleConfirmation(item)}
                    >
                      <Text
                        style={[
                          styles.btnConfirmText,
                          item.confirmedByUser && styles.btnConfirmedText,
                        ]}
                      >
                        {item.confirmedByUser
                          ? '✓ Confirmado por ti'
                          : '👍 A mí también me pasa'}{' '}
                        ({item.confirmations_count})
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {!isOwnReport && (
                  <TouchableOpacity
                    style={styles.btnFlag}
                    activeOpacity={0.8}
                    disabled={isBusy || item.flaggedByUser}
                    onPress={() => handleFlag(item)}
                  >
                    <Text
                      style={[
                        styles.btnFlagText,
                        item.flaggedByUser && styles.btnFlaggedText,
                      ]}
                    >
                      {item.flaggedByUser
                        ? '✓ Denuncia registrada'
                        : '⚠️ Denunciar posible noticia falsa'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#0b1329',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  logoTitle: {
    color: '#eab308',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 2,
  },
  logoSubtitle: {
    color: '#94a3b8',
    fontSize: 11,
  },
  verifiedTag: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#38bdf8',
  },
  verifiedTagText: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '800',
  },
  scroll: {
    padding: 16,
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 40,
  },
  userBanner: {
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  userBannerLeft: {
    flex: 1,
  },
  userGreeting: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  userAlias: {
    color: '#eab308',
    fontWeight: '900',
  },
  userSub: {
    color: '#94a3b8',
    fontSize: 11,
  },
  btnCreateMini: {
    backgroundColor: '#eab308',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginLeft: 10,
  },
  btnCreateMiniText: {
    color: '#0f172a',
    fontSize: 12,
    fontWeight: '900',
  },
  filterTitle: {
    color: '#64748b',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 10,
  },
  filtersScroll: {
    marginBottom: 20,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: '#1e293b',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: 'rgba(234, 179, 8, 0.15)',
    borderColor: '#eab308',
  },
  filterIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  filterText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextActive: {
    color: '#facc15',
  },
  reportsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  reportsTitle: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  liveIndicator: {
    color: '#a3e635',
    fontSize: 11,
    fontWeight: '700',
  },
  stateBox: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 22,
    borderWidth: 1,
    borderColor: '#1e293b',
    alignItems: 'center',
  },
  stateTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  stateText: {
    color: '#94a3b8',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
  },
  btnRetry: {
    backgroundColor: '#eab308',
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 12,
    marginTop: 16,
  },
  btnRetryText: {
    color: '#0f172a',
    fontSize: 13,
    fontWeight: '900',
  },
  card: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  categoryBadge: {
    borderWidth: 1,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '800',
  },
  timeText: {
    color: '#64748b',
    fontSize: 11,
  },
  cardTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 6,
  },
  cardDesc: {
    color: '#cbd5e1',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 8,
  },
  cardLocation: {
    color: '#94a3b8',
    fontSize: 12,
    marginBottom: 14,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#1e293b',
    paddingTop: 12,
  },
  authorBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
  },
  authorText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '600',
  },
  verifiedCheck: {
    color: '#38bdf8',
    fontWeight: 'bold',
  },
  ownReportText: {
    color: '#eab308',
    fontSize: 11,
    fontWeight: '800',
  },
  btnConfirm: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  btnConfirmed: {
    backgroundColor: 'rgba(163, 230, 53, 0.15)',
    borderColor: '#a3e635',
  },
  btnDisabled: {
    opacity: 0.55,
  },
  btnConfirmText: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '700',
  },
  btnConfirmedText: {
    color: '#a3e635',
  },
  btnFlag: {
    alignSelf: 'flex-end',
    paddingTop: 12,
    paddingBottom: 2,
  },
  btnFlagText: {
    color: '#f87171',
    fontSize: 11,
    fontWeight: '700',
  },
  btnFlaggedText: {
    color: '#94a3b8',
  },
});
