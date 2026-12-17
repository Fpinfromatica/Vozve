# VozVe: probar la app en tu celular

Esta guía es para instalar el APK de prueba sin PC. Ese APK sirve para ver y
probar VozVe en tu teléfono; **no es el paquete que se sube a Google Play**
(para Play se generará otro archivo, un `.aab`, con firma propia).

## Antes de probar: activa la base de datos

Los reportes reales necesitan las tablas de Supabase. Si todavía no lo hiciste,
sigue primero la guía de [`supabase/README.md`](../supabase/README.md) desde el
celular. Sin ese paso, la app abrirá pero el feed mostrará error o estará vacío
y no podrás publicar reportes.

## Descargar el APK desde GitHub (en el celular)

Cada vez que se sube código nuevo a la rama `main` que toca la carpeta
`mobile/`, GitHub compila el APK automáticamente. También se puede lanzar a
mano.

1. Abre el repositorio **Fpinfromatica/Vozve** en el navegador o la app de
   GitHub de tu celular.
2. Toca la pestaña **Actions**.
3. Abre la ejecución más reciente de **«Build VozVe APK (prueba)»** y espera a
   que termine con la marca verde. La primera vez puede tardar un buen rato.
4. Baja hasta **Artifacts** y descarga **`vozve-apk`**. Se baja un archivo
   comprimido (`.zip`).
5. Descomprímelo en el celular y toca **`vozve-prueba.apk`** para instalarlo.
6. Android pedirá permiso para instalar apps desde el navegador o el gestor de
   archivos: acéptalo solo para esta instalación. Es normal en un APK de
   prueba firmado con clave de depuración.
7. Abre **VozVe** desde la pantalla de inicio, como cualquier app.

Si Android dice que la app ya existe con otra firma, desinstala primero la
versión anterior de VozVe y vuelve a instalar. Al desinstalar se cierra la
sesión, pero tus datos de Supabase no se borran.

## Primera prueba (5 minutos)

Con la migración de Supabase ya aplicada:

1. Inicia sesión y publica un reporte normal y detallado, por ejemplo:
   «Sin electricidad en Chacao desde las 3 p. m.», con descripción y ubicación
   completas. Debe aparecer en **Inicio**.
2. Publica uno sensacionalista y corto, con mayúsculas y exclamaciones. Debe
   quedar **retenido** por el filtro y no salir en el feed.
3. Con otra cuenta, toca **«A mí también me pasa»** en el primer reporte y
   comprueba que el contador sube y se mantiene al cerrar y abrir la app.
4. Denuncia un reporte de prueba con 3 cuentas distintas y comprueba que se
   retira del feed.

## Qué falta todavía

Verificación real de cuentas (hoy simulada), foto en los reportes, pantalla de
moderación para revisar retenidos y apelaciones, canales/comentarios y
directos. Para Google Play harán falta la cuenta de desarrollador y el paquete
de producción firmado con tu clave.
