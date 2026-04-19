import { IsString, Length } from 'class-validator';

export class LoginA3Dto {
  @IsString()
  @Length(3, 80)
  user!: string;

  @IsString()
  @Length(4, 120)
  pass!: string;
}
