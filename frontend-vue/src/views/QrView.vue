<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import QRCode from 'qrcode';
import { fetchStudents } from '../services/api';
import type { Student } from '../types/asistencia';

const loading = ref(true);
const busy = ref(false);
const students = ref<Student[]>([]);
const qrMap = reactive<Record<string, string>>({});
const selectedId = ref('');
const gradeFilter = ref('');
const courseFilter = ref('');
const page = ref(1);
const PAGE_SIZE = 24;

function getStudentQrText(student: Student): string {
  if (student.qrData && String(student.qrData).trim()) return String(student.qrData);
  return JSON.stringify({ studentId: student.id, qrStableCode: student.qrStableCode || `QR-${student.id}` });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function getBadgeWidth(ctx: CanvasRenderingContext2D, text: string): number {
  ctx.font = '600 28px "Segoe UI", sans-serif';
  return Math.ceil(ctx.measureText(text).width) + 40;
}

function drawBadge(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, bgColor: string, textColor: string): number {
  const width = getBadgeWidth(ctx, text);
  const height = 46;
  roundRect(ctx, x, y, width, height, 23);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 28px "Segoe UI", sans-serif';
  ctx.fillText(text, x + width / 2, y + height / 2);
  return width;
}

function ensureDataUrlToImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo cargar la imagen QR'));
    image.src = dataUrl;
  });
}

function drawStudentQrCard(
  ctx: CanvasRenderingContext2D,
  student: Student,
  qrImage: HTMLImageElement,
  cardX: number,
  cardY: number,
  cardW: number,
  cardH: number,
): void {
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 68, 124, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0c447c';
  ctx.font = '700 34px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Codigo QR de Asistencia', cardX + cardW / 2, cardY + 56);

  const qrBoxSize = Math.min(cardW * 0.56, cardH * 0.5);
  const qrBoxX = cardX + (cardW - qrBoxSize) / 2;
  const qrBoxY = cardY + 96;
  roundRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const qrInnerPadding = 34;
  ctx.drawImage(qrImage, qrBoxX + qrInnerPadding, qrBoxY + qrInnerPadding, qrBoxSize - qrInnerPadding * 2, qrBoxSize - qrInnerPadding * 2);

  const textStartY = qrBoxY + qrBoxSize + 44;
  ctx.fillStyle = '#1f2937';
  ctx.font = '700 40px "Segoe UI", sans-serif';
  ctx.fillText(student.nombre, cardX + cardW / 2, textStartY);

  const gradeText = `Grado ${student.grado}`;
  const courseText = `Curso ${student.curso}`;
  const gradeWidth = getBadgeWidth(ctx, gradeText);
  const courseWidth = getBadgeWidth(ctx, courseText);
  const totalBadgeWidth = gradeWidth + 16 + courseWidth;
  const startX = cardX + (cardW - totalBadgeWidth) / 2;
  const badgeY = textStartY + 36;
  drawBadge(ctx, gradeText, startX, badgeY, '#dbeafe', '#1e3a8a');
  drawBadge(ctx, courseText, startX + gradeWidth + 16, badgeY, '#e0e7ff', '#4338ca');

  ctx.fillStyle = '#4b5563';
  ctx.font = '600 32px "Segoe UI", sans-serif';
  ctx.fillText(student.id, cardX + cardW / 2, badgeY + 86);

  ctx.fillStyle = '#6b7280';
  ctx.font = '500 22px "Segoe UI", sans-serif';
  ctx.fillText('AsistenciaQR', cardX + cardW / 2, cardY + cardH - 38);
}

async function getQrDataUrl(student: Student): Promise<string> {
  if (qrMap[student.id]) return qrMap[student.id];
  const dataUrl = await QRCode.toDataURL(getStudentQrText(student), {
    margin: 1,
    width: 420,
    color: { dark: '#000000', light: '#ffffff' },
  });
  qrMap[student.id] = dataUrl;
  return dataUrl;
}

const grades = computed(() => [...new Set(students.value.map((item) => item.grado))].sort((a, b) => a.localeCompare(b, 'es')));
const courses = computed(() => [...new Set(students.value.map((item) => item.curso))].sort((a, b) => a.localeCompare(b, 'es')));

const filtered = computed(() => {
  return students.value.filter((item) => {
    const byGrade = !gradeFilter.value || item.grado === gradeFilter.value;
    const byCourse = !courseFilter.value || item.curso === courseFilter.value;
    return byGrade && byCourse;
  });
});

const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)));

const paged = computed(() => {
  const current = Math.min(page.value, totalPages.value);
  const start = (current - 1) * PAGE_SIZE;
  return filtered.value.slice(start, start + PAGE_SIZE);
});

const selectedStudent = computed(() => filtered.value.find((item) => item.id === selectedId.value) || null);

const selectedQr = ref('');

watch(selectedStudent, async (student) => {
  if (!student) {
    selectedQr.value = '';
    return;
  }
  selectedQr.value = await getQrDataUrl(student);
});

watch([gradeFilter, courseFilter], () => {
  page.value = 1;
  if (!filtered.value.some((item) => item.id === selectedId.value)) {
    selectedId.value = filtered.value[0]?.id || '';
  }
});

watch(paged, async (list) => {
  await Promise.all(list.map((item) => getQrDataUrl(item)));
});

function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

async function downloadSingle(student: Student): Promise<void> {
  busy.value = true;
  try {
    const qrDataUrl = await getQrDataUrl(student);
    const qrImage = await ensureDataUrlToImage(qrDataUrl);

    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo preparar la descarga');

    ctx.fillStyle = '#eef3fb';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawStudentQrCard(ctx, student, qrImage, 60, 60, 780, 1080);
    downloadDataUrl(canvas.toDataURL('image/png'), `${student.id}_tarjeta_qr.png`);
  } finally {
    busy.value = false;
  }
}

async function downloadBatch(): Promise<void> {
  if (filtered.value.length === 0) return;
  busy.value = true;
  try {
    const perPage = 6;
    const totalSheets = Math.ceil(filtered.value.length / perPage);

    for (let sheet = 0; sheet < totalSheets; sheet += 1) {
      const batch = filtered.value.slice(sheet * perPage, (sheet + 1) * perPage);
      const canvas = document.createElement('canvas');
      canvas.width = 2100;
      canvas.height = 2970;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo preparar la descarga masiva');

      ctx.fillStyle = '#eef3fb';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const cols = 2;
      const gapX = 84;
      const gapY = 84;
      const marginX = 120;
      const marginY = 120;
      const cardW = (canvas.width - marginX * 2 - gapX) / cols;
      const cardH = (canvas.height - marginY * 2 - gapY * 2) / 3;

      for (let i = 0; i < batch.length; i += 1) {
        const student = batch[i];
        const qrImage = await ensureDataUrlToImage(await getQrDataUrl(student));
        const row = Math.floor(i / cols);
        const col = i % cols;
        const x = marginX + col * (cardW + gapX);
        const y = marginY + row * (cardH + gapY);
        drawStudentQrCard(ctx, student, qrImage, x, y, cardW, cardH);
      }

      const suffix = totalSheets > 1 ? `_lote_${sheet + 1}_de_${totalSheets}` : '';
      downloadDataUrl(canvas.toDataURL('image/png'), `qrs_tarjetas${suffix}.png`);
    }
  } finally {
    busy.value = false;
  }
}

async function printBatch(): Promise<void> {
  if (filtered.value.length === 0) return;
  busy.value = true;
  try {
    const printableCards: string[] = [];
    for (const student of filtered.value) {
      const qr = await getQrDataUrl(student);
      printableCards.push(`
        <article class="print-card">
          <img src="${qr}" alt="QR ${student.nombre}" />
          <h3>${student.nombre}</h3>
          <p>Grado ${student.grado} · Curso ${student.curso}</p>
          <small>${student.id}</small>
        </article>
      `);
    }

    const popup = window.open('', '_blank', 'width=1200,height=900');
    if (!popup) return;
    popup.document.write(`
      <html>
        <head>
          <title>Tarjetas QR</title>
          <style>
            body { font-family: "Segoe UI", sans-serif; margin: 0; padding: 18px; background: #eef3fb; }
            .grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 18px; }
            .print-card { background: #fff; border: 1px solid #dbe2ef; border-radius: 14px; padding: 16px; text-align: center; break-inside: avoid; }
            .print-card img { width: 170px; height: 170px; object-fit: contain; }
            .print-card h3 { margin: 10px 0 6px; font-size: 18px; }
            .print-card p { margin: 0; color: #334155; }
            .print-card small { color: #64748b; }
            @media print { body { background: #fff; padding: 0; } .grid { gap: 10px; } }
          </style>
        </head>
        <body>
          <section class="grid">${printableCards.join('')}</section>
        </body>
      </html>
    `);
    popup.document.close();
    popup.onload = () => {
      popup.print();
    };
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  try {
    students.value = await fetchStudents();
    selectedId.value = students.value[0]?.id || '';
    await Promise.all(students.value.slice(0, PAGE_SIZE).map((item) => getQrDataUrl(item)));
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section>
    <header class="header-row">
      <div>
        <h3>Códigos QR</h3>
        <p class="muted">Genera e imprime los QR</p>
      </div>
      <div class="actions">
        <button class="btn ghost" :disabled="busy || filtered.length === 0" @click="printBatch">Imprimir tarjetas</button>
        <button class="btn alt" :disabled="busy || filtered.length === 0" @click="downloadBatch">Descargar lote</button>
      </div>
    </header>

    <div class="card summary">
      <div class="card-title">Resumen rápido</div>
      <div class="summary-grid">
        <article class="stat compact"><p>Total</p><h2>{{ students.length }}</h2></article>
        <article class="stat compact"><p>Visibles</p><h2>{{ filtered.length }}</h2></article>
        <article class="stat compact"><p>Páginas</p><h2>{{ totalPages }}</h2></article>
      </div>
    </div>

    <div class="card filters">
      <label>
        Grado
        <select v-model="gradeFilter">
          <option value="">Todos</option>
          <option v-for="grade in grades" :key="grade" :value="grade">{{ grade }}</option>
        </select>
      </label>
      <label>
        Curso
        <select v-model="courseFilter">
          <option value="">Todos</option>
          <option v-for="course in courses" :key="course" :value="course">{{ course }}</option>
        </select>
      </label>
      <label class="grow">
        Vista previa
        <select v-model="selectedId">
          <option v-for="student in filtered" :key="student.id" :value="student.id">
            {{ student.nombre }} - {{ student.grado }}/{{ student.curso }}
          </option>
        </select>
      </label>
    </div>

    <div v-if="loading" class="muted">Cargando QR...</div>
    <div v-else class="layout">
      <aside class="card preview card-accent-blue" v-if="selectedStudent">
        <div class="card-title">QR individual</div>
        <div class="qr-center" id="qr-display">
          <div v-if="selectedQr" class="qr-focus">
            <img :src="selectedQr" :alt="'QR ' + selectedStudent.nombre" />
          </div>
          <div v-else class="muted">Selecciona un estudiante</div>
        </div>
        <div class="preview-info">
          <h4>{{ selectedStudent.nombre }}</h4>
          <p>Grado {{ selectedStudent.grado }} · Curso {{ selectedStudent.curso }}</p>
          <small>{{ selectedStudent.id }}</small>
        </div>
        <button class="btn primary" :disabled="busy" @click="downloadSingle(selectedStudent)">Descargar tarjeta</button>
      </aside>

      <div class="card list card-accent-teal">
        <div class="card-title">Todos los QR</div>
        <div class="meta">
          <span>{{ filtered.length }} visibles</span>
          <span>Pagina {{ Math.min(page, totalPages) }} de {{ totalPages }}</span>
        </div>
        <div class="grid">
          <article v-for="student in paged" :key="student.id" class="qr-card">
            <img v-if="qrMap[student.id]" :src="qrMap[student.id]" :alt="'QR ' + student.nombre" />
            <h5>{{ student.nombre }}</h5>
            <p>{{ student.grado }} · {{ student.curso }}</p>
            <small>{{ student.id }}</small>
            <button class="btn ghost" :disabled="busy" @click="downloadSingle(student)">Descargar</button>
          </article>
        </div>
        <div class="pager" v-if="totalPages > 1">
          <button class="btn ghost" :disabled="page <= 1" @click="page -= 1">Anterior</button>
          <button class="btn ghost" :disabled="page >= totalPages" @click="page += 1">Siguiente</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 1rem;
}

.muted {
  color: var(--muted);
}

.actions {
  display: flex;
  gap: 0.5rem;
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
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
}

.card-accent-blue {
  border-top: 4px solid var(--blue);
}

.card-accent-blue .card-title {
  color: var(--blue);
}

.card-accent-teal {
  border-top: 4px solid var(--teal);
}

.card-accent-teal .card-title {
  color: var(--teal);
}

.compact {
  padding: 0.85rem 0.9rem;
  border-left: 4px solid var(--teal);
}

.compact p {
  margin: 0;
  color: var(--muted);
}

.compact h2 {
  margin: 0.15rem 0 0;
}

.filters {
  padding: 0.85rem;
  display: grid;
  grid-template-columns: 150px 150px minmax(0, 1fr);
  gap: 0.8rem;
}

label {
  display: grid;
  gap: 0.3rem;
  font-size: 0.87rem;
}

.grow {
  min-width: 0;
}

select {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 0.55rem 0.6rem;
  font-family: inherit;
}

.layout {
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 0.8rem;
}

.preview {
  padding: 0.9rem;
  text-align: center;
}

.qr-focus {
  display: inline-flex;
  justify-content: center;
  width: 100%;
}

.qr-focus img {
  width: 190px;
  height: 190px;
  object-fit: contain;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 12px;
}

.preview-info {
  margin-top: 0.6rem;
}

.preview h4 {
  margin: 0;
}

.preview p,
.preview small {
  color: var(--muted);
}

.preview-info p {
  margin: 0.2rem 0;
}

.preview-info small {
  font-size: 0.72rem;
}

.preview .btn {
  width: 100%;
  margin-top: 0.6rem;
}

.list {
  padding: 0.8rem;
}

.meta {
  display: flex;
  justify-content: space-between;
  color: var(--muted);
  font-size: 0.85rem;
  margin-bottom: 0.6rem;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
  gap: 0.7rem;
}

.qr-card {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #f9fcfc;
  padding: 0.55rem;
  text-align: center;
}

.qr-card img {
  width: 108px;
  height: 108px;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 8px;
}

.qr-card h5 {
  margin: 0.45rem 0 0;
  font-size: 0.92rem;
}

.qr-card p {
  margin: 0.2rem 0;
  color: var(--muted);
  font-size: 0.82rem;
}

.qr-card small {
  color: var(--muted);
  font-size: 0.72rem;
}

.qr-card .btn {
  width: 100%;
  margin-top: 0.4rem;
}

.pager {
  margin-top: 0.8rem;
  display: flex;
  justify-content: center;
  gap: 0.5rem;
}

@media (max-width: 900px) {
  .layout {
    grid-template-columns: 1fr;
  }

  .filters {
    grid-template-columns: 1fr;
  }
}
</style>
