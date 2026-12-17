import type {
  BuscaCidResp,
  CidResolvido,
  DemografiaResp,
  Filtros,
  GeoJson,
  GrupoDinamico,
  KpisResp,
  MapaResp,
  Meta,
  MunicipiosResp,
  OrdemMunicipios,
  SerieResp,
  TopCidResp,
} from "../types";

// Endereco base da API. Pode ser sobrescrito pela variavel VITE_API_URL.
const BASE: string = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function formatarDetalhe(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) =>
        d && typeof d === "object" && "mensagem" in d
          ? `${(d as { campo?: string }).campo}: ${(d as { mensagem?: string }).mensagem}`
          : JSON.stringify(d),
      )
      .join("; ");
  }
  return "erro desconhecido";
}

/** Converte os filtros em query string; URLSearchParams já codifica '+' como %2B ('65+'). */
export function paraQuery(
  f: Filtros,
  extra: Record<string, string | string[] | undefined> = {},
): string {
  const p = new URLSearchParams();
  for (const [chave, valor] of Object.entries(f)) {
    if (Array.isArray(valor)) {
      for (const v of valor) {
        if (v !== "") p.append(chave, v);
      }
    } else if (typeof valor === "string" && valor !== "") {
      p.set(chave, valor);
    }
  }
  for (const [k, v] of Object.entries(extra)) {
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item !== "") p.append(k, item);
      }
    } else if (typeof v === "string" && v !== "") {
      p.set(k, v);
    }
  }
  return p.toString();
}

async function get<T>(caminho: string, query = ""): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}${caminho}${query ? `?${query}` : ""}`);
  } catch {
    throw new ApiError(
      0,
      `Não foi possível falar com a API em ${BASE}. O backend está rodando?`,
    );
  }
  if (!resp.ok) {
    let detalhe: unknown;
    try {
      detalhe = (await resp.json()).detail;
    } catch {
      /* corpo não é JSON */
    }
    throw new ApiError(
      resp.status,
      formatarDetalhe(detalhe) || `HTTP ${resp.status}`,
    );
  }
  return resp.json() as Promise<T>;
}

export const buscarMeta = () => get<Meta>("/meta/filtros");

async function post<T>(caminho: string, init: RequestInit): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${BASE}${caminho}`, { ...init, method: "POST" });
  } catch {
    throw new ApiError(0, `Não foi possível falar com a API em ${BASE}.`);
  }
  if (!resposta.ok) {
    const corpo: { detail?: unknown } = await resposta.json().catch(() => ({}));
    throw new ApiError(resposta.status, formatarDetalhe(corpo.detail));
  }
  return resposta.json() as Promise<T>;
}

export const entrarSisab = (usuario: string, senha: string) =>
  post<{ token: string; expira_em: number }>("/auth/login", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuario, senha }),
  });

export const enviarSisab = (arquivo: File, token: string) =>
  post<{ id: string; tamanho: number; formato: string; importado: boolean; registros?: number; motivo?: string }>(
    `/sisab/arquivos?${new URLSearchParams({ nome: arquivo.name })}`,
    { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" }, body: arquivo },
  );

export type ResumoSisab =
  | { disponivel: false; motivo?: string }
  | { disponivel: true; id: string; totais: { estabelecimentos: number; equipes: number; acs: number } };

export async function buscarResumoSisab(token: string): Promise<ResumoSisab> {
  let resposta: Response;
  try {
    resposta = await fetch(`${BASE}/sisab/resumo`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new ApiError(0, `Não foi possível falar com a API em ${BASE}.`);
  }
  if (!resposta.ok) {
    const corpo: { detail?: unknown } = await resposta.json().catch(() => ({}));
    throw new ApiError(resposta.status, formatarDetalhe(corpo.detail));
  }
  return resposta.json() as Promise<ResumoSisab>;
}

export interface MetaProducao {
  fonte: string; uf: string; competencias: string[]; tipos: string[]; categorias: string[];
  sexos: string[]; faixas_etarias: string[]; municipios: { codigo: string; nome: string }[];
}
export interface FiltrosProducao { tipo: string; inicio: string; fim: string; municipio: string; categoria: string; sexo: string; faixa_etaria: string }
export interface IndicadoresProducao {
  total: number | null; municipios: number; competencias: number;
  serie: { competencia: string; valor: number }[];
  territorios: { codigo: string; nome: string; valor: number }[];
  categorias: { nome: string; valor: number }[];
  demografia: { faixa_etaria: string; sexo: string; valor: number }[];
}
export const buscarMetaProducao = () => get<MetaProducao>("/producao/meta/filtros");
export const buscarIndicadoresProducao = (filtros: FiltrosProducao) =>
  get<IndicadoresProducao>("/producao/indicadores", new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor)).toString());
export const urlExportarProducao = (filtros: FiltrosProducao) =>
  `${BASE}/producao/export.csv?${new URLSearchParams(Object.entries(filtros).filter(([, valor]) => valor))}`;
export const buscarGeoProducao = () => get<GeoJson>("/producao/geojson");

export const buscarKpis = (f: Filtros) => get<KpisResp>("/kpis", paraQuery(f));

export const buscarSerie = (f: Filtros, agrupar: "capitulo" | "total") =>
  get<SerieResp>("/serie-temporal", paraQuery(f, { agrupar_por: agrupar }));

export const buscarDemografia = (f: Filtros) =>
  get<DemografiaResp>("/demografia", paraQuery(f));

export const buscarTopCid = (f: Filtros, limite = 10) =>
  get<TopCidResp>("/top-cid", paraQuery(f, { limite: String(limite) }));

export const buscarGruposDinamicos = (f: Filtros) =>
  get<GrupoDinamico[]>("/cid/grupos", paraQuery(f));

export const resolverCid = (codigo: string) =>
  get<CidResolvido>("/cid/resolver", new URLSearchParams({ codigo }).toString());

export const urlExportarCsv = (f: Filtros): string => {
  const query = paraQuery(f);
  return `${BASE}/export.csv${query ? `?${query}` : ""}`;
};

/** Alias usado pelo botão de exportação com contador de registros. */
export const urlExport = urlExportarCsv;

export const buscarMapa = (f: Filtros) =>
  get<MapaResp>("/municipios/mapa", paraQuery(f));

export const buscarMunicipios = (
  f: Filtros,
  ordenar: OrdemMunicipios,
  ordem: "asc" | "desc",
  pagina: number,
  busca: string,
  porPagina = 15,
) =>
  get<MunicipiosResp>(
    "/municipios",
    paraQuery(f, {
      ordenar_por: ordenar,
      ordem,
      pagina: String(pagina),
      por_pagina: String(porPagina),
      ...(busca ? { busca } : {}),
    }),
  );

export const buscarGeo = (uf: string) =>
  get<GeoJson>("/geojson", new URLSearchParams({ uf }).toString());

export const buscarCid = (f: Filtros, q: string) =>
  get<BuscaCidResp>("/cid/buscar", paraQuery(f, { q, limite: "15" }));
