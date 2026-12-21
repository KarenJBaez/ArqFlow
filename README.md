# ArqFlow | Gestión de obras

Aplicación original de portfolio para organizar proyectos arquitectónicos, tareas y presupuestos.

## Inicio rápido
1. Instalá Node.js 24 (o al menos 22.13, con el módulo integrado SQLite).
2. Abrí la carpeta ArqFlow en VS Code.
3. En la terminal ejecutá `npm ci` y luego `npm start`.
4. Visitá http://localhost:3000.
5. Ejecutá `npm test` para correr las pruebas.

Ejecutá primero npm ci. Sin configuración de MongoDB, utiliza SQLite local para la demostración. Con MONGODB_URI y MONGODB_DB utiliza MongoDB Atlas para persistir proyectos y cuentas. La carpeta data contiene la base local generada en el primer arranque. Desde la pantalla de acceso, elegí Explorar demo para obtener tres obras ficticias en una sesión independiente o creá una cuenta local de prueba.

## Qué podés hacer
- Crear, editar y eliminar obras e indicar tipo, estado, cliente, ubicación, presupuesto y entrega.
- Crear tareas por proyecto, asignar prioridad y vencimiento y moverlas entre estados.
- Registrar gastos, clasificarlos y comparar con presupuesto previsto.
- Ver indicadores calculados por el servidor, búsqueda y filtros.
- Exportar gastos a CSV compatible con Excel y descargar un PDF por proyecto con avance, presupuesto, gastos y tareas.

El porcentaje de avance representa tareas completadas / tareas totales, no avance físico certificado. Los importes se expresan en ARS y los datos de ejemplo son ficticios.

## Arquitectura
```
ArqFlow/
├── public/
│   ├── index.html       # Estructura HTML semántica
│   ├── styles.css       # UI responsive con CSS
│   ├── app.js           # Navegación, eventos y estado
│   ├── api.js           # Comunicación HTTP con el servidor
│   ├── dashboard.js     # Vista de resumen
│   ├── projects.js      # Vista y búsqueda de obras
│   ├── tasks.js         # Tablero de tareas
│   ├── expenses.js      # Vista de presupuestos y gastos
│   ├── forms.js         # Campos para crear y editar registros
│   ├── components.js    # Tarjetas y elementos reutilizables
│   ├── options.js       # Estados, tipos y categorías
│   ├── utils.js         # Utilidades de interfaz
│   └── report-format.js # Formato de importes, fechas y CSV
├── src/
│   ├── server.js        # Servidor HTTP y API REST
│   ├── auth.js          # Autenticación y sesiones
│   ├── storage.js       # Adaptadores SQLite y MongoDB
│   ├── report.js        # Informes PDF con PDFKit
│   ├── db.js            # Esquema y datos iniciales SQLite
│   └── domain.js        # Validación y cálculos de negocio
├── data/                # Base de datos local, ignorada por Git
├── tests/               # Pruebas de lógica y API
├── render.yaml          # Configuración de demo para Render
├── package.json
└── .gitignore
```

## Cómo funciona
La interfaz solicita GET /api/dashboard mediante fetch. El servidor consulta MongoDB (o SQLite en la demo local), calcula indicadores mediante summarize y devuelve JSON. JavaScript dibuja las tarjetas y tablas con esos datos. Cuando se guarda un formulario, la interfaz envía POST/PUT con JSON a la API. La capa de dominio valida los datos antes de ejecutar una operación en la base de datos restringida al usuario. Se vuelve a solicitar el panel para mostrar los nuevos resultados. La base conserva los registros después de cerrar el navegador.

## API
| Método | URL | Acción |
|---|---|---|
| GET | /api/auth/session | Estado de sesión |
| POST | /api/auth/demo | Sesión demo independiente |
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | Acceso y salida |
| GET | /api/dashboard | Panel completo y métricas |
| GET | /api/projects/:id/report.pdf | Informe PDF de una obra propia |
| GET | /api/projects, /api/tasks, /api/expenses | Listar |
| GET | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Consultar registro |
| POST | /api/projects, /api/tasks, /api/expenses | Crear |
| PUT | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Modificar |
| DELETE | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Eliminar |

## Acceso y despliegue
- Contraseñas locales derivadas con scrypt y salt aleatoria, sesiones de duración limitada y cookies HttpOnly/SameSite; las sesiones de producción usan Secure.
- Cada proyecto tiene owner_id. El servidor valida pertenencia también al consultar o modificar tareas y gastos.
- La entrada demo genera un espacio con datos ficticios separado de otros usuarios. En producción, sin MongoDB las cuentas privadas están deshabilitadas. Con MongoDB, el alta de la cuenta privada requiere OWNER_EMAIL y REGISTRATION_CODE de al menos 16 caracteres.
- Render gratuito utiliza almacenamiento temporal si no se configura MongoDB. Con Atlas, los registros de la cuenta privada persisten en la base remota, y cada sesión demo tiene vencimiento. No almacenar documentación confidencial hasta revisar seguridad, copias de seguridad, recuperación de cuenta, monitoreo y controles de acceso.
- El archivo render.yaml define un Web Service gratuito con build npm ci && npm test, start npm start, Node 24 y /api/health. No tiene dependencias de pago ni secretos.
- La versión 2 utiliza un nuevo archivo SQLite data/arqflow-v2.sqlite para mantener intacta la base de la versión 1; no migra automáticamente esos datos.

## Aprendizaje
En GUIA.md explicamos las piezas del proyecto, el recorrido de una operación CRUD y ejercicios para practicar sin limitarte a copiar código.

### Configuración privada en Render (no subir secretos)
Configurar MONGODB_URI, MONGODB_DB=arqflow, OWNER_EMAIL y REGISTRATION_CODE como variables de entorno privadas del servicio. El usuario de base de datos debe estar limitado a readWrite sobre arqflow. Restringir la red a las IP de salida informadas por Render. El código de invitación debe ser largo y aleatorio; compartirlo solo con la propietaria. Después de crear la cuenta privada puede desactivar nuevas altas con ALLOW_REGISTRATION=false. No compartir contraseñas ni cadenas de conexión en el repo.

## Seguimiento por obra (v0.4)

- En **Proyectos → Ver obra y checklist** se visualizan tareas con casillas, fechas, responsable, incidencia relativa, progreso parcial, observaciones y una foto JPG/PNG de hasta 550 KB.
- Al crear una obra se puede generar un checklist editable de construcción tradicional, steel framing, contenedores o reforma. Son plantillas orientativas, no secuencias constructivas certificadas. Las fechas de las etapas inicialmente coinciden con la entrega; ajustar según cronograma real.
- El avance es el promedio ponderado de los porcentajes registrados. Las incidencias se normalizan por su suma; no necesitan sumar 100. No representa avance certificado.
- Las obras existentes no se modifican. Si no tienen tareas, se les puede cargar la plantilla desde el detalle.
- Cada obra tiene invitaciones privadas de siete días. El propietario comparte el enlace, el invitado ingresa (o crea una cuenta con el correo invitado). El registro público permanece cerrado. Roles por obra: propietario, director (gestión sin eliminar la obra o administrar accesos), colaborador (actualiza estado, avances, notas y foto de tareas), cliente (solo lectura). El propietario puede revocar el acceso.
- PDF actualizado y CSV existente. El PDF incorpora notas y fotos válidas.

### Informes por correo

El servicio de correo utiliza la API HTTPS de Resend, sin credenciales en el repositorio. Configurar un remitente habilitado para enviar a los destinatarios reales y estas variables privadas en Render:

- `RESEND_API_KEY`: clave privada del proveedor.
- `REPORT_FROM`: remitente verificado, por ejemplo `ArqFlow <informes@tu-dominio.example>`.
- `WEEKLY_JOB_SECRET`: valor aleatorio de al menos 32 caracteres (por ejemplo generar localmente con `openssl rand -hex 32`). Guardarlo también como secret del repositorio con el mismo nombre, nunca en archivos públicos.

Activar GitHub Actions para ejecutar `.github/workflows/informes-semanales.yml`. El flujo llama al endpoint protegido los viernes después de las 17:00 de Argentina, con un segundo intento a las 17:43. El alojamiento gratuito puede dormir y GitHub puede demorar ejecuciones; no garantiza una entrega a una hora exacta. Alternativamente programar un scheduler externo con POST autenticado a `/api/jobs/weekly`. No usar una URL con la clave como parámetro.

Activar el envío por cada obra y opcionalmente escribir el correo de la cuenta propietaria; también reciben los miembros aceptados. No se envía desde la demo. Hay un botón manual y un historial de hasta 52 períodos; los destinatarios ya registrados para la semana se omiten. Se considera enviado cuando el proveedor acepta el mensaje, no confirma recepción. Si falla, el siguiente intento procesa los destinatarios pendientes. Los cambios corresponden a tareas actualizadas durante el período (sábado a viernes) y el PDF refleja el estado al generarlo. Las cifras no sustituyen certificados de avance. El envío permanece bloqueado hasta configurar remitente y secretos.
