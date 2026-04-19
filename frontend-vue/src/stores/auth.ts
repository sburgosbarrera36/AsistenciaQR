import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { Teacher } from '../types/asistencia';
import { login, setTeacherHeader } from '../services/api';

const SESSION_KEY = 'a3_vue_user';

function normalizeTeacher(raw: unknown): Teacher {
  const source = (raw ?? {}) as Partial<Teacher> & {
    asignatura?: string;
    subjects?: string[];
  };

  const fromList = Array.isArray(source.asignaturas)
    ? source.asignaturas
    : Array.isArray(source.subjects)
      ? source.subjects
      : [];
  const fromSingle = typeof source.asignatura === 'string' && source.asignatura.trim().length > 0
    ? [source.asignatura.trim()]
    : [];

  const uniqueSubjects = Array.from(new Set([...fromList, ...fromSingle].map((item) => item.trim()).filter(Boolean)));
  const uniqueGrades = Array.from(new Set((Array.isArray(source.grados) ? source.grados : []).map((item) => item.trim()).filter(Boolean)));

  return {
    id: String(source.id ?? ''),
    nombre: String(source.nombre ?? ''),
    user: String(source.user ?? ''),
    rol: source.rol === 'admin' || source.rol === 'ia_ie' ? source.rol : 'profesor',
    asignaturas: uniqueSubjects,
    grados: uniqueGrades,
  };
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<Teacher | null>(null);
  const loading = ref(false);

  function hydrate(): void {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      user.value = normalizeTeacher(JSON.parse(raw));
      setTeacherHeader(user.value.id);
    } catch {
      user.value = null;
      localStorage.removeItem(SESSION_KEY);
      setTeacherHeader(null);
    }
  }

  async function signIn(credentials: { user: string; pass: string }): Promise<void> {
    loading.value = true;
    try {
      const data = await login(credentials);
      const normalized = normalizeTeacher(data);
      user.value = normalized;
      localStorage.setItem(SESSION_KEY, JSON.stringify(normalized));
      setTeacherHeader(normalized.id);
    } finally {
      loading.value = false;
    }
  }

  function signOut(): void {
    user.value = null;
    localStorage.removeItem(SESSION_KEY);
    setTeacherHeader(null);
  }

  const isAuthenticated = computed(() => Boolean(user.value));
  const isAdmin = computed(() => user.value?.rol === 'admin');
  const canManageUsers = computed(() => user.value?.rol === 'admin' || user.value?.rol === 'ia_ie');
  const roleLabel = computed(() => {
    if (user.value?.rol === 'admin') return 'Administrador';
    if (user.value?.rol === 'ia_ie') return 'IA IE';
    return 'Profesor';
  });

  return {
    user,
    loading,
    isAuthenticated,
    isAdmin,
    canManageUsers,
    roleLabel,
    hydrate,
    signIn,
    signOut,
  };
});
