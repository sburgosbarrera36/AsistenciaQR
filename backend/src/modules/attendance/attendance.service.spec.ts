import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Attendance } from './entities/attendance.entity';
import { AttendanceService } from './attendance.service';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { AttendanceSource } from './enums/attendance-source.enum';
import { RegisterAttendanceDto } from './dto/register-attendance.dto';

function makeUniqueViolation(): QueryFailedError {
  const error = Object.create(QueryFailedError.prototype) as QueryFailedError & {
    code?: string;
  };
  error.code = '23505';
  return error;
}

describe('AttendanceService', () => {
  let service: AttendanceService;
  let attendanceRepository: jest.Mocked<Pick<Repository<Attendance>, 'create' | 'save' | 'find'>>;
  let eventRepository: jest.Mocked<Pick<Repository<Event>, 'findOne'>>;
  let userRepository: jest.Mocked<Pick<Repository<User>, 'findOne'>>;

  beforeEach(async () => {
    attendanceRepository = {
      create: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
    } as unknown as jest.Mocked<Pick<Repository<Attendance>, 'create' | 'save' | 'find'>>;
    eventRepository = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Pick<Repository<Event>, 'findOne'>>;
    userRepository = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Pick<Repository<User>, 'findOne'>>;

    const moduleRef = await Test.createTestingModule({
      providers: [
        AttendanceService,
        {
          provide: getRepositoryToken(Attendance),
          useValue: attendanceRepository,
        },
        {
          provide: getRepositoryToken(Event),
          useValue: eventRepository,
        },
        {
          provide: getRepositoryToken(User),
          useValue: userRepository,
        },
      ],
    }).compile();

    service = moduleRef.get(AttendanceService);
  });

  it('registers attendance using qrStableCode', async () => {
    const event = {
      id: 'event-1',
      startsAt: new Date('2026-04-18T10:00:00.000Z'),
      endsAt: new Date('2026-04-18T11:00:00.000Z'),
      isActive: true,
    } as Event;
    const user = {
      id: 'user-1',
      isActive: true,
    } as User;
    const saved = {
      id: 'attendance-1',
      eventId: event.id,
      userId: user.id,
      source: AttendanceSource.STUDENT_SCAN,
      scannedAt: new Date('2026-04-18T10:30:00.000Z'),
      createdAt: new Date('2026-04-18T10:30:01.000Z'),
      scannedByUserId: null,
      deviceFingerprint: null,
      ipAddress: null,
    } as Attendance;

    eventRepository.findOne!.mockResolvedValue(event);
    userRepository.findOne!.mockResolvedValue(user);
    attendanceRepository.create!.mockReturnValue(saved);
    attendanceRepository.save!.mockResolvedValue(saved);

    const dto: RegisterAttendanceDto = {
      eventId: 'event-1',
      qrStableCode: 'QR-12345678',
      source: AttendanceSource.STUDENT_SCAN,
      scannedAt: '2026-04-18T10:30:00.000Z',
    };

    await expect(service.register(dto)).resolves.toMatchObject({
      id: 'attendance-1',
      userId: 'user-1',
      eventId: 'event-1',
    });
  });

  it('rejects attendance outside the event window', async () => {
    eventRepository.findOne!.mockResolvedValue({
      id: 'event-1',
      startsAt: new Date('2026-04-18T10:00:00.000Z'),
      endsAt: new Date('2026-04-18T11:00:00.000Z'),
      isActive: true,
    } as Event);

    await expect(
      service.register({
        eventId: 'event-1',
        userId: 'user-1',
        source: AttendanceSource.ADMIN_SCAN,
        scannedAt: '2026-04-18T09:30:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws conflict when attendance already exists', async () => {
    eventRepository.findOne!.mockResolvedValue({
      id: 'event-1',
      startsAt: new Date('2026-04-18T10:00:00.000Z'),
      endsAt: new Date('2026-04-18T11:00:00.000Z'),
      isActive: true,
    } as Event);
    userRepository.findOne!.mockResolvedValue({
      id: 'user-1',
      isActive: true,
    } as User);
    attendanceRepository.create!.mockReturnValue({} as Attendance);
    attendanceRepository.save!.mockRejectedValue(makeUniqueViolation());

    await expect(
      service.register({
        eventId: 'event-1',
        userId: 'user-1',
        source: AttendanceSource.ADMIN_SCAN,
        scannedAt: '2026-04-18T10:30:00.000Z',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('throws not found if event is missing', async () => {
    eventRepository.findOne!.mockResolvedValue(null);

    await expect(
      service.register({
        eventId: 'event-1',
        userId: 'user-1',
        source: AttendanceSource.ADMIN_SCAN,
        scannedAt: '2026-04-18T10:30:00.000Z',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
