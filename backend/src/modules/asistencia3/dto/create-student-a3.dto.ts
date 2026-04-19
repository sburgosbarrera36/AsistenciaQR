import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class CreateStudentA3Dto {
  @IsString()
  @Length(3, 160)
  nombre!: string;

  @IsString()
  @Length(1, 10)
  grado!: string;

  @IsString()
  @Length(1, 10)
  curso!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;
}
