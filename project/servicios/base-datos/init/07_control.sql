-- Pausar, reanudar y cancelar un análisis en curso.
--
-- El análisis corre dentro del stream SSE de una sola réplica de cliente-api,
-- pero el pedido de pausa puede caer en cualquiera de las otras (el gateway
-- reparte en round-robin). Por eso la orden no se le manda al proceso: se anota
-- acá, y el que corre el análisis la lee entre un bloque y el siguiente.
--   NULL       seguir
--   'pausar'   quedarse quieto entre dos bloques hasta que se borre la orden
--   'cancelar' terminar ahí: lo hecho queda guardado y el estado, 'cancelado'
-- Idempotente: se puede aplicar de nuevo sobre una base que ya lo tiene.

ALTER TABLE analisis ADD COLUMN IF NOT EXISTS control TEXT;

ALTER TABLE analisis DROP CONSTRAINT IF EXISTS analisis_control_valido;
ALTER TABLE analisis ADD CONSTRAINT analisis_control_valido
    CHECK (control IS NULL OR control IN ('pausar', 'cancelar'));

COMMENT ON COLUMN analisis.control IS 'Orden para el análisis en curso: NULL | pausar | cancelar (ver 07_control.sql).';
COMMENT ON COLUMN analisis.estado IS 'en_progreso | completo | cancelado | error.';
