import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { buscarKpis, buscarMeta } from "../../services/api";
import { filtrosPadrao } from "../../services/periodo";
import type { Filtros } from "../../types";
import type { Theme } from "../../components/common/ThemeToggle";
import FilterPanel from "../../components/filters/FilterPanel";
import ActiveFiltersSummary from "../../components/filters/ActiveFiltersSummary";
import KpiCards from "../../components/kpis/KpiCards";
import TimeSeriesChart from "../../components/charts/TimeSeriesChart";
import AgePyramid from "../../components/charts/AgePyramid";
import TopCidChart from "../../components/charts/TopCidChart";
import MunicipiosMapa from "../../components/municipios/MunicipiosMapa";
import MunicipiosTabela from "../../components/municipios/MunicipiosTabela";
import ViewTabs from "../../components/common/ViewTabs";
import { ErroBanner, KpiSkeleton } from "../../components/common/Skeleton";
import { Header } from "../../components/layout/Header";

const TERRITORIO = [
  { id: "mapa", nome: "Mapa" },
  { id: "tabela", nome: "Tabela" },
] as const;
type VisaoTerritorio = (typeof TERRITORIO)[number]["id"];

interface Props {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}

export function Dashboard({ theme, onThemeChange }: Props) {
  const [filtros, setFiltros] = useState<Filtros | null>(null);
  const [territorio, setTerritorio] = useState<VisaoTerritorio>("mapa");

  const meta = useQuery({
    queryKey: ["meta"],
    queryFn: buscarMeta,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (meta.data && filtros === null) setFiltros(filtrosPadrao(meta.data));
  }, [meta.data, filtros]);

  const kpis = useQuery({
    queryKey: ["kpis", filtros],
    queryFn: () => buscarKpis(filtros as Filtros),
    enabled: filtros !== null,
    placeholderData: keepPreviousData,
  });

  return (
    <div className="dashboard-shell">
      <a className="skip-link" href="#conteudo-principal">Ir para o conteúdo</a>

      <main id="conteudo-principal" tabIndex={-1} className="layout dashboard dashboard-main" aria-label="Painel de internações">
        <Header
          theme={theme}
          onThemeChange={onThemeChange}
          titulo="Painel de internações"
          descricao="Indicadores, perfil, causas e distribuição municipal das internações."
          meta={meta.data}
        />

        {meta.data && filtros && (
          <div className="dashboard-filters">
            <FilterPanel meta={meta.data} filtros={filtros} onChange={setFiltros} />
            <ActiveFiltersSummary meta={meta.data} filtros={filtros} onChange={setFiltros} />
          </div>
        )}

        {meta.isError ? (
          <div className="dashboard-connection-state">
            <h2>Não foi possível carregar a base</h2>
            <p>Confira a conexão com a API. Nenhum indicador demonstrativo será exibido.</p>
            <ErroBanner erro={meta.error} />
            <button type="button" onClick={() => void meta.refetch()} disabled={meta.isFetching}>
              {meta.isFetching ? "Tentando novamente…" : "Tentar novamente"}
            </button>
          </div>
        ) : !meta.data || !filtros ? (
          <div className="dashboard-loading" role="status" aria-label="Carregando opções do painel">
            <p>Carregando os metadados da base…</p>
            <div className="skeleton alto" aria-hidden="true" />
          </div>
        ) : (
          <>
            <section className="dashboard-view" aria-labelledby="dashboard-geral-titulo">
              <header className="dashboard-view-heading">
                <h2 id="dashboard-geral-titulo">Visão geral</h2>
              </header>
              <div className="dashboard-kpis" aria-busy={kpis.isFetching}>
                {kpis.isFetching && !kpis.isPending && (
                  <p className="dashboard-update" role="status">
                    Atualizando indicadores. Os valores anteriores permanecem visíveis até a consulta terminar.
                  </p>
                )}
                {kpis.isError && <ErroBanner erro={kpis.error} />}
                {kpis.isPending && <KpiSkeleton />}
                {kpis.data && (
                  kpis.data.atual.total === 0 ? (
                    <p className="vazio">Nenhum dado para os filtros selecionados.</p>
                  ) : (
                    <div className={kpis.isFetching ? "dashboard-kpi-data atualizando" : "dashboard-kpi-data"}>
                      <KpiCards dados={kpis.data} />
                    </div>
                  )
                )}
              </div>
              <TimeSeriesChart filtros={filtros} ativo />
            </section>

            <section className="dashboard-view" aria-labelledby="dashboard-perfil-titulo">
              <header className="dashboard-view-heading">
                <h2 id="dashboard-perfil-titulo">Perfil e causas</h2>
              </header>
              <div className="duas-colunas">
                <AgePyramid filtros={filtros} ativo />
                <TopCidChart filtros={filtros} ativo />
              </div>
            </section>

            <section className="dashboard-view" aria-labelledby="dashboard-municipios-titulo">
              <header className="dashboard-view-heading territorio-heading">
                <h2 id="dashboard-municipios-titulo">Municípios</h2>
                <ViewTabs
                  id="territorio"
                  rotulo="Apresentação dos municípios"
                  opcoes={TERRITORIO}
                  valor={territorio}
                  onChange={setTerritorio}
                  compacta
                />
              </header>
              {TERRITORIO.map((modo) => (
                <section
                  key={modo.id}
                  id={`territorio-panel-${modo.id}`}
                  role="tabpanel"
                  aria-labelledby={`territorio-tab-${modo.id}`}
                  tabIndex={0}
                  hidden={territorio !== modo.id}
                  className="territorio-view"
                >
                  {modo.id === "mapa" ? (
                    <MunicipiosMapa meta={meta.data} filtros={filtros} onChange={setFiltros}
                      ativo={territorio === "mapa"} />
                  ) : (
                    <MunicipiosTabela meta={meta.data} filtros={filtros} onChange={setFiltros}
                      ativo={territorio === "tabela"} />
                  )}
                </section>
              ))}
            </section>
          </>
        )}

        <footer className="dashboard-footer">
          <p>Secretaria Municipal de Saúde · Patos-PB</p>
          <p>Internações (AIH), não pacientes únicos. Fonte: SIH/SUS — DATASUS.<br />
            Atualização conforme o processamento da base, não em tempo real.</p>
        </footer>
      </main>
    </div>
  );
}
