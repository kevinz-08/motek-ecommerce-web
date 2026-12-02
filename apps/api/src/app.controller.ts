import { Controller, Get } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { SkipThrottle } from '@nestjs/throttler'
import { Public } from './auth/decorators/public.decorator'
import { PrismaService } from './infrastructure/database/prisma.service'

@ApiTags('health')
@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Health check — solo estado del proceso (NO consulta la BD, para que Neon pueda dormir)' })
  health() {
    return { status: 'ok', uptime: process.uptime() }
  }

  @Get('health/db')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Diagnóstico manual — SELECT 1 contra la BD. No usar en monitores de uptime ni probes.' })
  async healthDb() {
    // Si lanza, la excepción llega al HttpExceptionFilter → 500
    await this.prisma.client.$queryRaw`SELECT 1`
    return { status: 'ok', db: 'ok', uptime: process.uptime() }
  }
}
