// Tipos de "Cerca de mí" (port de public/js/cercaDeMi.js).

export type PlaceType = 'all' | 'commerce' | 'beach';

export type CercaCategoriaOption = {
  id: number;
  label: string;
};

/** Comercio de la RPC buscar_comercios_filtrados, ya normalizado. */
export type CercaComercio = {
  key: string;
  isBeach: false;
  id: number;
  nombre: string;
  descripcion: string;
  municipio: string;
  telefono: string;
  logo: string;
  portada: string;
  latitud: number;
  longitud: number;
  abierto: boolean | null;
  categoria: string;
  colorHex: string | null;
  idCategoria: number | null;
  permitePerfil: boolean;
  favorito: boolean;
};

export type CercaPlaya = {
  key: string;
  isBeach: true;
  id: number;
  nombre: string;
  municipio: string;
  imagen: string;
  logo: string;
  acceso: string;
  latitud: number;
  longitud: number;
};

export type CercaLugar = CercaComercio | CercaPlaya;

export type MunicipioFallback = {
  id: number;
  nombre: string;
  latitud: number;
  longitud: number;
};
