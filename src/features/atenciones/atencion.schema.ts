import { z } from 'zod';

export const ESTADOS_ESTUDIO = ['realizado', 'pendiente', 'cancelado'] as const;
export const estudioEstado = z.enum(ESTADOS_ESTUDIO);
export type EstadoEstudio = z.infer<typeof estudioEstado>;

// Los catálogos son datos (configurables), así que el esquema valida forma;
// el servicio valida que cada id exista, esté activo y sea del catálogo correcto.
const itemId = z.string().min(1, 'Selecciona una opción');

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Esquema de captura (§5.2). */
export const atencionSchema = z.object({
  folio: z.coerce
    .number({ invalid_type_error: 'Folio inválido' })
    .int('Folio inválido')
    .positive('Folio inválido'),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida'),
  generoId: itemId,
  rangoEdadId: itemId,
  madreRangoEdadId: itemId,
  madreEscolaridadId: itemId,
  padreRangoEdadId: itemId,
  padreEscolaridadId: itemId,
  institucionId: itemId,
  paqueteId: itemId,
  estudios: z
    .array(z.object({ estudioId: z.string().min(1), estado: estudioEstado }))
    .min(1, 'Selecciona al menos un estudio'),
  medioReferenciaId: itemId,
  pediatraId: z
    .string()
    .optional()
    .nullable()
    .transform((v) => v || undefined),
  medioReferenciaOtro: optionalText(80),
  zona: optionalText(60),
  contacto: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Debe tener 10 dígitos')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  notas: optionalText(500),
});

export type AtencionInput = z.input<typeof atencionSchema>;
export type AtencionData = z.output<typeof atencionSchema>;
