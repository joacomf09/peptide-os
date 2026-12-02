// engine.js — catálogo genérico y neutro. SIN datos personales (el repo es público).
// Todo valor por defecto lleva `src` para saber de dónde salió (principio 5 del spec).

export const VIAS = {
  sc:     { label: 'Subcutánea', sitios: 'sc' },
  nasal:  { label: 'Nasal',      sitios: 'nasal' },
  oral:   { label: 'Oral',       sitios: null },
  topica: { label: 'Tópica',     sitios: null },
};

// Unidades en las que se puede expresar una cantidad.
// `tipo` decide cómo se convierte a mL (ver calc.js).
export const UNIDADES = {
  mg:      { label: 'mg',            tipo: 'masa',    factorMg: 1 },
  mcg:     { label: 'mcg',           tipo: 'masa',    factorMg: 0.001 },
  mL:      { label: 'mL',            tipo: 'volumen', factorMl: 1 },
  uL:      { label: 'µL',            tipo: 'volumen', factorMl: 0.001 },
  UI_U100: { label: 'UI (U-100)',    tipo: 'volumen', factorMl: 0.01 }, // 100 UI = 1 mL
  puff:    { label: 'puff',          tipo: 'puff' },                     // necesita mL por puff del vial
};

// Jeringas de insulina U-100.
export const JERINGAS = {
  u100_03: { label: 'U-100 0,3 mL (30 UI)', capacidadMl: 0.3 },
  u100_05: { label: 'U-100 0,5 mL (50 UI)', capacidadMl: 0.5 },
  u100_1:  { label: 'U-100 1 mL (100 UI)',  capacidadMl: 1 },
};

export const SOLVENTES = {
  bac:     'Agua bacteriostática',
  acetica: 'Ácido acético diluido',
  salina:  'Solución salina',
  esteril: 'Agua estéril',
  otro:    'Otro',
};

const SC_SITIOS = [
  ['abd_sup_izq', 'Abdomen superior izq'], ['abd_sup_der', 'Abdomen superior der'],
  ['abd_inf_izq', 'Abdomen inferior izq'], ['abd_inf_der', 'Abdomen inferior der'],
  ['flanco_izq', 'Flanco izq'], ['flanco_der', 'Flanco der'],
  ['muslo_izq_sup', 'Muslo externo izq · superior'], ['muslo_izq_med', 'Muslo externo izq · medio'], ['muslo_izq_inf', 'Muslo externo izq · inferior'],
  ['muslo_der_sup', 'Muslo externo der · superior'], ['muslo_der_med', 'Muslo externo der · medio'], ['muslo_der_inf', 'Muslo externo der · inferior'],
  ['gluteo_izq', 'Glúteo superolateral izq'], ['gluteo_der', 'Glúteo superolateral der'],
  ['deltoides_izq', 'Deltoides izq'], ['deltoides_der', 'Deltoides der'],
];

export const SITIOS = {
  sc: Object.fromEntries(SC_SITIOS),
  nasal: { fosa_izq: 'Fosa nasal izq', fosa_der: 'Fosa nasal der' },
};

export function sitiosDeVia(via) {
  const key = VIAS[via]?.sitios;
  return key ? SITIOS[key] : {};
}

export const MOTIVOS_DESCARTE = {
  vencido: 'Vencido',
  turbio: 'Turbio / partículas',
  no_identificable: 'No identificable',
  agotado: 'Agotado',
  otro: 'Otro',
};

export const SEVERIDADES = ['leve', 'moderada', 'alta', 'critica'];

export const ESTADOS_COMPUESTO = {
  activo:    { label: 'ACTIVO',    tono: 'green' },
  pendiente: { label: 'PENDIENTE', tono: 'yellow' }, // pedido o listo, sin empezar
  freezer:   { label: 'FREEZER',   tono: 'blue' },
  detenido:  { label: 'DETENIDO',  tono: 'red' },    // ⏹: terminó y no se reinicia hasta ▶
  archivado: { label: 'ARCHIVADO', tono: 'muted' },
};

export const DIAS_CORTOS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
export const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Edad del vial reconstituido (días desde la reconstitución). Umbrales dados por el usuario el 2/12/2026:
// verde < 25 d · naranja 25–34 · rojo 35–54 · lila ≥ 55 (descartar). No son datos de estabilidad: son su referencia.
export const EDAD_VIAL = {
  naranjaDesde: 25, rojoDesde: 35, lilaDesde: 55,
  src: 'usuario',
};

// Defaults editables. `src` marca que NO salen de un dato verificado.
export const DEFAULTS = {
  rotacionDias: {
    sc:    { value: 7, src: 'default-conservador' },
    nasal: { value: 0, src: 'default-conservador' },
  },
  // Los datos de estabilidad de péptidos reconstituidos son flojos: se usa un valor
  // genérico y conservador, editable por vial al reconstituir.
  validezPostReconstitucionDias: { value: 28, src: 'default-conservador' },
  jeringaDefault: { value: 'u100_05', src: 'default-conservador' },
  // Umbrales de alerta visual.
  alertaVencimientoDias: { value: 3, src: 'default-conservador' },
  // Aviso de stock: cuántas semanas antes de quedarse sin producto.
  alertaStockSemanas: { value: 3, src: 'default-conservador' },
  respaldoAmbarDias: { value: 4, src: 'spec' },
  respaldoRojoDias: { value: 7, src: 'spec' },
};
