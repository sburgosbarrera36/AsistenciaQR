import { IsDateString, IsEnum, IsOptional, IsUUID, Length } from 'class-validator';
import { AttendanceSource } from '../enums/attendance-source.enum';

export class RegisterAttendanceDto {
  @IsUUID()
  eventId!: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @Length(8, 100)
  qrStableCode?: string;

  @IsEnum(AttendanceSource)
  source!: AttendanceSource;

  @IsOptional()
  @IsUUID()
  scannedByUserId?: string;

  @IsOptional()
  @Length(3, 120)
  deviceFingerprint?: string;

  @IsOptional()
  @Length(7, 45)
  ipAddress?: string;

  @IsDateString()
  scannedAt!: string;
}
