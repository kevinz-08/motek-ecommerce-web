import 'reflect-metadata'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Test } from '@nestjs/testing'
import { ForbiddenException } from '@nestjs/common'

// vi.mock se alza (hoist) antes de los imports — @motek/database ya estará mockeado
// cuando PrismaService intente importarlo.
vi.mock('@motek/database', () => ({
  prisma: { client: { $connect: vi.fn(), $disconnect: vi.fn() } },
  PrismaClient: vi.fn(),
}))

vi.mock('@motek/domain', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    // Las interfaces TypeScript no existen en runtime; placeholder para vitest
    IOrderRepository: undefined,
    IProductRepository: undefined,
    IPaymentService: undefined,
    IVendeloShippingPort: undefined,
    ICouponRepository: undefined,
    IShipmentRepository: undefined,
    ICityCoverageRepository: undefined,
    OrderStatus: undefined,
    // Usar function() (no arrow) para que sea compatible con `new CreateOrder(...)`
    CreateOrder: vi.fn().mockImplementation(function () {
      return {
        execute: vi.fn().mockResolvedValue({
          ok: true,
          value: { order: mockOrder, payment: mockPayment, shippingQuoteFallback: false },
        }),
      }
    }),
    ValidateCoupon: vi.fn().mockImplementation(function () {
      return { execute: vi.fn() }
    }),
  }
})

import { OrdersController } from '../orders/orders.controller'
import { WompiService } from '../infrastructure/services/WompiService'
import { MercadoPagoService } from '../infrastructure/services/MercadoPagoService'
import { ResendEmailService } from '../infrastructure/services/ResendEmailService'
import { PrismaService } from '../infrastructure/database/prisma.service'
import { EmailQueueService } from '../infrastructure/services/EmailQueueService'
import { VendeloOrderQueueService } from '../infrastructure/services/VendeloOrderQueueService'
import { StorefrontCacheService } from '../infrastructure/services/StorefrontCacheService'
import { QueueKickService } from '../infrastructure/services/QueueKickService'
import {
  ORDER_REPOSITORY,
  PRODUCT_REPOSITORY,
  PAYMENT_SERVICE,
  VENDELO_SHIPPING_PORT,
  COUPON_REPOSITORY,
  SHIPMENT_REPOSITORY,
  CITY_COVERAGE_REPOSITORY,
} from '../infrastructure/injection-tokens'
import type { JwtUser } from '../auth/decorators/current-user.decorator'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const mockOrder = {
  id: 'order-abc123',
  userId: 'user-1',
  contactEmail: 'user@test.com',
  total: 5000000,
  status: 'PENDING',
  items: [],
  shippingAddress: {
    fullName: 'Test User',
    address: 'Calle 1',
    city: 'Bogotá',
    department: 'Cundinamarca',
    phone: '3001234567',
  },
}

const mockPayment = {
  publicKey: 'pub_test',
  integritySignature: 'sig-abc',
  reference: 'ORDER-abc123-1000',
  amountInCents: 5000000,
  currency: 'COP',
}

const mockOrderRepo = {
  save: vi.fn(),
  findById: vi.fn(),
  findByUserId: vi.fn(),
  updateStatus: vi.fn().mockResolvedValue(undefined),
  transitionFromPending: vi.fn(),
  decrementStock: vi.fn(),
  count: vi.fn(),
  findVendeloOrderIdsBatch: vi.fn(),
  restockItems: vi.fn().mockResolvedValue(undefined),
}
const mockShipmentRepo = {
  findByOrderId: vi.fn(),
  upsert: vi.fn().mockResolvedValue(undefined),
  atomicUpdateStatus: vi.fn().mockResolvedValue({ applied: true }),
  updateTrackingDetails: vi.fn().mockResolvedValue(undefined),
}
const mockProductRepo = { findById: vi.fn(), save: vi.fn(), findAll: vi.fn() }
const mockWompiService = { initiate: vi.fn(), validateWebhook: vi.fn(), createTransaction: vi.fn() }
const mockEmailService = {
  sendOrderReceived: vi.fn().mockResolvedValue(undefined),
}
const mockPrismaClient = {
  $connect: vi.fn().mockResolvedValue(undefined),
  $disconnect: vi.fn().mockResolvedValue(undefined),
  settings: { findUnique: vi.fn().mockResolvedValue({ value: 'false' }) },
}
const mockMercadoPagoService = { initiate: vi.fn() }
const mockEmailQueue = { enqueue: vi.fn().mockResolvedValue(undefined) }
const mockVendeloOrderQueue = { enqueue: vi.fn().mockResolvedValue(undefined) }
const mockShippingPort = { quoteOrder: vi.fn(), createShipments: vi.fn(), cancelOrder: vi.fn() }
const mockCouponRepo = { findByCode: vi.fn(), findAll: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() }

const mockUser: JwtUser = { id: 'user-1', email: 'user@test.com', role: 'CUSTOMER' }

// ── Setup ─────────────────────────────────────────────────────────────────────

async function buildController() {
  const module = await Test.createTestingModule({
    controllers: [OrdersController],
    providers: [
      { provide: ORDER_REPOSITORY, useValue: mockOrderRepo },
      { provide: PRODUCT_REPOSITORY, useValue: mockProductRepo },
      { provide: PAYMENT_SERVICE, useValue: mockWompiService },
      { provide: VENDELO_SHIPPING_PORT, useValue: mockShippingPort },
      { provide: COUPON_REPOSITORY, useValue: mockCouponRepo },
      { provide: SHIPMENT_REPOSITORY, useValue: mockShipmentRepo },
      { provide: CITY_COVERAGE_REPOSITORY, useValue: { findByCityCode: vi.fn().mockResolvedValue(null) } },
      { provide: WompiService, useValue: mockWompiService },
      { provide: MercadoPagoService, useValue: mockMercadoPagoService },
      { provide: ResendEmailService, useValue: mockEmailService },
      { provide: PrismaService, useValue: { client: mockPrismaClient } },
      { provide: EmailQueueService, useValue: mockEmailQueue },
      { provide: VendeloOrderQueueService, useValue: mockVendeloOrderQueue },
      { provide: StorefrontCacheService, useValue: { revalidateOrderProducts: vi.fn().mockResolvedValue(undefined), revalidateTags: vi.fn() } },
      { provide: QueueKickService, useValue: { kick: vi.fn().mockResolvedValue(undefined) } },
    ],
  }).compile()

  return module.get(OrdersController)
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('OrdersController', () => {
  let controller: OrdersController

  beforeEach(async () => {
    vi.clearAllMocks()
    mockPrismaClient.settings.findUnique.mockResolvedValue({ value: 'false' })
    controller = await buildController()
  })

  describe('POST /orders — create()', () => {
    const dto = {
      items: [{ productId: 'prod-1', quantity: 2 }],
      shippingAddress: {
        fullName: 'Test User',
        address: 'Calle 1',
        city: 'Bogotá',
        department: 'Cundinamarca',
        phone: '3001234567',
      },
      buyer: { idType: 'CC' as const, idNumber: '1000123456' },
      paymentProvider: 'WOMPI' as const,
    }

    it('devuelve el pedido y los parámetros de pago cuando el use case tiene éxito', async () => {
      const result = await controller.create(dto, mockUser)
      expect(result).toEqual({ order: mockOrder, payment: mockPayment, shippingQuoteFallback: false })
    })

    it('lanza el error del dominio cuando el use case falla', async () => {
      const { CreateOrder } = await import('@motek/domain')
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return {
          execute: vi.fn().mockResolvedValue({
            ok: false,
            error: Object.assign(new Error('Sin stock'), { code: 'STOCK_UNAVAILABLE' }),
          }),
        }
      })

      await expect(controller.create(dto, mockUser)).rejects.toThrow()
    })

    it('lanza ForbiddenException si se pide MERCADO_PAGO y está deshabilitado', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'false' })

      await expect(
        controller.create({ ...dto, paymentProvider: 'MERCADO_PAGO' }, mockUser),
      ).rejects.toThrow(ForbiddenException)
    })

    it('COD: encola email y Vendelo inmediatamente en vez de sendOrderReceived', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'true' })
      const { CreateOrder } = await import('@motek/domain')
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return {
          execute: vi.fn().mockResolvedValue({
            ok: true,
            value: { order: { ...mockOrder, status: 'PAID' }, payment: null, shippingQuoteFallback: false },
          }),
        }
      })

      await controller.create({ ...dto, paymentProvider: 'COD' }, mockUser)

      expect(mockEmailQueue.enqueue).toHaveBeenCalledWith(mockUser.email, mockOrder.id)
      expect(mockVendeloOrderQueue.enqueue).toHaveBeenCalledWith(mockOrder.id)
      expect(mockEmailService.sendOrderReceived).not.toHaveBeenCalled()
    })

    it('COD + STORE_PICKUP: encola email pero NUNCA encola Vendelo', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'true' })
      const { CreateOrder } = await import('@motek/domain')
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return {
          execute: vi.fn().mockResolvedValue({
            ok: true,
            value: {
              order: { ...mockOrder, status: 'PAID', deliveryMethod: 'STORE_PICKUP' },
              payment: null,
              shippingQuoteFallback: false,
            },
          }),
        }
      })

      await controller.create({ ...dto, paymentProvider: 'COD', deliveryMethod: 'STORE_PICKUP' }, mockUser)

      expect(mockEmailQueue.enqueue).toHaveBeenCalledWith(mockUser.email, mockOrder.id)
      expect(mockVendeloOrderQueue.enqueue).not.toHaveBeenCalled()
    })

    it('pasa deliveryMethod al use case CreateOrder', async () => {
      const { CreateOrder } = await import('@motek/domain')
      const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: mockOrder, payment: mockPayment, shippingQuoteFallback: false } })
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return { execute }
      })

      await controller.create({ ...dto, deliveryMethod: 'STORE_PICKUP' }, mockUser)

      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ deliveryMethod: 'STORE_PICKUP' }))
    })

    it('lanza ForbiddenException si se pide COD y el admin lo desactivó', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'false' })

      await expect(
        controller.create({ ...dto, paymentProvider: 'COD' }, mockUser),
      ).rejects.toThrow(ForbiddenException)
    })

    it('permite COD cuando no existe fila en Settings (habilitado por defecto)', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce(null)

      await expect(
        controller.create({ ...dto, paymentProvider: 'COD' }, mockUser),
      ).resolves.toBeDefined()
    })

    // chargeShippingOnline lo calcula orders.controller.ts a partir de un único
    // setting (SHIPPING_ONLINE_ENABLED) — default FALSE si no existe la fila
    // (no empezar a cobrar flete extra sin opt-in explícito del admin).

    it('chargeShippingOnline: true cuando SHIPPING_ONLINE_ENABLED está habilitado', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'true' })
      const { CreateOrder } = await import('@motek/domain')
      const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: mockOrder, payment: mockPayment, shippingQuoteFallback: false } })
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return { execute }
      })

      await controller.create(dto, mockUser)

      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ chargeShippingOnline: true }))
    })

    it('chargeShippingOnline: false cuando no existe la fila (default seguro)', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce(null)
      const { CreateOrder } = await import('@motek/domain')
      const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: mockOrder, payment: mockPayment, shippingQuoteFallback: false } })
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return { execute }
      })

      await controller.create(dto, mockUser)

      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ chargeShippingOnline: false }))
    })

    it('chargeShippingOnline: false cuando SHIPPING_ONLINE_ENABLED está explícitamente deshabilitado', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'false' })
      const { CreateOrder } = await import('@motek/domain')
      const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: mockOrder, payment: mockPayment, shippingQuoteFallback: false } })
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return { execute }
      })

      await controller.create(dto, mockUser)

      expect(execute).toHaveBeenCalledWith(expect.objectContaining({ chargeShippingOnline: false }))
    })

    it('COD nunca lee SHIPPING_ONLINE_ENABLED — solo COD_ENABLED y COD_DEPOSIT_AMOUNT', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'true' }) // COD_ENABLED
      const { CreateOrder } = await import('@motek/domain')
      const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: { ...mockOrder, status: 'PAID' }, payment: null, shippingQuoteFallback: false } })
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return { execute }
      })

      await controller.create({ ...dto, paymentProvider: 'COD' }, mockUser)

      expect(mockPrismaClient.settings.findUnique).toHaveBeenCalledTimes(2)
      expect(mockPrismaClient.settings.findUnique).toHaveBeenCalledWith({ where: { key: 'COD_ENABLED' } })
      expect(mockPrismaClient.settings.findUnique).toHaveBeenCalledWith({ where: { key: 'COD_DEPOSIT_AMOUNT' } })
    })

    describe('COD con anticipo', () => {
      it('pasa el anticipo configurado al use case', async () => {
        mockPrismaClient.settings.findUnique
          .mockResolvedValueOnce({ value: 'true' })    // COD_ENABLED
          .mockResolvedValueOnce({ value: '1500000' }) // COD_DEPOSIT_AMOUNT
        const { CreateOrder } = await import('@motek/domain')
        const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: { ...mockOrder, status: 'AWAITING_DEPOSIT' }, payment: mockPayment, shippingQuoteFallback: false } })
        vi.mocked(CreateOrder).mockImplementationOnce(function () {
          return { execute }
        })

        await controller.create({ ...dto, paymentProvider: 'COD' }, mockUser)

        expect(execute).toHaveBeenCalledWith(expect.objectContaining({ codDepositCents: 1500000 }))
      })

      it('AWAITING_DEPOSIT: no encola correo ni Vendelo (los dispara el webhook del anticipo)', async () => {
        mockPrismaClient.settings.findUnique
          .mockResolvedValueOnce({ value: 'true' })
          .mockResolvedValueOnce({ value: '1500000' })
        const { CreateOrder } = await import('@motek/domain')
        const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: { ...mockOrder, status: 'AWAITING_DEPOSIT' }, payment: mockPayment, shippingQuoteFallback: false } })
        vi.mocked(CreateOrder).mockImplementationOnce(function () {
          return { execute }
        })

        await controller.create({ ...dto, paymentProvider: 'COD' }, mockUser)

        expect(mockEmailQueue.enqueue).not.toHaveBeenCalled()
        expect(mockVendeloOrderQueue.enqueue).not.toHaveBeenCalled()
        expect(mockEmailService.sendOrderReceived).not.toHaveBeenCalled()
      })

      it('sin fila COD_DEPOSIT_AMOUNT el anticipo es 0', async () => {
        mockPrismaClient.settings.findUnique
          .mockResolvedValueOnce({ value: 'true' })
          .mockResolvedValueOnce(null)
        const { CreateOrder } = await import('@motek/domain')
        const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: { ...mockOrder, status: 'COD_CONFIRMED' }, payment: null, shippingQuoteFallback: false } })
        vi.mocked(CreateOrder).mockImplementationOnce(function () {
          return { execute }
        })

        await controller.create({ ...dto, paymentProvider: 'COD' }, mockUser)

        expect(execute).toHaveBeenCalledWith(expect.objectContaining({ codDepositCents: 0 }))
      })
    })

    it('shippingQuoteFallback:true dispara un warning en el logger', async () => {
      mockPrismaClient.settings.findUnique.mockResolvedValueOnce({ value: 'true' })
      const { CreateOrder } = await import('@motek/domain')
      const execute = vi.fn().mockResolvedValue({ ok: true, value: { order: mockOrder, payment: mockPayment, shippingQuoteFallback: true } })
      vi.mocked(CreateOrder).mockImplementationOnce(function () {
        return { execute }
      })
      const warnSpy = vi.spyOn(controller['logger'], 'warn')

      await controller.create(dto, mockUser)

      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(mockOrder.id))
    })
  })

  describe('PATCH /orders/:id/status — updateStatus()', () => {
    it('actualiza el estado y retorna { success: true }', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, status: 'PAID', paymentProvider: 'WOMPI' })
      const result = await controller.updateStatus('order-abc123', { status: 'SHIPPED' })

      expect(mockOrderRepo.updateStatus).toHaveBeenCalledWith('order-abc123', 'SHIPPED')
      expect(result).toEqual({ success: true, status: 'SHIPPED' })
    })

    it('un pedido contraentrega rechaza los estados de pago en línea', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, status: 'COD_CONFIRMED', paymentProvider: 'COD' })

      await expect(controller.updateStatus('order-abc123', { status: 'PAID' })).rejects.toThrow(/contraentrega/)
      expect(mockOrderRepo.updateStatus).not.toHaveBeenCalled()
    })

    it('un pedido en línea rechaza los estados exclusivos de contraentrega', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, status: 'PAID', paymentProvider: 'WOMPI' })

      await expect(controller.updateStatus('order-abc123', { status: 'COD_CONFIRMED' })).rejects.toThrow(/exclusivo/)
      expect(mockOrderRepo.updateStatus).not.toHaveBeenCalled()
    })

    it('un pedido contraentrega acepta COD_CONFIRMED', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, status: 'AWAITING_DEPOSIT', paymentProvider: 'COD' })

      const result = await controller.updateStatus('order-abc123', { status: 'COD_CONFIRMED' })

      expect(result).toEqual({ success: true, status: 'COD_CONFIRMED' })
    })

    it('CANCELLED de un pedido ya en Vendelo: lo anula en Vendelo y luego localmente', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, status: 'PAID' })
      mockOrderRepo.findVendeloOrderIdsBatch.mockResolvedValue([{ id: 'order-abc123', vendeloOrderId: 'v-99' }])
      mockShipmentRepo.findByOrderId.mockResolvedValue(null)
      mockShippingPort.cancelOrder.mockResolvedValue({ message: 'ok' })

      const result = await controller.updateStatus('order-abc123', { status: 'CANCELLED' })

      expect(mockShippingPort.cancelOrder).toHaveBeenCalledWith('v-99')
      expect(mockOrderRepo.updateStatus).toHaveBeenCalledWith('order-abc123', 'CANCELLED')
      expect(result).toMatchObject({ success: true, status: 'CANCELLED', cancelledInVendelo: true })
    })

    it('CANCELLED rechazado por Vendelo: propaga el error y no cambia el estado local', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...mockOrder, status: 'PAID' })
      mockOrderRepo.findVendeloOrderIdsBatch.mockResolvedValue([{ id: 'order-abc123', vendeloOrderId: 'v-99' }])
      mockShipmentRepo.findByOrderId.mockResolvedValue(null)
      mockShippingPort.cancelOrder.mockRejectedValue(new Error('Vendelo API 422: no cancelable'))

      await expect(controller.updateStatus('order-abc123', { status: 'CANCELLED' }))
        .rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
      expect(mockOrderRepo.updateStatus).not.toHaveBeenCalled()
    })
  })

  describe('POST /orders/:id/deposit-transaction — retryDeposit()', () => {
    const depositOrder = { ...mockOrder, status: 'AWAITING_DEPOSIT', paymentProvider: 'COD', codDepositAmount: 1500000 }

    it('devuelve una transacción nueva por el anticipo al dueño del pedido', async () => {
      mockOrderRepo.findById.mockResolvedValue(depositOrder)
      mockWompiService.createTransaction.mockResolvedValue(mockPayment)

      const result = await controller.retryDeposit('order-abc123', mockUser)

      expect(result).toEqual({ payment: mockPayment })
      expect(mockWompiService.createTransaction).toHaveBeenCalledWith(depositOrder)
    })

    it('404 si el pedido es de otro usuario (no revela que existe)', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...depositOrder, userId: 'otro-usuario' })

      await expect(controller.retryDeposit('order-abc123', mockUser)).rejects.toThrow('Pedido no encontrado')
    })

    it('400 si el pedido ya no espera el anticipo', async () => {
      mockOrderRepo.findById.mockResolvedValue({ ...depositOrder, status: 'COD_CONFIRMED' })

      await expect(controller.retryDeposit('order-abc123', mockUser)).rejects.toThrow('no está esperando un anticipo')
    })
  })
})
