// =====================================
// src/context/AnalisisContext.tsx
// =====================================
// El análisis en vivo vive acá y no en FieldView. La vista se desmonta al ir al
// Dashboard, y cerrar el EventSource corta el análisis en el servidor: si el
// stream fuera de la vista, cambiar de página tiraría el trabajo a la mitad.
// Este provider queda montado mientras dure la sesión, así que el análisis
// sigue corriendo y al volver la vista retoma el progreso y las detecciones.
//
// También recuerda qué ortomosaico estaba elegido, para volver al mismo.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  analizarEnVivo,
  controlarAnalisis,
  obtenerAnalisisPasado,
  type AccionAnalisis,
  type ChunkAnalisis,
  type Deteccion,
  type OpcionesAnalisis,
} from "../services/ImagenesService";
import { useAppContext } from "./AppContext";

interface AnalisisContextType {
  /** El ortomosaico elegido en la vista de imagen, o null si todavía no hay. */
  imagenSeleccionada: string | null;
  setImagenSeleccionada: (id: string | null) => void;
  /** El ortomosaico al que pertenecen el progreso y las detecciones de abajo. */
  imagenAnalizada: string | null;
  /** Hay un stream abierto, aunque esté en pausa. */
  analizando: boolean;
  /** El servidor confirmó la pausa: está quieto entre dos bloques. */
  pausado: boolean;
  /** Una orden enviada que el servidor todavía no cumplió (llega por el stream). */
  ordenPendiente: AccionAnalisis | null;
  /** El último análisis terminó porque se canceló. */
  cancelado: boolean;
  /** Con qué zona y confianza corrió el último análisis, para mostrarlo al volver. */
  opciones: OpcionesAnalisis | null;
  progreso: ChunkAnalisis | null;
  detecciones: Deteccion[];
  error: string | null;
  /** Sube cada vez que termina un análisis (bien o mal), para recargar el historial. */
  terminados: number;
  iniciar: (imagenId: string, opciones: OpcionesAnalisis) => void;
  pausar: () => void;
  reanudar: () => void;
  cancelar: () => void;
  /** Olvida el último resultado. No corta un análisis en curso. */
  descartar: () => void;
}

const AnalisisContext = createContext<AnalisisContextType | undefined>(undefined);

// El hook va junto al provider, igual que useAppContext en AppContext.tsx.
// eslint-disable-next-line react-refresh/only-export-components
export const useAnalisis = () => {
  const context = useContext(AnalisisContext);
  if (!context) {
    throw new Error("useAnalisis must be used within an AnalisisProvider");
  }
  return context;
};

export const AnalisisProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isLoggedIn } = useAppContext();
  const [imagenSeleccionada, setImagenSeleccionada] = useState<string | null>(null);
  const [imagenAnalizada, setImagenAnalizada] = useState<string | null>(null);
  const [analizando, setAnalizando] = useState(false);
  const [pausado, setPausado] = useState(false);
  const [ordenPendiente, setOrdenPendiente] = useState<AccionAnalisis | null>(null);
  const [cancelado, setCancelado] = useState(false);
  const [opciones, setOpciones] = useState<OpcionesAnalisis | null>(null);
  const [progreso, setProgreso] = useState<ChunkAnalisis | null>(null);
  const [detecciones, setDetecciones] = useState<Deteccion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [terminados, setTerminados] = useState(0);
  const eventSourceRef = useRef<EventSource | null>(null);
  // El id llega con el primer chunk; las órdenes lo necesitan para la URL.
  const analisisIdRef = useRef<number | null>(null);

  function limpiarResultado() {
    setImagenAnalizada(null);
    setPausado(false);
    setOrdenPendiente(null);
    setCancelado(false);
    setProgreso(null);
    setDetecciones([]);
    setError(null);
  }

  // Al cerrar sesión sí se corta: el próximo usuario no tiene por qué heredar
  // el análisis del anterior, ni su imagen elegida.
  useEffect(() => {
    if (isLoggedIn) return;
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    analisisIdRef.current = null;
    setImagenSeleccionada(null);
    setAnalizando(false);
    setOpciones(null);
    limpiarResultado();
  }, [isLoggedIn]);

  useEffect(() => () => eventSourceRef.current?.close(), []);

  function iniciar(imagenId: string, nuevasOpciones: OpcionesAnalisis) {
    if (eventSourceRef.current) return; // uno por vez
    limpiarResultado();
    setImagenAnalizada(imagenId);
    setOpciones(nuevasOpciones);
    setAnalizando(true);
    analisisIdRef.current = null;

    let huboFusion = false;

    const terminar = () => {
      eventSourceRef.current = null;
      setAnalizando(false);
      setPausado(false);
      setOrdenPendiente(null);
      setTerminados((n) => n + 1);
    };

    eventSourceRef.current = analizarEnVivo(
      imagenId,
      nuevasOpciones,
      (chunk) => {
        analisisIdRef.current = chunk.analisis_id;
        if (chunk.fusion) huboFusion = true;
        if (chunk.pausado !== undefined) {
          setPausado(chunk.pausado);
          // La orden que se esperaba ya se cumplió
          setOrdenPendiente((orden) =>
            (orden === "pausar" && chunk.pausado) || (orden === "reanudar" && !chunk.pausado) ? null : orden
          );
        }
        if (chunk.cancelado) setCancelado(true);
        setProgreso(chunk);
        if (chunk.detecciones.length > 0) setDetecciones((prev) => [...prev, ...chunk.detecciones]);
      },
      async () => {
        // Las piezas que llegaron sueltas ya no son lo guardado: se unieron las
        // partidas por el borde de una celda y se borraron las repetidas. Se lee
        // el análisis de vuelta para que el mapa muestre lo mismo que el historial.
        const analisisId = analisisIdRef.current;
        if (huboFusion && analisisId !== null) {
          try {
            const guardado = await obtenerAnalisisPasado(imagenId, analisisId);
            setDetecciones(guardado.detecciones);
          } catch {
            // Quedan las piezas sueltas: se ven bien, solo que sin unir.
          }
        }
        terminar();
      },
      () => {
        setError("El análisis se interrumpió. Probá de nuevo.");
        terminar();
      }
    );
  }

  async function ordenar(accion: AccionAnalisis) {
    const analisisId = analisisIdRef.current;
    if (!eventSourceRef.current || !imagenAnalizada) return;
    if (analisisId === null) {
      // Todavía no llegó ni el primer chunk: no hay a quién mandarle la orden.
      // Para cancelar alcanza con cerrar el stream (el servidor lo guarda como
      // error); pausar o reanudar en ese instante no tiene sentido.
      if (accion === "cancelar") {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
        setAnalizando(false);
        setCancelado(true);
        setTerminados((n) => n + 1);
      }
      return;
    }
    setOrdenPendiente(accion);
    try {
      await controlarAnalisis(imagenAnalizada, analisisId, accion);
    } catch (err) {
      setOrdenPendiente(null);
      setError(err instanceof Error ? err.message : "No se pudo enviar la orden al análisis.");
    }
  }

  function descartar() {
    if (eventSourceRef.current) return;
    limpiarResultado();
  }

  const value: AnalisisContextType = {
    imagenSeleccionada,
    setImagenSeleccionada,
    imagenAnalizada,
    analizando,
    pausado,
    ordenPendiente,
    cancelado,
    opciones,
    progreso,
    detecciones,
    error,
    terminados,
    iniciar,
    pausar: () => ordenar("pausar"),
    reanudar: () => ordenar("reanudar"),
    cancelar: () => ordenar("cancelar"),
    descartar,
  };

  return <AnalisisContext.Provider value={value}>{children}</AnalisisContext.Provider>;
};
