export interface Teacher {
  id: string;
  nombre: string;
  user: string;
  rol: 'admin' | 'ia_ie' | 'profesor';
  asignaturas: string[];
  grados: string[];
}

export interface Student {
  id: string;
  nombre: string;
  grado: string;
  curso: string;
  email?: string;
  qrStableCode?: string;
  qrData?: string;
}

export interface LoginPayload {
  user: string;
  pass: string;
}

export interface StudentsExportResponse {
  filename: string;
  csv: string;
  total: number;
}

export interface TeachersExportResponse {
  filename: string;
  csv: string;
  total: number;
}

export interface AttendanceWeekRow {
  studentId: string;
  nombre: string;
  grado: string;
  curso: string;
  presentes: number;
  ausentes: number;
  tardanzas: number;
  porcentaje: number;
}

export interface AttendanceWeekResponse {
  subject: string;
  startDate: string;
  endDate: string;
  days: number;
  resumen: AttendanceWeekRow[];
}

export interface InstitutionalPeriodConfig {
  key: 'p1' | 'p2' | 'p3' | 'p4';
  label: string;
  startDate: string;
  endDate: string;
}

export interface AttendanceDayRow {
  studentId: string;
  nombre: string;
  grado: string;
  curso: string;
  estado: 'Presente' | 'Tardanza' | 'Ausente';
  hora: string | null;
}

export interface AttendanceDayResponse {
  subject: string;
  date: string;
  total: number;
  presentes: number;
  tardanzas: number;
  ausentes: number;
  registros: AttendanceDayRow[];
}

export interface BulkImportResponse {
  created: number;
  updated: number;
  skipped: number;
  total: number;
  errors: string[];
  logId?: string;
}

export interface BulkImportLog {
  id: string;
  entityType: 'students' | 'teachers';
  operation: 'import' | 'export';
  filename: string | null;
  created: number;
  updated: number;
  skipped: number;
  total: number;
  status: 'success' | 'partial' | 'error';
  errors: string[];
  performedByTeacherId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
