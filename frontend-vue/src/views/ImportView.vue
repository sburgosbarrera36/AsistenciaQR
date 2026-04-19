<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  deleteBulkImportLog,
  downloadCsv,
  exportStudentsCsv,
  exportTeachersCsv,
  importStudentsCsv,
  importTeachersCsv,
  listBulkImportLogs,
} from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { BulkImportLog, BulkImportResponse } from '../types/asistencia';

const auth = useAuthStore();
const loading = ref(false);
const studentsFile = ref<File | null>(null);
const teachersFile = ref<File | null>(null);
const logs = ref<BulkImportLog[]>([]);
const loadingLogs = ref(false);
const deletingLogId = ref('');

const result = ref<{
  title: string;
  summary: string;
  status: 'success' | 'partial' | 'error';
  errors: string[];
  logId?: string;
} | null>(null);

const isAdmin = computed(() => auth.isAdmin);

function handleFile(kind: 'students' | 'teachers', event: Event): void {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0] || null;
  if (kind === 'students') studentsFile.value = file;
  if (kind === 'teachers') teachersFile.value = file;
}

function downloadStudentsTemplate(): void {
  const csv = [
    'nombre,grado,curso,email',
    'Juan Perez,8°,A,juan.perez@colegio.edu',
    'Ana Torres,8°,B,ana.torres@colegio.edu',
  ].join('\n');
  downloadCsv('plantilla_estudiantes.csv', csv);
}

function downloadTeachersTemplate(): void {
  const csv = [
    'nombre,usuario,contraseña,rol,asignaturas,grados,activo',
    'María García,prof.garcia,garcia123,profesor,"Matemáticas; Física","8°; 9°",1',
    'IA IE,iaie,iaie2026,ia_ie,,,1',
    'Admin Sistema,admin,admin123,admin,,,1',
  ].join('\n');
  downloadCsv('plantilla_profesores.csv', csv);
}

async function fileToText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function setImportResult(title: string, data: BulkImportResponse): void {
  const hasErrors = data.errors.length > 0;
  const status: 'success' | 'partial' | 'error' = hasErrors
    ? data.created + data.updated > 0
      ? 'partial'
      : 'error'
    : 'success';

  result.value = {
    title,
    summary: `Creados: ${data.created} · Actualizados: ${data.updated} · Omitidos: ${data.skipped} · Total: ${data.total}`,
    status,
    errors: data.errors,
    logId: data.logId,
  };
}

async function loadLogs(): Promise<void> {
  if (!isAdmin.value) return;
  loadingLogs.value = true;
  try {
    logs.value = await listBulkImportLogs(40);
  } finally {
    loadingLogs.value = false;
  }
}

async function runExportStudents(): Promise<void> {
  loading.value = true;
  try {
    const data = await exportStudentsCsv();
    downloadCsv(data.filename, data.csv);
    result.value = {
      title: 'Exportación estudiantes',
      summary: `Exportados ${data.total} estudiantes.`,
      status: 'success',
      errors: [],
    };
    await loadLogs();
  } finally {
    loading.value = false;
  }
}

async function runExportTeachers(): Promise<void> {
  loading.value = true;
  try {
    const data = await exportTeachersCsv();
    downloadCsv(data.filename, data.csv);
    result.value = {
      title: 'Exportación profesores',
      summary: `Exportados ${data.total} profesores.`,
      status: 'success',
      errors: [],
    };
    await loadLogs();
  } finally {
    loading.value = false;
  }
}

async function runImportStudents(): Promise<void> {
  if (!studentsFile.value) return;
  loading.value = true;
  try {
    const csv = await fileToText(studentsFile.value);
    const data = await importStudentsCsv(csv);
    setImportResult('Importación estudiantes', data);
    await loadLogs();
  } finally {
    loading.value = false;
  }
}

async function runImportTeachers(): Promise<void> {
  if (!teachersFile.value) return;
  loading.value = true;
  try {
    const csv = await fileToText(teachersFile.value);
    const data = await importTeachersCsv(csv);
    setImportResult('Importación profesores', data);
    await loadLogs();
  } finally {
    loading.value = false;
  }
}

async function removeLog(log: BulkImportLog): Promise<void> {
  if (!window.confirm('Eliminar este registro de importación/exportación?')) return;
  deletingLogId.value = log.id;
  try {
    await deleteBulkImportLog(log.id);
    await loadLogs();
  } finally {
    deletingLogId.value = '';
  }
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

onMounted(async () => {
  await loadLogs();
});
</script>

<template>
  <section>
    <header class="header-row">
      <div>
        <h3>Importación masiva</h3>
        <p class="muted">Exporta, importa y audita estudiantes/profesores por CSV</p>
      </div>
    </header>

    <div v-if="!isAdmin" class="card guard">Solo el administrador puede acceder a esta sección.</div>

    <div v-else class="grid">
      <article class="card block card-accent-teal">
        <div class="card-title">Paso 1. Plantillas y exportación</div>
        <div class="row">
          <button class="btn ghost" :disabled="loading" @click="downloadStudentsTemplate">Plantilla estudiantes</button>
          <button class="btn ghost" :disabled="loading" @click="downloadTeachersTemplate">Plantilla profesores</button>
          <button class="btn alt" :disabled="loading" @click="runExportStudents">Exportar estudiantes</button>
          <button class="btn alt" :disabled="loading" @click="runExportTeachers">Exportar profesores</button>
        </div>
      </article>

      <article class="card block card-accent-blue">
        <div class="card-title">Paso 2. Importar estudiantes</div>
        <input type="file" accept=".csv,text/csv" @change="handleFile('students', $event)" />
        <p class="muted file-name">{{ studentsFile ? studentsFile.name : 'Sin archivo seleccionado.' }}</p>
        <button class="btn primary" :disabled="loading || !studentsFile" @click="runImportStudents">Importar CSV estudiantes</button>
      </article>

      <article class="card block card-accent-green">
        <div class="card-title">Paso 3. Importar profesores</div>
        <input type="file" accept=".csv,text/csv" @change="handleFile('teachers', $event)" />
        <p class="muted file-name">{{ teachersFile ? teachersFile.name : 'Sin archivo seleccionado.' }}</p>
        <button class="btn primary" :disabled="loading || !teachersFile" @click="runImportTeachers">Importar CSV profesores</button>
      </article>

      <article v-if="result" class="card block" :class="result.status === 'success' ? 'card-accent-green' : result.status === 'partial' ? 'card-accent-amber' : 'card-accent-red'">
        <div class="card-title">Resultado: {{ result.title }}</div>
        <p>{{ result.summary }}</p>
        <p v-if="result.logId" class="muted">Registro: {{ result.logId }}</p>
        <ul v-if="result.errors.length > 0" class="error-list">
          <li v-for="(err, idx) in result.errors.slice(0, 12)" :key="`${idx}-${err}`">{{ err }}</li>
        </ul>
      </article>

      <article class="card block card-accent-blue">
        <div class="card-title">Historial reciente</div>
        <div v-if="loadingLogs" class="muted">Cargando historial...</div>
        <div v-else class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Entidad</th>
                <th>Operación</th>
                <th>Estado</th>
                <th>Total</th>
                <th>Creados</th>
                <th>Actualizados</th>
                <th>Omitidos</th>
                <th>Errores</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="log in logs" :key="log.id">
                <td>{{ formatDate(log.createdAt) }}</td>
                <td>{{ log.entityType === 'students' ? 'Estudiantes' : 'Profesores' }}</td>
                <td>{{ log.operation === 'import' ? 'Importación' : 'Exportación' }}</td>
                <td>{{ log.status }}</td>
                <td>{{ log.total }}</td>
                <td>{{ log.created }}</td>
                <td>{{ log.updated }}</td>
                <td>{{ log.skipped }}</td>
                <td>{{ log.errors.length }}</td>
                <td>
                  <button class="btn danger btn-sm" :disabled="deletingLogId === log.id" @click="removeLog(log)">
                    {{ deletingLogId === log.id ? 'Eliminando...' : 'Eliminar' }}
                  </button>
                </td>
              </tr>
              <tr v-if="logs.length === 0">
                <td colspan="10" class="muted">No hay registros aún.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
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

.guard {
  margin-top: 0.8rem;
  padding: 0.7rem 0.8rem;
  color: var(--red);
  background: var(--red-l);
  border-color: #efc5c5;
}

.grid {
  margin-top: 0.8rem;
  display: grid;
  gap: 0.8rem;
}

.block {
  padding: 1rem 1.25rem;
}

.card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin-bottom: 0.7rem;
}

.card-accent-blue {
  border-top: 4px solid var(--blue);
}

.card-accent-blue .card-title {
  color: var(--blue);
}

.card-accent-green {
  border-top: 4px solid var(--green);
}

.card-accent-green .card-title {
  color: var(--green);
}

.card-accent-teal {
  border-top: 4px solid var(--teal);
}

.card-accent-teal .card-title {
  color: var(--teal);
}

.card-accent-amber {
  border-top: 4px solid var(--amber);
}

.card-accent-amber .card-title {
  color: var(--amber);
}

.card-accent-red {
  border-top: 4px solid var(--red);
}

.card-accent-red .card-title {
  color: var(--red);
}

.row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

input[type='file'] {
  display: block;
  margin: 0.35rem 0 0.45rem;
}

.file-name {
  margin-bottom: 0.6rem;
  font-size: 12px;
}

.error-list {
  margin-top: 0.6rem;
  padding-left: 1rem;
  display: grid;
  gap: 0.2rem;
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
}

table {
  width: 100%;
  min-width: 980px;
  border-collapse: collapse;
}

th,
td {
  border-bottom: 1px solid var(--line);
  padding: 9px 12px;
  text-align: left;
}

th {
  font-size: 11px;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
</style>
