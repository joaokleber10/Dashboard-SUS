import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { buscarGeoProducao } from "../../services/api";
import type { IndicadoresProducao } from "../../services/api";
import { montarCaminhos } from "./MunicipiosMapa";

export function MapaProducao({ itens, selecionado, onSelect }: { itens: IndicadoresProducao["territorios"]; selecionado: string; onSelect: (codigo: string) => void }) {
  const [destaque, setDestaque] = useState<IndicadoresProducao["territorios"][number] | null>(null);
  const geo = useQuery({ queryKey: ["geo-sisab-pb"], queryFn: buscarGeoProducao, retry: false, staleTime: Infinity });
  if (geo.isPending) return <p>Carregando mapa...</p>;
  if (geo.isError) return <p>Malha municipal de PB indisponível. A tabela permanece acessível.</p>;
  if (!geo.data.features.length) return <p>Malha municipal vazia.</p>;
  const forma = montarCaminhos(geo.data);
  const porCodigo = new Map(itens.map((item) => [item.codigo, item]));
  const maximo = Math.max(0, ...itens.map((item) => item.valor));
  return (
    <div className="sisab-mapa-conteudo"><div className="mapa sisab-mapa">
      <svg viewBox={`0 0 ${forma.largura} ${forma.altura}`} role="group" aria-label="Mapa de produção por município da Paraíba">
        {forma.caminhos.map((caminho) => {
          const item = porCodigo.get(caminho.codigo);
          const intensidade = item && maximo > 0 ? Math.sqrt(item.valor / maximo) * 100 : 0;
          return <path key={caminho.codigo} d={caminho.d} className={`muni${selecionado === caminho.codigo ? " ativo" : ""}`} fill={item ? `color-mix(in srgb, var(--chart-map-start) ${100 - intensidade}%, var(--chart-map-end) ${intensidade}%)` : "var(--borda)"} role="button" tabIndex={0} aria-label={`${item?.nome ?? caminho.codigo}: ${item ? item.valor.toLocaleString("pt-BR") : "sem dados"}`} onMouseEnter={() => setDestaque(item ?? null)} onMouseLeave={() => setDestaque(null)} onFocus={() => setDestaque(item ?? null)} onBlur={() => setDestaque(null)} onClick={() => onSelect(selecionado === caminho.codigo ? "" : caminho.codigo)} onKeyDown={(evento) => { if (evento.key === "Enter" || evento.key === " ") { evento.preventDefault(); onSelect(selecionado === caminho.codigo ? "" : caminho.codigo); } }}><title>{item ? `${item.nome}: ${item.valor.toLocaleString("pt-BR")}` : "Sem dados"}</title></path>;
        })}
      </svg>
    </div><div className="sisab-mapa-legenda" aria-label={`Escala de produção: zero a ${maximo.toLocaleString("pt-BR")}`}><span>0</span><span className="sisab-mapa-escala" aria-hidden="true" /><span>{maximo.toLocaleString("pt-BR")}</span></div><p className="sisab-mapa-destaque" aria-live="polite">{destaque ? `${destaque.nome}: ${destaque.valor.toLocaleString("pt-BR")}` : "Selecione um município para filtrar o painel."}</p><p className="sisab-mapa-nota">Cinza: sem dados no recorte. A escala considera todos os municípios, mesmo quando um está selecionado.</p></div>
  );
}