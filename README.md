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
