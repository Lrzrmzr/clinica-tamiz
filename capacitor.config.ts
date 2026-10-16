import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'mx.clinica.tamiz',
  appName: 'Clínica Tamiz',
  webDir: 'dist',
  android: {
    // Sin contenido mixto ni depuración remota en release.
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    CapacitorSQLite: {
      // SQLCipher con la clave en Keystore/Keychain (§10)
      androidIsEncryption: true,
      iosIsEncryption: true,
      iosKeychainPrefix: 'clinica-tamiz',
      androidBiometric: { biometricAuth: false },
      iosBiometric: { biometricAuth: false },
    },
  },
};

export default config;
