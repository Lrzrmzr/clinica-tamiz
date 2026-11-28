/*
 * Clínica Tamiz
 * Copyright (c) 2026 Lorenzo Ramirez Reyes. Todos los derechos reservados.
 * https://lrzrmzr.github.io/portafolio/
 */
package mx.clinica.tamiz;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;

/**
 * "Guardar como" del sistema (Storage Access Framework): el usuario elige carpeta y
 * nombre, igual que la descarga en el navegador. No requiere permisos de almacenamiento.
 */
@CapacitorPlugin(name = "SaveFile")
public class SaveFilePlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        if (name == null || call.getString("data") == null) {
            call.reject("Faltan el nombre o el contenido del archivo");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "onSaveResult");
    }

    @ActivityCallback
    private void onSaveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            ret.put("saved", false);
            call.resolve(ret);
            return;
        }
        Uri uri = data.getData();
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
            if (os == null) throw new IllegalStateException("Destino no disponible");
            os.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
        } catch (Exception e) {
            call.reject("No se pudo guardar el archivo: " + e.getMessage(), e);
            return;
        }
        ret.put("saved", true);
        ret.put("uri", uri.toString());
        call.resolve(ret);
    }
}
