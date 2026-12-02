/**
 * Consumo de Neon (README, «Consumo de Neon»): el compute de Neon solo se suspende si pasan
 * ~5 min sin queries. Aquí se fija el comportamiento que lo permite:
 *  - en modo `scheduler` ningún servicio programa timers (no hay queries por reloj propio);
 *  - /health NO toca la BD (solo /health/db, de uso manual);
 *  - un barrido sin trabajo cuesta UNA query de lectura y no escribe nada;
 *  - kick tras encolar: procesa colas en la petición, nunca lanza y no espera más de la cuenta;
 *  - el claim optimista del correo evita duplicados entre kick y barrido.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@motek/database', () => ({
  prisma: { $connect: vi.fn(), $disconnect: vi.fn() },
  PrismaClient: vi.fn(),
}))

import { AppController } from '../app.controller'
import { EmailQueueService } from '../infrastructure/services/EmailQueueService'
import { VendeloOrderQueueService } from '../infrastructure/services/VendeloOrderQueueService'
import { WompiReconciliationService } from '../infrastructure/services/WompiReconciliationService'
import { ExpiredOrdersCleanupService } from '../infrastructure/services/ExpiredOrdersCleanupService'
import { QueueKickService } from '../infrastructure/services/QueueKickService'

describe('/health no despierta Neon', () => {
  it('GET /health responde sin ninguna query', () => {
    const queryRaw = vi.fn()
    const controller = new AppController({ client: { $queryRaw: queryRaw } } as never)
    expect(controller.health()).toMatchObject({ status: 'ok' })
    expect(queryRaw).not.toHaveBeenCalled()
  })

  it('GET /health/db sí hace SELECT 1 (diagnóstico manual)', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ one: 1 }])
    const controller = new AppController({ client: { $queryRaw: queryRaw } } as never)
    await expect(controller.healthDb()).resolves.toMatchObject({ status: 'ok', db: 'ok' })
    expect(queryRaw).toHaveBeenCalledTimes(1)
  })
})

describe('modo scheduler: sin timers propios', () => {
  beforeEach(() => {
    process.env['BACKGROUND_JOBS_MODE'] = 'scheduler'
  })
  afterEach(() => {
    delete process.env['BACKGROUND_JOBS_MODE']
  })

  it('ningún servicio programa un setInterval al arrancar', () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    const prisma = { client: {} } as never
    new EmailQueueService(prisma, {} as never).onModuleInit()
    new VendeloOrderQueueService(prisma, {} as never).onModuleInit()
    new WompiReconciliationService({} as never, {} as never, prisma, {} as never).onModuleInit()
    new ExpiredOrdersCleanupService(prisma).onModuleInit()
    expect(setIntervalSpy).not.toHaveBeenCalled()
    setIntervalSpy.mockRestore()
  })
})

describe('barrido en reposo', () => {
  it('EmailQueue sin pendientes: una sola query de lectura y ninguna escritura', async () => {
    const client = {
      emailQueue: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn(), update: vi.fn() },
      order: { findUnique: vi.fn() },
    }
    await new EmailQueueService({ client } as never, {} as never).processNext()
    expect(client.emailQueue.findMany).toHaveBeenCalledTimes(1)
    expect(client.emailQueue.updateMany).not.toHaveBeenCalled()
    expect(client.emailQueue.update).not.toHaveBeenCalled()
    expect(client.order.findUnique).not.toHaveBeenCalled()
  })

  it('EmailQueue: si otro proceso ya reclamó la fila, no envía el correo (sin duplicados kick+barrido)', async () => {
    const row = { id: 'q1', to: 'a@b.co', orderId: 'o1', attempts: 0, nextRetry: new Date() }
    const client = {
      emailQueue: {
        findMany: vi.fn().mockResolvedValue([row]),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        update: vi.fn(),
      },
      order: { findUnique: vi.fn() },
    }
    const email = { sendOrderConfirmation: vi.fn() }
    await new EmailQueueService({ client } as never, email as never).processNext()
    expect(client.emailQueue.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'q1', status: 'PENDING', nextRetry: row.nextRetry } }),
    )
    expect(email.sendOrderConfirmation).not.toHaveBeenCalled()
    expect(client.order.findUnique).not.toHaveBeenCalled()
  })

  it('EmailQueue: con el claim ganado envía y marca SENT', async () => {
    const row = { id: 'q1', to: 'a@b.co', orderId: 'o1', attempts: 0, nextRetry: new Date() }
    const client = {
      emailQueue: {
        findMany: vi.fn().mockResolvedValue([row]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
      order: { findUnique: vi.fn().mockResolvedValue({ id: 'o1', items: [] }) },
    }
    const email = { sendOrderConfirmation: vi.fn().mockResolvedValue(undefined) }
    await new EmailQueueService({ client } as never, email as never).processNext()
    expect(email.sendOrderConfirmation).toHaveBeenCalledTimes(1)
    expect(client.emailQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) }),
    )
  })
})

describe('QueueKickService', () => {
  afterEach(() => vi.useRealTimers())

  it('procesa correos y despacho a Vendelo', async () => {
    const email = { processNext: vi.fn().mockResolvedValue(undefined) }
    const vendelo = { processNext: vi.fn().mockResolvedValue(undefined) }
    await new QueueKickService(email as never, vendelo as never).kick()
    expect(email.processNext).toHaveBeenCalledTimes(1)
    expect(vendelo.processNext).toHaveBeenCalledTimes(1)
  })

  it('nunca lanza: un fallo en una cola no tumba la otra ni la petición', async () => {
    const email = { processNext: vi.fn().mockRejectedValue(new Error('resend caído')) }
    const vendelo = { processNext: vi.fn().mockResolvedValue(undefined) }
    await expect(new QueueKickService(email as never, vendelo as never).kick()).resolves.toBeUndefined()
    expect(vendelo.processNext).toHaveBeenCalledTimes(1)
  })

  it('no espera más de 15 s: si una cola se cuelga, responde igual', async () => {
    vi.useFakeTimers()
    const email = { processNext: vi.fn().mockReturnValue(new Promise(() => {})) }
    const vendelo = { processNext: vi.fn().mockResolvedValue(undefined) }
    const done = vi.fn()
    const p = new QueueKickService(email as never, vendelo as never).kick().then(done)
    await vi.advanceTimersByTimeAsync(14_000)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    await p
    expect(done).toHaveBeenCalled()
  })
})
