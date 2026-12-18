# ArqFlow | Gestión de obras

Aplicación original de portfolio para organizar proyectos arquitectónicos, tareas y presupuestos.

## Inicio rápido
1. Instalá Node.js 24 (o al menos 22.13, con el módulo integrado SQLite).
2. Abrí la carpeta ArqFlow en VS Code.
3. En la terminal ejecutá `npm start`.
4. Visitá http://localhost:3000.
5. Ejecutá `npm test` para correr las pruebas.

No requiere npm install, MongoDB ni claves externas: utiliza Node.js y su módulo SQLite incorporado. La carpeta data contiene la base local generada en el primer arranque. Se cargan tres proyectos de ejemplo una sola vez.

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
│   ├── db.js            # Esquema y datos iniciales SQLite
│   └── domain.js        # Validación y cálculos de negocio
├── data/                # Base de datos local, ignorada por Git
├── tests/               # Pruebas de lógica y API
├── package.json
└── .gitignore
```

## Cómo funciona
La interfaz solicita GET /api/dashboard mediante fetch. El servidor consulta SQLite, calcula indicadores mediante summarize y devuelve JSON. JavaScript dibuja las tarjetas y tablas con esos datos. Cuando se guarda un formulario, la interfaz envía POST/PUT con JSON a la API. La capa de dominio valida los datos antes de ejecutar una consulta parametrizada. Se vuelve a solicitar el panel para mostrar los nuevos resultados. La base conserva los registros después de cerrar el navegador.

## API
| Método | URL | Acción |
|---|---|---|
| GET | /api/dashboard | Panel completo y métricas |
| GET | /api/projects, /api/tasks, /api/expenses | Listar |
| GET | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Consultar registro |
| POST | /api/projects, /api/tasks, /api/expenses | Crear |
| PUT | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Modificar |
| DELETE | /api/projects/:id, /api/tasks/:id, /api/expenses/:id | Eliminar |

## Alcance de esta primera versión
Es una aplicación local de demostración para una única persona. No incluye autenticación, roles, sincronización multiusuario, recuperación de contraseñas ni integración bancaria. No publicar una base con datos reales en internet. Antes de desplegar una versión pública, implementar autenticación y separar los datos por usuario; en Render, además configurar almacenamiento persistente o una base remota. Se puede migrar a MongoDB o PostgreSQL en una etapa posterior.

## Aprendizaje
En GUIA.md explicamos las piezas del proyecto, el recorrido de una operación CRUD y ejercicios para practicar sin limitarte a copiar código.
