import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { RegisterAttendanceDto } from './dto/register-attendance.dto';
import { AttendanceResponseDto } from './dto/attendance-response.dto';

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Post('register')
  register(
    @Body() body: RegisterAttendanceDto,
  ): Promise<AttendanceResponseDto> {
    return this.attendanceService.register(body);
  }

  @Get('event/:eventId')
  listByEvent(@Param('eventId') eventId: string): Promise<AttendanceResponseDto[]> {
    return this.attendanceService.listByEvent(eventId);
  }
}
