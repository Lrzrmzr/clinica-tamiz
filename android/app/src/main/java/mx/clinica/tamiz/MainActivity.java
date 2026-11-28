/*
 * Clínica Tamiz
 * Copyright (c) 2026 Lorenzo Ramirez Reyes. Todos los derechos reservados.
 * https://lrzrmzr.github.io/portafolio/
 */
package mx.clinica.tamiz;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SaveFilePlugin.class);
        super.onCreate(savedInstanceState);
        // Datos de salud de menores: sin capturas de pantalla ni vista previa en multitarea (§10).
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
    }
}
