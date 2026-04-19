import { ConflictException, BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { CreateEventDto } from './dto/create-event.dto';
import { Event } from './entities/event.entity';
import { EventsService } from './events.service';

function makeUniqueViolation(): QueryFailedError {
  const error = Object.create(QueryFailedError.prototype) as QueryFailedError & {
    code?: string;
  };
  error.code = '23505';
  return error;
}

describe('EventsService', () => {
  let service: EventsService;
  let repository: jest.Mocked<Pick<Repository<Event>, 'create' | 'save' | 'find' | 'findOne'>>;

  beforeEach(async () => {
    repository = {
      create: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Pick<Repository<Event>, 'create' | 'save' | 'find' | 'findOne'>>;

    const moduleRef = await Test.createTestingModule({
      providers: [
        EventsService,
        {
          provide: getRepositoryToken(Event),
          useValue: repository,
        },
      ],
    }).compile();

    service = moduleRef.get(EventsService);
  });

  it('creates an event with valid dates', async () => {
    const dto: CreateEventDto = {
      title: 'Matemáticas',
      description: 'Clase de prueba',
      startsAt: '2026-04-18T10:00:00.000Z',
      endsAt: '2026-04-18T11:00:00.000Z',
      publicCode: 'MATH-001',
    };

    const created = {
      id: 'event-1',
      ...dto,
      description: 'Clase de prueba',
      startsAt: new Date(dto.startsAt),
      endsAt: new Date(dto.endsAt),
      isActive: true,
      createdAt: new Date('2026-04-18T00:00:00.000Z'),
      updatedAt: new Date('2026-04-18T00:00:00.000Z'),
    } as Event;

    repository.create!.mockReturnValue(created);
    repository.save!.mockResolvedValue(created);

    await expect(service.create(dto)).resolves.toMatchObject({
      id: 'event-1',
      publicCode: 'MATH-001',
    });
  });

  it('rejects inverted date ranges', async () => {
    await expect(
      service.create({
        title: 'Matemáticas',
        startsAt: '2026-04-18T11:00:00.000Z',
        endsAt: '2026-04-18T10:00:00.000Z',
        publicCode: 'MATH-001',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws conflict when publicCode already exists', async () => {
    repository.create!.mockReturnValue({} as Event);
    repository.save!.mockRejectedValue(makeUniqueViolation());

    await expect(
      service.create({
        title: 'Matemáticas',
        startsAt: '2026-04-18T10:00:00.000Z',
        endsAt: '2026-04-18T11:00:00.000Z',
        publicCode: 'MATH-001',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('throws not found when event does not exist', async () => {
    repository.findOne!.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
