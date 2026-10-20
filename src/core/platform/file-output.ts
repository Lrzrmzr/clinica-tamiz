/**
 * Salida de archivos generados en el dispositivo (PDF, Excel, CSV, respaldos).
 * La app nunca envía datos a ningún servicio: el usuario decide el destino
 * (§6.5). La implementación nativa (Capacitor) se registra al arrancar.
 */
export interface OutputFile {
  name: string;
  mime: string;
  data: Uint8Array | string;
}

/** 'downloaded': descarga del navegador; 'saved': el usuario eligió dónde guardarlo. */
export type SaveOutcome = 'downloaded' | 'saved' | 'cancelled';

export interface FileOutput {
  /** Guarda el archivo (descarga en web; "Guardar como" del sistema en el dispositivo). */
  save(file: OutputFile): Promise<SaveOutcome>;
  /** Abre el diálogo de compartir del sistema, si existe. */
  share?(file: OutputFile): Promise<void>;
  /** Imprime un PDF. */
  print(file: OutputFile): Promise<void>;
}

const toBlob = (f: OutputFile) => new Blob([f.data as BlobPart], { type: f.mime });

export const webFileOutput: FileOutput = {
  async save(file) {
    const url = URL.createObjectURL(toBlob(file));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'downloaded';
  },

  async share(file) {
    const f = new File([toBlob(file)], file.name, { type: file.mime });
    if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: file.name });
    else await webFileOutput.save(file);
  },

  async print(file) {
    // Iframe oculto con el PDF y el diálogo de impresión del navegador.
    const url = URL.createObjectURL(toBlob(file));
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    frame.src = url;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(url, '_blank');
      }
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(url);
      }, 60_000);
    };
    document.body.appendChild(frame);
  },
};

let current: FileOutput = webFileOutput;

export const fileOutput = {
  get: (): FileOutput => current,
  register(impl: FileOutput) {
    current = impl;
  },
};

/** Nombre de archivo seguro: "Reporte semanal - Semana 2 · 3 al 9 de oct 2026.pdf" → sin caracteres raros. */
export function safeFileName(base: string, ext: string): string {
  const clean = base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ /g, '_');
  return `${clean || 'archivo'}.${ext}`;
}
