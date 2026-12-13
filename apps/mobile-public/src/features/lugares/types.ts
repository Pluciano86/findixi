export type HorarioSemanalRaw = Record<string, unknown> | null;

export type LugarDetail = {
  id: number;
  nombre: string | null;
  municipio: string | null;
  direccion: string | null;
  descripcion: string | null;
  telefono: string | null;
  web: string | null;
  imagen: string | null;
  latitud: number | string | null;
  longitud: number | string | null;
  abiertoSiempre: boolean | string | null;
  gratis: boolean | string | number | null;
  precioEntrada: string | number | null;
  cerradoTemporalmente: boolean | null;
  categoria_principal: string | null;
  certeza_admision: string | null;
  certeza_horario: string | null;
  horario_semanal: HorarioSemanalRaw;
  estado_operativo: string | null;
  fuente_principal: string | null;
  fuente_tipo: string | null;
  fuente_aprobada: boolean | null;
  fecha_consulta: string | null;
  imagen_fuente: string | null;
  imagen_credito: string | null;
  verification_status: string | null;
  fe_mensaje_admision: string | null;
  fe_mensaje_horario: string | null;
  fe_mensaje_estado: string | null;
  activo: boolean | null;
};

export type HorarioLugarRow = {
  diaSemana: number | null;
  apertura: string | null;
  cierre: string | null;
  cerrado: boolean | null;
  abiertoSiempre: boolean | null;
  cerradoTemporalmente: boolean | null;
};

export type FotoLugar = {
  url: string;
  credito: string;
  enlace: string;
};

export type ReporteTipo = 'cerrado' | 'horario_distinto' | 'precio_distinto';
export type ReportesLugarData = Partial<Record<ReporteTipo, { cantidad: number; ultimo: string }>>;

/** Lugar del listado (listadoLugares.html) ya preparado para la tarjeta. */
export type LugarListadoItem = {
  id: number;
  nombre: string;
  municipio: string;
  descripcion: string;
  latitud: number | null;
  longitud: number | null;
  portada: string;
  categorias: string[];
  categoria_principal: string;
  gratis: unknown;
  precioEntrada: unknown;
  fe_mensaje_admision: string;
  fe_mensaje_horario: string;
  certeza_horario: string;
  estado_operativo: string;
  cerradoTemporalmente: boolean;
  abiertoSiempre: boolean;
  estado: string;
  estadoHorarioNivel: 'confirmado' | 'tentativo' | 'sin_datos';
  abiertoAhora: boolean | null;
  favorito: boolean;
  minutosCrudos: number | null;
  tiempoTexto: string;
};
