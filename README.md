# Kawsay 3.0.0-rc.1

*Kawsay* significa «vida» en kichwa (como en *sumak kawsay*, el buen vivir).

Kawsay es una app de nutrición y composición corporal **gratuita, open source y offline-first**, publicada en **GitHub Pages** e instalable en iPhone como app web (Safari → Compartir → **Agregar a pantalla de inicio**). Sin cuentas, sin servidores propios y sin APIs de pago: los datos y la IA corren en el teléfono.

> ⚠️ Herramienta educativa y de autoseguimiento. No es un dispositivo médico ni sustituye el consejo de un profesional de la salud.

## Primera candidata a la versión 3.0

### Consultar el diario

- Abre **Hoy → Diario** o **Mi semana → Ver diario del día**. Las flechas cambian de día y el calendario permite elegir una fecha pasada. Toca **Hoy** para volver al día actual.
- Consulta las comidas agrupadas por momento del día y el detalle del agua. Las horas corresponden al registro, en la zona horaria del dispositivo.
- Si anotaste una entrada en la comida equivocada, toca **Mover** y elige otro grupo. El cambio conserva la fecha, el alimento, la porción y las cantidades de despensa. Se mueve una entrada a la vez. Las comidas vinculadas al menú se gestionan con **Abrir menú del día**.
- Desde el diario de hoy también puedes añadir comida. El resumen de días pasados permite revisar y reclasificar entradas existentes.

### Navegar y registrar

- **Buscar** sigue en la barra inferior. En los accesos rápidos de Hoy, el botón que repetía esa acción ahora abre **Diario**.
- El buscador aparece al principio de la pantalla. Al volver de una porción recuperas la consulta, la categoría y la posición de la lista. Se guardan hasta ocho vistas en memoria durante la sesión. Recargar la aplicación, restaurar una copia o borrar los datos limpia esas vistas.
- Los resultados muestran nombres completos. Al abrir una etiqueta o pasar por código de barras, se conserva el grupo elegido para registrar la comida.
- La barra de acciones deja espacio para los avisos y los botones. En pantallas de poca altura aparece al final del contenido. **Volver** lleva a Hoy si entraste directamente desde un enlace externo.

La RC1 conserva el esquema de datos de 2.3.0. Antes de instalarla, exporta un respaldo y guárdalo en un lugar privado.

## Novedades de 2.3.0

### Almacenamiento y conexión

1. Abre **Ajustes → Almacenamiento y conexión**. El espacio ocupado y la cuota son estimaciones del navegador para el dominio. Pueden incluir otras aplicaciones. Si aparece **Solicitar persistencia**, puedes pedir al navegador que proteja los datos frente a la limpieza automática. Conserva de todas formas una copia externa.
2. Con conexión, pulsa **Preparar · Comida** o **Preparar · Cuerpo**. Ambos usan el mismo motor. Si el botón está desactivado, vuelve a abrir la instalación con conexión y revisa los permisos del sitio. Puedes cancelar y volver a intentarlo.
3. **Archivos disponibles** indica que se localizaron los recursos del escáner. La comprobación no enciende la cámara ni prueba los permisos. Abre la herramienta en modo avión para verificarla en tu teléfono.
4. Desde esta versión, **Hoy** avisa cuando hay una actualización en espera. También puedes pulsar **Buscar actualización** en el panel de almacenamiento. Guarda primero los cambios en todas las ventanas. Pulsa **Actualizar y recargar** cuando hayas terminado. Si cierras todas las ventanas, el navegador puede activar la actualización en la siguiente apertura.

### Copias y recuperación

- En **Ajustes → Tus datos**, pulsa **Exportar respaldo** y guarda el JSON en un lugar privado. Las preferencias visuales, los recordatorios y los modelos importados permanecen aparte. El archivo contiene información personal sin cifrar.
- **Importar respaldo** valida primero el contenido y muestra la fecha, el total con catálogo y un resumen de tus registros. **Cancelar** mantiene los datos actuales. Para sustituirlos, pulsa **Restaurar ahora** y confirma. La app vuelve a validar el archivo y aplica la restauración en una sola transacción.
- Si falta espacio, libera espacio en el dispositivo sin borrar los datos del sitio. Si falla la apertura, cierra otras ventanas y toca **Reintentar apertura**. Revisa el último registro antes de repetir una operación interrumpida.
- **Hoy** consulta las comidas de la última semana. Para rachas que siguen más atrás, lee solo las fechas del índice. Las rachas ya pueden superar los 90 días.

## Novedades de 2.2.0

### Asistente de hoy

1. En **Hoy**, abre **Asistente de hoy** debajo del agua. Al entrar, se selecciona una comida según la hora local. También puedes elegir otra.
2. Revisa las ideas, sus ingredientes, las cantidades de ejemplo y los alimentos que faltarían. Si tienes lotes vigentes, activa **Solo con lo disponible**.
3. Pulsa **Añadir al menú** para guardar una opción en una casilla libre. Puedes ajustarla desde **Abrir menú del día**. Añadirla deja intactos el diario y la despensa. Registra la comida por separado cuando corresponda.

El asistente usa reglas locales. Considera los ingredientes que aparecen en la misma comida durante los siete días anteriores, los favoritos, los lotes que vencen en los próximos tres días y la actividad de hoy. Cada día cuenta una sola vez aunque se registren varios ingredientes. No se envían datos para generar sugerencias.

La disponibilidad se calcula sobre los lotes vigentes. Primero se apartan en la simulación los ingredientes de los platos pendientes del menú, desde hoy hasta el domingo. Cada idea se evalúa por separado. Si la despensa está vacía se mantienen ejemplos del catálogo y de tus recetas. Revisa los ingredientes y posibles alérgenos antes de elegir.

Una actividad registrada a mano tiene prioridad sobre la sesión de RXN–KAGE. Si solo hay un plan, se indica como previsto. Para días de entrenamiento hay opciones de **Snack** para llevar. La app sigue funcionando sin vincular KAGE. Si ya hay un plato previsto o una comida registrada, el asistente te lleva al menú o al resumen para revisarlo.

### Recordatorios opcionales

- Abre la campana de **Hoy** o **Ajustes → Recordatorios**. Elige las horas de las comidas y hasta tres pausas de agua. Pulsa **Guardar horarios**. Todos los avisos empiezan desactivados.
- Con Kawsay abierta, los avisos aparecen en **Hoy** durante 90 minutos o hasta el cambio de día. Puedes omitir uno por hoy o posponerlo diez minutos si queda tiempo. Se muestra un aviso a la vez.
- Si ya registraste esa comida durante el día, se omite el aviso. Para el agua, cuentan las entradas de hoy desde media hora antes del horario elegido. Omitir un aviso no crea registros.
- Los horarios son locales de este navegador y quedan fuera del respaldo del diario. **Borrar todos los datos** también restablece los avisos locales.

**Con Kawsay cerrada**, pulsa **Descargar calendario (.ics)** después de guardar los horarios. Abre el archivo en el calendario que prefieras y confirma los eventos y alarmas. La copia contiene títulos genéricos y horarios diarios. La app de calendario gestiona sus notificaciones y puede sincronizarlas si tienes una cuenta conectada. Los cambios, las omisiones y los registros de Kawsay no se trasladan a esa copia. Para cambiarla, elimina los eventos anteriores e importa de nuevo.

### Historial corporal

En **Cuerpo → Historial**, combina fecha y método para ubicar registros, incluso con varias entradas el mismo día. **Limpiar filtros** devuelve la lista completa. El gráfico y la referencia activa se conservan al filtrar.

### Actualización

Se conserva la base de datos de la 2.1.0. No se requiere otra versión de RXN–KAGE ni servicios externos para el asistente. Para instalar la actualización, consulta las instrucciones al final de este documento.

## Novedades de 2.1.0

### Buscar un plato completo o por partes

El catálogo incluye **238 platos y bebidas preparados** además de los alimentos básicos. Hay 24 combinaciones editables y 34 ingredientes disponibles para armarlas. Los valores de las combinaciones se calculan a partir de los ingredientes del catálogo. Las cantidades iniciales son ejemplos.

1. Entra en **Hoy → Buscar** y escribe «arroz, pollo asado y palta».
2. En **Revisar por ingredientes**, pulsa **Abrir plato (3)**. Verás arroz, pollo asado y aguacate.
3. Revisa la preparación y las cantidades. Puedes quitar componentes o agregar otros. Guarda solo una vez, como plato por partes o como comida completa.
4. Si falta algún ingrediente, usa **Combinar ingredientes** o el editor. El borrador por texto admite de dos a ocho componentes distintos sin cantidades escritas. No interpreta exclusiones como «sin pollo».

El buscador también reconoce variantes como frijol, fréjol y poroto, además de quinua y quinoa. Prioriza el nombre completo y evita que buscar «pan» devuelva «empanada» por compartir letras.

### Corregir la cámara

- **Por confirmar** avisa si la señal es débil, las puntuaciones están muy cerca, las vistas difieren o solo se reconoce una categoría. La señal describe el modelo y no da una probabilidad de acierto.
- **¿Qué lleva tu plato?** ofrece pistas del catálogo cuando hay opciones cercanas. Por ejemplo, si la cámara propone una sopa, toca **Pescado y yuca** para revisar un encebollado. La pregunta deja que tú confirmes el ingrediente. Ninguna opción se registra automáticamente.
- **Corregir por nombre** abre el buscador. **Elegir partes de la foto** permite analizar otras zonas. Las propuestas de acompañamientos descartan recortes con puntuaciones muy cercanas.
- Si el plato y sus acompañamientos dan pistas compatibles, la app recuerda esa combinación por separado. Las correcciones anteriores sin ese detalle siguen disponibles para la sugerencia simple. Con al menos dos elecciones y mayoría absoluta entre las coincidencias de las últimas 150 entradas puede aparecer **Según tu historial**.
- **Olvidar esta preferencia** quita los vínculos de esa sugerencia sin eliminar las comidas. Las fotos no se incluyen en la memoria de preferencias. No se reentrena el modelo.

### Prueba de reconocimiento con fotos

Se compararon las mismas diez imágenes públicas en 2.0.0 y 2.1.0 con el modelo incluido, sin correcciones previas, en Chromium con pantalla móvil simulada. Los enlaces apuntan a las páginas de origen. El ZIP no redistribuye las fotos.

| Foto | Primera opción en ambas versiones | Cómo se encontró en 2.1 |
|---|---|---|
| [Encebollado](https://www.extra.ec/noticia/actualidad/comida-tipica-guayaquil-son-platos-tradicionales-ciudad-87599.html) | Pozole / menudo | Pescado y yuca |
| [Arroz con pollo](https://www.recetasnestle.com.ec/recetas/arroz-con-pollo) | Tallarín saltado | Arroz y pollo |
| [Empanada de viento](https://www.bonella.com.ec/receta/empanadas-de-viento-192131) | Gujia | Masa frita con queso |
| [Ceviche de camarón](https://enmicocina.com/recetas/ceviche-de-camaron-ecuatoriano) | Ceviche | Primera opción |
| [Pizza](https://fatto.com.au/italian-traditions/margherita-pizzas-royal-origins-explained) | Pizza | Primera opción |
| [Bolón de verde](https://www.tasteatlas.com/bolon-de-verde) | Falafel | Alternativas de bolón, con relleno por confirmar |
| [Hornado con llapingachos](https://www.abc.com.py/gastronomia/2023/12/07/receta-de-hornado-de-chancho-y-llapingachos/?outputType=amp) | Waffles | Requirió búsqueda manual |
| [Patacones](https://es.pinterest.com/pin/botana--394487248593768396/) | Patacones | Primera opción |
| [Locro de papa](https://www.metroecuador.com.ec/entretenimiento/2024/08/12/el-locro-de-papa-le-gano-al-encebollado-estas-son-las-mejores-sopas-del-mundo-segun-tasteatlas/) | Sopa miso | Papa y queso |
| [Sushi](https://www.japonalternativo.com/recetas-japonesas/maki-sushi/) | Sushi | Primera opción |

El primer resultado coincidió con el tipo de plato en **4 de 10** fotos en ambas versiones. Al contar también las alternativas visibles, el tipo de plato apareció en 8 de 10 en la versión anterior y 9 de 10 en esta. Se contó la familia del plato, sin verificar porciones, relleno ni ingredientes exactos. La muestra es pequeña y se utilizó para ajustar las pistas. Hace falta una evaluación independiente con fotos nuevas para medir la precisión general.

### Compatibilidad

Esta actualización conserva la base de datos de la versión 2.0.0. Funciona sin cuentas y mantiene el intercambio con RXN–KAGE. Para analizar fotos sin conexión, carga primero el modelo con conexión en el mismo navegador.

## Novedades de 2.0.0

### Un nuevo diseño para Kawsay

- Desde **Hoy**, usa Foto, Código, Rápido o **Buscar** en la barra inferior para registrar una comida. El agua y los accesos al menú, el progreso, la despensa y la semana quedan juntos. En pantallas amplias, las comidas aparecen en la segunda columna.
- En el perfil adolescente, toca tu meta bajo el saludo para leer los detalles. El modo de rendimiento sigue activo.
- Pulsa la paleta junto a la fecha o entra en **Ajustes → Apariencia**. Puedes elegir Bosque, Páramo o Inti, compactar las tarjetas y reducir el movimiento. También se respeta la preferencia de movimiento reducido del sistema.
- Las preferencias visuales se guardan en el navegador de este dispositivo, fuera del respaldo de registros. Si el navegador impide guardarlas, se aplican durante la sesión.
- En **Agua de hoy → Otra cantidad · Historial y estadísticas** y en **Mi progreso**, toca o arrastra sobre la gráfica para leer un día. También puedes usar los botones laterales, las flechas del teclado, Inicio y Fin. En **Mi progreso**, el día seleccionado es el que vas a consultar o editar. La raya gris representa una fecha sin registro.
- La cámara de comida incluye una guía circular de encuadre. Se renovaron el disparador y la cuenta atrás para las fotos de comida y cuerpo. Los modelos de reconocimiento se mantienen.

La versión 2.0.0 usa la misma base de datos que la 1.4.0 y conserva el intercambio local con RXN–KAGE. No requiere instalar paquetes nuevos ni modificar RXN–KAGE.

## Novedades de 1.4.0

### Mi semana

En **Hoy → Mi semana** puedes ver juntos el menú, la actividad y el bienestar de lunes a domingo. La pantalla funciona también sin vincular RXN–KAGE. Solo hay que actualizar Kawsay y se conserva el esquema de datos de 1.3.0.

1. Elige una fecha. El punto violeta señala una actividad prevista o registrada y el azul indica comidas previstas o anotadas. El detalle identifica la procedencia de los datos. La plantilla actual de KAGE se muestra desde hoy y no se aplica a fechas anteriores.
2. Usa **Registrar bienestar** para anotar sueño, energía, recuperación y actividad. Una actividad manual tiene prioridad sobre KAGE. Si solo anotas bienestar, KAGE sigue aportando la actividad. Las series, los asaltos y la cuerda de KAGE se muestran aparte. Un día sin actividad indicada queda sin clasificar.
3. En la fecha de hoy puedes **Registrar agua** y **Anotar comida**. La pantalla distingue los alimentos del diario del nombre del plato previsto. Cada horario cuenta una vez aunque hayas registrado varios ingredientes.
4. Pulsa **Proponer menú semanal** para revisar los cambios y los faltantes de despensa. La propuesta trabaja desde hoy dentro de la semana elegida. Completa los horarios libres y adapta los snacks automáticos a los días de actividad. Conserva los platos personalizados y omite horarios ya registrados, incluso si anotaste la comida desde Buscar. Para guardar, pulsa **Guardar propuesta**. Si cambia la semana antes de confirmar, vuelve a generar la propuesta.
5. **Entrenamiento y descanso** muestra promedios por separado y el número de días que aportaron cada dato. Las diferencias son descriptivas. No se cambian las metas a partir de estos valores.
6. **Leer informe semanal** y **Descargar semana TXT** permiten revisar y exportar el detalle de la semana. El archivo omite las notas personales y los nombres de platos, pero incluye fechas y datos de bienestar. Los registros se cuentan hasta hoy. Las semanas futuras solo muestran la planificación.

**Compras.** En Faltantes se omite un horario cuando el diario ya contiene una comida de ese tipo para ese día, aunque sea distinta del plato previsto. La lista completa conserva todos los platos planificados. La propuesta de menú no registra consumos ni descuenta existencias.

## Novedades de 1.3.0

### Mi despensa

Entra en **Hoy → Mi despensa** o en **Menú semanal → Mi despensa**. El inventario se guarda en el dispositivo y se puede usar sin conexión.

1. **Añadir lote** permite buscar el alimento, anotar los gramos disponibles y, si la conoces, indicar la caducidad. Puedes guardar varias compras del mismo producto por separado. Usa el estado que indica el catálogo. Por ejemplo, el arroz blanco cocido se registra una vez preparado.
2. **Por vencer** incluye los lotes con fecha de hoy y de los tres días siguientes. **Vencidos** reúne los que tienen una fecha anterior a hoy. Los avisos aparecen dentro de la app. Puedes editar y quitar lotes.
3. **Qué preparar** compara tus recetas, las combinaciones del catálogo y las ideas del menú con las cantidades disponibles en la fecha elegida. Prioriza las opciones completas y los lotes próximos a vencer. Cada propuesta se evalúa por separado. Elige fecha y comida para añadirla al menú.
4. **Menú semanal → Compras → Faltantes** calcula la cantidad por comprar para las comidas pendientes de esa semana a partir de hoy. Reparte las existencias en orden de fecha y descarta los lotes que ya habrán vencido para cada plato. La lista completa se mantiene disponible. Marcar una compra no modifica la despensa.
5. Al registrar una comida compatible aparece la pregunta **¿Descontar de la despensa?** con las cantidades disponibles. **Aceptar** registra la comida y descuenta lo indicado, empezando por los lotes que vencen antes. **Cancelar** guarda la comida en el diario y conserva el inventario. Si quitas el registro del diario, se devuelven solo las cantidades descontadas para ese registro.

Las recetas personales se calculan por ingredientes según la porción servida, incluso si contienen otras recetas. Los platos preparados del catálogo cuentan como un solo producto salvo que se abran por ingredientes. El registro rápido sin un alimento identificado no modifica existencias. Planificar no reserva ni descuenta alimentos. Los lotes sin fecha se utilizan al final.

**Ejemplo.** Para un plato con 150 g de arroz, si quedan 90 g disponibles y 50 g vencidos, la lista de faltantes muestra 60 g. Si registras la comida sin añadir otra compra, la aplicación solo puede descontar los 90 g disponibles.

## Novedades de 1.2.0

El catálogo pasa de 214 a **226 platos y bebidas preparados**, con 63 opciones de Ecuador y la región. Las 12 combinaciones nuevas se calculan a partir de los ingredientes que ya están en el catálogo. Los valores y cantidades de partida son aproximados.

### Registrar una comida combinada

1. En **Agregar comida → Combinar ingredientes**, elige los componentes de tu plato. Por ejemplo, selecciona arroz, lentejas y pollo. Puedes abrir una combinación propuesta o pulsar **Revisar mi selección**.
2. Revisa la preparación y ajusta los gramos. Si entras desde la porción de una de las 12 combinaciones, **Ajustar ingredientes por separado** distribuye el peso que escribiste entre los componentes. La distribución es editable.
3. En **Plato de hoy** se guarda cada componente en el diario. Para volver a usar la combinación elige **Mis recetas**, escribe un nombre y guárdala. Evita registrar también el plato completo.

### Qué hace la foto

- El clasificador conserva sus etiquetas. Kawsay evita sumar etiquetas repetidas, limita el peso de coincidencias débiles y muestra un aviso ante resultados ambiguos. Si el modelo propone arroz a la cubana, ya no se le asigna la ficha de arroz marinero.
- Si hay pistas compatibles en zonas diferentes se propone revisar los componentes. Los ejemplos pueden incluir otros ingredientes. Confirma cuáles están presentes. También puedes **Elegir partes de la foto** para analizar una zona o **Corregir por nombre**.
- Las elecciones guardadas en el diario orientan sugerencias futuras. La app revisa los últimos 150 registros y distingue entre fotos completas y recortes. Se destaca una preferencia si se confirmó al menos dos veces y obtuvo más de la mitad de los votos para esa sugerencia. Un empate no tiene ganador destacado. Borrar registros cambia el resultado.
- Desde tres registros válidos del mismo alimento, **Cantidad** permite recuperar la mediana de hasta siete cantidades recientes. Es opcional. La foto no mide gramos y la aplicación no sustituye la porción automáticamente.

La actualización mantiene el reconocimiento local, la base existente y la integración con RXN–KAGE. El modelo de visión sigue siendo el mismo. Para estimar su precisión en platos reales haría falta comparar sus resultados con fotos identificadas de antemano.

## Novedades de 1.1.0

- **Inicio más ligero.** El panel carga el lector de códigos, la visión y las pantallas secundarias cuando las necesitas. El JavaScript principal minificado pasó de 1.162.261 a 491.503 bytes frente a 1.0.0, una reducción del 57,7 %. La PWA conserva las pantallas en caché para abrirlas sin conexión. Esta medición corresponde al archivo de entrada y no mide el tiempo de apertura ni el consumo de batería.
- **Cámara.** Al ocultar la app se detienen la cámara y el lector de códigos, y se cancela el temporizador. Al volver desde la corrección por nombre se recupera el análisis del plato. La vista previa queda solo en memoria durante ese flujo. Si falla la consulta de modelos, puedes reintentar sin recargar toda la app.
- **Registros.** Los reintentos de una misma creación de alimento recuperan la fila ya guardada. Los registros anteriores se conservan. El panel actualiza el día local al cruzar la medianoche y al volver a abrir la app. El borrado del historial y la reconstrucción del catálogo se ejecutan en una sola transacción.
- **Sin migración adicional desde 1.0.0.** El vínculo con RXN–KAGE 3.0 se mantiene. No hace falta cambiar KAGE.

### Cómo comprobar la actualización en el teléfono

1. Exporta un respaldo desde **Ajustes** antes de actualizar. Sigue las instrucciones de actualización de este documento y abre el sitio con conexión en el navegador o la app donde tienes tus registros.
2. Comprueba que **Ajustes** muestre **Kawsay 3.0.0-rc.1** y revisa un registro previo. Si aparece la versión anterior, cierra todas las ventanas de la app y vuelve a abrirla con conexión.
3. En **Ajustes → Almacenamiento y conexión**, prepara cada escáner que necesites y comprueba que aparezca **Archivos disponibles**.
4. Prueba la cámara con temporizador y cambia de app antes de la captura. Al regresar, comprueba que no se tome una foto automáticamente. Prueba también el lector de códigos.
5. En modo avión, vuelve a abrir Kawsay, visita el menú semanal y comprueba que un registro local persista tras cerrar y abrir la app. Los productos nuevos de Open Food Facts requieren conexión.

La RC1 pasó la comprobación de TypeScript y 246 pruebas automatizadas. En Chromium con datos sintéticos se probó la actualización desde 2.3.0 con desconexión simulada, la navegación por fecha, la corrección de comidas, la búsqueda, la creación de alimentos y la restauración de respaldos. Se revisó el ancho de las vistas a 320, 390, 844 y 1120 píxeles. La precaché de la interfaz se verificó con el servicio de Workbox en modo de desarrollo. Antes de declarar estable la versión, queda comprobar la compilación de producción en GitHub Actions y validar permisos, cámara, suspensión y modo avión en un teléfono real.

## Novedades de 1.0.0

### Conectar RXN–KAGE 3.0

La integración se instala actualizando solo Kawsay. Abre **Hoy → Mi progreso → Calendario RXN–KAGE** o **Ajustes → Conexión con KAGE**. Elige una de las dos opciones.

- **Enlace local automático**. Abre las dos apps en el mismo perfil del navegador. Deben compartir almacenamiento y origen (protocolo, dominio y puerto). Por ejemplo, las rutas `/Kawsay/` y `/RXN---KAGE/` bajo `https://rxn1n.github.io`. Pulsa **Buscar KAGE en este navegador**, comprueba la vista previa y elige **Activar enlace local**. Kawsay vuelve a leer los cambios al abrirse, al regresar a la app y cuando otra pestaña guarda datos en KAGE.
- **Importación por archivo**. Úsala si trabajas en dispositivos distintos o si las apps instaladas no comparten almacenamiento. En RXN–KAGE 3.0 entra en **Ajustes → Tus datos → Exportar JSON**. En Kawsay elige **Importar JSON de KAGE**, revisa el resumen y confirma. Se admite el JSON completo de KAGE de hasta 16 MB. El CSV de series y los respaldos de Kawsay tienen otros formatos. Para actualizar esta copia, importa un nuevo JSON. Confirmar un archivo pausa el enlace automático.

Cada importación reemplaza únicamente la copia deportiva anterior en Kawsay. Importar dos veces el mismo historial mantiene los totales. Si el enlace automático encuentra menos sesiones o faltan fechas, conserva la copia anterior y pide revisar el cambio. Si KAGE no está disponible, se mantiene el último historial válido. En **Gestionar conexión** puedes pausar la lectura o retirar los datos importados. Esto deja intactos los datos de KAGE, tus registros manuales y los cambios ya aplicados al menú.

### Calendario, menú y progreso

- Revisa la semana con las flechas y toca un día pasado o el actual para añadir sueño, recuperación, energía y notas. Para hoy y fechas futuras se muestra la plantilla semanal de KAGE cuando falta actividad registrada. Las recomendaciones dinámicas del entrenador pueden diferir de la plantilla. Los descansos explícitos se respetan.
- Pulsa **Abrir semana en el menú → Aplicar semana de KAGE** para proponer los días de actividad a partir de hoy. Revisa las fechas y confirma. Solo cambian las marcas de entrenamiento y los snacks automáticos pendientes. Las comidas personalizadas y los platos ya anotados en el diario se conservan.
- **Mi progreso** e **Informe TXT** muestran series, asaltos, segundos de cuerda y tiempos registrados. El gráfico de duración compara periodos de 7 o 30 días. La sección de KAGE reúne los promedios de sueño, energía, recuperación y agua en días con sesiones importadas.
- La actividad manual tiene prioridad en el resumen general y queda separada de los totales de KAGE. Elige **Sin indicar** en el registro diario si quieres usar la actividad importada. Anotar solo bienestar conserva la actividad de KAGE. Los objetivos nutricionales permanecen intactos.

### Datos y límites

Kawsay lee la copia de KAGE en memoria y conserva únicamente los totales por fecha, el tipo de actividad, los descansos y la plantilla semanal. El enlace es de solo lectura desde Kawsay y no transmite información a servidores. No guarda el JSON original, las notas, los pesos, las grabaciones ni las claves de KAGE. Guarda el archivo exportado por KAGE en un lugar privado. Los respaldos de Kawsay incluyen los resúmenes deportivos y omiten el permiso de lectura automática.

Las misiones con trabajo registrado cuentan al finalizar. El cardio vinculado se incluye dentro de la misión para evitar duplicar minutos y sesiones. El tiempo de una misión puede incluir pausas. Las actividades independientes se cuentan por separado y los bloques parciales se indican en el resumen. La cuerda se contabiliza cuando KAGE aporta los segundos realizados. Las sesiones en curso y los minutos previstos quedan fuera de los totales.

## Novedades de 0.9.0

### Mi progreso

1. En **Hoy → Mi progreso**, elige la fecha y pulsa **Registrar bienestar**. Puedes dejar campos en blanco. Registra las horas y los minutos de sueño de la noche que terminó ese día.
2. Valora tu energía y recuperación del 1 al 5 según cómo te sientes. Toca otra vez el número para quitarlo. Puedes indicar descanso, boxeo, fuerza, cuerda, una sesión mixta u otro entrenamiento. Si hiciste varias actividades el mismo día, usa **Sesión mixta** y anota la duración total.
3. Pulsa **Guardar día**. Hay un registro por fecha. Para corregirlo, selecciona ese día y usa **Editar registro**. Eliminarlo conserva los datos de agua, comidas y menú.
4. Selecciona **7 días** o **30 días** y elige el indicador del gráfico. Toca una barra para ver el detalle. Usa las flechas para cambiar de periodo y **Hoy** para volver al actual.
5. En **Tu informe** puedes revisar el texto o guardarlo como TXT. El informe contiene un resumen y los datos diarios. Las notas personales solo se guardan en el dispositivo y en los respaldos JSON. Ambos tipos de archivo contienen información privada.

### Cómo leer las tendencias

Cada periodo se compara con los 7 o 30 días que lo preceden. Cada indicador utiliza únicamente sus días con datos. Una raya gris indica que falta ese dato. El número de comidas cuenta los tipos registrados cada día, por lo que un almuerzo con varios ingredientes cuenta una vez. La cantidad de agua se suma por día.

El resumen distingue los días previstos en **Menú semanal** de las actividades que confirmas. Solo suma el tiempo de los días con duración. Cuando hay al menos dos valoraciones de energía en cada grupo, muestra los promedios de entrenamiento y descanso por separado. Son observaciones personales y no permiten atribuir una causa a las diferencias. Este módulo no modifica las metas nutricionales.

## Novedades de 0.8.0

### Menú semanal

1. En **Hoy → Menú semanal**, elige un día. Las flechas cambian de semana. Para preparar siete días completos, avanza al lunes siguiente y pulsa **Completar semana con ideas**.
2. Marca los días de entrenamiento. Las propuestas automáticas de snack cambian a opciones para llevar. Los snacks editados o registrados se conservan. Desde 1.0 también puedes aplicar la semana de KAGE.
3. Puedes empezar en blanco o rellenar los espacios libres. En la semana actual se proponen platos desde hoy hasta el domingo. Hay 20 ideas, entre ellas versiones caseras de tigrillo, locro y menestra. El menú funciona con reglas locales y cantidades de ejemplo. Adapta los platos a tus preferencias y revisa los ingredientes y posibles alérgenos.
4. En **Añadir** o **Editar**, elige una idea, crea un plato o importa una porción de **Mis recetas**. Cada porción se desglosa hasta sus ingredientes básicos. La copia en el menú se conserva si cambias o eliminas la receta original.
5. Para sustituir un ingrediente, toca su nombre, elige otro y revisa los gramos. El peso se conserva al sustituir. Ajusta también el título y la preparación. Guarda el borrador con **Guardar en el menú**.
6. Cuando hayas comido, comprueba las cantidades y confirma **Registrar en el diario**. Solo está disponible para hoy o fechas anteriores. Cada ingrediente se registra por separado. Si te equivocaste, usa **Deshacer registro** en el día y espacio correspondientes. Esto quita del diario solo las entradas creadas desde ese espacio. Puedes corregir el plato y registrarlo otra vez. Editar el menú por sí solo deja el diario intacto.

### Compras

**Compras** suma los ingredientes iguales de toda la semana, incluidos los de platos ya registrados. Las cantidades corresponden al estado indicado en el catálogo. Por ejemplo, la cantidad de arroz cocido corresponde al peso después de cocinar. Los alimentos preparados sin receta desglosada aparecen como un producto. Marca lo que ya tengas y pulsa **Copiar pendientes**. Si al editar un plato sube el total de un ingrediente, la app vuelve a marcarlo como pendiente.

Los menús y las compras se guardan localmente y se incluyen en las copias de seguridad. Si dos ventanas intentan guardar cambios de la misma semana, la app avisa para evitar que se pierda la edición más reciente.

## Novedades de 0.7.0

### Escáner corporal

1. En **Cuerpo → Escáner corporal**, usa ropa deportiva, fondo despejado y luz uniforme. Coloca el teléfono nivelado. Deja margen arriba y abajo y separa los brazos del torso.
2. Pulsa **Empezar de frente**. Revisa las líneas de la imagen. Si quedan fuera de lugar, repite la foto. La altura ocupada indica qué parte del encuadre ocupa la silueta.
3. Para añadir la segunda vista, toca **Añadir vista de perfil**, gira 90° y cruza los brazos sobre el pecho. Mantén la misma ropa y la posición del teléfono. Si el perfil falla, puedes repetirlo o elegir **Usar solo la frontal**. La app conserva las medidas de la primera vista sin mantener su imagen al pasar al perfil.
4. Comprueba los datos antes de guardar. Puedes cambiar fecha, peso, nota y referencia activa. Solo se guardan los datos derivados, incluidas las circunferencias previas al ajuste y la cobertura de cada vista. Los respaldos contienen datos personales, guárdalos en privado.

### Ajuste con cinta e historial

Guarda primero el escaneo y luego registra la cinta. Se busca la foto más cercana a la fecha de medición, con un día de diferencia como máximo. Si hay empate se elige la última guardada. El historial indica qué tipo de captura se calibró. En próximas fotos de ese mismo tipo puedes desactivar **Aplicar calibración con cinta** antes de guardar.

El ajuste se calcula a partir de las medidas originales del escaneo. Las fotos anteriores a 0.7 carecen de esos valores separados, por lo que, si usas una de ellas para calibrar, se emplearán las medidas disponibles. Para iniciar una calibración nueva usa una captura de esta versión.

En **Medidas en el tiempo**, selecciona el método, la medida y el intervalo. Se utiliza el último valor disponible de cada día. La lista mantiene todos los registros. Las fotos anteriores aparecen por separado. Con un solo día se muestra la lectura y al añadir otro aparece la curva.

**Alcance de las estimaciones.** La vista lateral aporta una aproximación de la profundidad de cintura y cadera. El cuello se calcula con la frontal. Los controles de postura y encuadre son heurísticos. Aceptar la captura no garantiza exactitud y los rangos son orientativos. No se ha validado la precisión con personas ni se reduce el margen automáticamente al añadir el perfil.

## Novedades de 0.6.0

### Escanear una comida por partes

1. Abre **Foto** y toma una imagen o elígela desde tu teléfono.
2. Si aparece la comida correcta, tócala y revisa la porción. Si está mal identificada, usa **Corregir por nombre**.
3. Si hay varios alimentos, abre **Elegir partes de la foto**, toca uno, ajusta el cuadro y pulsa **Analizar zona**.
4. Confirma el alimento o busca su nombre. Repite con los demás. Al terminar, revisa cantidades y momento del día antes de registrar el plato.

El modelo propone coincidencias visuales. La aplicación muestra aparte las alternativas regionales y los posibles ingredientes. La cámara no mide gramos ni identifica con certeza los ingredientes ocultos. Si registras un plato completo, evita añadir por separado los componentes que ya incluye.

**Historial de correcciones.** La app consulta las últimas 150 entradas del diario en el dispositivo. Para la misma sugerencia, prioriza la elección más frecuente y desempata con la más reciente. Después de dos elecciones coincidentes puede destacarla como sugerencia personal. Las zonas tienen un historial aparte. Eliminar una entrada también retira su voto. El proceso no guarda las fotos ni reentrena el modelo.

### Elegir entre plato y receta

En **Buscar → Mis comidas · Platos y recetas** puedes cambiar de modalidad sin perder los ingredientes.

- **Plato de hoy** registra todos los gramos de la lista como entradas separadas en el diario. Si falla el guardado, no se añade ninguna entrada de ese plato.
- **Mis recetas** permite dividir la mezcla en porciones, guardar, editar, duplicar y eliminar recetas. Al crear una receta, solo pasa al diario cuando confirmas la porción. Las ediciones conservan las comidas registradas anteriormente.
- Para retirar una receta que utilizas dentro de otra, primero quítala de la receta que la contiene. Si dos ventanas editan la misma receta, se puede guardar una copia para conservar las dos versiones.

## Actualizar a 3.0.0-rc.1 desde las versiones 0.4.0 a 2.3.0

Si usas el ZIP de actualización, extrae su contenido en la raíz de una copia del proyecto. Combina la carpeta **src/** con la existente y conserva todas las subcarpetas y archivos que no estén en el paquete. Este paquete acumula los cambios desde 0.5.0 hasta 3.0.0-rc.1. Actualiza también **vite.config.ts**, **package.json** y **README.md** en la raíz. El flujo de GitHub Actions existente descarga los modelos y compila el sitio al publicar los cambios en la rama principal.

Antes de actualizar, exporta una copia desde **Ajustes**. Conserva el mismo dominio y navegador. La app aplica las migraciones pendientes al abrirse si vienes de versiones anteriores. Si otra pestaña impide la actualización, cierra las demás ventanas de Kawsay y vuelve a abrirla. No borres los datos del sitio.

### Funciones incluidas desde 0.5.0

- **Buscar → Coctelería sin alcohol** reúne tres opciones de bebidas. El catálogo añade 15 entradas en total. Los valores son estimaciones orientativas que varían según la receta.
- **Cuerpo** permite varias mediciones por día, fechas anteriores, peso del momento y notas. Puedes guardar sin cambiar la referencia activa o elegir otra desde el historial. Una foto fallida invita a repetir o medir manualmente.
- **Hoy** incluye agua, registro por cantidad, corrección de entradas, gráficas de 7 y 30 días y un resumen semanal de comidas. El promedio de agua usa solo días con registros.
- Entre los 14 y los 17 años, las metas son deportivas y no se aplican ajustes calóricos semanales. Para objetivos de composición durante el crecimiento, busca acompañamiento profesional.

## Qué hace

| Módulo | Cómo |
|---|---|
| **Motor metabólico para adultos** | TMB con Mifflin-St Jeor o Katch-McArdle, TDEE, macros por g/kg y regulación semanal de ±150 kcal según tu ritmo real de cambio de peso. |
| **Composición corporal** | Foto analizada con **MediaPipe Pose Landmarker** (puntos + máscara de silueta) · comparador de siluetas · cinta métrica (fórmula de la Marina de EE. UU.) · valor conocido. Los métodos se pueden combinar por varianza inversa. |
| **Mi semana** | Actividad y menú por fecha, comparativa de bienestar, propuesta con despensa e informe semanal TXT. |
| **RXN–KAGE** | Lectura local opcional, importación JSON, calendario, menú y estadísticas de actividad. |
| **Mi progreso** | Registro de sueño, energía, recuperación y actividad. Tendencias, hábitos de comida y agua e informe TXT. |
| **Despensa** | Lotes en gramos, caducidad, recetas según disponibilidad y compras pendientes. |
| **Menú semanal** | Cuatro espacios al día, ideas editables, recetas personales, lista de compras y registro en el diario. |
| **Comidas** | Código de barras con **html5-qrcode** → catálogo local → **Open Food Facts** · foto con **MediaPipe Image Classifier** · buscador local · porciones rápidas, ±10/50 g o calorías conocidas. |

## Instalar en iPhone

1. Abre la URL de GitHub Pages en **Safari**.
2. Toca **Compartir** → **Agregar a pantalla de inicio**.
3. Ábrela desde el icono: se ve a pantalla completa, funciona sin conexión y guarda los datos en el propio teléfono.

Puedes preparar los escáneres en **Ajustes → Almacenamiento y conexión** o descargar sus recursos al usarlos por primera vez. Si el navegador libera la caché, vuelve a prepararlos con conexión.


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

El esquema 6 conserva las tablas del esquema 5 y añade los lotes de la despensa y sus movimientos.

| Tabla | Índices Dexie |
|---|---|
| `user_profile` | `id` (fila única = 1) |
| `weight_logs` | `++id, &logged_on` (un pesaje por día) |
| `food_catalog` | `++id, &seed_key, &barcode, source` |
| `daily_meals` | `++id, eaten_on, food_id, &request_id` |
| `pantry_lots` | `id, food_id` |
| `pantry_moves` | `id, meal_id` |
| `kage_link` | `id` (fila única = 1) |
| `check_ins` | `id` (fecha local del registro) |
| `meal_weeks` | `id` (fecha del lunes) |
| `hydration` | `++id, logged_on` |
| `body_assessments` | `++id, assessed_on, is_active` |
| `calorie_adjustments` | `++id, evaluated_on` |
| `ml_models` | `id`: modelos de visión importados por el usuario (opcional) |

Los respaldos JSON v6 incluyen lotes de despensa, movimientos, agua, recetas, mediciones, menús, compras, registros de bienestar y el resumen de KAGE. Se admiten copias válidas v1 a v5, incluidas las de FitLocal. Al importar una copia anterior a v6, la despensa queda vacía. Tras restaurar cualquier respaldo, debes reactivar el enlace si deseas volver a sincronizar. Restaurar una copia sustituye todos los datos. Las copias anteriores a v4 dejan vacíos los registros de bienestar y las anteriores a v3 también dejan vacío el menú semanal. Las versiones antiguas no pueden interpretar la exportación nueva. Los modelos importados se mantienen aparte.

### Visión en el navegador

- **Runtime**: `@mediapipe/tasks-vision` (WASM). Se sirve desde el propio sitio (`public/mediapipe/wasm`), no desde un CDN.
- **Pose**: `pose_landmarker_full.task` con `outputSegmentationMasks: true`. El módulo de silueta comprueba el encuadre y la orientación. Las dos vistas se ajustan a la misma escala mediante la altura detectada y se comparan a niveles equivalentes del torso.
- **Comida**: clasificador AIY Food V1 de Google (MobileNet, 2023 platos). Si no se puede descargar o no trae metadatos, se usa EfficientNet-Lite0 de MediaPipe (ImageNet, incluye alimentos comunes). La cobertura depende del modelo que se haya descargado. Elige un resultado solo después de verificarlo.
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
