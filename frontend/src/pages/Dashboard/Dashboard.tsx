import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { buscarIndicadoresProducao, buscarMetaProducao, urlExportarProducao } from "../../services/api";
import type { FiltrosProducao } from "../../services/api";
import type { Theme } from "../../components/common/ThemeToggle";
import { Header } from "../../components/layout/Header";
import { MapaProducao } from "../../components/municipios/MapaProducao";
import ViewTabs from "../../components/common/ViewTabs";
import { PerfilSisab } from "../../components/charts/PerfilSisab";
import { FiltrosSisabAvancados } from "../../components/filters/FiltrosSisabAvancados";

const INICIAIS: FiltrosProducao = { tipo: "", inicio: "", fim: "", municipio: "", categoria: "", sexo: "", faixa_etaria: "" };
const TIPOS: Record<string, string> = { atendimento_individual: "Atendimento individual", atendimento_odontologico: "Atendimento odontológico", procedimento: "Procedimentos", visita_domiciliar: "Visita domiciliar", ciap_cid: "CID/CIAP" };
const numero = (valor: number | null) => valor === null ? "—" : valor.toLocaleString("pt-BR");
const VISOES = [{ id: "mapa", nome: "Mapa" }, { id: "tabela", nome: "Tabela" }] as const;

export function Dashboard({ theme, onThemeChange }: { theme: Theme; onThemeChange: (theme: Theme) => void }) {
  const [filtros, setFiltros] = useState<FiltrosProducao>(INICIAIS);
  const [visao, setVisao] = useState<"mapa" | "tabela">("mapa");
  const [buscaMunicipio, setBuscaMunicipio] = useState("");
  const [paginaMunicipio, setPaginaMunicipio] = useState(0);
  const meta = useQuery({ queryKey: ["meta-producao"], queryFn: buscarMetaProducao, retry: false });
  const atual = { ...filtros, tipo: filtros.tipo || meta.data?.tipos[0] || "" };
  const dados = useQuery({ queryKey: ["producao", atual], queryFn: () => buscarIndicadoresProducao(atual), enabled: !!atual.tipo, retry: false });
  const filtrosMapa = { ...atual, municipio: "" };
  const dadosMapa = useQuery({ queryKey: ["producao", filtrosMapa], queryFn: () => buscarIndicadoresProducao(filtrosMapa), enabled: !!atual.tipo && visao === "mapa", retry: false });
  const alterar = (campo: keyof FiltrosProducao, valor: string) => setFiltros((anterior) => ({ ...anterior, [campo]: valor }));
  const municipiosTabela = (dados.data?.territorios ?? []).filter((item) => `${item.nome} ${item.codigo}`.toLocaleLowerCase("pt-BR").includes(buscaMunicipio.trim().toLocaleLowerCase("pt-BR"))).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const totalPaginas = Math.max(1, Math.ceil(municipiosTabela.length / 15));
  const paginaAtual = Math.min(paginaMunicipio, totalPaginas - 1);
  const municipiosPagina = municipiosTabela.slice(paginaAtual * 15, (paginaAtual + 1) * 15);

  return (
    <div className="dashboard-shell">
      <a className="skip-link" href="#conteudo-principal">Ir para o conteúdo</a>
      <main id="conteudo-principal" tabIndex={-1} className="layout dashboard dashboard-main" aria-label="Painel de produção SISAB">
        <Header theme={theme} onThemeChange={onThemeChange} onResumoSisabChange={() => {}} onSisabImportado={() => setFiltros(INICIAIS)} competencias={meta.data?.competencias} />
        {meta.isError ? <section className="dashboard-connection-state" role="alert"><h2>Base SISAB indisponível</h2><p>{meta.error instanceof Error ? meta.error.message : "Não foi possível carregar os dados."}</p><button onClick={() => void meta.refetch()}>Tentar novamente</button></section> : meta.isPending ? <p role="status">Carregando dados...</p> : <>
          <section className="dashboard-filters sisab-filtros" aria-labelledby="filtros-sisab">
            <div className="sisab-filtros-topo"><div><h2 id="filtros-sisab">Filtros do recorte</h2><p>Produção da Atenção Primária · Paraíba</p></div><button type="button" onClick={() => setFiltros(INICIAIS)}>Restaurar padrão</button></div>
            <div className="sisab-grade-filtros">
              <label>Tipo de produção<select value={atual.tipo} onChange={(evento) => setFiltros((anterior) => ({ ...anterior, tipo: evento.target.value, categoria: "", sexo: "", faixa_etaria: "" }))}>{meta.data.tipos.map((tipo) => <option key={tipo} value={tipo}>{TIPOS[tipo] ?? tipo}</option>)}</select></label>
              <label>Competência inicial<select value={atual.inicio} onChange={(evento) => alterar("inicio", evento.target.value)}><option value="">Todas</option>{meta.data.competencias.map((mes) => <option key={mes} value={mes}>{mes.slice(4)}/{mes.slice(0, 4)}</option>)}</select></label>
              <label>Competência final<select value={atual.fim} onChange={(evento) => alterar("fim", evento.target.value)}><option value="">Todas</option>{meta.data.competencias.map((mes) => <option key={mes} value={mes}>{mes.slice(4)}/{mes.slice(0, 4)}</option>)}</select></label>
              <label>Município<select value={atual.municipio} onChange={(evento) => alterar("municipio", evento.target.value)}><option value="">Todos</option>{meta.data.municipios.map((municipio) => <option key={municipio.codigo} value={municipio.codigo}>{municipio.nome}</option>)}</select></label>
            </div>
            <div className="sisab-atalhos"><button type="button" onClick={() => setFiltros((anterior) => ({ ...anterior, inicio: "", fim: "" }))}>Período completo</button><button type="button" disabled={!meta.data.competencias.length} onClick={() => setFiltros((anterior) => ({ ...anterior, inicio: meta.data.competencias[meta.data.competencias.length - 1], fim: meta.data.competencias[meta.data.competencias.length - 1] }))}>Última competência</button></div>
            <FiltrosSisabAvancados meta={meta.data} filtros={atual} onChange={alterar} />
          </section>
          <div className="sisab-filtros-ativos"><div><span>Filtros ativos:</span><span className="sisab-chip">UF: Paraíba (PB)</span><span className="sisab-chip">{TIPOS[atual.tipo] ?? atual.tipo}</span>{atual.municipio && <button className="sisab-chip" type="button" onClick={() => alterar("municipio", "")}>{meta.data.municipios.find((item) => item.codigo === atual.municipio)?.nome ?? atual.municipio} ×</button>}{([["inicio", "A partir de"], ["fim", "Até"], ["categoria", "Categoria"], ["sexo", "Sexo"], ["faixa_etaria", "Faixa etária"]] as const).map(([campo, rotulo]) => atual[campo] && <button key={campo} className="sisab-chip" type="button" onClick={() => alterar(campo, "")}>{rotulo}: {campo === "inicio" || campo === "fim" ? `${atual[campo].slice(4)}/${atual[campo].slice(0, 4)}` : atual[campo]} ×</button>)}</div><div className="sisab-filtros-acoes"><button type="button" onClick={() => setFiltros(INICIAIS)}>Limpar</button><a href={urlExportarProducao(atual)}>Exportar CSV</a></div></div>
          {dados.isError ? <p role="alert">{dados.error instanceof Error ? dados.error.message : "Erro ao carregar indicadores."}</p> : dados.isPending ? <p role="status">Carregando indicadores...</p> : <>
            <section className="dashboard-view" aria-labelledby="sisab-visao-geral"><header className="dashboard-view-heading"><h2 id="sisab-visao-geral">Visão geral</h2></header><div className="dashboard-kpis"><div className="cards sisab-cards"><article className="card"><span className="card-titulo">Produção total</span><strong className="card-valor">{numero(dados.data.total)}</strong><span className="card-rodape">{TIPOS[atual.tipo] ?? atual.tipo}</span></article><article className="card"><span className="card-titulo">Municípios com registros</span><strong className="card-valor">{numero(dados.data.municipios)}</strong><span className="card-rodape">No recorte selecionado</span></article><article className="card"><span className="card-titulo">Competências com registros</span><strong className="card-valor">{numero(dados.data.competencias)}</strong><span className="card-rodape">Meses com produção</span></article><article className="card"><span className="card-titulo">Categorias com registros</span><strong className="card-valor">{numero(dados.data.categorias.length)}</strong><span className="card-rodape">No recorte selecionado</span></article></div></div>
              <section className="bloco sisab-bloco"><div className="bloco-topo"><h3>Evolução mensal da produção</h3><span className="bloco-subtitulo">Valores agregados por competência</span></div>{dados.data.serie.length === 0 ? <p className="vazio">Nenhuma produção encontrada para os filtros selecionados.</p> : <div className="grafico sisab-grafico"><ResponsiveContainer width="100%" height="100%"><LineChart data={dados.data.serie} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} /><XAxis dataKey="competencia" tickFormatter={(mes: string) => `${mes.slice(4)}/${mes.slice(0, 4)}`} /><YAxis /><Tooltip labelFormatter={(mes: string) => `${mes.slice(4)}/${mes.slice(0, 4)}`} formatter={(valor: number) => [numero(valor), "Produção"]} /><Line type="monotone" dataKey="valor" name="Produção" stroke="var(--chart-primary)" strokeWidth={2.5} dot={false} /></LineChart></ResponsiveContainer></div>}</section>
            </section>
            <PerfilSisab indicadores={dados.data} tipo={atual.tipo} categoriasDisponiveis={meta.data.categorias.length > 0} />
            <section className="dashboard-view"><div className="dashboard-view-heading territorio-heading"><h2>Municípios</h2><ViewTabs id="sisab-territorio" rotulo="Apresentação dos municípios" opcoes={VISOES} valor={visao} onChange={setVisao} compacta /></div><div className="bloco sisab-bloco">{visao === "mapa" ? <section id="sisab-territorio-panel-mapa" role="tabpanel" aria-labelledby="sisab-territorio-tab-mapa"><div className="bloco-topo"><h3>Distribuição municipal — Paraíba</h3></div>{dadosMapa.isError ? <p role="alert">Não foi possível carregar os dados do mapa.</p> : dadosMapa.isPending ? <p role="status">Carregando mapa...</p> : <MapaProducao itens={dadosMapa.data.territorios} selecionado={atual.municipio} onSelect={(codigo) => alterar("municipio", codigo)} />}</section> : <section id="sisab-territorio-panel-tabela" role="tabpanel" aria-labelledby="sisab-territorio-tab-tabela"><div className="bloco-topo"><h3>Produção por município</h3><label className="sisab-busca-municipio">Buscar município<input type="search" value={buscaMunicipio} onChange={(evento) => { setBuscaMunicipio(evento.target.value); setPaginaMunicipio(0); }} placeholder="Nome ou código IBGE" /></label></div><div className="sisab-tabela"><table><thead><tr><th>Município</th><th>Código IBGE</th><th>Produção</th></tr></thead><tbody>{municipiosPagina.map((item) => <tr key={item.codigo}><td><button className="sisab-tabela-selecao" type="button" aria-pressed={atual.municipio === item.codigo} onClick={() => alterar("municipio", atual.municipio === item.codigo ? "" : item.codigo)}>{item.nome}</button></td><td>{item.codigo}</td><td>{numero(item.valor)}</td></tr>)}{municipiosPagina.length === 0 && <tr><td colSpan={3}>Nenhum município corresponde à busca.</td></tr>}</tbody></table></div><div className="sisab-paginacao"><span>{municipiosTabela.length} municípios · Página {paginaAtual + 1} de {totalPaginas}</span><div><button type="button" onClick={() => setPaginaMunicipio(Math.max(0, paginaAtual - 1))} disabled={paginaAtual === 0}>Anterior</button><button type="button" onClick={() => setPaginaMunicipio(Math.min(totalPaginas - 1, paginaAtual + 1))} disabled={paginaAtual >= totalPaginas - 1}>Próxima</button></div></div></section>}</div></section>
          </>}
        </>}
        <footer className="dashboard-footer"><p>Secretaria Municipal de Saúde · Patos-PB</p><p>Fonte: SISAB, CSV importado. Um tipo de produção por vez.</p></footer>
      </main>
    </div>
  );
}
