import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { CreateUserDto } from './dto/create-user.dto';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

function makeUniqueViolation(): QueryFailedError {
  const error = Object.create(QueryFailedError.prototype) as QueryFailedError & {
    code?: string;
  };
  error.code = '23505';
  return error;
}

describe('UsersService', () => {
  let service: UsersService;
  let repository: jest.Mocked<Pick<Repository<User>, 'create' | 'save' | 'find' | 'findOne'>>;

  beforeEach(async () => {
    repository = {
      create: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Pick<Repository<User>, 'create' | 'save' | 'find' | 'findOne'>>;

    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: repository,
        },
      ],
    }).compile();

    service = moduleRef.get(UsersService);
  });

  it('creates a user and normalizes the email', async () => {
    const dto: CreateUserDto = {
      firstName: 'Ana',
      lastName: 'Lopez',
      email: 'ANA@EXAMPLE.COM',
    };

    const created = {
      id: 'user-1',
      ...dto,
      email: 'ana@example.com',
      qrStableCode: 'qr-1',
      isActive: true,
      createdAt: new Date('2026-04-18T00:00:00.000Z'),
      updatedAt: new Date('2026-04-18T00:00:00.000Z'),
    } as User;

    repository.create!.mockReturnValue(created);
    repository.save!.mockResolvedValue(created);

    await expect(service.create(dto)).resolves.toMatchObject({
      id: 'user-1',
      email: 'ana@example.com',
      qrStableCode: 'qr-1',
    });
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ana@example.com' }),
    );
  });

  it('throws conflict when email or qr code already exists', async () => {
    repository.create!.mockReturnValue({} as User);
    repository.save!.mockRejectedValue(makeUniqueViolation());

    await expect(
      service.create({
        firstName: 'Ana',
        lastName: 'Lopez',
        email: 'ana@example.com',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('throws not found when user does not exist', async () => {
    repository.findOne!.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
