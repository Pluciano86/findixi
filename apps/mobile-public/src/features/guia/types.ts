// Tarjeta que devuelve /.netlify/functions/fe-chat (evento SSE "cards").
export type GuiaCardTipo = 'playa' | 'lugar' | 'evento' | 'comercio' | string;

export type GuiaCard = {
  ref?: string;
  tipo?: GuiaCardTipo;
  id?: number | string;
  nombre?: string;
  nombreSucursal?: string | null;
  municipio?: string | null;
  portada?: string | null;
  logo?: string | null;
  telefono?: string | null;
  latitud?: number | string | null;
  longitud?: number | string | null;
  perfil?: string | null;
  fecha?: string | null;
  horainicio?: string | null;
  lugar?: string | null;
  boleteria?: string | null;
  mar?: { estado?: string | null; olas_pies?: number | string | null } | null;
  gratis?: boolean | null;
  minutos_aprox?: number | null;
  distancia_km?: number | null;
  sinVerificar?: boolean;
};

export type GuiaRole = 'user' | 'guide';

/** Mensaje guardado de la conversación (igual que `messages` en paVamos.js). */
export type GuiaStoredMessage = {
  role: GuiaRole;
  text: string;
  cards?: GuiaCard[];
};
