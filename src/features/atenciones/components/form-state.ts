import { today } from '@/core/utils/dates';
import type { AtencionInput } from '../atencion.schema';

/** Estado del formulario: el folio se edita como texto. */
export type AtencionFormState = Omit<AtencionInput, 'folio'> & { folio: string };

export function emptyForm(folio: number): AtencionFormState {
  return {
    folio: String(folio),
    fecha: today(),
    generoId: '',
    rangoEdadId: '',
    madreRangoEdadId: '',
    madreEscolaridadId: '',
    padreRangoEdadId: '',
    padreEscolaridadId: '',
    institucionId: '',
    paqueteId: '',
    estudios: [],
    medioReferenciaId: '',
  };
}
