/**
 * Configuración de la app. Si publicas un fork, cambia `APP_CONTACT` por la
 * URL de tu repositorio o un correo: Open Food Facts pide identificar a cada
 * cliente en el User-Agent.
 */
export const APP_NAME = 'Kawsay';
export const APP_VERSION = '0.4.0';
export const APP_CONTACT = 'https://github.com/TU_USUARIO/kawsay'; // ← pon la URL de tu repo

/** Formato pedido por Open Food Facts: `AppName/Version (contacto)`. */
export const OFF_USER_AGENT = `${APP_NAME}/${APP_VERSION} (${APP_CONTACT})`;
export const OFF_BASE_URL = 'https://world.openfoodfacts.org';
