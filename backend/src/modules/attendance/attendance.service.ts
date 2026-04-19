import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Attendance } from './entities/attendance.entity';
import { RegisterAttendanceDto } from './dto/register-attendance.dto';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { AttendanceResponseDto } from './dto/attendance-response.dto';

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance)
    private readonly attendanceRepository: Repository<Attendance>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async register(dto: RegisterAttendanceDto): Promise<AttendanceResponseDto> {
    const event = await this.eventRepository.findOne({
      where: { id: dto.eventId, isActive: true },
    });

    if (!event) {
      throw new NotFoundException('Evento no encontrado o inactivo.');
    }

    const scannedAt = new Date(dto.scannedAt);
    if (Number.isNaN(scannedAt.getTime())) {
      throw new BadRequestException('La fecha scannedAt no es valida.');
    }

    if (scannedAt < event.startsAt || scannedAt > event.endsAt) {
      throw new BadRequestException(
        'La asistencia esta fuera de la ventana del evento.',
      );
    }

    const user = await this.resolveUser(dto);

    const attendance = this.attendanceRepository.create({
      eventId: event.id,
      userId: user.id,
      source: dto.source,
      scannedByUserId: dto.scannedByUserId ?? null,
      deviceFingerprint: dto.deviceFingerprint ?? null,
      ipAddress: dto.ipAddress ?? null,
      scannedAt,
    });

    try {
      const saved = await this.attendanceRepository.save(attendance);
      return this.mapToResponse(saved);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'La asistencia ya fue registrada para este usuario en el evento.',
        );
      }

      throw error;
    }
  }

  async listByEvent(eventId: string): Promise<AttendanceResponseDto[]> {
    const records = await this.attendanceRepository.find({
      where: { eventId },
      order: { scannedAt: 'ASC' },
    });

    return records.map((record) => this.mapToResponse(record));
  }

  private async resolveUser(dto: RegisterAttendanceDto): Promise<User> {
    if (!dto.userId && !dto.qrStableCode) {
      throw new BadRequestException(
        'Debes enviar userId o qrStableCode para registrar asistencia.',
      );
    }

    const user = dto.userId
      ? await this.userRepository.findOne({ where: { id: dto.userId, isActive: true } })
      : await this.userRepository.findOne({
          where: { qrStableCode: dto.qrStableCode, isActive: true },
        });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado o inactivo.');
    }

    return user;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const code = (error as QueryFailedError & { code?: string | number }).code;
    return code === '23505' || code === 'ER_DUP_ENTRY' || code === 1062;
  }

  private mapToResponse(attendance: Attendance): AttendanceResponseDto {
    return {
      id: attendance.id,
      eventId: attendance.eventId,
      userId: attendance.userId,
      source: attendance.source,
      scannedByUserId: attendance.scannedByUserId ?? null,
      deviceFingerprint: attendance.deviceFingerprint ?? null,
      ipAddress: attendance.ipAddress ?? null,
      scannedAt: attendance.scannedAt,
      createdAt: attendance.createdAt,
    };
  }
}
