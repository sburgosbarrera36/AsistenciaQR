<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import axios from 'axios';
import { fetchTeachers } from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { Teacher } from '../types/asistencia';

const auth = useAuthStore();
const router = useRouter();
const form = reactive({ user: '', pass: '' });
const error = ref('');
const quickAccounts = ref<Teacher[]>([]);
const theme = ref<'light' | 'dark'>('light');

const quickTeachers = computed(() => quickAccounts.value.slice(0, 6));

function applyTheme(nextTheme: 'light' | 'dark'): void {
  theme.value = nextTheme;
  document.documentElement.setAttribute('data-theme', nextTheme);
  localStorage.setItem('a3_theme', nextTheme);
}

function toggleTheme(): void {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark');
}

async function submit(): Promise<void> {
  error.value = '';
  try {
    await auth.signIn({ user: form.user.trim(), pass: form.pass });
    await router.push('/dashboard');
  } catch (caughtError) {
    if (axios.isAxiosError(caughtError)) {
      const apiMessage = caughtError.response?.data;
      const message = typeof apiMessage === 'object' && apiMessage && 'message' in apiMessage
        ? apiMessage.message
        : null;

      error.value = Array.isArray(message)
        ? message.join(', ')
        : String(message ?? (caughtError.response ? 'Credenciales inválidas.' : 'No se pudo conectar con la API. Verifica que el backend esté iniciado.'));
      return;
    }

    error.value = 'No se pudo iniciar sesión. Verifica la API y las credenciales.';
  }
}

function quickLogin(user: string): void {
  form.user = user;
}

onMounted(async () => {
  const savedTheme = (localStorage.getItem('a3_theme') as 'light' | 'dark' | null) ?? 'light';
  applyTheme(savedTheme);

  try {
    quickAccounts.value = await fetchTeachers();
  } catch {
    quickAccounts.value = [];
  }
});
</script>

<template>
  <div class="login-screen">
    <div class="login-box">
      <button class="btn btn-sm ghost login-theme-toggle" type="button" @click="toggleTheme">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path v-if="theme === 'light'" d="M8 2a6 6 0 1 0 6 6 4.8 4.8 0 0 1-6-6z" />
          <path v-else d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3 3l1.1 1.1M11.9 11.9 13 13M13 3l-1.1 1.1M5.1 11.9 4 13M8 4.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6z" />
        </svg>
        <span>{{ theme === 'dark' ? 'Modo claro' : 'Modo nocturno' }}</span>
      </button>
      <div class="login-logo">
        <div class="login-logo-icon">
          <svg viewBox="0 0 22 22" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round">
            <rect x="1" y="1" width="7" height="7" rx="1.2" />
            <rect x="14" y="1" width="7" height="7" rx="1.2" />
            <rect x="1" y="14" width="7" height="7" rx="1.2" />
            <rect x="14" y="16" width="7" height="2" rx="0.5" />
            <rect x="14" y="14" width="2" height="2" rx="0.5" />
            <rect x="19" y="14" width="2" height="2" rx="0.5" />
          </svg>
        </div>
        <div>
          <div class="login-title">AsistenciaQR</div>
          <div class="login-sub">Sistema Escolar — Inicio de sesión</div>
        </div>
      </div>

      <form @submit.prevent="submit">
        <div class="login-field">
          <label>Usuario</label>
          <input v-model="form.user" type="text" required />
        </div>
        <div class="login-field">
          <label>Contraseña</label>
          <input v-model="form.pass" type="password" required />
        </div>
        <button class="login-btn" :disabled="auth.loading">
          {{ auth.loading ? 'Ingresando...' : 'Ingresar' }}
        </button>
      </form>

      <div class="login-accounts">
        <div class="login-accounts-title">Acceso rápido</div>
        <div class="chip-list">
          <button
            v-for="teacher in quickTeachers"
            :key="teacher.id"
            class="login-account-chip"
            type="button"
            @click="quickLogin(teacher.user)"
          >
            {{ teacher.nombre }}<span v-if="teacher.rol !== 'profesor'"> ({{ teacher.rol === 'admin' ? 'Admin' : 'IA IE' }})</span>
          </button>
        </div>
      </div>

      <div v-if="error" class="login-err" style="display:block;">{{ error }}</div>
    </div>
  </div>
</template>

<style scoped>
.login-box {
  position: relative;
}

.login-theme-toggle {
  position: absolute;
  top: 1rem;
  right: 1rem;
}

.login-theme-toggle svg {
  width: 14px;
  height: 14px;
}

.chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
