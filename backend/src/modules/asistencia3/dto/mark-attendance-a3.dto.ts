import { IsDateString, IsIn, IsOptional, IsString, Length } from 'class-validator';

export class MarkAttendanceA3Dto {
  @IsString()
  @Length(1, 120)
  subject!: string;

  @IsDateString()
  date!: string;

  @IsOptional()
  @IsString()
  @Length(3, 40)
  studentId?: string;

  @IsOptional()
  @IsString()
  @Length(3, 120)
  qrStableCode?: string;

  @IsIn(['Presente', 'Ausente', 'Tardanza'])
  status!: 'Presente' | 'Ausente' | 'Tardanza';

  @IsOptional()
  @IsIn(['scan', 'manual'])
  source?: 'scan' | 'manual';

  @IsOptional()
  @IsString()
  @Length(1, 36)
  teacherId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  notes?: string;
}
