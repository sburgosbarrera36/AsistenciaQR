import { IsArray, IsIn, IsOptional, IsString, Length } from 'class-validator';

export class CreateTeacherA3Dto {
  @IsString()
  @Length(3, 160)
  nombre!: string;

  @IsString()
  @Length(3, 80)
  user!: string;

  @IsString()
  @Length(4, 120)
  pass!: string;

  @IsOptional()
  @IsIn(['admin', 'ia_ie', 'profesor'])
  rol?: 'admin' | 'ia_ie' | 'profesor';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  asignaturas?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  grados?: string[];
}
