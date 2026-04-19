import { IsString, Length } from 'class-validator';

export class AssignTeacherSubjectA3Dto {
  @IsString()
  @Length(2, 120)
  asignatura!: string;
}
