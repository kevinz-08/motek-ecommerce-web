-- Índice para el historial de pedidos por cliente (userId = ? ORDER BY createdAt DESC).
-- Solo agrega un índice: no toca datos.
CREATE INDEX IF NOT EXISTS "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");
