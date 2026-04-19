<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { fetchDayAttendance, fetchStudents, fetchSubjects, markAttendance } from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { AttendanceDayRow, Student } from '../types/asistencia';
import { getFriendlyAttendanceError } from '../utils/attendanceErrors';

const auth = useAuthStore();
const loading = ref(true);
const subjects = ref<string[]>([]);
const selectedSubject = ref('');
const selectedDate = ref(new Date().toISOString().split('T')[0]);
const selectedGrade = ref('');
const selectedCourse = ref('');
const students = ref<Student[]>([]);
const rows = ref<AttendanceDayRow[]>([]);
const total = ref(0);
const presentes = ref(0);
const ausentes = ref(0);
const tardanzas = ref(0);
const feedback = ref<{ type: 'ok' | 'error'; text: string } | null>(null);
const currentPage = ref(1);
const pageSize = 50;

const grades = computed(() => [...new Set(students.value.map((item) => item.grado))].sort((a, b) => a.localeCompare(b, 'es')));
const courses = computed(() => [...new Set(students.value.map((item) => item.curso))].sort((a, b) => a.localeCompare(b, 'es')));
const totalPages = computed(() => Math.max(1, Math.ceil(rows.value.length / pageSize)));
const pagedRows = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return rows.value.slice(start, start + pageSize);
});
const pageTokens = computed<Array<number | '...'>>(() => {
  const totalPagesValue = totalPages.value;
  const current = currentPage.value;

  if (totalPagesValue <= 7) {
    return Array.from({ length: totalPagesValue }, (_, index) => index + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', totalPagesValue];
  }

  if (current >= totalPagesValue - 3) {
    return [1, '...', totalPagesValue - 4, totalPagesValue - 3, totalPagesValue - 2, totalPagesValue - 1, totalPagesValue];
  }

  return [1, '...', current - 1, current, current + 1, '...', totalPagesValue];
});

function statusBadgeClass(estado?: string): string {
  if (estado === 'Presente') return 'status-badge present';
  if (estado === 'Tardanza') return 'status-badge late';
  return 'status-badge absent';
}

function toIsoDate(day: string): string {
  return `${day}T12:00:00.000Z`;
}

async function loadDashboard(): Promise<void> {
  if (!selectedSubject.value) return;
  loading.value = true;
  feedback.value = null;
  currentPage.value = 1;
  try {
    const data = await fetchDayAttendance({
      subject: selectedSubject.value,
      date: toIsoDate(selectedDate.value),
      grado: selectedGrade.value || undefined,
      curso: selectedCourse.value || undefined,
      teacherId: auth.user?.rol === 'profesor' ? auth.user.id : undefined,
    });
    rows.value = data.registros || [];
    total.value = data.total || 0;
    presentes.value = data.presentes || 0;
    ausentes.value = data.ausentes || 0;
    tardanzas.value = data.tardanzas || 0;
  } catch (error) {
    feedback.value = {
      type: 'error',
      text: getFriendlyAttendanceError(error, { mode: 'query' }),
    };
  } finally {
    loading.value = false;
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

async function toggleEstado(row: AttendanceDayRow): Promise<void> {
  if (!selectedSubject.value) return;
  const nextStatus = row.estado === 'Presente' ? 'Ausente' : 'Presente';
  feedback.value = null;
  try {
    await markAttendance({
      subject: selectedSubject.value,
      date: toIsoDate(selectedDate.value),
      studentId: row.studentId,
      status: nextStatus,
      source: 'manual',
      teacherId: auth.user?.id,
    });
    feedback.value = {
      type: 'ok',
      text: `Registro actualizado: ${row.nombre} ahora está en estado ${nextStatus}.`,
    };
    await loadDashboard();
  } catch (error) {
    feedback.value = {
      type: 'error',
      text: getFriendlyAttendanceError(error, { mode: 'query' }),
    };
  }
}

onMounted(async () => {
  try {
    const [studentsData, subjectsData] = await Promise.all([fetchStudents(), fetchSubjects()]);
    students.value = studentsData;
    subjects.value = auth.user?.rol === 'admin'
      ? subjectsData.map((item) => item.nombre)
      : (auth.user?.asignaturas || []);
    selectedSubject.value = subjects.value[0] || '';
    await loadDashboard();
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="dashboard-page">
    <header class="header-row">
      <div>
        <h3>Panel general</h3>
        <p class="muted">Registro de asistencia</p>
      </div>
      <button class="btn ghost" :disabled="loading || !selectedSubject" @click="loadDashboard">Actualizar</button>
    </header>

    <div v-if="feedback" class="feedback" :class="feedback.type === 'ok' ? 'ok' : 'error'">
      {{ feedback.text }}
    </div>

    <div class="card filters">
      <label>
        Asignatura
        <select v-model="selectedSubject" @change="loadDashboard">
          <option value="" disabled>Seleccionar...</option>
          <option v-for="subject in subjects" :key="subject" :value="subject">{{ subject }}</option>
        </select>
      </label>
      <label>
        Fecha
        <input v-model="selectedDate" type="date" @change="loadDashboard" />
      </label>
      <label>
        Grado
        <select v-model="selectedGrade" @change="loadDashboard">
          <option value="">Todos</option>
          <option v-for="grade in grades" :key="grade" :value="grade">{{ grade }}</option>
        </select>
      </label>
      <label>
        Curso
        <select v-model="selectedCourse" @change="loadDashboard">
          <option value="">Todos</option>
          <option v-for="course in courses" :key="course" :value="course">{{ course }}</option>
        </select>
      </label>
    </div>

    <div class="stats">
      <article class="card stat"><p>Total</p><h2>{{ loading ? '...' : total }}</h2></article>
      <article class="card stat stat-present"><p>Presentes</p><h2>{{ loading ? '...' : presentes }}</h2></article>
      <article class="card stat stat-absent"><p>Ausentes</p><h2>{{ loading ? '...' : ausentes }}</h2></article>
      <article class="card stat stat-late"><p>Tardanzas</p><h2>{{ loading ? '...' : tardanzas }}</h2></article>
    </div>

    <div class="card table-card">
      <div class="table-head">
        <div class="card-title">Registro del día</div>
        <div class="pagination-info">{{ rows.length }} registros · página {{ currentPage }} de {{ totalPages }}</div>
      </div>
      <div v-if="loading" class="muted">Cargando registros...</div>
      <div v-else>
        <div class="pagination-actions" v-if="rows.length > pageSize">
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
              <th>Estudiante</th>
              <th>ID</th>
              <th>Grado</th>
              <th>Curso</th>
              <th>Hora</th>
              <th>Estado</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in pagedRows" :key="row.studentId">
              <td>{{ row.nombre }}</td>
              <td>{{ row.studentId }}</td>
              <td>{{ row.grado }}</td>
              <td>{{ row.curso }}</td>
              <td>{{ row.hora ? new Date(row.hora).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '—' }}</td>
              <td><span :class="statusBadgeClass(row.estado)">{{ row.estado || 'Ausente' }}</span></td>
              <td>
                <button class="btn ghost" @click="toggleEstado(row)">
                  {{ row.estado === 'Presente' ? 'Marcar ausente' : 'Marcar presente' }}
                </button>
              </td>
            </tr>
            <tr v-if="pagedRows.length === 0">
              <td colspan="7" class="muted">Sin registros para los filtros seleccionados.</td>
            </tr>
          </tbody>
        </table>
        </div>

        <div class="pagination-actions" v-if="rows.length > pageSize">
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
    </div>
  </section>
</template>

<style scoped>
.dashboard-page {
  display: grid;
  gap: 0.75rem;
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.8rem;
  flex-wrap: wrap;
}

.muted {
  color: var(--muted);
}

.feedback {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.55rem 0.7rem;
  font-size: 0.86rem;
  font-weight: 600;
}

.feedback.ok {
  background: #e8f7ee;
  color: #0f5132;
  border-color: #8ec5a2;
}

.feedback.error {
  background: #fdeceb;
  color: #7a1919;
  border-color: #e2a8a8;
}

.filters {
  padding: 0.85rem;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.7rem;
}

label {
  display: grid;
  gap: 0.3rem;
  font-size: 0.85rem;
}

select,
input {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.7rem;
}

.stat {
  padding: 1rem 1.25rem;
  border-left: 4px solid var(--brand);
}

.stat-present {
  border-left-color: var(--green);
}

.stat-absent {
  border-left-color: var(--red);
}

.stat-late {
  border-left-color: var(--amber);
}

.stat p {
  margin: 0;
  color: var(--muted);
}

.stat h2 {
  margin: 0.2rem 0 0;
}

.table-card {
  padding: 1rem 1.25rem;
}

.table-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.7rem;
}

.card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin-bottom: 0;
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
}

table {
  width: 100%;
  min-width: 920px;
  border-collapse: collapse;
}

th,
td {
  text-align: left;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line);
}

th {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.status-badge.present {
  background: var(--green-l);
  color: var(--green);
}

.status-badge.absent {
  background: var(--red-l);
  color: var(--red);
}

.status-badge.late {
  background: var(--amber-l);
  color: var(--amber);
}

.pagination-actions {
  margin: 0.75rem 0;
  display: flex;
  gap: 0.45rem;
  justify-content: flex-end;
  flex-wrap: wrap;
}

@media (max-width: 900px) {
  .filters,
  .stats {
    grid-template-columns: 1fr;
  }
}
</style>
