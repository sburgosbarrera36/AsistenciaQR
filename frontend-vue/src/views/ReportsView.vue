<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { fetchPeriodConfigs, fetchSubjects, fetchWeekAttendance, updatePeriodConfigs } from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { AttendanceWeekRow, InstitutionalPeriodConfig } from '../types/asistencia';

const auth = useAuthStore();
const route = useRoute();
const loading = ref(true);
const subjects = ref<string[]>([]);
const subject = ref('');
const threshold = ref(70);
const rows = ref<AttendanceWeekRow[]>([]);
const selectedGrade = ref('');
const selectedCourse = ref('');
const startDate = ref('');
const endDate = ref('');
const reportError = ref('');
const periodSaving = ref(false);
const alertsOnly = computed(() => route.query.mode === 'alerts');
const periodMode = computed(() => route.query.mode === 'period');
const canEditPeriodConfig = computed(() => auth.canManageUsers);
const selectedPeriodKey = ref<'week' | 'custom' | 'p1' | 'p2' | 'p3' | 'p4'>('week');
const periodConfigs = ref<InstitutionalPeriodConfig[]>([]);

function buildDefaultPeriods(baseYear: number): InstitutionalPeriodConfig[] {
  return [
    { key: 'p1', label: 'Periodo 1', startDate: `${baseYear}-01-01`, endDate: `${baseYear}-03-31` },
    { key: 'p2', label: 'Periodo 2', startDate: `${baseYear}-04-01`, endDate: `${baseYear}-06-30` },
    { key: 'p3', label: 'Periodo 3', startDate: `${baseYear}-07-01`, endDate: `${baseYear}-09-30` },
    { key: 'p4', label: 'Periodo 4', startDate: `${baseYear}-10-01`, endDate: `${baseYear}-12-31` },
  ];
}

function normalizePeriods(input: unknown): InstitutionalPeriodConfig[] {
  const defaults = buildDefaultPeriods(new Date().getFullYear());
  if (!Array.isArray(input)) return defaults;
  const byKey = new Map(defaults.map((item) => [item.key, item]));
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const key = (item as { key?: string }).key;
    if (!key || !byKey.has(key as InstitutionalPeriodConfig['key'])) continue;
    const current = byKey.get(key as InstitutionalPeriodConfig['key'])!;
    const start = (item as { startDate?: string }).startDate;
    const end = (item as { endDate?: string }).endDate;
    const label = (item as { label?: string }).label;
    byKey.set(key as InstitutionalPeriodConfig['key'], {
      ...current,
      label: typeof label === 'string' && label.trim() ? label.trim() : current.label,
      startDate: typeof start === 'string' && start ? start : current.startDate,
      endDate: typeof end === 'string' && end ? end : current.endDate,
    });
  }
  return defaults.map((item) => byKey.get(item.key) ?? item);
}

async function loadPeriodsFromServer(): Promise<void> {
  try {
    const data = await fetchPeriodConfigs();
    periodConfigs.value = normalizePeriods(data);
  } catch {
    periodConfigs.value = buildDefaultPeriods(new Date().getFullYear());
    reportError.value = 'No se pudo cargar la configuración de periodos institucionales.';
  }
}

function applySelectedPeriodRange(): void {
  if (selectedPeriodKey.value === 'week') {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 6);
    startDate.value = start.toISOString().split('T')[0];
    endDate.value = end.toISOString().split('T')[0];
    return;
  }
  if (selectedPeriodKey.value === 'custom') return;
  const selected = periodConfigs.value.find((item) => item.key === selectedPeriodKey.value);
  if (!selected) return;
  startDate.value = selected.startDate;
  endDate.value = selected.endDate;
}

async function persistPeriodConfigs(): Promise<void> {
  if (!canEditPeriodConfig.value) {
    return;
  }
  periodSaving.value = true;
  try {
    const saved = await updatePeriodConfigs(periodConfigs.value);
    periodConfigs.value = normalizePeriods(saved);
    reportError.value = '';
  } catch {
    reportError.value = 'No se pudieron guardar los periodos institucionales.';
  } finally {
    periodSaving.value = false;
  }
}

async function updatePeriodLabel(periodKey: InstitutionalPeriodConfig['key'], value: string): Promise<void> {
  const period = periodConfigs.value.find((item) => item.key === periodKey);
  if (!period) return;
  period.label = value.trim() || period.label;
  await persistPeriodConfigs();
  if (selectedPeriodKey.value === periodKey) {
    applySelectedPeriodRange();
  }
}

async function updatePeriodDates(periodKey: InstitutionalPeriodConfig['key'], field: 'startDate' | 'endDate', value: string): Promise<void> {
  const period = periodConfigs.value.find((item) => item.key === periodKey);
  if (!period) return;
  period[field] = value;
  await persistPeriodConfigs();
  if (selectedPeriodKey.value === periodKey) {
    applySelectedPeriodRange();
    await reload();
  }
}

async function onPeriodDateInput(periodKey: InstitutionalPeriodConfig['key'], field: 'startDate' | 'endDate', event: Event): Promise<void> {
  const target = event.target as HTMLInputElement | null;
  if (!target) return;
  await updatePeriodDates(periodKey, field, target.value);
}

async function onPeriodLabelInput(periodKey: InstitutionalPeriodConfig['key'], event: Event): Promise<void> {
  const target = event.target as HTMLInputElement | null;
  if (!target) return;
  await updatePeriodLabel(periodKey, target.value);
}

const gradeOptions = computed(() =>
  [...new Set(rows.value.map((item) => item.grado).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
);
const courseOptions = computed(() => {
  const base = selectedGrade.value
    ? rows.value.filter((item) => item.grado === selectedGrade.value)
    : rows.value;
  return [...new Set(base.map((item) => item.curso).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
});
const filteredRows = computed(() =>
  rows.value.filter((item) => {
    if (selectedGrade.value && item.grado !== selectedGrade.value) return false;
    if (selectedCourse.value && item.curso !== selectedCourse.value) return false;
    return true;
  }),
);
const sortedRows = computed(() =>
  [...filteredRows.value].sort((a, b) => (b.porcentaje || 0) - (a.porcentaje || 0)),
);

const lowAttendance = computed(() =>
  sortedRows.value
    .filter((item) => (item.porcentaje || 0) < threshold.value)
    .sort((a, b) => (a.porcentaje || 0) - (b.porcentaje || 0)),
);

const criticalThreshold = computed(() => Math.max(1, threshold.value - 20));
const averagePercent = computed(() => {
  if (filteredRows.value.length === 0) return 0;
  const sum = filteredRows.value.reduce((acc, item) => acc + (item.porcentaje || 0), 0);
  return Math.round(sum / filteredRows.value.length);
});
const criticalAlerts = computed(() =>
  lowAttendance.value.filter((item) => (item.porcentaje || 0) <= criticalThreshold.value),
);
const moderateAlerts = computed(() =>
  lowAttendance.value.filter((item) => (item.porcentaje || 0) > criticalThreshold.value),
);
const periodDays = computed(() => {
  if (!startDate.value || !endDate.value) return 0;
  const start = new Date(startDate.value);
  const end = new Date(endDate.value);
  const diff = end.getTime() - start.getTime();
  if (Number.isNaN(diff) || diff < 0) return 0;
  return Math.floor(diff / (1000 * 60 * 60 * 24)) + 1;
});
const selectedPeriodLabel = computed(() => {
  if (selectedPeriodKey.value === 'week') return 'Últimos 7 días';
  if (selectedPeriodKey.value === 'custom') return 'Personalizado';
  const period = periodConfigs.value.find((item) => item.key === selectedPeriodKey.value);
  return period?.label ?? 'Periodo';
});

function getSeverityClass(percentage: number): string {
  if (percentage < criticalThreshold.value) return 'critical';
  if (percentage < threshold.value) return 'warning';
  return 'ok';
}

function getSeverityLabel(percentage: number): string {
  if (percentage < criticalThreshold.value) return 'Crítico';
  if (percentage < threshold.value) return 'Seguimiento';
  return 'Estable';
}

function getIsoFromInputDate(inputDate: string): string {
  return `${inputDate}T12:00:00.000Z`;
}

function setPeriodByDays(days: number): void {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - (days - 1));
  startDate.value = start.toISOString().split('T')[0];
  endDate.value = end.toISOString().split('T')[0];
  selectedPeriodKey.value = 'custom';
}

function onManualDateChange(): void {
  selectedPeriodKey.value = 'custom';
  reload();
}

function isPeriodValid(): boolean {
  if (!startDate.value || !endDate.value) {
    reportError.value = 'Selecciona una fecha de inicio y una fecha de fin.';
    return false;
  }
  if (startDate.value > endDate.value) {
    reportError.value = 'La fecha inicial no puede ser mayor que la fecha final.';
    return false;
  }
  reportError.value = '';
  return true;
}

async function reload(): Promise<void> {
  if (!subject.value) return;
  if (!isPeriodValid()) return;
  loading.value = true;
  try {
    const data = await fetchWeekAttendance({
      subject: subject.value,
      startDate: getIsoFromInputDate(startDate.value),
      endDate: getIsoFromInputDate(endDate.value),
      teacherId: auth.user?.rol === 'profesor' ? auth.user.id : undefined,
    });
    rows.value = data.resumen || [];
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  try {
    await loadPeriodsFromServer();
    if (periodMode.value || alertsOnly.value) {
      selectedPeriodKey.value = 'p1';
    } else {
      selectedPeriodKey.value = 'week';
    }
    applySelectedPeriodRange();
    const data = await fetchSubjects();
    const catalog = data.map((item) => item.nombre);
    if (auth.user?.rol === 'admin') {
      subjects.value = catalog;
    } else {
      const assigned = auth.user?.asignaturas || [];
      subjects.value = assigned.length > 0 ? assigned : catalog;
    }
    subject.value = subjects.value[0] || '';
    await reload();
  } finally {
    loading.value = false;
  }
});

watch(selectedPeriodKey, () => {
  if (!canEditPeriodConfig.value && selectedPeriodKey.value === 'custom') {
    selectedPeriodKey.value = periodMode.value || alertsOnly.value ? 'p1' : 'week';
    return;
  }
  applySelectedPeriodRange();
  if (subject.value) {
    void reload();
  }
});

watch(selectedGrade, () => {
  if (selectedCourse.value && !courseOptions.value.includes(selectedCourse.value)) {
    selectedCourse.value = '';
  }
});
</script>

<template>
  <section>
    <header class="header-row">
      <div>
        <h3>{{ alertsOnly ? 'Alertas de asistencia' : periodMode ? 'Reporte por periodos' : 'Reporte semanal' }}</h3>
        <p class="muted">{{ alertsOnly ? `Alertas según ${selectedPeriodLabel} (${periodDays} días)` : periodMode ? `Desde ${startDate || '---'} hasta ${endDate || '---'} (${periodDays} días)` : `Resumen según ${selectedPeriodLabel} (${periodDays} días)` }}</p>
      </div>
      <button class="btn ghost" :disabled="loading || !subject" @click="reload">Actualizar</button>
    </header>

    <div class="card summary">
      <div class="card-title">Resumen rápido</div>
      <div class="summary-grid">
        <article class="stat compact"><p>Total estudiantes</p><h2>{{ filteredRows.length }}</h2></article>
        <article class="stat compact"><p>Promedio general</p><h2>{{ averagePercent }}%</h2></article>
        <article class="stat compact"><p>En alerta</p><h2>{{ lowAttendance.length }}</h2></article>
        <article class="stat compact"><p>Críticas</p><h2>{{ criticalAlerts.length }}</h2></article>
      </div>
    </div>

    <div class="card filters">
      <label>
        Asignatura
        <select v-model="subject" @change="reload">
          <option value="" disabled>Seleccionar...</option>
          <option v-for="item in subjects" :key="item" :value="item">{{ item }}</option>
        </select>
      </label>
      <label>
        Umbral alerta (%)
        <input v-model.number="threshold" type="number" min="1" max="100" />
      </label>
      <label>
        Grado
        <select v-model="selectedGrade">
          <option value="">Todos</option>
          <option v-for="grade in gradeOptions" :key="grade" :value="grade">{{ grade }}</option>
        </select>
      </label>
      <label>
        Curso
        <select v-model="selectedCourse">
          <option value="">Todos</option>
          <option v-for="course in courseOptions" :key="course" :value="course">{{ course }}</option>
        </select>
      </label>
      <label>
        Periodo
        <select v-model="selectedPeriodKey">
          <option value="week">Últimos 7 días</option>
          <option v-for="period in periodConfigs" :key="`filter-${period.key}`" :value="period.key">{{ period.label }}</option>
          <option v-if="canEditPeriodConfig" value="custom">Personalizado</option>
        </select>
      </label>
      <label v-if="canEditPeriodConfig && selectedPeriodKey === 'custom'">
        Desde
        <input v-model="startDate" type="date" @change="onManualDateChange" />
      </label>
      <label v-if="canEditPeriodConfig && selectedPeriodKey === 'custom'">
        Hasta
        <input v-model="endDate" type="date" @change="onManualDateChange" />
      </label>
      <div v-if="canEditPeriodConfig && selectedPeriodKey === 'custom'" class="range-actions">
        <button class="btn ghost btn-sm" @click="setPeriodByDays(7); reload()">7 días</button>
        <button class="btn ghost btn-sm" @click="setPeriodByDays(15); reload()">15 días</button>
        <button class="btn ghost btn-sm" @click="setPeriodByDays(30); reload()">30 días</button>
      </div>
      <p class="muted helper">Crítico: {{ criticalThreshold }}% o menos · Seguimiento: entre {{ criticalThreshold + 1 }}% y {{ threshold - 1 }}%</p>
    </div>

    <div v-if="periodMode && canEditPeriodConfig" class="card period-config">
      <div class="period-head">
        <h4>Configuración de periodos IE</h4>
        <label>
          Periodo activo
          <select v-model="selectedPeriodKey">
            <option v-for="period in periodConfigs" :key="`active-${period.key}`" :value="period.key">{{ period.label }}</option>
            <option value="custom">Personalizado</option>
          </select>
        </label>
      </div>
      <div class="period-grid">
        <article v-for="period in periodConfigs" :key="period.key" class="period-item">
          <label>
            Nombre del periodo
            <input
              :value="period.label"
              type="text"
              :disabled="!canEditPeriodConfig || periodSaving"
              @change="onPeriodLabelInput(period.key, $event)"
            />
          </label>
          <label>
            Desde
            <input
              :value="period.startDate"
              type="date"
              :disabled="!canEditPeriodConfig || periodSaving"
              @change="onPeriodDateInput(period.key, 'startDate', $event)"
            />
          </label>
          <label>
            Hasta
            <input
              :value="period.endDate"
              type="date"
              :disabled="!canEditPeriodConfig || periodSaving"
              @change="onPeriodDateInput(period.key, 'endDate', $event)"
            />
          </label>
        </article>
      </div>
      <p class="muted helper">Los periodos se guardan en el backend y quedan compartidos para toda la IE.</p>
    </div>

    <div v-if="reportError" class="error-box">{{ reportError }}</div>

    <div v-if="loading" class="muted">Cargando reporte...</div>
    <div v-else class="grid">
      <article v-if="!alertsOnly" class="card block card-accent-blue">
        <div class="card-title">Asistencia por día</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Estudiante</th>
                <th>Grado</th>
                <th>Curso</th>
                <th>Presentes</th>
                <th>Ausentes</th>
                <th>Tardanzas</th>
                <th>%</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in sortedRows" :key="row.studentId">
                <td>{{ row.nombre }}</td>
                <td>{{ row.grado }}</td>
                <td>{{ row.curso }}</td>
                <td><span class="count-pill present">{{ row.presentes || 0 }}</span></td>
                <td><span class="count-pill absent">{{ row.ausentes || 0 }}</span></td>
                <td><span class="count-pill late">{{ row.tardanzas || 0 }}</span></td>
                <td>
                  <span class="pct-pill" :class="getSeverityClass(row.porcentaje || 0)">{{ row.porcentaje || 0 }}%</span>
                </td>
                <td>
                  <span class="status-pill" :class="getSeverityClass(row.porcentaje || 0)">{{ getSeverityLabel(row.porcentaje || 0) }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>

      <article class="card block card-accent-amber">
        <div class="card-title">Detalle por estudiante</div>
        <div v-if="lowAttendance.length > 0" class="legend">
          <span class="status-pill critical">Crítico</span>
          <span class="status-pill warning">Seguimiento</span>
          <span class="status-pill ok">Estable</span>
        </div>

        <ul v-if="criticalAlerts.length > 0" class="alerts">
          <li v-for="row in criticalAlerts" :key="`critical-${row.studentId}`" class="critical-item">
            <strong>{{ row.nombre }}</strong>
            <span>{{ row.grado }} · {{ row.curso }}</span>
            <small>{{ row.ausentes || 0 }} ausencias · {{ row.tardanzas || 0 }} tardanzas</small>
            <b>{{ row.porcentaje || 0 }}%</b>
          </li>
        </ul>

        <ul v-if="moderateAlerts.length > 0" class="alerts">
          <li v-for="row in moderateAlerts" :key="`warning-${row.studentId}`">
            <strong>{{ row.nombre }}</strong>
            <span>{{ row.grado }} · {{ row.curso }}</span>
            <small>{{ row.ausentes || 0 }} ausencias · {{ row.tardanzas || 0 }} tardanzas</small>
            <b>{{ row.porcentaje || 0 }}%</b>
          </li>
        </ul>
        <p v-if="lowAttendance.length === 0" class="muted">Sin alertas para el umbral actual.</p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.8rem;
}

.muted {
  color: var(--muted);
}

.filters {
  padding: 0.8rem;
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 0.8rem;
  align-items: end;
}

.summary {
  margin-top: 0.8rem;
  padding: 0.8rem;
}

.card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin-bottom: 1rem;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.7rem;
}

.compact {
  padding: 0.85rem 0.9rem;
  border-left: 4px solid var(--blue);
}

.compact p {
  margin: 0;
  color: var(--muted);
}

.compact h2 {
  margin: 0.15rem 0 0;
}

.helper {
  margin: 0;
  align-self: center;
  grid-column: 1 / -1;
  font-size: 0.82rem;
}

.range-actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.error-box {
  border: 1px solid #ebaaaa;
  background: #fff0f0;
  color: #8b1f1f;
  border-radius: 10px;
  padding: 0.6rem 0.75rem;
  font-size: 0.86rem;
  font-weight: 600;
}

.period-config {
  padding: 0.9rem;
}

.period-head {
  display: flex;
  gap: 0.8rem;
  align-items: end;
  justify-content: space-between;
  margin-bottom: 0.75rem;
  flex-wrap: wrap;
}

.period-head h4 {
  margin: 0;
  font-size: 0.97rem;
}

.period-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.6rem;
}

.period-item {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 0.6rem;
  display: grid;
  gap: 0.45rem;
}

label {
  display: grid;
  gap: 0.3rem;
  font-size: 0.86rem;
}

select,
input {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
}

.grid {
  display: grid;
  gap: 0.8rem;
}

.block {
  padding: 0.8rem;
}

.card-accent-blue {
  border-top: 4px solid var(--blue);
}

.card-accent-blue .card-title {
  color: var(--blue);
}

.card-accent-amber {
  border-top: 4px solid var(--amber);
}

.card-accent-amber .card-title {
  color: var(--amber);
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
}

table {
  width: 100%;
  min-width: 860px;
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
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

.count-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.count-pill.present {
  background: var(--green-l);
  color: var(--green);
}

.count-pill.absent {
  background: var(--red-l);
  color: var(--red);
}

.count-pill.late {
  background: var(--amber-l);
  color: var(--amber);
}

.pct-pill,
.status-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid transparent;
}

.pct-pill.ok,
.status-pill.ok {
  background: var(--green-l);
  color: var(--green);
  border-color: #bcdcc5;
}

.pct-pill.warning,
.status-pill.warning {
  background: var(--amber-l);
  color: var(--amber);
  border-color: #ead8ac;
}

.pct-pill.critical,
.status-pill.critical {
  background: var(--red-l);
  color: var(--red);
  border-color: #efc5c5;
}

.legend {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-bottom: 0.55rem;
}

.alerts {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 0.45rem;
}

.alerts li {
  border: 1px solid #f3c8c8;
  border-radius: 8px;
  background: #fff7f7;
  padding: 0.55rem;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: center;
}

.alerts small {
  color: var(--muted);
  grid-column: 1 / -1;
}

.alerts .critical-item {
  border-color: #e7a7a7;
  background: #ffecec;
}

.alerts span {
  color: var(--muted);
}

.alerts b {
  color: var(--red);
}

:root[data-theme='dark'] .alerts li {
  background: rgba(255, 125, 125, 0.09);
  border-color: rgba(255, 125, 125, 0.2);
}

:root[data-theme='dark'] .alerts .critical-item {
  background: rgba(255, 125, 125, 0.14);
  border-color: rgba(255, 125, 125, 0.28);
}

:root[data-theme='dark'] .error-box {
  border-color: rgba(252, 165, 165, 0.32);
  background: rgba(127, 29, 29, 0.22);
  color: #fecaca;
}

@media (max-width: 900px) {
  .filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .period-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .alerts li {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .filters,
  .period-grid {
    grid-template-columns: 1fr;
  }
}
</style>
