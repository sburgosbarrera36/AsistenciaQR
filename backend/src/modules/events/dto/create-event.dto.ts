import { IsDateString, IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class CreateEventDto {
  @IsString()
  @Length(3, 160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;

  @IsString()
  @Length(3, 40)
  publicCode!: string;
}
