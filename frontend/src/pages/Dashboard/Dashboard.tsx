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

const INICIAIS: FiltrosProducao = { tipo: "", inicio: "", fim: "", municipio: "", categoria: "", sexo: "", faixa_etaria: "" };
const TIPOS: Record<string, string> = { atendimento_individual: "Atendimento individual", atendimento_odontologico: "Atendimento odontológico", procedimento: "Procedimentos", visita_domiciliar: "Visita domiciliar", ciap_cid: "CID/CIAP" };
const numero = (valor: number | null) => valor === null ? "—" : valor.toLocaleString("pt-BR");
const VISOES = [{ id: "mapa", nome: "Mapa" }, { id: "tabela", nome: "Tabela" }] as const;

export function Dashboard({ theme, onThemeChange }: { theme: Theme; onThemeChange: (theme: Theme) => void }) {
  const [filtros, setFiltros] = useState<FiltrosProducao>(INICIAIS);
  const [visao, setVisao] = useState<"mapa" | "tabela">("mapa");
  const meta = useQuery({ queryKey: ["meta-producao"], queryFn: buscarMetaProducao, retry: false });
  const atual = { ...filtros, tipo: filtros.tipo || meta.data?.tipos[0] || "" };
  const dados = useQuery({ queryKey: ["producao", atual], queryFn: () => buscarIndicadoresProducao(atual), enabled: !!atual.tipo, retry: false });
  const filtrosMapa = { ...atual, municipio: "" };
  const dadosMapa = useQuery({ queryKey: ["producao", filtrosMapa], queryFn: () => buscarIndicadoresProducao(filtrosMapa), enabled: !!atual.tipo && visao === "mapa", retry: false });
  const alterar = (campo: keyof FiltrosProducao, valor: string) => setFiltros((anterior) => ({ ...anterior, [campo]: valor }));

  return (
    <div className="dashboard-shell">
      <a className="skip-link" href="#conteudo-principal">Ir para o conteúdo</a>
      <main id="conteudo-principal" tabIndex={-1} className="layout dashboard dashboard-main" aria-label="Painel de produção SISAB">
        <Header theme={theme} onThemeChange={onThemeChange} onResumoSisabChange={() => {}} onSisabImportado={() => setFiltros(INICIAIS)} competencias={meta.data?.competencias} />
        {meta.isError ? <section className="dashboard-connection-state" role="alert"><h2>Base SISAB indisponível</h2><p>{meta.error instanceof Error ? meta.error.message : "Não foi possível carregar os dados."}</p><button onClick={() => void meta.refetch()}>Tentar novamente</button></section> : meta.isPending ? <p role="status">Carregando dados...</p> : <>
          <section className="sisab-filtros" aria-labelledby="filtros-sisab">
            <div className="sisab-filtros-topo"><div><h2 id="filtros-sisab">Recorte dos dados</h2><p>Produção da Atenção Primária · Paraíba</p></div><button type="button" onClick={() => setFiltros(INICIAIS)}>Restaurar padrão</button></div>
            <div className="sisab-grade-filtros">
              <label>Tipo de produção<select value={atual.tipo} onChange={(evento) => setFiltros((anterior) => ({ ...anterior, tipo: evento.target.value, categoria: "", sexo: "", faixa_etaria: "" }))}>{meta.data.tipos.map((tipo) => <option key={tipo} value={tipo}>{TIPOS[tipo] ?? tipo}</option>)}</select></label>
              <label>Competência inicial<select value={atual.inicio} onChange={(evento) => alterar("inicio", evento.target.value)}><option value="">Todas</option>{meta.data.competencias.map((mes) => <option key={mes} value={mes}>{mes.slice(4)}/{mes.slice(0, 4)}</option>)}</select></label>
              <label>Competência final<select value={atual.fim} onChange={(evento) => alterar("fim", evento.target.value)}><option value="">Todas</option>{meta.data.competencias.map((mes) => <option key={mes} value={mes}>{mes.slice(4)}/{mes.slice(0, 4)}</option>)}</select></label>
              <label>Município<select value={atual.municipio} onChange={(evento) => alterar("municipio", evento.target.value)}><option value="">Todos</option>{meta.data.municipios.map((municipio) => <option key={municipio.codigo} value={municipio.codigo}>{municipio.nome}</option>)}</select></label>
            </div>
            <div className="sisab-atalhos"><button type="button" onClick={() => setFiltros((anterior) => ({ ...anterior, inicio: "", fim: "" }))}>Período completo</button><button type="button" disabled={!meta.data.competencias.length} onClick={() => setFiltros((anterior) => ({ ...anterior, inicio: meta.data.competencias[meta.data.competencias.length - 1], fim: meta.data.competencias[meta.data.competencias.length - 1] }))}>Última competência</button></div>
            <details className="sisab-avancados"><summary>Mais filtros</summary><div className="sisab-avancados-grade"><div><h3>Produção</h3><label>Categoria<select value={atual.categoria} onChange={(evento) => alterar("categoria", evento.target.value)}><option value="">Todas as categorias</option>{meta.data.categorias.map((categoria) => <option key={categoria}>{categoria}</option>)}</select></label></div><div><h3>Perfil demográfico</h3>{meta.data.sexos.length > 0 && <label>Sexo<select value={atual.sexo} onChange={(evento) => alterar("sexo", evento.target.value)}><option value="">Todos</option>{meta.data.sexos.map((sexo) => <option key={sexo}>{sexo}</option>)}</select></label>}{meta.data.faixas_etarias.length > 0 && <label>Faixa etária<select value={atual.faixa_etaria} onChange={(evento) => alterar("faixa_etaria", evento.target.value)}><option value="">Todas</option>{meta.data.faixas_etarias.map((faixa) => <option key={faixa}>{faixa}</option>)}</select></label>}{!meta.data.sexos.length && !meta.data.faixas_etarias.length && <p>Sexo e faixa etária indisponíveis no arquivo importado.</p>}</div></div></details>
          </section>
          <div className="sisab-filtros-ativos"><div><span>Filtros ativos:</span><span className="sisab-chip">UF: Paraíba (PB)</span><span className="sisab-chip">{TIPOS[atual.tipo] ?? atual.tipo}</span>{atual.municipio && <button className="sisab-chip" type="button" onClick={() => alterar("municipio", "")}>{meta.data.municipios.find((item) => item.codigo === atual.municipio)?.nome ?? atual.municipio} ×</button>}{([["inicio", "A partir de"], ["fim", "Até"], ["categoria", "Categoria"], ["sexo", "Sexo"], ["faixa_etaria", "Faixa etária"]] as const).map(([campo, rotulo]) => atual[campo] && <button key={campo} className="sisab-chip" type="button" onClick={() => alterar(campo, "")}>{rotulo}: {campo === "inicio" || campo === "fim" ? `${atual[campo].slice(4)}/${atual[campo].slice(0, 4)}` : atual[campo]} ×</button>)}</div><div className="sisab-filtros-acoes"><button type="button" onClick={() => setFiltros(INICIAIS)}>Limpar</button><a href={urlExportarProducao(atual)}>Exportar CSV</a></div></div>
          {dados.isError ? <p role="alert">{dados.error instanceof Error ? dados.error.message : "Erro ao carregar indicadores."}</p> : dados.isPending ? <p role="status">Carregando indicadores...</p> : <>
            <section className="dashboard-view"><h2>Visão geral</h2><div className="cards sisab-cards"><div className="card"><span className="card-titulo">Produção total</span><strong className="card-valor">{numero(dados.data.total)}</strong><span className="card-rodape">{TIPOS[atual.tipo] ?? atual.tipo}</span></div><div className="card"><span className="card-titulo">Municípios com registros</span><strong className="card-valor">{numero(dados.data.municipios)}</strong><span className="card-rodape">Municípios no recorte</span></div><div className="card"><span className="card-titulo">Competências com registros</span><strong className="card-valor">{numero(dados.data.competencias)}</strong><span className="card-rodape">Meses com dados disponíveis</span></div><div className="card"><span className="card-titulo">Categorias com registros</span><strong className="card-valor">{numero(dados.data.categorias.length)}</strong><span className="card-rodape">Categorias no recorte selecionado</span></div></div></section>
            <section className="dashboard-view"><div className="bloco sisab-bloco"><div className="bloco-topo"><h3>Evolução mensal de produção</h3></div><div className="sisab-grafico"><ResponsiveContainer width="100%" height="100%"><LineChart data={dados.data.serie}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="competencia" tickFormatter={(mes: string) => `${mes.slice(4)}/${mes.slice(0, 4)}`} /><YAxis /><Tooltip /><Line type="monotone" dataKey="valor" name="Produção" stroke="var(--chart-primary)" /></LineChart></ResponsiveContainer></div></div></section>
            <PerfilSisab indicadores={dados.data} tipo={atual.tipo} />
            <section className="dashboard-view"><div className="dashboard-view-heading territorio-heading"><h2>Municípios</h2><ViewTabs id="sisab-territorio" rotulo="Apresentação dos municípios" opcoes={VISOES} valor={visao} onChange={setVisao} compacta /></div><div className="bloco sisab-bloco">{visao === "mapa" ? <section id="sisab-territorio-panel-mapa" role="tabpanel" aria-labelledby="sisab-territorio-tab-mapa"><div className="bloco-topo"><h3>Mapa por município — PB</h3></div>{dadosMapa.isError ? <p role="alert">Não foi possível carregar os dados do mapa.</p> : dadosMapa.isPending ? <p role="status">Carregando mapa...</p> : <MapaProducao itens={dadosMapa.data.territorios} selecionado={atual.municipio} onSelect={(codigo) => alterar("municipio", codigo)} />}</section> : <section id="sisab-territorio-panel-tabela" role="tabpanel" aria-labelledby="sisab-territorio-tab-tabela"><div className="bloco-topo"><h3>Produção por município</h3></div><div className="sisab-tabela"><table><thead><tr><th>Município</th><th>Código IBGE</th><th>Produção</th></tr></thead><tbody>{dados.data.territorios.map((item) => <tr key={item.codigo}><td>{item.nome}</td><td>{item.codigo}</td><td>{numero(item.valor)}</td></tr>)}</tbody></table></div></section>}</div></section>
          </>}
        </>}
        <footer className="dashboard-footer"><p>Secretaria Municipal de Saúde · Patos-PB</p><p>Fonte: SISAB, CSV importado. Um tipo de produção por vez.</p></footer>
      </main>
    </div>
  );
}