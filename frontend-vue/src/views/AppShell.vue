<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink, RouterView } from 'vue-router';
import { downloadCsv, exportStudentsCsv } from '../services/api';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const userName = computed(() => auth.user?.nombre || 'Usuario');
const activeSubjects = computed(() => auth.user?.asignaturas ?? []);
const activeSubjectLabel = computed(() => {
  if (auth.isAdmin) return 'Todas las asignaturas';
  if (activeSubjects.value.length === 0) return 'Sin asignaturas';
  return activeSubjects.value[0];
});
const exporting = ref(false);
const showLogoutConfirm = ref(false);
const theme = ref<'light' | 'dark'>('light');

function applyTheme(nextTheme: 'light' | 'dark'): void {
  theme.value = nextTheme;
  document.documentElement.setAttribute('data-theme', nextTheme);
  localStorage.setItem('a3_theme', nextTheme);
}

function toggleTheme(): void {
  applyTheme(theme.value === 'dark' ? 'light' : 'dark');
}

function requestLogout(): void {
  showLogoutConfirm.value = true;
}

function cancelLogout(): void {
  showLogoutConfirm.value = false;
}

function logout(): void {
  showLogoutConfirm.value = false;
  auth.signOut();
  window.location.assign('/login');
}

onMounted(() => {
  const savedTheme = (localStorage.getItem('a3_theme') as 'light' | 'dark' | null) ?? 'light';
  applyTheme(savedTheme);
});

async function exportCsv(): Promise<void> {
  exporting.value = true;
  try {
    const data = await exportStudentsCsv();
    downloadCsv(data.filename, data.csv);
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <div id="app-screen">
    <header class="header">
      <div class="logo">
        <div class="logo-icon">
          <svg viewBox="0 0 18 18" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round">
            <rect x="1" y="1" width="6" height="6" rx="1" />
            <rect x="11" y="1" width="6" height="6" rx="1" />
            <rect x="1" y="11" width="6" height="6" rx="1" />
            <rect x="11" y="13" width="6" height="2" rx="0.5" />
            <rect x="11" y="11" width="2" height="2" rx="0.5" />
            <rect x="15" y="11" width="2" height="2" rx="0.5" />
          </svg>
        </div>
        <div>
          <div class="logo-text">AsistenciaQR</div>
          <div class="logo-sub">{{ activeSubjectLabel }}</div>
        </div>
      </div>
      <div class="top-actions">
        <button class="btn btn-sm btn-outline" :disabled="exporting" @click="exportCsv">↓ Exportar CSV</button>
        <button class="btn btn-sm ghost theme-toggle" @click="toggleTheme">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <path v-if="theme === 'light'" d="M8 2a6 6 0 1 0 6 6 4.8 4.8 0 0 1-6-6z" />
            <path v-else d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3 3l1.1 1.1M11.9 11.9 13 13M13 3l-1.1 1.1M5.1 11.9 4 13M8 4.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6z" />
          </svg>
          <span>{{ theme === 'dark' ? 'Modo claro' : 'Modo nocturno' }}</span>
        </button>
        <RouterLink class="btn btn-sm primary" to="/scanner">Escanear QR</RouterLink>
        <div class="user-chip" @click="requestLogout">
          <div class="user-av">{{ userName.slice(0, 2).toUpperCase() }}</div>
          <div class="user-meta">
            <div class="user-name">{{ userName }}</div>
            <div class="user-role">{{ auth.roleLabel }}</div>
          </div>
        </div>
      </div>
    </header>

    <div class="layout">
      <nav class="sidebar">
        <div class="nav-label">Principal</div>
        <RouterLink class="nav-item" to="/dashboard">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/><rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>
          <span>Panel general</span>
        </RouterLink>
        <RouterLink class="nav-item" to="/scanner">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 5V2a1 1 0 0 1 1-1h3M15 5V2a1 1 0 0 0-1-1h-3M1 11v3a1 1 0 0 0 1 1h3M15 11v3a1 1 0 0 1-1 1h-3"/><line x1="1" y1="8" x2="15" y2="8"/></svg>
          <span>Escanear QR</span>
        </RouterLink>
        <div class="nav-divider"></div>
        <div class="nav-label">Asignatura activa</div>
        <div class="nav-note">{{ activeSubjectLabel }}</div>
        <div class="nav-divider"></div>
        <div class="nav-label">Gestión</div>
        <RouterLink class="nav-item" to="/estudiantes">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6" cy="5" r="3"/><path d="M1 14c0-3 2-5 5-5s5 2 5 5"/><path d="M11 7l2 2 3-3"/></svg>
          <span>Estudiantes</span>
        </RouterLink>
        <RouterLink class="nav-item" to="/qrs">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="1" width="5" height="5" rx="1"/><rect x="10" y="1" width="5" height="5" rx="1"/><rect x="1" y="10" width="5" height="5" rx="1"/><rect x="2.5" y="2.5" width="2" height="2" rx="0.3" fill="currentColor" stroke="none"/><rect x="11.5" y="2.5" width="2" height="2" rx="0.3" fill="currentColor" stroke="none"/><rect x="2.5" y="11.5" width="2" height="2" rx="0.3" fill="currentColor" stroke="none"/></svg>
          <span>Códigos QR</span>
        </RouterLink>
        <div class="nav-divider"></div>
        <div v-if="auth.canManageUsers" class="nav-label">Gestión</div>
        <RouterLink v-if="auth.canManageUsers" class="nav-item" to="/docentes">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="5" r="3"/><path d="M2 14c0-3 2.7-5 6-5s6 2 6 5"/></svg>
          <span>Profesores</span>
        </RouterLink>
        <RouterLink v-if="auth.isAdmin" class="nav-item" to="/importacion">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 1v8"/><path d="M5 6l3 3 3-3"/><path d="M2 13h12"/></svg>
          <span>Importación masiva</span>
        </RouterLink>
        <div class="nav-divider"></div>
        <div class="nav-label">Reportes</div>
        <RouterLink v-if="auth.canManageUsers" class="nav-item" to="/reportes">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="1" width="12" height="14" rx="1"/><line x1="5" y1="5" x2="11" y2="5"/><line x1="5" y1="8" x2="11" y2="8"/><line x1="5" y1="11" x2="8" y2="11"/></svg>
          <span>Reporte semanal</span>
        </RouterLink>
        <RouterLink class="nav-item" to="/reportes?mode=period">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="12" height="12" rx="2"/><path d="M5 1v3M11 1v3M2 6h12"/><path d="M5 9h2M9 9h2M5 12h6"/></svg>
          <span>Reporte por periodos</span>
        </RouterLink>
        <RouterLink class="nav-item" to="/reportes?mode=alerts">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 1l1.5 4h4l-3.3 2.4 1.3 4L8 9 4.5 11.4l1.3-4L2.5 5h4z"/></svg>
          <span>Alertas</span>
        </RouterLink>
      </nav>

      <main class="main">
        <RouterView />
      </main>
    </div>

    <div v-if="showLogoutConfirm" class="logout-overlay" @click.self="cancelLogout">
      <div class="logout-card card">
        <h4>Cerrar sesión</h4>
        <p>¿Seguro que deseas cerrar sesión?</p>
        <div class="logout-actions">
          <button class="btn ghost" @click="cancelLogout">Cancelar</button>
          <button class="btn danger" @click="logout">Cerrar sesión</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.top-actions {
  display: flex;
  gap: 10px;
  align-items: center;
}

.user-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.theme-toggle svg {
  width: 14px;
  height: 14px;
}

.nav-note {
  padding: 4px 10px 8px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 500;
}

.nav-item {
  color: var(--muted);
  text-decoration: none;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  transition: all 0.15s;
  margin-bottom: 1px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.nav-item:hover {
  background: #f3f7fb;
  color: var(--text);
}

.nav-item.router-link-active {
  background: linear-gradient(120deg, rgba(24, 95, 165, 0.12), rgba(15, 110, 86, 0.12));
  color: var(--blue);
}

.nav-item svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.nav-item span {
  white-space: nowrap;
}

.logout-overlay {
  position: fixed;
  inset: 0;
  background: rgba(17, 24, 39, 0.38);
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 16px;
}

.logout-card {
  width: min(420px, 100%);
  padding: 1rem;
  border-radius: 12px;
}

.logout-card h4 {
  margin: 0;
  font-size: 1rem;
}

.logout-card p {
  margin: 0.5rem 0 0;
  color: var(--muted);
}

:root[data-theme='dark'] .user-chip {
  background: #122030;
  border-color: rgba(148, 163, 184, 0.26);
}

:root[data-theme='dark'] .user-chip:hover {
  background: #16263a;
}

:root[data-theme='dark'] .user-name {
  color: #eef5ff;
}

:root[data-theme='dark'] .user-role {
  color: #9fb0c7;
}

.logout-actions {
  margin-top: 0.95rem;
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
