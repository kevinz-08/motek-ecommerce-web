import { Injectable, Logger } from '@nestjs/common'
import { EmailQueueService } from './EmailQueueService'
import { VendeloOrderQueueService } from './VendeloOrderQueueService'

/** Tope de espera dentro de la petición (Wompi/MP reintentan webhooks lentos). */
const KICK_TIMEOUT_MS = 15_000

/**
 * Procesa las colas (correos y envío a Vendelo) justo después de encolar, dentro
 * de la propia petición del webhook/pedido.
 *
 * Por qué existe: para que Neon pueda dormir, Cloud Scheduler solo hace un barrido
 * por hora (reintentos y rezagados). El primer intento de cada trabajo no puede
 * esperar a ese barrido, y en Cloud Run con "CPU solo durante peticiones" no se
 * puede dejar trabajo en segundo plano tras responder: por eso se hace con `await`.
 * La BD ya está despierta en este punto (acabamos de escribir el pedido), así que
 * el kick no suma consumo de Neon.
 *
 * Best-effort: nunca lanza; lo que no termine lo recoge el barrido horario
 * (las filas quedan PENDING, o PROCESSING huérfanas que el barrido libera).
 */
@Injectable()
export class QueueKickService {
  private readonly logger = new Logger(QueueKickService.name)

  constructor(
    private readonly emailQueue: EmailQueueService,
    private readonly vendeloQueue: VendeloOrderQueueService,
  ) {}

  async kick(): Promise<void> {
    const work = Promise.allSettled([this.emailQueue.processNext(), this.vendeloQueue.processNext()]).then(
      (results) => {
        for (const r of results) {
          if (r.status === 'rejected') this.logger.warn(`[QueueKick] Falló un procesamiento inmediato: ${r.reason}`)
        }
      },
    )
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        this.logger.warn('[QueueKick] Tiempo agotado; lo pendiente lo recoge el barrido horario')
        resolve()
      }, KICK_TIMEOUT_MS)
    })
    try {
      await Promise.race([work, timeout])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
}
