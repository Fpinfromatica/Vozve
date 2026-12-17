import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { createReport, getCurrentUserId } from '../../features/reports/services/reportService';
import {
  REPORT_CATEGORIES,
  type ReportCategoryId,
} from '../../features/reports/types';

type FormErrors = {
  title?: string;
  description?: string;
  location?: string;
};

export default function ReportTab() {
  const router = useRouter();
  const [category, setCategory] = useState<ReportCategoryId>('noticias');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [resultIsHeld, setResultIsHeld] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setCheckingSession(true);
      void getCurrentUserId()
        .then((userId) => {
          if (active) setIsLoggedIn(Boolean(userId));
        })
        .catch(() => {
          if (active) setIsLoggedIn(false);
        })
        .finally(() => {
          if (active) setCheckingSession(false);
        });

      return () => {
        active = false;
      };
    }, []),
  );

  const validate = (): boolean => {
    const nextErrors: FormErrors = {};

    if (title.trim().length < 12) {
      nextErrors.title =
        'Escribe un título claro de al menos 12 caracteres.';
    } else if (title.trim().length > 120) {
      nextErrors.title = 'El título no puede pasar de 120 caracteres.';
    }

    if (description.trim().length < 30) {
      nextErrors.description =
        'Cuenta qué pasó con al menos 30 caracteres: qué, dónde y desde cuándo.';
    } else if (description.trim().length > 2000) {
      nextErrors.description =
        'La descripción no puede pasar de 2000 caracteres.';
    }

    if (location.trim().length < 3) {
      nextErrors.location =
        'Escribe la zona, por ejemplo: Chacao, Gran Caracas.';
    } else if (location.trim().length > 160) {
      nextErrors.location = 'La ubicación no puede pasar de 160 caracteres.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async () => {
    setResultMessage(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const created = await createReport({
        category,
        title,
        description,
        location,
      });

      setTitle('');
      setDescription('');
      setLocation('');
      setErrors({});

      if (created.status === 'held') {
        const reasons =
          created.risk_reasons.length > 0
            ? `\n\nMotivos: ${created.risk_reasons.join(' ')}`
            : '';
        const message =
          'Tu reporte quedó retenido para revisión por el filtro antifake. Todavía no aparece en el feed público. Retenido no significa que sea falso: significa que hay que revisarlo.' +
          reasons;
        setResultIsHeld(true);
        setResultMessage(message);
        Alert.alert('Reporte retenido para revisión', message);
      } else {
        const message =
          'Tu reporte se publicó y ya debería aparecer en Inicio.';
        setResultIsHeld(false);
        setResultMessage(message);
        Alert.alert('Reporte publicado', message, [
          {
            text: 'Ver en Inicio',
            onPress: () => router.replace('/(tabs)' as any),
          },
          { text: 'Crear otro', style: 'cancel' },
        ]);
      }
    } catch (error) {
      const message =
        error instanceof Error &&
        error.message.includes('Debes iniciar sesión')
          ? error.message
          : 'No pudimos guardar el reporte. Revisa tu conexión y que la migración de Supabase esté aplicada.';
      setResultIsHeld(true);
      setResultMessage(message);
      Alert.alert('No se pudo publicar', message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#020617" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.logoTitle}>VOZVE</Text>
          <Text style={styles.title}>Reportar una noticia o incidencia</Text>
          <Text style={styles.subtitle}>
            Cuenta solo lo que viste o puedes comprobar. El filtro revisará el
            reporte antes de mostrarlo en el feed.
          </Text>

          {checkingSession ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color="#eab308" />
              <Text style={styles.stateText}>Comprobando tu sesión…</Text>
            </View>
          ) : !isLoggedIn ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateTitle}>Inicia sesión para reportar</Text>
              <Text style={styles.stateText}>
                Puedes explorar el feed sin cuenta, pero publicar requiere
                estar registrado. Así se puede controlar el spam y las
                noticias falsas.
              </Text>
              <TouchableOpacity
                style={styles.btnPrimary}
                activeOpacity={0.85}
                onPress={() => router.push('/(auth)/login' as any)}
              >
                <Text style={styles.btnPrimaryText}>INICIAR SESIÓN</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btnSecondary}
                activeOpacity={0.85}
                onPress={() => router.push('/(auth)/register' as any)}
              >
                <Text style={styles.btnSecondaryText}>Crear cuenta</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.label}>Categoría</Text>
              <View style={styles.categories}>
                {REPORT_CATEGORIES.map((item) => {
                  const selected = category === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.8}
                      onPress={() => setCategory(item.id)}
                      style={[
                        styles.categoryChip,
                        selected && styles.categoryChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.categoryText,
                          selected && styles.categoryTextSelected,
                        ]}
                      >
                        {item.icon} {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>Título</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Ej. Sin electricidad en Chacao desde las 3 p. m."
                placeholderTextColor="#64748b"
                style={[styles.input, errors.title && styles.inputError]}
                maxLength={140}
                returnKeyType="next"
              />
              {errors.title && <Text style={styles.error}>{errors.title}</Text>}

              <Text style={styles.label}>Qué pasó</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Describe lo que viste, desde cuándo pasa y cualquier dato comprobable."
                placeholderTextColor="#64748b"
                style={[
                  styles.input,
                  styles.textArea,
                  errors.description && styles.inputError,
                ]}
                multiline
                textAlignVertical="top"
                maxLength={2000}
              />
              <Text style={styles.counter}>{description.trim().length}/2000</Text>
              {errors.description && (
                <Text style={styles.error}>{errors.description}</Text>
              )}

              <Text style={styles.label}>Ubicación</Text>
              <TextInput
                value={location}
                onChangeText={setLocation}
                placeholder="Ej. Chacao, Gran Caracas"
                placeholderTextColor="#64748b"
                style={[styles.input, errors.location && styles.inputError]}
                maxLength={160}
                returnKeyType="done"
              />
              {errors.location && (
                <Text style={styles.error}>{errors.location}</Text>
              )}

              <View style={styles.notice}>
                <Text style={styles.noticeText}>
                  🛡️ Si el reporte parece sensacionalista, duplicado o tiene
                  muy poco detalle, quedará retenido para revisión. La foto
                  llegará en el siguiente paso.
                </Text>
              </View>

              {resultMessage && (
                <View
                  style={[
                    styles.resultBox,
                    resultIsHeld ? styles.resultHeld : styles.resultPublished,
                  ]}
                >
                  <Text style={styles.resultText}>{resultMessage}</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.btnPrimary, submitting && styles.btnDisabled]}
                activeOpacity={0.85}
                disabled={submitting}
                onPress={() => void handleSubmit()}
              >
                {submitting ? (
                  <ActivityIndicator color="#0f172a" />
                ) : (
                  <Text style={styles.btnPrimaryText}>PUBLICAR REPORTE</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: 20,
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 48,
  },
  logoTitle: {
    color: '#eab308',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 2,
    marginBottom: 18,
  },
  title: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 8,
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#1e293b',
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
    fontSize: 17,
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
  label: {
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 16,
    marginBottom: 8,
  },
  categories: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  categoryChipSelected: {
    backgroundColor: 'rgba(234, 179, 8, 0.16)',
    borderColor: '#eab308',
  },
  categoryText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '700',
  },
  categoryTextSelected: {
    color: '#facc15',
  },
  input: {
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    color: '#ffffff',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  inputError: {
    borderColor: '#ef4444',
  },
  textArea: {
    minHeight: 132,
  },
  counter: {
    color: '#64748b',
    fontSize: 11,
    textAlign: 'right',
    marginTop: 6,
  },
  error: {
    color: '#f87171',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 7,
  },
  notice: {
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderRadius: 12,
    padding: 12,
    marginTop: 20,
  },
  noticeText: {
    color: '#bae6fd',
    fontSize: 12,
    lineHeight: 18,
  },
  resultBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  resultHeld: {
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderColor: 'rgba(249, 115, 22, 0.45)',
  },
  resultPublished: {
    backgroundColor: 'rgba(163, 230, 53, 0.12)',
    borderColor: 'rgba(163, 230, 53, 0.45)',
  },
  resultText: {
    color: '#e2e8f0',
    fontSize: 13,
    lineHeight: 19,
  },
  btnPrimary: {
    backgroundColor: '#eab308',
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    width: '100%',
  },
  btnPrimaryText: {
    color: '#0f172a',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  btnSecondary: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  btnSecondaryText: {
    color: '#38bdf8',
    fontSize: 14,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
