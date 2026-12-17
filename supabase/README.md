# Supabase de VozVe: activar los reportes reales

Esta nota es para Javier. Sirve para preparar tu proyecto de Supabase para que
la app pueda guardar reportes reales, confirmaciones («a mí también me pasa»)
y denuncias.

> Todavía no compartas claves con nadie por chat. Para este paso no necesitas
> copiar ninguna clave: solo ejecutar un archivo SQL dentro de tu proyecto.

## Antes de empezar

- La migración es el archivo
  `supabase/migrations/20261217143000_reports.sql`.
- Primero ese código tiene que estar en tu GitHub o en el archivo que te pase
  Rosco. No lo ejecutes hasta que te confirme que ya está listo para copiar.
- La app actualizada también tiene que estar instalada o abierta en tu
  celular. Aplicar el SQL solo prepara la base de datos; no actualiza la app
  por sí solo.

## Pasos desde el celular

1. Abre el navegador del celular y entra en tu cuenta de Supabase.
2. Abre el proyecto de **VozVe**.
3. En el menú, busca **SQL Editor**.
4. Toca **New query** (nueva consulta). Si no ves el botón, gira el celular
   en horizontal: el panel de Supabase se ve mejor así.
5. Copia **todo** el contenido de
   `supabase/migrations/20261217143000_reports.sql` y pégalo en el editor.
   No copies solo una parte.
6. Toca **Run** (ejecutar) una vez y espera a que termine.
7. Si sale un mensaje de éxito, ve a **Table Editor** y comprueba que existen
   estas tablas:
   - `profiles`
   - `reports`
   - `report_confirmations`
   - `report_flags`
8. Abre VozVe, inicia sesión, crea un reporte normal y comprueba que aparece
   en Inicio. Después prueba con otra cuenta el botón «A mí también me pasa»
   y el botón «Denunciar».

## Si sale un error

- No sigas tocando botones ni borres tablas.
- Haz una captura del mensaje de error o copia el texto del error.
- Pásaselo a Rosco. **No incluyas claves, contraseñas ni tokens** en la
  captura o el mensaje.

## Qué hace esta migración

- Crea la tabla de reportes con categoría, título, descripción, ubicación,
  estado, riesgo y motivos del filtro.
- Crea confirmaciones y denuncias con una sola acción por usuario y reporte.
- Activa seguridad por filas (RLS): el público solo ve reportes publicados;
  cada autor puede ver también los suyos retenidos o retirados.
- Solo usuarios con sesión iniciada y no suspendidos pueden publicar,
  confirmar o denunciar. Nadie puede confirmar ni denunciar su propio
  reporte.
- El filtro del servidor retiene reportes con señales de riesgo, por ejemplo
  títulos sensacionalistas en mayúsculas, muy poco detalle, enlaces
  acortados, duplicados o demasiados reportes en poco tiempo. Retenido no
  significa «falso demostrado»: significa «hay que revisarlo».
- Si tres usuarios distintos denuncian el mismo reporte, pasa a retirado y
  deja de verse en el feed. No se borra de la base de datos, para poder
  revisarlo después.
- Deja preparada una columna opcional para la foto (`photo_url`), pero en
  este primer paso la app todavía no sube fotos.

## Pendiente después de este paso

- Verificación real de cuentas. Ahora mismo el código de verificación de la
  app sigue siendo simulado, así que una cuenta nueva no debe tratarse como
  verificada de verdad.
- Subida de fotos con almacenamiento y permisos propios.
- Pantalla de moderación para revisar reportes retenidos, aprobarlos,
  retirarlos o suspender cuentas con apelación.
- Directos, canales y comentarios.
