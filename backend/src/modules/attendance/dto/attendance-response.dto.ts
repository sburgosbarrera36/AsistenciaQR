import { AttendanceSource } from '../enums/attendance-source.enum';

export class AttendanceResponseDto {
  id!: string;
  eventId!: string;
  userId!: string;
  source!: AttendanceSource;
  scannedByUserId?: string | null;
  deviceFingerprint?: string | null;
  ipAddress?: string | null;
  scannedAt!: Date;
  createdAt!: Date;
}
