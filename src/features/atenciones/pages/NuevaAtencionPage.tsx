import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { qk } from '@/app/query-keys';
import { useServices } from '@/app/services-context';
import { Page, PageHeader, Spinner } from '@/shared/ui/layout';
import { useToast } from '@/shared/ui/toast-context';
import { sugerirFolio } from '../atenciones.service';
import { AtencionForm } from '../components/AtencionForm';
import { emptyForm, type AtencionFormState } from '../components/form-state';

export default function NuevaAtencionPage() {
  const { db } = useServices();
  const navigate = useNavigate();
  const toast = useToast();
  const [seq, setSeq] = useState(0);
  const [fechaFija, setFechaFija] = useState<string>();
  const folio = useQuery({ queryKey: [...qk.atenciones, 'folio', seq], queryFn: () => sugerirFolio(db) });

  if (!folio.data) return <Spinner />;
  const initial: AtencionFormState = { ...emptyForm(folio.data), ...(fechaFija ? { fecha: fechaFija } : {}) };

  return (
    <>
      <PageHeader title="Nueva atención" subtitle={`Folio sugerido ${folio.data}`} />
      <Page>
        <AtencionForm
          key={seq}
          initial={initial}
          onSaved={(_id, otra, fecha) => {
            toast.success('Atención guardada');
            if (otra) {
              // "Guardar y capturar otro": conserva la fecha y deja el resto limpio.
              setFechaFija(fecha);
              setSeq((n) => n + 1);
              window.scrollTo({ top: 0 });
            } else navigate('/atenciones');
          }}
        />
      </Page>
    </>
  );
}
