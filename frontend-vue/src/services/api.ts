import axios from 'axios';
import type {
  AttendanceDayResponse,
  InstitutionalPeriodConfig,
  AttendanceWeekResponse,
  BulkImportLog,
  BulkImportResponse,
  LoginPayload,
  Student,
  StudentsExportResponse,
  Teacher,
  TeachersExportResponse,
} from '../types/asistencia';

const API_BASE = import.meta.env.VITE_API_BASE_URL
  || `${window.location.protocol}//${window.location.hostname}:3000/asistencia3`;

const client = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
});

export function setTeacherHeader(teacherId: string | null): void {
  if (teacherId) {
    client.defaults.headers.common['x-teacher-id'] = teacherId;
  } else {
    delete client.defaults.headers.common['x-teacher-id'];
  }
}

export async function login(payload: LoginPayload): Promise<Teacher> {
  const { data } = await client.post('/auth/login', payload);
  return data;
}

export async function fetchStudents(): Promise<Student[]> {
  const { data } = await client.get('/students');
  return data;
}

export async function createStudent(payload: {
  nombre: string;
  grado: string;
  curso: string;
  email?: string;
}): Promise<Student> {
  const { data } = await client.post('/students', payload);
  return data;
}

export async function deleteStudent(studentId: string): Promise<void> {
  await client.delete(`/students/${encodeURIComponent(studentId)}`);
}

export async function exportStudentsCsv(): Promise<StudentsExportResponse> {
  const { data } = await client.get('/students/export');
  return data;
}

export async function fetchTeachers(): Promise<Teacher[]> {
  const { data } = await client.get('/teachers');
  return data;
}

export async function createTeacher(payload: {
  nombre: string;
  user: string;
  pass: string;
  rol?: 'admin' | 'ia_ie' | 'profesor';
  asignaturas?: string[];
}): Promise<Teacher> {
  const { data } = await client.post('/teachers', payload);
  return data;
}

export async function deleteTeacher(teacherId: string): Promise<void> {
  await client.delete(`/teachers/${encodeURIComponent(teacherId)}`);
}

export async function fetchSubjects(): Promise<Array<{ id: string; nombre: string }>> {
  const { data } = await client.get('/subjects');
  return data;
}

export async function createSubject(nombre: string): Promise<{ id: string; nombre: string }> {
  const { data } = await client.post('/subjects', { nombre });
  return data;
}

export async function deleteSubject(nombre: string): Promise<void> {
  await client.delete(`/subjects/${encodeURIComponent(nombre)}`);
}

export async function assignTeacherSubject(teacherId: string, asignatura: string): Promise<Teacher> {
  const { data } = await client.patch(`/teachers/${encodeURIComponent(teacherId)}/subjects`, { asignatura });
  return data;
}

export async function assignTeacherGrade(teacherId: string, grado: string): Promise<Teacher> {
  const { data } = await client.patch(`/teachers/${encodeURIComponent(teacherId)}/grades`, { grado });
  return data;
}

export async function markAttendance(payload: {
  subject: string;
  date: string;
  studentId?: string;
  qrStableCode?: string;
  status: 'Presente' | 'Tardanza' | 'Ausente';
  source: 'scan' | 'manual';
  teacherId?: string;
}): Promise<void> {
  await client.post('/attendance/mark', payload);
}

export async function fetchWeekAttendance(params: {
  subject: string;
  startDate: string;
  endDate: string;
  teacherId?: string;
}): Promise<AttendanceWeekResponse> {
  const { data } = await client.get('/attendance/week', { params });
  return data;
}

export async function fetchDayAttendance(params: {
  subject: string;
  date: string;
  grado?: string;
  curso?: string;
  teacherId?: string;
}): Promise<AttendanceDayResponse> {
  const { data } = await client.get('/attendance/day', { params });
  return data;
}

export async function fetchPeriodConfigs(): Promise<InstitutionalPeriodConfig[]> {
  const { data } = await client.get('/periods');
  return data;
}

export async function updatePeriodConfigs(periods: InstitutionalPeriodConfig[]): Promise<InstitutionalPeriodConfig[]> {
  const { data } = await client.patch('/periods', { periods });
  return data;
}

export async function exportTeachersCsv(): Promise<TeachersExportResponse> {
  const { data } = await client.get('/teachers/export');
  return data;
}

export async function importStudentsCsv(csv: string): Promise<BulkImportResponse> {
  const { data } = await client.post('/students/import', { csv });
  return data;
}

export async function importTeachersCsv(csv: string): Promise<BulkImportResponse> {
  const { data } = await client.post('/teachers/import', { csv });
  return data;
}

export async function listBulkImportLogs(limit = 30): Promise<BulkImportLog[]> {
  const { data } = await client.get('/bulk-imports', { params: { limit } });
  return data;
}

export async function deleteBulkImportLog(logId: string): Promise<void> {
  await client.delete(`/bulk-imports/${encodeURIComponent(logId)}`);
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(href);
}
