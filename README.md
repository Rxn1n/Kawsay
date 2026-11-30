# Kawsay

*Kawsay* significa «vida» en kichwa (como en *sumak kawsay*, el buen vivir).

Kawsay es una app de nutrición y composición corporal **gratuita, open source y offline-first**, publicada en **GitHub Pages** e instalable en iPhone como app web (Safari → Compartir → **Agregar a pantalla de inicio**). Sin cuentas, sin servidores propios y sin APIs de pago: los datos y la IA corren en el teléfono.

> ⚠️ Herramienta educativa y de autoseguimiento. No es un dispositivo médico ni sustituye el consejo de un profesional de la salud.

## Qué hace

| Módulo | Cómo |
|---|---|
| **Motor metabólico** | TMB con Mifflin-St Jeor o Katch-McArdle, TDEE, macros por g/kg y regulación semanal de ±150 kcal según tu ritmo real de cambio de peso. |
| **Composición corporal** | Foto analizada con **MediaPipe Pose Landmarker** (puntos + máscara de silueta) · comparador de siluetas · cinta métrica (fórmula de la Marina de EE. UU.) · valor conocido. Los métodos se pueden combinar por varianza inversa. |
| **Comidas** | Código de barras con **html5-qrcode** → catálogo local → **Open Food Facts** · foto con **MediaPipe Image Classifier** · buscador local · porciones rápidas, ±10/50 g o calorías conocidas. |

## Instalar en iPhone

1. Abre la URL de GitHub Pages en **Safari**.
2. Toca **Compartir** → **Agregar a pantalla de inicio**.
3. Ábrela desde el icono: se ve a pantalla completa, funciona sin conexión y guarda los datos en el propio teléfono.

La primera vez que uses la foto de comida o el análisis corporal se descargan el motor de visión y el modelo (unos 10–20 MB). Después también funcionan sin conexión.

## Publicar en GitHub Pages

1. Sube el repositorio a GitHub (rama `main`), por ejemplo como `kawsay`. La app quedará en `https://TU_USUARIO.github.io/kawsay/`.
2. En **Settings → Pages → Build and deployment**, elige **Source: GitHub Actions**.
3. Cada push a `main` ejecuta `.github/workflows/deploy.yml`, que:
   - instala dependencias y ejecuta las pruebas;
   - descarga los modelos de MediaPipe (`npm run models`);
   - compila con la ruta base correcta (`/<repo>/`) y publica `dist/`.

No hace falta configurar nada más. Funciona tanto en `usuario.github.io/repo/` como con dominio propio.

## Desarrollo local

Requisitos: Node 20.19+ (recomendado 22).

```bash
npm install
npm run models     # opcional: descarga los modelos de visión a public/models
npm run dev        # http://localhost:5173 (también en tu red local con --host)
npm test           # Vitest (Dexie sobre fake-indexeddb)
npm run build      # typecheck + build de producción en dist/
npm run preview    # sirve dist/ (para probar el service worker)
```

> La cámara del navegador requiere HTTPS. Para probar en el iPhone durante el desarrollo, usa la URL de GitHub Pages o un túnel HTTPS hacia `npm run dev`.

## Arquitectura

```
kawsay/
├── index.html                 meta tags de iOS (apple-mobile-web-app-*, apple-touch-icon, viewport-fit)
├── vite.config.ts             React · Tailwind 4 · vite-plugin-pwa (manifest.json + service worker)
├── public/                    favicon e iconos (192, 512, maskable, apple-touch 180)
├── scripts/prepare-assets.mjs copia el WASM de MediaPipe y descarga modelos (no se versionan)
├── .github/workflows/deploy.yml
└── src/
    ├── core/                  ⚙️ motor intacto: metabolism.ts, anthropometry.ts, types.ts, dateUtils.ts
    ├── data/seed_foods.json   ⚙️ 20 alimentos semilla (sin cambios)
    ├── db/                    Dexie (IndexedDB): db.ts, validation.ts, repositorios, semilla, respaldo
    ├── services/              plan, regulación semanal, dashboard, cuerpo, Open Food Facts, respaldo
    │   └── vision/            MediaPipe (pose + clasificador), imágenes, modelos
    ├── vision/                lógica pura: silueta (máscaras rectangulares) y traducción de etiquetas
    ├── features/              formularios y tarjetas reutilizables, cámara, escáner, onboarding
    ├── pages/                 pantallas (onboarding, inicio, cuerpo, ajustes, comida)
    ├── components/            UI (Tailwind) e iconos SVG propios
    ├── router.tsx             router por hash (#/ruta): sin 404 en GitHub Pages
    └── App.tsx · main.tsx · pwa.ts
```

### Datos (IndexedDB con Dexie)

Mismas tablas y columnas que el esquema SQLite de la versión nativa:

| Tabla | Índices Dexie |
|---|---|
| `user_profile` | `id` (fila única = 1) |
| `weight_logs` | `++id, &logged_on` (un pesaje por día) |
| `food_catalog` | `++id, &seed_key, &barcode, source` |
| `daily_meals` | `++id, eaten_on, food_id` |
| `body_assessments` | `++id, assessed_on, is_active` |
| `calorie_adjustments` | `++id, evaluated_on` |
| `ml_models` | `id`: modelos de visión importados por el usuario (opcional) |

Las restricciones `CHECK` de SQL viven en `src/db/validation.ts` y se aplican al escribir y al restaurar. Los respaldos JSON tienen el **mismo formato** que la app nativa: puedes importar uno exportado desde la versión Expo (antes llamada FitLocal). La interfaz usa `useLiveQuery`, así que se actualiza sola cuando cambian los datos.

### Visión en el navegador

- **Runtime**: `@mediapipe/tasks-vision` (WASM). Se sirve desde el propio sitio (`public/mediapipe/wasm`), no desde un CDN.
- **Pose**: `pose_landmarker_full.task` con `outputSegmentationMasks: true`. La máscara llega al tamaño de la imagen y `src/vision/poseSilhouette.ts` mide cuello, cintura y cadera con precisión sub-píxel, con controles de calidad: cuerpo completo, sin cortar, brazos separados y proporciones plausibles.
- **Comida**: clasificador AIY Food V1 de Google (MobileNet, 2023 platos). Si no se puede descargar o no trae metadatos, se usa EfficientNet-Lite0 de MediaPipe (ImageNet, incluye alimentos comunes). Las etiquetas se traducen y se buscan en tu catálogo.
- **Caché**: el service worker guarda WASM y modelos al primer uso (CacheFirst). La app en sí queda precacheada al instalarla.
- **Privacidad**: las fotos solo existen en memoria (canvas) y se descartan. Se guardan únicamente los valores derivados.
- Sin modelos desplegados, la app permite **importarlos** desde Archivos (`.task` para pose, `.tflite` con metadatos para comida).

### Limitaciones de una PWA en iPhone

- **Cámara**: Safari pide permiso al abrirla. Si lo deniegas, actívalo en *Ajustes → Safari → Cámara*. Siempre puedes usar «Foto o galería», que abre la cámara nativa.
- **Almacenamiento**: las apps instaladas tienen su propio almacenamiento persistente, pero si borras la app de la pantalla de inicio se borran sus datos. **Exporta respaldos** de vez en cuando.
- **Navegación privada**: IndexedDB no está disponible. La app avisa si no puede abrir la base.
- **Open Food Facts**: el navegador no permite fijar el `User-Agent` que pide OFF; se respeta igualmente su límite de 15 lecturas/minuto (la app usa 10).

## Fundamentos científicos

- **Mifflin-St Jeor**: `10·kg + 6.25·cm − 5·edad + 5` (hombres) / `−161` (mujeres).
- **Katch-McArdle**: `370 + 21.6 · masa magra (kg)`.
- **Marina de EE. UU.** (Hodgdon & Beckett, 1984), en cm:
  - Hombres: `495 / (1.0324 − 0.19077·log10(cintura − cuello) + 0.15456·log10(altura)) − 450`
  - Mujeres: `495 / (1.29579 − 0.35004·log10(cintura + cadera − cuello) + 0.22100·log10(altura)) − 450`
- **Ritmos semanales**: definición −0,5 % a −1 %; volumen +0,25 % a +0,5 %; mantenimiento ±0,25 %.
- **Regulación semanal**: compara los promedios de dos semanas (mínimo 4 pesajes por semana). No ajusta durante las dos primeras semanas de un objetivo nuevo ni dos veces en menos de 7 días.

## Licencia

[MIT](./LICENSE). Alimentos semilla: USDA FoodData Central (dominio público). Datos de Open Food Facts: ODbL. Modelos de MediaPipe y AIY: Apache 2.0 (se descargan durante el despliegue y no se incluyen en el repositorio).
