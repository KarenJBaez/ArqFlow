import { ValidationError } from './domain.js';

const templates = {
  Tradicional: [['Preliminares y replanteo',5],['Fundaciones',15],['Estructura',20],['Mampostería',12],['Cubierta',10],['Instalación sanitaria',8],['Instalación eléctrica',8],['Aberturas',6],['Revestimientos y pisos',8],['Pintura y entrega',8]],
  'Steel framing': [['Replanteo',5],['Fundaciones y anclajes',15],['Montaje de perfiles',22],['Cubierta y rigidización',13],['Instalaciones',15],['Aislación y barreras',10],['Placas y revestimientos',10],['Aberturas',5],['Terminaciones y entrega',5]],
  Contenedores: [['Relevamiento y proyecto',5],['Preparación de módulos',7],['Cortes y refuerzos según proyecto estructural',17],['Fundaciones y apoyos',12],['Tratamiento anticorrosivo',5],['Instalaciones',15],['Aislación',12],['Revestimientos',10],['Aberturas',7],['Traslado y montaje',6],['Terminaciones y entrega',4]],
  Reforma: [['Relevamiento y protección',10],['Demoliciones previstas',10],['Adecuación de instalaciones',25],['Reparaciones y revestimientos',25],['Carpinterías',15],['Terminaciones y entrega',15]],
};
export const systems = Object.keys(templates);
export function defaultSystem(type) {
  return type === 'Vivienda modular' ? 'Contenedores' : type === 'Reforma interior' ? 'Reforma' : type === 'Otro' ? '' : 'Tradicional';
}
export function templateTasks(project, system) {
  if (!Object.hasOwn(templates, system)) throw new ValidationError('Sistema constructivo no válido.');
  return templates[system].map(([title, weight]) => [project.id, title, 'Pendiente', 'Media', project.due, 0, weight, '', '', '', '']);
}
