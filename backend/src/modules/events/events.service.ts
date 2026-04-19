import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Event } from './entities/event.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { EventResponseDto } from './dto/event-response.dto';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
  ) {}

  async create(dto: CreateEventDto): Promise<EventResponseDto> {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      throw new BadRequestException('Fechas invalidas para el evento.');
    }

    if (endsAt <= startsAt) {
      throw new BadRequestException('La fecha de fin debe ser mayor a la de inicio.');
    }

    const event = this.eventRepository.create({
      title: dto.title,
      description: dto.description ?? null,
      startsAt,
      endsAt,
      publicCode: dto.publicCode,
      isActive: true,
    });

    try {
      const saved = await this.eventRepository.save(event);
      return this.mapToResponse(saved);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException('Ya existe un evento con ese publicCode.');
      }
      throw error;
    }
  }

  async findAll(): Promise<EventResponseDto[]> {
    const events = await this.eventRepository.find({
      order: { startsAt: 'DESC' },
    });

    return events.map((event) => this.mapToResponse(event));
  }

  async findOne(id: string): Promise<EventResponseDto> {
    const event = await this.eventRepository.findOne({ where: { id } });
    if (!event) {
      throw new NotFoundException('Evento no encontrado.');
    }

    return this.mapToResponse(event);
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const code = (error as QueryFailedError & { code?: string | number }).code;
    return code === '23505' || code === 'ER_DUP_ENTRY' || code === 1062;
  }

  private mapToResponse(event: Event): EventResponseDto {
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      publicCode: event.publicCode,
      isActive: event.isActive,
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
    };
  }
}
