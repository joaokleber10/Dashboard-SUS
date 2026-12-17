import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { IndicadoresProducao } from "../../services/api";

const CORES = ["var(--chart-primary)", "var(--chart-secondary)", "var(--chart-category)"];

export function PerfilSisab({ indicadores, tipo, categoriasDisponiveis }: { indicadores: IndicadoresProducao; tipo: string; categoriasDisponiveis: boolean }) {
  const demografia = indicadores.demografia ?? [];
  const sexos = Array.from(new Set(demografia.map((item) => item.sexo)));
  const faixas = Array.from(new Set(demografia.map((item) => item.faixa_etaria)));
  const dados = faixas.map((faixa) => ({
    faixa,
    ...Object.fromEntries(demografia.filter((item) => item.faixa_etaria === faixa).map((item) => [item.sexo, item.valor])),
  }));
  const categorias = indicadores.categorias.slice(0, 10);

  return (
    <section className="dashboard-view" aria-labelledby="sisab-perfil-titulo">
      <header className="dashboard-view-heading"><h2 id="sisab-perfil-titulo">Perfil e causas</h2></header>
      <div className="duas-colunas">
        <section className="bloco sisab-bloco" aria-labelledby="sisab-demografia-titulo">
          <div className="bloco-topo"><h3 id="sisab-demografia-titulo">Perfil demográfico (faixa etária × sexo)</h3></div>
          {dados.length === 0 ? <p className="vazio">O arquivo importado não contém dados por faixa etária e sexo para este recorte.</p> : (
            <div className="sisab-perfil-grafico" role="group" aria-label="Produção por faixa etária e sexo">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dados} layout="vertical" margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tickFormatter={(valor: number) => valor.toLocaleString("pt-BR")} />
                  <YAxis type="category" dataKey="faixa" width={72} />
                  <Tooltip formatter={(valor: number) => valor.toLocaleString("pt-BR")} />
                  <Legend />
                  {sexos.map((sexo, indice) => <Bar key={sexo} dataKey={sexo} name={sexo} fill={CORES[indice % CORES.length]} />)}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
        <section className="bloco sisab-bloco" aria-labelledby="sisab-agravos-titulo">
          <div className="bloco-topo"><h3 id="sisab-agravos-titulo">Top 10 categorias</h3></div>
          {categorias.length === 0 ? <p className="vazio">{categoriasDisponiveis ? "Nenhuma categoria disponível para os filtros selecionados." : "O relatório importado apresenta totais por município, mas não detalha a produção por categoria."}</p> : (
            <div className="sisab-perfil-grafico" role="group" aria-label={`Dez principais categorias de ${tipo}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categorias} layout="vertical" margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" tickFormatter={(valor: number) => valor.toLocaleString("pt-BR")} />
                  <YAxis type="category" dataKey="nome" width={90} />
                  <Tooltip formatter={(valor: number) => valor.toLocaleString("pt-BR")} />
                  <Bar dataKey="valor" name="Produção" fill="var(--chart-category)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
