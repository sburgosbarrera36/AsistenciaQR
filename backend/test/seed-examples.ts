import { AttendanceSource } from '../src/modules/attendance/enums/attendance-source.enum';

export const sampleUsers = [
  {
    firstName: 'Ana',
    lastName: 'Lopez',
    email: 'ana.lopez@example.com',
    qrStableCode: 'QR-ANA-001',
  },
  {
    firstName: 'Carlos',
    lastName: 'Perez',
    email: 'carlos.perez@example.com',
    qrStableCode: 'QR-ADMIN-001',
  },
];

export const sampleEvent = {
  title: 'Matematicas 101',
  description: 'Clase de prueba para validar registro de asistencia.',
  startsAt: '2026-04-18T10:00:00.000Z',
  endsAt: '2026-04-18T11:00:00.000Z',
  publicCode: 'MATH-101',
};

export const sampleAttendanceByStudent = {
  eventId: 'REEMPLAZAR_EVENT_ID',
  qrStableCode: 'QR-ANA-001',
  source: AttendanceSource.STUDENT_SCAN,
  scannedAt: '2026-04-18T10:15:00.000Z',
};

export const sampleAttendanceByAdmin = {
  eventId: 'REEMPLAZAR_EVENT_ID',
  userId: 'REEMPLAZAR_USER_ID',
  scannedByUserId: 'REEMPLAZAR_ADMIN_USER_ID',
  source: AttendanceSource.ADMIN_SCAN,
  scannedAt: '2026-04-18T10:20:00.000Z',
};
