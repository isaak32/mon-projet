import { packager } from '@electron/packager';
import { existsSync } from 'node:fs';
await packager({
  dir: '.', out: 'dist', name: 'Jarvis', platform: 'darwin', arch: process.argv[2] || 'arm64', overwrite: true, asar: false,
  appBundleId: 'com.isaak32.jarvis', icon: existsSync('icon.icns') ? 'icon.icns' : undefined,
  ignore: [/^\/(dist|test)($|\/)/, /^\/(install\.sh|build\.mjs|icon.*)$/],
  extendInfo: {
    NSCameraUsageDescription: 'Jarvis suit tes doigts pour que tu puisses choisir une case. Aucune image ne quitte ton Mac.',
    NSMicrophoneUsageDescription: 'Jarvis attend que tu dises son nom. Le son est analysé sur ton Mac et n’est pas enregistré.',
    NSAppleEventsUsageDescription: 'Jarvis regarde le site ouvert dans ton navigateur pour ton bilan de la journée.'
  }
});
