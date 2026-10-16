import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { DATOS_ATENCIONES, qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { AppError, errorMessage, type FieldIssue } from '@/core/errors/app-error';
import { today } from '@/core/utils/dates';
import type { CatalogoItem, CatalogoSistema } from '@/features/catalogos/catalogos.types';
import { GRUPO_METABOLICO } from '@/features/catalogos/catalogos.types';
import { useCatalogos, useSettings } from '@/features/catalogos/hooks';
import { itemByCode, type CatalogSnapshot } from '@/features/catalogos/snapshot';
import { PediatraPicker } from '@/features/pediatras/PediatraPicker';
import { useServiceMutation } from '@/shared/hooks/useServiceMutation';
import { Button } from '@/shared/ui/Button';
import { cx } from '@/shared/ui/cx';
import { ConfirmDialog } from '@/shared/ui/Dialog';
import { ChoiceGroup, Field, TextArea, TextInput } from '@/shared/ui/form';
import { Icon } from '@/shared/ui/icons';
import { Alert, Card, Spinner } from '@/shared/ui/layout';
import type { AtencionInput, EstadoEstudio } from '../atencion.schema';
import { zonasPrevias } from '../atenciones.repository';
import { actualizarAtencion, crearAtencion, estudiosSugeridos } from '../atenciones.service';
import type { AtencionFormState as FormState } from './form-state';

type Errors = Record<string, string>;

/** Datos de los padres de la última captura (atajo "Repetir datos de los padres", §5.1). */
let ultimosPadres: Pick<
  FormState,
  'madreRangoEdadId' | 'madreEscolaridadId' | 'padreRangoEdadId' | 'padreEscolaridadId' | 'institucionId'
> | null = null;

/** Opciones de captura: activos y no "solo histórico"; al editar, también el valor actual. */
function opcionesItems(items: CatalogoItem[], actual?: string) {
  return items
    .filter((i) => (i.active && !i.soloHistorico) || i.id === actual)
    .map((i) => ({ value: i.id, label: i.label }));
}

const toErrors = (issues: FieldIssue[]): Errors =>
  Object.fromEntries(issues.map((i) => [i.field.split('.')[0]!, i.message]));

export function AtencionForm({
  initial,
  atencionId,
  onSaved,
}: {
  initial: FormState;
  atencionId?: string;
  onSaved: (id: string, otra: boolean, fecha: string) => void;
}) {
  const catalogos = useCatalogos();
  const settings = useSettings();
  if (!catalogos.data || !settings.data) return <Spinner />;
  return (
    <AtencionFormInner
      key={atencionId ?? initial.folio}
      s={catalogos.data}
      settings={settings.data}
      initial={initial}
      atencionId={atencionId}
      onSaved={onSaved}
    />
  );
}

function AtencionFormInner({
  s,
  settings,
  initial,
  atencionId,
  onSaved,
}: {
  s: CatalogSnapshot;
  settings: Record<string, string>;
  initial: FormState;
  atencionId?: string;
  onSaved: (id: string, otra: boolean, fecha: string) => void;
}) {
  const { db } = useServices();
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [warnings, setWarnings] = useState<FieldIssue[] | null>(null);
  const [pendingOtra, setPendingOtra] = useState(false);
  const [opcionales, setOpcionales] = useState(!!(initial.zona || initial.contacto || initial.notas));
  const zonas = useQuery({ queryKey: [...qk.atenciones, 'zonas'], queryFn: () => zonasPrevias(db) });

  const sugerirPendientes = settings['pendientes.sugerir_menor_1_mes'] === '1';
  const nd = useMemo(
    () => ({
      edad: itemByCode(s, 'rango_edad_padres', 'ND')?.id,
      esc: itemByCode(s, 'escolaridad', 'ND')?.id,
    }),
    [s],
  );
  const medio = s.mediosById.get(form.medioReferenciaId);
  const paquete = s.paquetesById.get(form.paqueteId);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => {
      if (!e[key as string]) return e;
      const { [key as string]: _omit, ...rest } = e;
      return rest;
    });
  };

  const elegirPaquete = (paqueteId: string) => {
    set('paqueteId', paqueteId);
    set('estudios', estudiosSugeridos(s, paqueteId, form.rangoEdadId || undefined, sugerirPendientes));
  };

  const elegirEdad = (rangoEdadId: string) => {
    set('rangoEdadId', rangoEdadId);
    // Si cambia la edad, recalcula la sugerencia de pendientes del paquete elegido.
    if (form.paqueteId && !s.paquetesById.get(form.paqueteId)?.seleccionLibre) {
      set('estudios', estudiosSugeridos(s, form.paqueteId, rangoEdadId, sugerirPendientes));
    }
  };

  const toggleEstudio = (estudioId: string) => {
    const estudio = s.estudiosById.get(estudioId)!;
    const current = form.estudios.find((e) => e.estudioId === estudioId);
    let next = form.estudios.filter((e) => e.estudioId !== estudioId);
    if (!current) {
      // Metabólicos excluyentes: elegir uno quita los otros.
      if (estudio.grupo === GRUPO_METABOLICO) {
        next = next.filter((e) => s.estudiosById.get(e.estudioId)?.grupo !== GRUPO_METABOLICO);
      }
      next.push({ estudioId, estado: 'realizado' });
    }
    const order = new Map(s.estudios.map((e, i) => [e.id, i]));
    set(
      'estudios',
      next.sort((a, b) => order.get(a.estudioId)! - order.get(b.estudioId)!),
    );
  };

  const cycleEstado = (estudioId: string) => {
    const nextEstado: Record<EstadoEstudio, EstadoEstudio> = {
      realizado: 'pendiente',
      pendiente: atencionId ? 'cancelado' : 'realizado',
      cancelado: 'realizado',
    };
    set(
      'estudios',
      form.estudios.map((e) => (e.estudioId === estudioId ? { ...e, estado: nextEstado[e.estado] } : e)),
    );
  };

  const save = useServiceMutation(
    (ctx, vars: { confirmar: boolean }) => {
      const input: AtencionInput = { ...form, folio: Number(form.folio) };
      const opts = { confirmarAdvertencias: vars.confirmar };
      return atencionId
        ? actualizarAtencion(ctx, atencionId, input, opts).then(() => atencionId)
        : crearAtencion(ctx, input, opts);
    },
    { invalidate: [...DATOS_ATENCIONES, qk.settings, qk.pediatras], silent: true },
  );

  const [generalError, setGeneralError] = useState<string>();

  const submit = (otra: boolean, confirmar = false) => {
    setPendingOtra(otra);
    setGeneralError(undefined);
    save.mutate(
      { confirmar },
      {
        onSuccess: (id) => {
          ultimosPadres = {
            madreRangoEdadId: form.madreRangoEdadId,
            madreEscolaridadId: form.madreEscolaridadId,
            padreRangoEdadId: form.padreRangoEdadId,
            padreEscolaridadId: form.padreEscolaridadId,
            institucionId: form.institucionId,
          };
          setWarnings(null);
          onSaved(id, otra, form.fecha);
        },
        onError: (err) => {
          if (AppError.is(err, 'CONFIRMATION_REQUIRED')) setWarnings(err.issues);
          else if (AppError.is(err, 'VALIDATION') && err.issues.length) {
            setWarnings(null);
            setErrors(toErrors(err.issues));
            requestAnimationFrame(() =>
              document
                .querySelector('[aria-invalid="true"]')
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
            );
          } else setGeneralError(errorMessage(err));
        },
      },
    );
  };

  const items = (cat: CatalogoSistema, actual?: string) => opcionesItems(s.porCatalogo[cat], actual);
  const padreND = form.padreRangoEdadId === nd.edad && form.padreEscolaridadId === nd.esc;
  const paquetesOpts = s.paquetes
    .filter((p) => (p.active && !p.soloHistorico) || p.id === initial.paqueteId)
    .map((p) => ({ value: p.id, label: p.label }));
  const mediosOpts = s.medios
    .filter((m) => m.active || m.id === initial.medioReferenciaId)
    .map((m) => ({ value: m.id, label: m.label }));
  const estudiosVisibles = s.estudios.filter(
    (e) => e.active || form.estudios.some((x) => x.estudioId === e.id),
  );

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      {Object.keys(errors).length > 0 && <Alert title="Revisa los campos marcados" />}
      {generalError && <Alert>{generalError}</Alert>}

      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha" error={errors.fecha} required>
            {(id, d) => (
              <TextInput
                id={id}
                aria-describedby={d}
                type="date"
                max={today()}
                value={form.fecha}
                invalid={!!errors.fecha}
                onChange={(e) => set('fecha', e.target.value)}
              />
            )}
          </Field>
          <Field label="Folio" error={errors.folio} required>
            {(id, d) => (
              <TextInput
                id={id}
                aria-describedby={d}
                inputMode="numeric"
                value={form.folio}
                invalid={!!errors.folio}
                onChange={(e) => set('folio', e.target.value.replace(/\D/g, ''))}
              />
            )}
          </Field>
        </div>
      </Card>

      <Section title="Bebé">
        <Group label="Género" error={errors.generoId}>
          <ChoiceGroup
            name="generoId"
            ariaLabel="Género"
            columns={2}
            value={form.generoId}
            invalid={!!errors.generoId}
            onChange={(v) => set('generoId', v)}
            options={items('genero', initial.generoId)}
          />
        </Group>
        <Group label="Edad" error={errors.rangoEdadId}>
          <ChoiceGroup
            name="rangoEdadId"
            ariaLabel="Edad del bebé"
            value={form.rangoEdadId}
            invalid={!!errors.rangoEdadId}
            onChange={elegirEdad}
            options={items('rango_edad_paciente', initial.rangoEdadId)}
          />
        </Group>
      </Section>

      <Section title="Paquete y estudios">
        <Group label="Paquete" error={errors.paqueteId}>
          <ChoiceGroup
            name="paqueteId"
            ariaLabel="Paquete"
            columns={2}
            value={form.paqueteId}
            invalid={!!errors.paqueteId}
            onChange={elegirPaquete}
            options={paquetesOpts}
          />
        </Group>
        {form.paqueteId && (
          <Group
            label={
              paquete?.seleccionLibre
                ? 'Elige los estudios'
                : 'Estudios (toca el estado para marcar pendiente)'
            }
            error={errors.estudios}
          >
            <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
              {estudiosVisibles.map((e) => {
                const sel = form.estudios.find((x) => x.estudioId === e.id);
                return (
                  <li key={e.id} className="flex items-center gap-3 px-3 py-2">
                    <label className="flex flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-brand-700"
                        checked={!!sel}
                        onChange={() => toggleEstudio(e.id)}
                      />
                      <span className={cx('text-sm', !sel && 'text-slate-500')}>{e.label}</span>
                    </label>
                    {sel && <EstadoChip estado={sel.estado} onClick={() => cycleEstado(e.id)} />}
                  </li>
                );
              })}
            </ul>
          </Group>
        )}
      </Section>

      <Section
        title="Padres"
        actions={
          ultimosPadres && !atencionId ? (
            <Button
              size="sm"
              variant="ghost"
              icon="history"
              onClick={() => setForm((f) => ({ ...f, ...ultimosPadres }))}
            >
              Repetir datos de los padres
            </Button>
          ) : undefined
        }
      >
        <Group label="Edad de la madre" error={errors.madreRangoEdadId}>
          <ChoiceGroup
            name="madreRangoEdadId"
            ariaLabel="Edad de la madre"
            columns={4}
            value={form.madreRangoEdadId}
            invalid={!!errors.madreRangoEdadId}
            onChange={(v) => set('madreRangoEdadId', v)}
            options={items('rango_edad_padres', initial.madreRangoEdadId).filter((o) => o.value !== nd.edad)}
          />
        </Group>
        <Group label="Escolaridad de la madre" error={errors.madreEscolaridadId}>
          <ChoiceGroup
            name="madreEscolaridadId"
            ariaLabel="Escolaridad de la madre"
            columns={4}
            value={form.madreEscolaridadId}
            invalid={!!errors.madreEscolaridadId}
            onChange={(v) => set('madreEscolaridadId', v)}
            options={items('escolaridad', initial.madreEscolaridadId).filter((o) => o.value !== nd.esc)}
          />
        </Group>
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-700">Padre</span>
          <Button
            size="sm"
            variant={padreND ? 'primary' : 'secondary'}
            aria-pressed={padreND}
            onClick={() =>
              setForm((f) =>
                padreND
                  ? { ...f, padreRangoEdadId: '', padreEscolaridadId: '' }
                  : { ...f, padreRangoEdadId: nd.edad ?? '', padreEscolaridadId: nd.esc ?? '' },
              )
            }
          >
            No proporcionado
          </Button>
        </div>
        {!padreND && (
          <>
            <Group label="Edad del padre" error={errors.padreRangoEdadId}>
              <ChoiceGroup
                name="padreRangoEdadId"
                ariaLabel="Edad del padre"
                columns={4}
                value={form.padreRangoEdadId}
                invalid={!!errors.padreRangoEdadId}
                onChange={(v) => set('padreRangoEdadId', v)}
                options={items('rango_edad_padres', initial.padreRangoEdadId)}
              />
            </Group>
            <Group label="Escolaridad del padre" error={errors.padreEscolaridadId}>
              <ChoiceGroup
                name="padreEscolaridadId"
                ariaLabel="Escolaridad del padre"
                columns={4}
                value={form.padreEscolaridadId}
                invalid={!!errors.padreEscolaridadId}
                onChange={(v) => set('padreEscolaridadId', v)}
                options={items('escolaridad', initial.padreEscolaridadId)}
              />
            </Group>
          </>
        )}
        <Group label="Institución" error={errors.institucionId}>
          <ChoiceGroup
            name="institucionId"
            ariaLabel="Institución"
            columns={2}
            value={form.institucionId}
            invalid={!!errors.institucionId}
            onChange={(v) => set('institucionId', v)}
            options={items('institucion', initial.institucionId)}
          />
        </Group>
      </Section>

      <Section title="¿Cómo se enteró?">
        <ChoiceGroup
          name="medioReferenciaId"
          ariaLabel="Medio de referencia"
          value={form.medioReferenciaId}
          invalid={!!errors.medioReferenciaId}
          onChange={(v) => set('medioReferenciaId', v)}
          options={mediosOpts}
        />
        {errors.medioReferenciaId && <p className="text-sm text-red-600">{errors.medioReferenciaId}</p>}
        {medio?.requierePediatra && (
          <Group label="Pediatra" error={errors.pediatraId}>
            <PediatraPicker
              value={form.pediatraId ?? undefined}
              invalid={!!errors.pediatraId}
              onChange={(v) => set('pediatraId', v)}
            />
          </Group>
        )}
        {medio?.requiereTexto && (
          <Field label="Especifica" error={errors.medioReferenciaOtro} required>
            {(id) => (
              <TextInput
                id={id}
                maxLength={80}
                value={form.medioReferenciaOtro ?? ''}
                invalid={!!errors.medioReferenciaOtro}
                onChange={(e) => set('medioReferenciaOtro', e.target.value)}
              />
            )}
          </Field>
        )}
      </Section>

      <Card>
        <button
          type="button"
          aria-expanded={opcionales}
          onClick={() => setOpcionales((o) => !o)}
          className="flex w-full items-center justify-between text-left font-semibold text-slate-800"
        >
          Datos opcionales (zona, contacto, notas)
          <Icon name={opcionales ? 'up' : 'down'} />
        </button>
        {opcionales && (
          <div className="mt-3 space-y-3">
            <Field label="Zona" error={errors.zona}>
              {(id) => (
                <>
                  <TextInput
                    id={id}
                    list="zonas-previas"
                    maxLength={60}
                    value={form.zona ?? ''}
                    onChange={(e) => set('zona', e.target.value)}
                  />
                  <datalist id="zonas-previas">
                    {zonas.data?.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
            <Field label="Teléfono de contacto" error={errors.contacto} hint="10 dígitos">
              {(id, d) => (
                <TextInput
                  id={id}
                  aria-describedby={d}
                  inputMode="tel"
                  maxLength={10}
                  value={form.contacto ?? ''}
                  invalid={!!errors.contacto}
                  onChange={(e) => set('contacto', e.target.value.replace(/\D/g, ''))}
                />
              )}
            </Field>
            <Field label="Notas" error={errors.notas}>
              {(id) => (
                <TextArea
                  id={id}
                  maxLength={500}
                  value={form.notas ?? ''}
                  onChange={(e) => set('notas', e.target.value)}
                />
              )}
            </Field>
          </div>
        )}
      </Card>

      <div className="sticky bottom-20 z-10 grid grid-cols-2 gap-2 rounded-xl bg-slate-50/95 py-2 backdrop-blur">
        <Button type="submit" size="lg" loading={save.isPending && !pendingOtra}>
          Guardar
        </Button>
        {!atencionId && (
          <Button
            size="lg"
            variant="secondary"
            loading={save.isPending && pendingOtra}
            onClick={() => submit(true)}
          >
            Guardar y otro
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={!!warnings}
        title="¿Guardar de todos modos?"
        confirmLabel="Sí, guardar"
        loading={save.isPending}
        onCancel={() => setWarnings(null)}
        onConfirm={() => submit(pendingOtra, true)}
      >
        <ul className="list-disc space-y-1 pl-5 text-amber-900">
          {warnings?.map((w, i) => (
            <li key={i}>{w.message}</li>
          ))}
        </ul>
      </ConfirmDialog>
    </form>
  );
}

function Section({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} actions={actions}>
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

function Group({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      {children}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

const ESTADO_UI: Record<EstadoEstudio, { label: string; className: string }> = {
  realizado: { label: '✓ Realizado', className: 'bg-green-100 text-green-800' },
  pendiente: { label: '⏳ Pendiente', className: 'bg-amber-100 text-amber-800' },
  cancelado: { label: '✕ Cancelado', className: 'bg-slate-200 text-slate-600' },
};

function EstadoChip({ estado, onClick }: { estado: EstadoEstudio; onClick: () => void }) {
  const ui = ESTADO_UI[estado];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Estado: ${estado}. Tocar para cambiar`}
      className={cx('rounded-full px-3 py-1 text-xs font-semibold', ui.className)}
    >
      {ui.label}
    </button>
  );
}
