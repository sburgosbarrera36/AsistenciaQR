export class EventResponseDto {
  id!: string;
  title!: string;
  description?: string | null;
  startsAt!: Date;
  endsAt!: Date;
  publicCode!: string;
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}
