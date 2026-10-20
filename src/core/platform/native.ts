import { App } from '@capacitor/app';
import { FileViewer } from '@capacitor/file-viewer';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { registerPlugin } from '@capacitor/core';
import { Share } from '@capacitor/share';
import type { Snapshot, SnapshotStore } from '@/core/backup/snapshots';
import { snapshots } from '@/core/backup/snapshots';
import { fileOutput, type FileOutput, type OutputFile } from './file-output';

function toBase64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

const fileBase64 = (file: OutputFile) =>
  toBase64(typeof file.data === 'string' ? new TextEncoder().encode(file.data) : file.data);

/** Plugin propio (android/.../SaveFilePlugin.java): diálogo "Guardar como" del sistema. */
const SaveFile = registerPlugin<{
  save(o: { name: string; mime: string; data: string }): Promise<{ saved: boolean; uri?: string }>;
}>('SaveFile');

/** Copia temporal en la caché de la app (siempre escribible, sin permisos) para compartir o abrir. */
async function writeTemp(file: OutputFile) {
  const r = await Filesystem.writeFile({
    path: `export/${file.name}`,
    directory: Directory.Cache,
    recursive: true,
    data: fileBase64(file),
  });
  return r.uri;
}

/**
 * Salida de archivos en el dispositivo: "Guardar como" del sistema, compartir
 * con el diálogo del sistema (WhatsApp, correo, Drive… lo decide el
 * usuario) e impresión vía visor del sistema (§6.5).
 */
const nativeFileOutput: FileOutput = {
  async save(file) {
    const r = await SaveFile.save({ name: file.name, mime: file.mime, data: fileBase64(file) });
    return r.saved ? 'saved' : 'cancelled';
  },
  async share(file) {
    const uri = await writeTemp(file);
    try {
      await Share.share({ title: file.name, files: [uri] });
    } catch (e) {
      // Cerrar el diálogo de compartir no es un error.
      if (!/cancel/i.test(String((e as Error)?.message ?? e))) throw e;
    }
  },
  async print(file) {
    // Android: el visor de PDF del sistema ofrece "Imprimir" (Android Print Service).
    const uri = await writeTemp(file);
    await FileViewer.openDocumentFromLocalPath({ path: uri.replace('file://', '') });
  },
};

/** Respaldos automáticos en el almacenamiento privado de la app. */
class FilesystemSnapshotStore implements SnapshotStore {
  private readonly dir = 'snapshots';
  private async index(): Promise<Snapshot[]> {
    try {
      const r = await Filesystem.readFile({
        path: `${this.dir}/index.json`,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
      });
      return JSON.parse(r.data as string) as Snapshot[];
    } catch {
      return [];
    }
  }
  private async writeIndex(list: Snapshot[]) {
    await Filesystem.writeFile({
      path: `${this.dir}/index.json`,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
      data: JSON.stringify(list),
    });
  }
  async list() {
    return (await this.index()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async save(s: Snapshot, data: Uint8Array) {
    await Filesystem.writeFile({
      path: `${this.dir}/${s.id}.db`,
      directory: Directory.Data,
      recursive: true,
      data: toBase64(data),
    });
    await this.writeIndex([...(await this.index()), s]);
  }
  async load(id: string) {
    const r = await Filesystem.readFile({ path: `${this.dir}/${id}.db`, directory: Directory.Data });
    return Uint8Array.from(atob(r.data as string), (c) => c.charCodeAt(0));
  }
  async remove(id: string) {
    await Filesystem.deleteFile({ path: `${this.dir}/${id}.db`, directory: Directory.Data }).catch(
      () => undefined,
    );
    await this.writeIndex((await this.index()).filter((s) => s.id !== id));
  }
}

/** Registra las implementaciones nativas al arrancar en Android/iOS. */
export function registerNativePlatform() {
  fileOutput.register(nativeFileOutput);
  snapshots.register(new FilesystemSnapshotStore());
  // Al pasar a segundo plano o volver, se notifica como visibilitychange (lo usa el bloqueo con PIN).
  void App.addListener('appStateChange', ({ isActive }) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (isActive ? 'visible' : 'hidden'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
