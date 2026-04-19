<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { createStudent, deleteStudent, downloadCsv, exportStudentsCsv, fetchStudents } from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { Student } from '../types/asistencia';

const auth = useAuthStore();
const students = ref<Student[]>([]);
const loading = ref(true);
const exporting = ref(false);
const saving = ref(false);
const deletingId = ref('');
const info = ref('');
const form = reactive({ nombre: '', grado: '', curso: '', email: '' });
const currentPage = ref(1);
const pageSize = 50;

const canManage = computed(() => auth.canManageUsers);
const totalPages = computed(() => Math.max(1, Math.ceil(students.value.length / pageSize)));
const pageTokens = computed<Array<number | '...'>>(() => {
  const total = totalPages.value;
  const current = currentPage.value;

  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }

  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }

  return [1, '...', current - 1, current, current + 1, '...', total];
});
const pagedStudents = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return students.value.slice(start, start + pageSize);
});

function ensurePageInRange(): void {
  if (currentPage.value > totalPages.value) {
    currentPage.value = totalPages.value;
  }
  if (currentPage.value < 1) {
    currentPage.value = 1;
  }
}

function goToPrevPage(): void {
  if (currentPage.value <= 1) return;
  currentPage.value -= 1;
}

function goToNextPage(): void {
  if (currentPage.value >= totalPages.value) return;
  currentPage.value += 1;
}

function goToPage(page: number): void {
  if (page < 1 || page > totalPages.value) return;
  currentPage.value = page;
}

onMounted(async () => {
  try {
    students.value = await fetchStudents();
    ensurePageInRange();
  } finally {
    loading.value = false;
  }
});

async function exportCsv(): Promise<void> {
  exporting.value = true;
  try {
    const result = await exportStudentsCsv();
    downloadCsv(result.filename, result.csv);
  } finally {
    exporting.value = false;
  }
}

async function addStudent(): Promise<void> {
  if (!canManage.value) return;
  if (!form.nombre.trim() || !form.grado.trim() || !form.curso.trim()) return;
  saving.value = true;
  info.value = '';
  try {
    await createStudent({
      nombre: form.nombre.trim(),
      grado: form.grado.trim(),
      curso: form.curso.trim(),
      email: form.email.trim() || undefined,
    });
    form.nombre = '';
    form.grado = '';
    form.curso = '';
    form.email = '';
    info.value = 'Estudiante registrado correctamente.';
    students.value = await fetchStudents();
    currentPage.value = 1;
    ensurePageInRange();
  } finally {
    saving.value = false;
  }
}

async function removeStudent(student: Student): Promise<void> {
  if (!canManage.value) return;
  if (!window.confirm(`Eliminar estudiante ${student.nombre} (${student.id})?`)) return;
  deletingId.value = student.id;
  info.value = '';
  try {
    await deleteStudent(student.id);
    info.value = 'Estudiante eliminado correctamente.';
    students.value = await fetchStudents();
    ensurePageInRange();
  } finally {
    deletingId.value = '';
  }
}
</script>

<template>
  <section class="students-page">
    <header class="header-row">
      <div>
        <h3>Estudiantes</h3>
        <p class="muted">Registro y listado conectado al backend actual.</p>
      </div>
      <button class="btn alt" :disabled="exporting" @click="exportCsv">
        {{ exporting ? 'Exportando...' : 'Exportar CSV' }}
      </button>
    </header>

    <article v-if="canManage" class="card register-card">
      <div class="card-title">Agregar estudiante</div>
      <div class="form-grid">
        <input v-model="form.nombre" type="text" placeholder="Nombre completo" />
        <input v-model="form.grado" type="text" placeholder="Grado (ej: 8°)" />
        <input v-model="form.curso" type="text" placeholder="Curso (ej: A)" />
        <input v-model="form.email" type="email" placeholder="Correo (opcional)" />
        <button class="btn primary" :disabled="saving" @click="addStudent">
          {{ saving ? 'Guardando...' : 'Agregar estudiante' }}
        </button>
      </div>
      <p v-if="info" class="ok">{{ info }}</p>
    </article>

    <div v-if="loading" class="muted">Cargando estudiantes...</div>
    <div v-else class="card list-card">
      <div class="list-head">
        <div class="card-title">Lista de estudiantes</div>
        <div class="pagination-info">{{ students.length }} registros · página {{ currentPage }} de {{ totalPages }}</div>
      </div>
      <div class="pagination-actions" v-if="students.length > pageSize">
        <button class="btn ghost btn-sm" :disabled="currentPage <= 1" @click="goToPrevPage">Anterior 50</button>
        <button
          v-for="token in pageTokens"
          :key="`top-${token}-${currentPage}`"
          class="btn btn-sm"
          :class="typeof token === 'number' && token === currentPage ? 'primary' : 'ghost'"
          :disabled="token === '...'"
          @click="typeof token === 'number' && goToPage(token)"
        >
          {{ token }}
        </button>
        <button class="btn ghost btn-sm" :disabled="currentPage >= totalPages" @click="goToNextPage">Siguiente 50</button>
      </div>
      <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>
              <span class="head-label">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <rect x="2" y="2" width="12" height="12" rx="2" />
                  <path d="M5 5h6M5 8h6M5 11h4" />
                </svg>
                <span>ID</span>
              </span>
            </th>
            <th>
              <span class="head-label">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <circle cx="8" cy="5" r="3" />
                  <path d="M2 14c0-3 2.7-5 6-5s6 2 6 5" />
                </svg>
                <span>Nombre</span>
              </span>
            </th>
            <th>
              <span class="head-label">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M3 2h10v12H3z" />
                  <path d="M5 5h6M5 8h6M5 11h6" />
                </svg>
                <span>Grado</span>
              </span>
            </th>
            <th>
              <span class="head-label">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <rect x="2" y="3" width="12" height="10" rx="2" />
                  <path d="M5 6h6M5 9h3" />
                </svg>
                <span>Curso</span>
              </span>
            </th>
            <th>
              <span class="head-label">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <rect x="2" y="3" width="12" height="10" rx="2" />
                  <path d="m3 5 5 4 5-4" />
                </svg>
                <span>Email</span>
              </span>
            </th>
            <th v-if="canManage">
              <span class="head-label">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M2 4h12" />
                  <path d="M6 2h4" />
                  <rect x="3" y="4" width="10" height="10" rx="1" />
                </svg>
                <span>Acciones</span>
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="student in pagedStudents" :key="student.id">
            <td>{{ student.id }}</td>
            <td>
              <div class="person-cell">
                <span class="person-icon" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
                    <circle cx="8" cy="5" r="3" />
                    <path d="M2 14c0-3 2.7-5 6-5s6 2 6 5" />
                  </svg>
                </span>
                <span>{{ student.nombre }}</span>
              </div>
            </td>
            <td>{{ student.grado }}</td>
            <td>{{ student.curso }}</td>
            <td>{{ student.email || '—' }}</td>
            <td v-if="canManage">
              <button class="btn danger btn-sm" :disabled="deletingId === student.id" @click="removeStudent(student)">
                <svg v-if="deletingId !== student.id" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M2 4h12" />
                  <path d="M6 2h4" />
                  <rect x="3" y="4" width="10" height="10" rx="1" />
                </svg>
                {{ deletingId === student.id ? 'Eliminando...' : 'Eliminar' }}
              </button>
            </td>
          </tr>
          <tr v-if="pagedStudents.length === 0">
            <td :colspan="canManage ? 6 : 5" class="muted">No hay estudiantes para mostrar.</td>
          </tr>
        </tbody>
      </table>
      </div>
      <div class="pagination-actions" v-if="students.length > pageSize">
        <button class="btn ghost btn-sm" :disabled="currentPage <= 1" @click="goToPrevPage">Anterior 50</button>
        <button
          v-for="token in pageTokens"
          :key="`bottom-${token}-${currentPage}`"
          class="btn btn-sm"
          :class="typeof token === 'number' && token === currentPage ? 'primary' : 'ghost'"
          :disabled="token === '...'"
          @click="typeof token === 'number' && goToPage(token)"
        >
          {{ token }}
        </button>
        <button class="btn ghost btn-sm" :disabled="currentPage >= totalPages" @click="goToNextPage">Siguiente 50</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.students-page {
  display: grid;
  gap: 0.75rem;
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
}

.muted {
  color: var(--muted);
}

.register-card {
  padding: 1rem 1.25rem;
  border-top: 3px solid var(--green);
}

.card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin-bottom: 0.8rem;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.5rem;
}

input {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
}

.ok {
  color: #12663e;
  margin: 0.55rem 0 0;
  font-weight: 600;
}

.list-card {
  padding: 1rem 1.25rem;
}

.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.7rem;
  flex-wrap: wrap;
}

.pagination-info {
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
}

:root[data-theme='dark'] .table-wrap {
  background: #111c2b;
  border-color: rgba(148, 163, 184, 0.22);
}

table {
  width: 100%;
  border-collapse: collapse;
  min-width: 680px;
}

th,
td {
  text-align: left;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line);
}

th {
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

:root[data-theme='dark'] th {
  color: #9fb0c7;
}

:root[data-theme='dark'] td {
  border-bottom-color: rgba(148, 163, 184, 0.14);
  color: #e4edf9;
}

:root[data-theme='dark'] tr:hover td {
  background: rgba(100, 169, 255, 0.05);
}

.head-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.head-label svg {
  width: 12px;
  height: 12px;
}

.person-cell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.person-icon {
  display: inline-flex;
  width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--blue-l);
  color: var(--blue-d);
}

:root[data-theme='dark'] .person-icon {
  background: rgba(100, 169, 255, 0.14);
  color: #cbe0ff;
}

:root[data-theme='dark'] .pagination-info {
  color: #9fb0c7;
}

:root[data-theme='dark'] .muted {
  color: #9aa8bc;
}

.person-icon svg {
  width: 13px;
  height: 13px;
}

.pagination-actions {
  margin-top: 0.75rem;
  display: flex;
  gap: 0.45rem;
  justify-content: flex-end;
  flex-wrap: wrap;
}

@media (max-width: 980px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
