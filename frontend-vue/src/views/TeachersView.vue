<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  assignTeacherGrade,
  assignTeacherSubject,
  createSubject,
  createTeacher,
  deleteSubject,
  deleteTeacher,
  fetchSubjects,
  fetchTeachers,
} from '../services/api';
import { useAuthStore } from '../stores/auth';
import type { Teacher } from '../types/asistencia';

const auth = useAuthStore();
const loading = ref(true);
const saving = ref(false);
const deletingId = ref('');
const deletingSubject = ref('');
const teachers = ref<Teacher[]>([]);
const subjects = ref<string[]>([]);
const msg = ref('');

const createForm = reactive({
  nombre: '',
  user: '',
  pass: '',
  rol: 'profesor' as 'admin' | 'ia_ie' | 'profesor',
});

const subjectForm = reactive({
  nombre: '',
});

const assignForm = reactive({
  teacherId: '',
  subject: '',
  grade: '',
});

const usuariosAsignables = computed(() =>
  teachers.value.filter((item) => item.rol === 'profesor' || item.rol === 'admin'),
);
const usuariosGestion = computed(() =>
  teachers.value.filter((item) => item.rol === 'profesor' || item.rol === 'admin' || item.rol === 'ia_ie'),
);
const canManage = computed(() => auth.canManageUsers);

function roleLabel(role: Teacher['rol']): string {
  if (role === 'admin') return 'Administrador';
  if (role === 'ia_ie') return 'IA IE';
  return 'Profesor';
}

function roleClass(role: Teacher['rol']): string {
  if (role === 'admin') return 'admin';
  if (role === 'ia_ie') return 'iaie';
  return 'profesor';
}

async function reload(): Promise<void> {
  loading.value = true;
  try {
    const [teachersData, subjectsData] = await Promise.all([fetchTeachers(), fetchSubjects()]);
    teachers.value = teachersData;
    subjects.value = subjectsData.map((item) => item.nombre);
    if (!assignForm.teacherId) assignForm.teacherId = usuariosAsignables.value[0]?.id || '';
    if (!assignForm.subject) assignForm.subject = subjects.value[0] || '';
  } finally {
    loading.value = false;
  }
}

async function onCreateTeacher(): Promise<void> {
  if (!canManage.value) return;
  if (!createForm.nombre.trim() || !createForm.user.trim() || !createForm.pass.trim()) return;
  saving.value = true;
  msg.value = '';
  try {
    await createTeacher({
      nombre: createForm.nombre.trim(),
      user: createForm.user.trim(),
      pass: createForm.pass,
      rol: createForm.rol,
      asignaturas: [],
    });
    createForm.nombre = '';
    createForm.user = '';
    createForm.pass = '';
    createForm.rol = 'profesor';
    msg.value = 'Docente creado correctamente.';
    await reload();
  } finally {
    saving.value = false;
  }
}

async function onCreateSubject(): Promise<void> {
  if (!canManage.value) return;
  if (!subjectForm.nombre.trim()) return;
  saving.value = true;
  msg.value = '';
  try {
    await createSubject(subjectForm.nombre.trim());
    subjectForm.nombre = '';
    msg.value = 'Asignatura registrada en catálogo.';
    await reload();
  } finally {
    saving.value = false;
  }
}

async function onDeleteSubject(subjectName: string): Promise<void> {
  if (!auth.isAdmin) return;
  const cleanName = subjectName.trim();
  if (!cleanName) return;
  if (!window.confirm(`Eliminar asignatura ${cleanName}? Se quitará de los docentes asignados.`)) return;
  saving.value = true;
  deletingSubject.value = cleanName;
  msg.value = '';
  try {
    await deleteSubject(cleanName);
    if (assignForm.subject === cleanName) {
      assignForm.subject = '';
    }
    msg.value = 'Asignatura eliminada correctamente.';
    await reload();
  } finally {
    deletingSubject.value = '';
    saving.value = false;
  }
}

async function onAssignSubject(): Promise<void> {
  if (!canManage.value || !assignForm.teacherId || !assignForm.subject) return;
  saving.value = true;
  msg.value = '';
  try {
    await assignTeacherSubject(assignForm.teacherId, assignForm.subject);
    msg.value = 'Asignatura asignada correctamente.';
    await reload();
  } finally {
    saving.value = false;
  }
}

async function onAssignGrade(): Promise<void> {
  if (!canManage.value || !assignForm.teacherId || !assignForm.grade.trim()) return;
  saving.value = true;
  msg.value = '';
  try {
    await assignTeacherGrade(assignForm.teacherId, assignForm.grade.trim());
    assignForm.grade = '';
    msg.value = 'Grado/curso asignado correctamente.';
    await reload();
  } finally {
    saving.value = false;
  }
}

async function onDeleteTeacher(teacher: Teacher): Promise<void> {
  if (!canManage.value || teacher.rol === 'admin') return;
  if (!window.confirm(`Eliminar docente ${teacher.nombre}?`)) return;
  deletingId.value = teacher.id;
  msg.value = '';
  try {
    await deleteTeacher(teacher.id);
    msg.value = 'Docente eliminado correctamente.';
    await reload();
  } finally {
    deletingId.value = '';
  }
}

onMounted(async () => {
  await reload();
});
</script>

<template>
  <section class="teachers-page">
    <header class="header-row">
      <div>
        <h3>Docentes</h3>
        <p class="muted">Asignación de asignaturas y grados/cursos por usuario.</p>
      </div>
      <button class="btn ghost" :disabled="loading || saving" @click="reload">Actualizar</button>
    </header>

    <div v-if="!canManage" class="card guard">Solo usuarios con privilegios de gestión pueden administrar docentes.</div>

    <template v-else>
      <div class="grid-top">
        <article class="card block">
          <h4>Registrar docente</h4>
          <div class="fields">
            <input v-model="createForm.nombre" type="text" placeholder="Nombre completo" />
            <input v-model="createForm.user" type="text" placeholder="Usuario" />
            <input v-model="createForm.pass" type="password" placeholder="Contraseña" />
            <select v-model="createForm.rol">
              <option value="profesor">Profesor</option>
              <option value="ia_ie">IA IE</option>
              <option value="admin" v-if="auth.isAdmin">Administrador</option>
            </select>
          </div>
          <button class="btn primary" :disabled="saving" @click="onCreateTeacher">Agregar docente</button>
        </article>

        <article v-if="auth.isAdmin" class="card block">
          <h4>Catálogo de asignaturas</h4>
          <div class="row">
            <input v-model="subjectForm.nombre" type="text" placeholder="Nueva asignatura" />
            <button class="btn alt" :disabled="saving" @click="onCreateSubject">Registrar</button>
          </div>
          <div class="subject-list">
            <div class="subject-row" v-for="subject in subjects" :key="subject">
              <span class="chip">{{ subject }}</span>
              <button
                class="btn btn-sm danger"
                :disabled="saving || deletingSubject === subject"
                @click="onDeleteSubject(subject)"
              >
                {{ deletingSubject === subject ? 'Eliminando...' : 'Eliminar' }}
              </button>
            </div>
          </div>
        </article>
      </div>

      <article v-if="auth.isAdmin" class="card block">
        <h4>Asignar materias y grados/cursos</h4>
        <div class="assign-grid">
          <select v-model="assignForm.teacherId">
            <option value="" disabled>Selecciona usuario...</option>
            <option v-for="teacher in usuariosAsignables" :key="teacher.id" :value="teacher.id">{{ teacher.nombre }} ({{ teacher.rol }})</option>
          </select>

          <select v-model="assignForm.subject">
            <option value="" disabled>Selecciona asignatura...</option>
            <option v-for="subject in subjects" :key="subject" :value="subject">{{ subject }}</option>
          </select>
          <button class="btn alt" :disabled="saving" @click="onAssignSubject">Asignar asignatura</button>

          <input v-model="assignForm.grade" type="text" placeholder="Ej: 8°" />
          <button class="btn alt" :disabled="saving" @click="onAssignGrade">Asignar grado</button>
        </div>
        <p v-if="msg" class="ok">{{ msg }}</p>
      </article>

      <article class="card block">
        <h4>Listado de usuarios</h4>
        <div v-if="loading" class="muted">Cargando docentes...</div>
        <div v-else class="list">
          <div class="teacher" v-for="teacher in usuariosGestion" :key="teacher.id">
            <div class="teacher-main">
              <div class="person-cell">
                <span class="person-icon" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
                    <circle cx="8" cy="5" r="3" />
                    <path d="M2 14c0-3 2.7-5 6-5s6 2 6 5" />
                  </svg>
                </span>
                <strong>{{ teacher.nombre }}</strong>
              </div>
              <div class="sub">{{ teacher.user }}</div>
            </div>
            <div class="chips">
              <span class="chip role" :class="roleClass(teacher.rol)">
                {{ roleLabel(teacher.rol) }}
              </span>
              <span class="chip" v-for="subject in teacher.asignaturas" :key="`${teacher.id}-s-${subject}`">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M3 2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H3z" />
                  <path d="M5 5h6M5 8h6" />
                </svg>
                <span>{{ subject }}</span>
              </span>
              <span class="chip grade" v-for="grade in teacher.grados" :key="`${teacher.id}-g-${grade}`">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M2 8 8 2l6 6-6 6z" />
                  <path d="M8 2v12" />
                </svg>
                <span>{{ grade }}</span>
              </span>
            </div>
            <div class="teacher-actions">
              <button
                class="btn btn-sm"
                :class="teacher.rol === 'admin' ? 'ghost' : 'danger'"
                :disabled="teacher.rol === 'admin' || deletingId === teacher.id"
                @click="onDeleteTeacher(teacher)"
              >
                <svg v-if="teacher.rol !== 'admin' && deletingId !== teacher.id" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M2 4h12" />
                  <path d="M6 2h4" />
                  <rect x="3" y="4" width="10" height="10" rx="1" />
                </svg>
                {{ teacher.rol === 'admin' ? 'Protegido' : (deletingId === teacher.id ? 'Eliminando...' : 'Eliminar') }}
              </button>
            </div>
          </div>
        </div>
      </article>
    </template>
  </section>
</template>

<style scoped>
.teachers-page {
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

.guard {
  margin-top: 0.8rem;
  padding: 0.7rem 0.8rem;
  color: var(--red);
  background: var(--red-l);
  border-color: #efc5c5;
}

:root[data-theme='dark'] .guard {
  background: rgba(255, 125, 125, 0.12);
  border-color: rgba(255, 125, 125, 0.22);
  color: #ffb0b0;
}

.grid-top {
  margin-top: 0.8rem;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.8rem;
}

.block {
  padding: 1rem 1.25rem;
  border-top: 3px solid var(--brand);
}

.block h4 {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.07em;
  margin: 0 0 0.8rem;
}

.fields {
  display: grid;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}

.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
}

input,
select {
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
}

:root[data-theme='dark'] input,
:root[data-theme='dark'] select {
  background: #122030;
  color: #e5eefb;
  border-color: rgba(148, 163, 184, 0.22);
}

.assign-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 0.5rem;
}

.ok {
  color: var(--green);
  background: var(--green-l);
  border: 1px solid #bcdcc5;
  border-radius: 8px;
  padding: 0.45rem 0.6rem;
  margin: 0.65rem 0 0;
  font-weight: 600;
}

:root[data-theme='dark'] .ok {
  background: rgba(103, 197, 122, 0.12);
  border-color: rgba(103, 197, 122, 0.22);
  color: #bfecc8;
}

.chips {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.55rem;
}

.subject-list {
  display: grid;
  gap: 0.45rem;
  margin-top: 0.55rem;
}

.subject-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.6rem;
}

.chip {
  background: var(--blue-l);
  border: 1px solid #c9d9ea;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 11px;
  color: var(--blue-d);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

:root[data-theme='dark'] .chip {
  background: rgba(100, 169, 255, 0.14);
  border-color: rgba(100, 169, 255, 0.24);
  color: #cbe0ff;
}

.chip.role.profesor {
  background: #eef5ff;
  border-color: #ccdcf2;
  color: #2a5f97;
}

:root[data-theme='dark'] .chip.role.profesor {
  background: rgba(100, 169, 255, 0.14);
  border-color: rgba(100, 169, 255, 0.24);
  color: #cbe0ff;
}

.chip.role.iaie {
  background: #eef8f6;
  border-color: #c8e2dc;
  color: #0f6e56;
}

:root[data-theme='dark'] .chip.role.iaie {
  background: rgba(92, 208, 179, 0.14);
  border-color: rgba(92, 208, 179, 0.24);
  color: #b7f0df;
}

.chip.role.admin {
  background: #f1efe8;
  border-color: #d9d2bd;
  color: #635529;
}

:root[data-theme='dark'] .chip.role.admin {
  background: rgba(170, 154, 96, 0.14);
  border-color: rgba(170, 154, 96, 0.24);
  color: #e8dbab;
}

.chip svg {
  width: 11px;
  height: 11px;
}

.chip.grade {
  background: var(--green-l);
  border-color: #bcdcc5;
  color: var(--green);
}

:root[data-theme='dark'] .chip.grade {
  background: rgba(103, 197, 122, 0.14);
  border-color: rgba(103, 197, 122, 0.24);
  color: #bfecc8;
}

.list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 0.75rem;
}

.teacher {
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 0.65rem;
  background: #fff;
  display: grid;
  grid-template-columns: 1fr;
  align-items: start;
  gap: 0.55rem;
  height: 100%;
}

:root[data-theme='dark'] .teacher {
  background: #111c2b;
  border-color: rgba(148, 163, 184, 0.22);
}

.teacher-actions {
  display: flex;
  justify-content: flex-start;
}

.teacher-main {
  min-width: 0;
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

.person-icon svg {
  width: 13px;
  height: 13px;
}

.sub {
  color: var(--muted);
  font-size: 0.82rem;
}

:root[data-theme='dark'] .sub {
  color: #9aa8bc;
}

@media (max-width: 980px) {
  .grid-top {
    grid-template-columns: 1fr;
  }

  .assign-grid {
    grid-template-columns: 1fr;
  }

  .teacher {
    grid-template-columns: 1fr;
  }
}
</style>
