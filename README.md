# ArqFlow | Gestión de obras

Aplicación original de portfolio para organizar proyectos arquitectónicos, tareas y presupuestos.

## Inicio rápido
1. Instalá Node.js 24 (o al menos 22.13, con el módulo integrado SQLite).
2. Abrí la carpeta ArqFlow en VS Code.
3. En la terminal ejecutá `npm start`.
4. Visitá http://localhost:3000.
5. Ejecutá `npm test` para correr las pruebas.

No requiere npm install, MongoDB ni claves externas: utiliza Node.js y su módulo SQLite incorporado. La carpeta data contiene la base local generada en el primer arranque. Desde la pantalla de acceso, elegí Explorar demo para obtener tres obras ficticias en una sesión independiente o creá una cuenta local de prueba.

## Qué podés hacer
- Crear, editar y eliminar obras e indicar tipo, estado, cliente, ubicación, presupuesto y entrega.
- Crear tareas por proyecto, asignar prioridad y vencimiento y moverlas entre estados.
- Registrar gastos, clasificarlos y comparar con presupuesto previsto.
- Ver indicadores calculados por el servidor, búsqueda y filtros.
- Exportar gastos a CSV compatible con Excel.

El porcentaje de avance representa tareas completadas / tareas totales, no avance físico certificado. Los importes se expresan en ARS y los datos de ejemplo son ficticios.

## Arquitectura
```
ArqFlow/
├── public/
│   ├── index.html       # Estructura HTML semántica
│   ├── styles.css       # UI responsive con CSS
│   └── app.js           # Renderizado, eventos, llamadas fetch
├── src/
│   ├── server.js        # Servidor HTTP y API REST
│   ├── auth.js          # Autenticación y sesiones
│   ├── db.js            # Esquema y datos iniciales SQLite
│   └── domain.js        # Validación y cálculos de negocio
├── data/                # Base de datos local, ignorada por Git
├── tests/               # Pruebas de lógica y API
├── render.yaml          # Configuración de demo para Render
├── package.json
└── .gitignore
```

## Cómo funciona
La interfaz solicita GET /api/dashboard mediante fetch. El servidor consulta SQLite, calcula indicadores mediante summarize y devuelve JSON. JavaScript dibuja las tarjetas y tablas con esos datos. Cuando se guarda un formulario, la interfaz envía POST/PUT con JSON a la API. La capa de dominio valida los datos antes de ejecutar una consulta parametrizada. Se vuelve a solicitar el panel para mostrar los nuevos resultados. La base conserva los registros después de cerrar el navegador.

## API
| Método | URL | Acción |
|---|---|---|
| GET | /api/auth/session | Estado de sesión |
| POST | /api/auth/demo | Sesión demo independiente |
| POST | /api/auth/register, /api/auth/login, /api/auth/logout | Acceso y salida |
| GET | /api/dashboard | Panel completo y métricas |
| GET | /api/projects, /api/tasks, /api/expenses | Listar |
| GET | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Consultar registro |
| POST | /api/projects, /api/tasks, /api/expenses | Crear |
| PUT | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Modificar |
| DELETE | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Eliminar |

## Acceso y despliegue
- Contraseñas locales derivadas con scrypt y salt aleatoria, sesiones de duración limitada y cookies HttpOnly/SameSite; las sesiones de producción usan Secure.
- Cada proyecto tiene owner_id. El servidor valida pertenencia también al consultar o modificar tareas y gastos.
- La entrada demo genera un espacio con datos ficticios separado de otros usuarios. En Render el registro de cuentas reales está deshabilitado con ALLOW_REGISTRATION=false.
- Render gratuito utiliza almacenamiento temporal: los datos y sesiones pueden perderse con reinicios o despliegues. No introducir información real. Una futura versión productiva necesitaría una base persistente, verificación de email, invitaciones/roles, recuperación de cuentas, monitoreo y auditoría de seguridad.
- El archivo render.yaml define un Web Service gratuito con build npm test, start npm start, Node 24 y /api/health. No tiene dependencias de pago ni secretos.
- La versión 2 utiliza un nuevo archivo SQLite data/arqflow-v2.sqlite para mantener intacta la base de la versión 1; no migra automáticamente esos datos.

## Aprendizaje
En GUIA.md explicamos las piezas del proyecto, el recorrido de una operación CRUD y ejercicios para practicar sin limitarte a copiar código.
