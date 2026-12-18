# ArqFlow: cómo lo construimos

## 1. La idea
Necesitábamos demostrar una habilidad distinta a BuildCalc (cálculos en Flask) y Armando Arte (ecommerce con JS). ArqFlow organiza información que cambia durante una obra: proyectos, actividades, gastos. Elegimos una aplicación full-stack con una API real y almacenamiento local.

## 2. El frontend
index.html es el esqueleto: menú lateral, encabezado, contenido central y un diálogo de edición. No duplicamos páginas: los enlaces con hash (#projects, #tasks, #expenses) permiten cambiar la vista. styles.css maneja el diseño adaptable, la grilla de tarjetas, las columnas de tareas y la jerarquía visual. app.js coordina la navegación, el estado y los eventos. Las vistas se separan en dashboard.js, projects.js, tasks.js y expenses.js; forms.js prepara los campos de edición, components.js reúne los elementos visuales reutilizables y api.js realiza las solicitudes HTTP. El objeto state representa los datos que devolvió el servidor. No guarda la base real en el navegador.

## 3. El backend
server.js arranca un servidor HTTP de Node, sirve los archivos del frontend mediante una lista de rutas permitidas y distingue una solicitud API mediante su URL. createApp(db) separa la aplicación de la configuración del puerto para poder probarla con una base temporal. Los métodos GET, POST, PUT y DELETE representan las operaciones CRUD. Usamos JSON para transportar los datos y códigos HTTP para indicar éxito o error.

## 4. La base de datos
db.js usa SQLite, una base de datos relacional contenida en un archivo. Creamos tres tablas: projects, tasks y expenses. Las tareas y los gastos tienen project_id, una referencia al proyecto al que pertenecen. Las claves foráneas evitan registros huérfanos. Si se elimina una obra, se eliminan también sus tareas y gastos (la interfaz avisa antes). Las consultas parametrizadas separan los valores del código SQL.

## 5. Reglas del negocio
domain.js valida los campos y calcula los indicadores. Por ejemplo, si una obra tiene 4 tareas y 1 completada, el avance de tareas es 25%. Si su presupuesto es $100.000 y sus gastos suman $35.000, el saldo es $65.000. El porcentaje de tareas completadas no mide necesariamente el avance físico.

## 6. Recorrido completo al crear una obra
- La usuaria completa el formulario.
- app.js arma un objeto con los valores y envía POST /api/projects.
- server.js recibe y procesa el JSON.
- projectInput en domain.js comprueba fechas, estados, textos y presupuesto.
- storage.js guarda el registro en MongoDB o SQLite y devuelve su identificador.
- La API envía 201, y el frontend vuelve a pedir GET /api/dashboard.
- La obra aparece en pantalla y conserva sus datos al recargar.

## 7. Por qué conservamos SQLite junto con MongoDB
Node.js sigue siendo el lenguaje del servidor. SQLite permite que cualquiera ejecute la demo sin cuenta ni credenciales, guarda información realmente y no requiere instalar paquetes. MongoDB Atlas es la base persistente para el entorno publicado y las cuentas privadas; SQLite permite probar la demo local sin credenciales de Atlas.

## 8. Cómo practicar para una entrevista
- Cambiá los estados de una tarea y explica por qué cambia el porcentaje.
- Añadí una categoría de gasto nueva: ¿por qué hay que modificar interfaz, validación y, si corresponde, esquema?
- Crea un proyecto con presupuesto cero. ¿Cómo evitamos dividir por cero?
- Intenta guardar una fecha imposible y observa el error de validación.
- Agrega un filtro de prioridad a la vista de tareas y un test que compruebe un caso de negocio.

Antes de presentar el proyecto, probá cada recorrido y explicá con tus palabras los componentes que comprendas.


## 9. Segunda etapa: autenticación y despliegue

auth.js controla el acceso. Al registrar una cuenta local de prueba, deriva una clave con scrypt y una sal aleatoria; la contraseña original no queda en la base. Al ingresar, una cookie HttpOnly identifica una sesión con vencimiento y el servidor compara su hash con el registro. Al cerrar sesión, elimina ese registro. No se trata de una auditoría de seguridad completa.

En db.js agregamos users, sessions y owner_id. Cuando alguien intenta consultar un proyecto, el servidor verifica tanto el identificador solicitado como su propietario. Las tareas y gastos se verifican a través de su proyecto. Las pruebas simulan dos sesiones diferentes e intentan acceder a datos ajenos: la API debe rechazarlo.

Para el portfolio, el acceso demo crea un espacio independiente con ejemplos. En Render, las cuentas privadas se guardan en MongoDB Atlas, no en el almacenamiento temporal del servidor. El registro público está deshabilitado. Los usuarios deben utilizar datos ficticios. En local, la variante con registro sirve para aprender el recorrido completo de autenticación.

## 10. MongoDB y PDF
El adaptador storage.js ofrece una interfaz única para SQLite y MongoDB. MongoDB comparte los identificadores numéricos y guarda owner_id en cada documento. Los índices de expiración eliminan sesiones y documentos de demostración; los datos privados no tienen fecha de expiración. El reporte en report.js valida la propiedad del proyecto antes de generar el PDF con PDFKit. La descarga es directa desde el servidor y los informes incluyen información de proyecto, gastos y tareas.
