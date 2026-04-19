<script setup lang="ts">
import { Html5Qrcode } from 'html5-qrcode';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { fetchStudents, fetchSubjects, markAttendance } from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { Student } from '../types/asistencia';
import { getFriendlyAttendanceError } from '../utils/attendanceErrors';

const auth = useAuthStore();
const students = ref<Student[]>([]);
const subjects = ref<string[]>([]);
const subject = ref('');
const status = ref<'Presente' | 'Tardanza'>('Presente');
const scanner = ref<Html5Qrcode | null>(null);
const running = ref(false);
const loading = ref(true);
const manualCode = ref('');
const cameras = ref<Array<{ id: string; label: string }>>([]);
const selectedCameraId = ref('');
const alert = ref<{ type: 'ok' | 'error'; text: string } | null>(null);
const registerHistory = ref<Array<{ id: string; type: 'ok' | 'error'; text: string; at: string }>>([]);
let hideAlertTimer: number | null = null;
let scanLock = false;

const isReady = computed(() => Boolean(subject.value));

function showAlert(type: 'ok' | 'error', text: string): void {
  alert.value = { type, text };
  registerHistory.value.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    text,
    at: new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  });
  registerHistory.value = registerHistory.value.slice(0, 10);
  if (hideAlertTimer) window.clearTimeout(hideAlertTimer);
  hideAlertTimer = window.setTimeout(() => {
    alert.value = null;
    hideAlertTimer = null;
  }, 5500);
}

function parseScannedText(raw: string): { studentId?: string; qrStableCode?: string } {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return {};
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const url = new URL(cleaned);
      return {
        studentId: (url.searchParams.get('studentId') || url.searchParams.get('id') || '').trim() || undefined,
        qrStableCode: (url.searchParams.get('qrStableCode') || url.searchParams.get('qr') || '').trim() || undefined,
      };
    } catch {
      return { studentId: cleaned };
    }
  }
  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned) as {
        studentId?: string;
        id?: string;
        student_id?: string;
        qrStableCode?: string;
        qr?: string;
      };
      return {
        studentId: (parsed.studentId || parsed.id || parsed.student_id || '').trim() || undefined,
        qrStableCode: (parsed.qrStableCode || parsed.qr || '').trim() || undefined,
      };
    } catch {
      return { studentId: cleaned };
    }
  }
  return { studentId: cleaned, qrStableCode: cleaned };
}

async function registerAttendanceFromRaw(raw: string): Promise<void> {
  if (scanLock || !isReady.value) return;
  scanLock = true;
  try {
    const parsed = parseScannedText(raw);
    const scannedId = (parsed.studentId || '').trim().toLowerCase();
    const scannedQr = (parsed.qrStableCode || '').trim().toLowerCase();
    const matched = students.value.find((item) => {
      if (scannedId && item.id.toLowerCase() === scannedId) return true;
      if (scannedQr && item.qrStableCode?.toLowerCase() === scannedQr) return true;
      return false;
    });
    const studentLabel = matched?.nombre || parsed.studentId || parsed.qrStableCode || 'Estudiante';

    if (!scannedId && !scannedQr) {
      showAlert('error', 'No se encontró estudiante para el QR leído.');
      return;
    }

    await markAttendance({
      subject: subject.value,
      date: `${new Date().toISOString().split('T')[0]}T12:00:00.000Z`,
      studentId: parsed.studentId?.trim() || undefined,
      qrStableCode: parsed.qrStableCode?.trim() || undefined,
      status: status.value,
      source: 'scan',
      teacherId: auth.user?.id,
    });

    showAlert('ok', `Registro OK · Alumno: ${studentLabel} · Asignatura: ${subject.value}`);
  } catch (error) {
    const baseMessage = getFriendlyAttendanceError(error, {
      fallback: 'No se pudo registrar la asistencia.',
      mode: 'register',
    });
    if (baseMessage.toLowerCase().includes('ya registrada')) {
      const parsed = parseScannedText(raw);
      const scannedId = (parsed.studentId || '').trim().toLowerCase();
      const scannedQr = (parsed.qrStableCode || '').trim().toLowerCase();
      const matched = students.value.find((item) => {
        if (scannedId && item.id.toLowerCase() === scannedId) return true;
        if (scannedQr && item.qrStableCode?.toLowerCase() === scannedQr) return true;
        return false;
      });
      const studentLabel = matched?.nombre || parsed.studentId || parsed.qrStableCode || 'Estudiante';
      showAlert('error', `Ya registrado · Alumno: ${studentLabel} · Asignatura: ${subject.value}`);
    } else {
      showAlert('error', baseMessage);
    }
  } finally {
    window.setTimeout(() => {
      scanLock = false;
    }, 800);
  }
}

async function startScanner(): Promise<void> {
  if (!isReady.value || running.value) return;
  if (!scanner.value) scanner.value = new Html5Qrcode('scanner-region');
  const qrSize = window.innerWidth < 900 ? 300 : 380;
  const config = { fps: 12, qrbox: { width: qrSize, height: qrSize } };

  try {
    const preferred = selectedCameraId.value.trim();
    const source = preferred || { facingMode: 'environment' };
    await scanner.value.start(source as string | MediaTrackConstraints, config, async (decodedText) => registerAttendanceFromRaw(decodedText), () => undefined);
    running.value = true;
    return;
  } catch {
    try {
      const available = await Html5Qrcode.getCameras();
      cameras.value = available.map((item, index) => ({
        id: item.id,
        label: item.label?.trim() || `Cámara ${index + 1}`,
      }));
      if (cameras.value.length === 0) {
        throw new Error('No hay cámaras disponibles en este dispositivo.');
      }
      const fallbackId = selectedCameraId.value || cameras.value[0].id;
      await scanner.value.start(
        fallbackId,
        config,
        async (decodedText) => registerAttendanceFromRaw(decodedText),
        () => undefined,
      );
      running.value = true;
      const activeCamera = cameras.value.find((item) => item.id === fallbackId);
      showAlert('ok', `Cámara activa: ${activeCamera?.label || 'predeterminada'}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo iniciar la cámara para leer QR.';
      showAlert('error', message);
    }
  }
}

async function loadCameras(): Promise<void> {
  try {
    const available = await Html5Qrcode.getCameras();
    cameras.value = available.map((item, index) => ({
      id: item.id,
      label: item.label?.trim() || `Cámara ${index + 1}`,
    }));
    if (!selectedCameraId.value && cameras.value.length > 0) {
      selectedCameraId.value = cameras.value[0].id;
    }
  } catch {
    cameras.value = [];
  }
}

async function stopScanner(): Promise<void> {
  if (!scanner.value || !running.value) return;
  try {
    await scanner.value.stop();
    await scanner.value.clear();
  } finally {
    running.value = false;
  }
}

async function submitManual(): Promise<void> {
  if (!manualCode.value.trim()) return;
  await registerAttendanceFromRaw(manualCode.value);
  manualCode.value = '';
}

function clearHistory(): void {
  registerHistory.value = [];
}

onMounted(async () => {
  try {
    const [studentsData, subjectsData] = await Promise.all([fetchStudents(), fetchSubjects()]);
    students.value = studentsData;
    const catalog = subjectsData.map((item) => item.nombre);
    if (auth.user?.rol === 'admin') {
      subjects.value = catalog;
    } else {
      const assigned = auth.user?.asignaturas || [];
      subjects.value = assigned.length > 0 ? assigned : catalog;
    }
    subject.value = subjects.value[0] || '';
    await loadCameras();
  } finally {
    loading.value = false;
  }
});

onBeforeUnmount(async () => {
  if (hideAlertTimer) window.clearTimeout(hideAlertTimer);
  await stopScanner();
});
</script>

<template>
  <section>
    <header class="header-row">
      <div>
        <h3>Escanear QR</h3>
        <p class="muted">Registra la asistencia</p>
      </div>
    </header>

    <div class="card scan-shell">
      <div class="scan-head">
        <div>
          <div class="scan-title">Escáner con cámara</div>
          <div class="scan-sub">Configura y registra por cámara o manual.</div>
        </div>
      </div>

      <div class="scan-grid">
        <label>
          Asignatura activa
          <select v-model="subject">
            <option value="" disabled>Seleccionar...</option>
            <option v-for="item in subjects" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label>
          Estado
          <select v-model="status">
            <option value="Presente">Presente</option>
            <option value="Tardanza">Tardanza</option>
          </select>
        </label>
        <label>
          Cámara
          <select v-model="selectedCameraId" :disabled="running || cameras.length === 0">
            <option value="">Automática (trasera)</option>
            <option v-for="camera in cameras" :key="camera.id" :value="camera.id">{{ camera.label }}</option>
          </select>
        </label>
      </div>

      <div class="manual-panel card">
        <div class="card-title">Registro manual</div>
        <div class="manual-row">
          <input v-model="manualCode" type="text" placeholder="Ej: EST-0001 o QR-EST-0001" />
          <button class="btn alt action-btn" @click="submitManual">Registrar</button>
        </div>
      </div>

      <div class="scan-content">
        <div>
          <div v-if="loading" class="muted">Cargando escáner...</div>
          <div v-else class="scanner-stage">
            <div id="scanner-region" class="card scanner-box"></div>
            <div :class="['camera-overlay-actions', running ? 'is-running' : 'is-idle']">
              <button class="btn ghost action-btn" :disabled="!running" @click="stopScanner">Detener</button>
              <button class="btn primary action-btn" :disabled="running || !isReady" @click="startScanner">Iniciar cámara</button>
            </div>
          </div>
        </div>

        <aside class="card alerts-panel">
          <div class="alerts-head">
            <div class="card-title">Alertas de registro</div>
            <button class="btn btn-sm ghost" @click="clearHistory">Limpiar</button>
          </div>

          <div v-if="alert" :class="['scan-alert', alert.type === 'ok' ? 'ok' : 'error']">{{ alert.text }}</div>

          <div class="alerts-list" v-if="registerHistory.length > 0">
            <div v-for="item in registerHistory" :key="item.id" :class="['history-item', item.type]">
              <div class="history-time">{{ item.at }}</div>
              <div class="history-text">{{ item.text }}</div>
            </div>
          </div>
          <p v-else class="muted">Aún no hay registros para validar.</p>
        </aside>
      </div>
    </div>
  </section>
</template>

<style scoped>
section {
  min-height: calc(100vh - 110px);
  overflow-y: auto;
}

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.muted {
  color: var(--muted);
}

.action-btn {
  min-height: 36px;
}

.scan-shell {
  margin-top: 0.45rem;
  padding: 0.55rem;
  height: auto;
  display: grid;
  grid-template-rows: auto auto auto auto;
  overflow: visible;
}

.scan-title {
  font-weight: 600;
  font-size: 15px;
  margin-bottom: 4px;
}

.scan-sub {
  font-size: 12px;
  margin-bottom: 0;
  opacity: 0.75;
}

.scan-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.35rem;
}

.card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin-bottom: 0.5rem;
}

.scan-grid {
  display: grid;
  grid-template-columns: 220px 180px minmax(220px, 1fr);
  gap: 0.45rem;
  margin-bottom: 0.45rem;
}

.scan-content {
  margin-top: 0.45rem;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 0.55rem;
  align-items: start;
  min-height: auto;
  overflow: visible;
}

.scan-alert {
  margin-top: 0.45rem;
  padding: 0.55rem 0.65rem;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  text-align: left;
}

.scan-alert.ok {
  background: #e8f7ee;
  color: #0f5132;
  border: 1px solid #8ec5a2;
}

.scan-alert.error {
  background: #fdeceb;
  color: #7a1919;
  border: 1px solid #e2a8a8;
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

.manual-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
}

.manual-panel {
  margin-top: 0;
  padding: 0.45rem;
  border: 1px solid var(--line);
}

.scanner-box {
  min-height: 340px;
  height: min(56vh, 520px);
  max-height: 520px;
  max-width: 100%;
  margin: 0 auto;
  padding: 0.3rem;
  background: #111827;
  aspect-ratio: 4 / 3;
  overflow: hidden;
}

.scanner-stage {
  position: relative;
}

.camera-overlay-actions {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 8;
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
  justify-content: center;
  transition: all 0.25s ease;
}

.camera-overlay-actions.is-idle {
  padding: 0.4rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(17, 24, 39, 0.14);
}

.camera-overlay-actions.is-running {
  left: auto;
  top: 12px;
  right: 12px;
  transform: none;
  padding: 0.25rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.8);
}

#scanner-region {
  width: 100%;
  height: 100%;
  margin: 0 auto;
}

:deep(#scanner-region__scan_region) {
  width: 100% !important;
  height: 100% !important;
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
  border-radius: 8px;
  background: #000;
}

:deep(#scanner-region video),
:deep(#scanner-region canvas) {
  width: 100% !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  object-fit: cover;
  border-radius: 8px;
}

.alerts-panel {
  padding: 0.45rem;
  height: auto;
  max-height: none;
  overflow: visible;
}

.alerts-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.45rem;
}

.alerts-list {
  margin-top: 0.45rem;
  display: grid;
  gap: 0.35rem;
  max-height: 360px;
  overflow-y: auto;
}

.history-item {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.45rem 0.55rem;
  background: #fff;
}

.history-item.ok {
  border-color: #8ec5a2;
  background: #f3fbf6;
}

.history-item.error {
  border-color: #e2a8a8;
  background: #fff3f3;
}

.history-time {
  font-size: 11px;
  color: var(--muted);
  margin-bottom: 2px;
}

.history-text {
  font-size: 12px;
  font-weight: 600;
}

.history-item.ok .history-text {
  color: #0f5132;
}

.history-item.error .history-text {
  color: #7a1919;
}

@media (max-width: 900px) {
  section {
    min-height: calc(100vh - 96px);
  }

  .scan-content,
  .scan-grid {
    grid-template-columns: 1fr;
  }

  .scan-shell {
    grid-template-rows: auto auto auto auto;
    overflow: visible;
  }

  .scanner-box,
  .alerts-panel {
    height: auto;
    max-height: none;
  }

  .camera-overlay-actions {
    width: calc(100% - 16px);
    max-width: 100%;
  }

  .camera-overlay-actions.is-running {
    left: 8px;
    top: 8px;
    right: 8px;
  }

  .manual-row {
    grid-template-columns: 1fr;
  }
}
</style>
