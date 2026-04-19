import { IsString, Length } from 'class-validator';

export class AssignTeacherGradeA3Dto {
  @IsString()
  @Length(1, 10)
  grado!: string;
}