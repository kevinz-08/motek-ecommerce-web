import { Module } from '@nestjs/common'
import { PrismaModule } from './database/prisma.module'
import {
  COUPON_REPOSITORY,
  PRODUCT_REPOSITORY,
  PRODUCT_DESCRIPTION_REPOSITORY,
  ORDER_REPOSITORY,
  USER_REPOSITORY,
  INVENTORY_REPOSITORY,
  PAYMENT_SERVICE,
  SHIPMENT_REPOSITORY,
  VENDELO_SHIPPING_PORT,
  VENDELO_AUTH_PROVIDER,
  CITY_COVERAGE_REPOSITORY,
  ALERT_NOTIFICATION_PORT,
} from './injection-tokens'
import { PrismaService } from './database/prisma.service'
import { createVendeloAuthProvider } from './services/VendeloAuthProvider'
import { PrismaCouponRepository } from './repositories/PrismaCouponRepository'
import { PrismaProductRepository } from './repositories/PrismaProductRepository'
import { PrismaStockSyncRepository } from './repositories/PrismaStockSyncRepository'
import { SyncFileParserService } from './services/SyncFileParserService'
import { PrismaProductDescriptionRepository } from './repositories/PrismaProductDescriptionRepository'
import { PrismaOrderRepository } from './repositories/PrismaOrderRepository'
import { PrismaUserRepository } from './repositories/PrismaUserRepository'
import { PrismaShipmentRepository } from './repositories/PrismaShipmentRepository'
import { PrismaCityCoverageRepository } from './repositories/PrismaCityCoverageRepository'
import { WompiService } from './services/WompiService'
import { MercadoPagoService } from './services/MercadoPagoService'
import { ResendEmailService } from './services/ResendEmailService'
import { TurnstileService } from './services/TurnstileService'
import { CloudinaryService } from './services/CloudinaryService'
import { EmailQueueService } from './services/EmailQueueService'
import { StorefrontCacheService } from './services/StorefrontCacheService'
import { QueueKickService } from './services/QueueKickService'
import { VendeloHttpClient } from './services/VendeloHttpClient'
import { VendeloService } from './services/VendeloService'
import { VendeloOrderQueueService } from './services/VendeloOrderQueueService'
import { LogAlertNotificationService } from './services/LogAlertNotificationService'
import { WompiReconciliationService } from './services/WompiReconciliationService'
import { ExpiredOrdersCleanupService } from './services/ExpiredOrdersCleanupService'

@Module({
  imports: [PrismaModule],
  providers: [
    { provide: COUPON_REPOSITORY,              useClass: PrismaCouponRepository },
    { provide: PRODUCT_REPOSITORY,             useClass: PrismaProductRepository },
    { provide: INVENTORY_REPOSITORY,           useClass: PrismaStockSyncRepository },
    SyncFileParserService,
    { provide: PRODUCT_DESCRIPTION_REPOSITORY, useClass: PrismaProductDescriptionRepository },
    { provide: ORDER_REPOSITORY,               useClass: PrismaOrderRepository },
    { provide: USER_REPOSITORY,                useClass: PrismaUserRepository },
    { provide: SHIPMENT_REPOSITORY,            useClass: PrismaShipmentRepository },
    { provide: VENDELO_SHIPPING_PORT,          useClass: VendeloService },
    { provide: CITY_COVERAGE_REPOSITORY,       useClass: PrismaCityCoverageRepository },
    // PAYMENT_SERVICE token → Wompi (pasarela principal Colombia)
    { provide: PAYMENT_SERVICE,    useClass: WompiService },
    // Servicios concretos también disponibles por clase para inyección directa en controllers
    WompiService,
    MercadoPagoService,
    ResendEmailService,
    TurnstileService,
    CloudinaryService,
    EmailQueueService,
    // apikey (heredado) u oauth según VENDELO_AUTH_MODE
    {
      provide: VENDELO_AUTH_PROVIDER,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => createVendeloAuthProvider(prisma.client),
    },
    VendeloHttpClient,
    VendeloService,
    VendeloOrderQueueService,
    StorefrontCacheService,
    QueueKickService,
    LogAlertNotificationService,
    { provide: ALERT_NOTIFICATION_PORT, useClass: LogAlertNotificationService },
    WompiReconciliationService,
    ExpiredOrdersCleanupService,
  ],
  exports: [
    COUPON_REPOSITORY,
    INVENTORY_REPOSITORY,
    SyncFileParserService,
    PrismaModule,
    PRODUCT_REPOSITORY,
    PRODUCT_DESCRIPTION_REPOSITORY,
    ORDER_REPOSITORY,
    USER_REPOSITORY,
    SHIPMENT_REPOSITORY,
    VENDELO_SHIPPING_PORT,
    CITY_COVERAGE_REPOSITORY,
    PAYMENT_SERVICE,
    ALERT_NOTIFICATION_PORT,
    WompiService,
    MercadoPagoService,
    ResendEmailService,
    TurnstileService,
    CloudinaryService,
    EmailQueueService,
    VendeloHttpClient,
    VendeloService,
    VendeloOrderQueueService,
    StorefrontCacheService,
    QueueKickService,
    // Disparados por Cloud Scheduler vía JobsModule (BACKGROUND_JOBS_MODE=scheduler)
    WompiReconciliationService,
    ExpiredOrdersCleanupService,
  ],
})
export class InfrastructureModule {}
