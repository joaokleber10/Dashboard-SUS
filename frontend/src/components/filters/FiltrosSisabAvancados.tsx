import type { FiltrosProducao, MetaProducao } from "../../services/api";

const CAPITULOS = [
  "I — Doenças infecciosas e parasitárias (A00–B99)",
  "II — Neoplasias (C00–D48)",
  "III — Doenças do sangue (D50–D89)",
  "IV — Doenças endócrinas, nutricionais e metabólicas (E00–E90)",
  "V — Transtornos mentais e comportamentais (F00–F99)",
  "VI — Doenças do sistema nervoso (G00–G99)",
  "VII — Doenças do olho e anexos (H00–H59)",
  "VIII — Doenças do ouvido e da apófise mastoide (H60–H95)",
  "IX — Doenças do aparelho circulatório (I00–I99)",
  "X — Doenças do aparelho respiratório (J00–J99)",
  "XI — Doenças do aparelho digestivo (K00–K93)",
  "XII — Doenças da pele e do tecido subcutâneo (L00–L99)",
  "XIII — Doenças do sistema osteomuscular e tecido conjuntivo (M00–M99)",
  "XIV — Doenças do aparelho geniturinário (N00–N99)",
  "XV — Gravidez, parto e puerpério (O00–O99)",
  "XVI — Afecções originadas no período perinatal (P00–P96)",
  "XVII — Malformações congênitas (Q00–Q99)",
  "XVIII — Sintomas, sinais e achados anormais (R00–R99)",
  "XIX — Lesões e outras causas externas (S00–T98)",
  "XX — Causas externas de morbidade e mortalidade (V01–Y98)",
  "XXI — Fatores que influenciam o estado de saúde (Z00–Z99)",
  "XXII — Códigos para propósitos especiais (U00–U99)",
];

const FAIXAS = ["0-14", "15-29", "30-49", "50-64", "65+"];
const SEXOS = ["Masculino", "Feminino", "Ignorado"];
const GRUPOS = ["Infarto Agudo do Miocárdio · I21", "Hipertensão · I10–I15", "AVC · I60–I69", "Pneumonia · J12–J18", "Asma · J45", "DPOC · J44", "Diabetes Mellitus · E10–E14"];

interface Props {
  meta: MetaProducao;
  filtros: FiltrosProducao;
  onChange: (campo: keyof FiltrosProducao, valor: string) => void;
}

function Opcoes({ titulo, opcoes, valor, onChange, disponivel }: { titulo: string; opcoes: string[]; valor: string; onChange?: (valor: string) => void; disponivel: boolean }) {
  return (
    <fieldset className="sisab-opcoes" disabled={!disponivel}>
      <legend>{titulo}</legend>
      <div className="sisab-opcoes-lista">
        {opcoes.map((opcao) => (
          <label key={opcao} className={valor === opcao ? "sisab-opcao ativa" : "sisab-opcao"}>
            <input type="checkbox" checked={valor === opcao} onChange={() => onChange?.(valor === opcao ? "" : opcao)} />
            {opcao}
          </label>
        ))}
      </div>
      {!disponivel && <small>Indisponível para a base SISAB atual.</small>}
    </fieldset>
  );
}

export function FiltrosSisabAvancados({ meta, filtros, onChange }: Props) {
  return (
    <details className="sisab-avancados">
      <summary>Mais filtros</summary>
      <div className="sisab-avancados-grade">
        <div>
          <h3>Diagnósticos e produção</h3>
          <fieldset className="sisab-capitulos" disabled>
            <legend>Capítulos CID-10</legend>
            <div className="sisab-capitulos-lista">
              {CAPITULOS.map((capitulo) => <label key={capitulo}><input type="checkbox" /> {capitulo}</label>)}
            </div>
            <button type="button">Todos os capítulos</button>
          </fieldset>
          <p>Filtros por capítulo e grupo CID-10 ainda não são suportados pela API SISAB.</p>
          <label>Grupo de doenças<select disabled><option>Todos os grupos CID-10</option></select></label>
          <label>Diagnóstico específico (CID-10)<input type="search" disabled placeholder="Ex.: I21 ou infarto" /></label>
          <label>Categoria SISAB<select value={filtros.categoria} disabled={!meta.categorias.length} onChange={(evento) => onChange("categoria", evento.target.value)}><option value="">Todas as categorias</option>{meta.categorias.map((categoria) => <option key={categoria}>{categoria}</option>)}</select></label>
          {!meta.categorias.length && <small>Categorias não detalhadas no arquivo importado.</small>}
        </div>
        <div>
          <h3>Perfil demográfico e atendimento</h3>
          <Opcoes titulo="Faixa etária" opcoes={meta.faixas_etarias.length ? meta.faixas_etarias : FAIXAS} valor={filtros.faixa_etaria} disponivel={meta.faixas_etarias.length > 0} onChange={(valor) => onChange("faixa_etaria", valor)} />
          <Opcoes titulo="Sexo" opcoes={meta.sexos.length ? meta.sexos : SEXOS} valor={filtros.sexo} disponivel={meta.sexos.length > 0} onChange={(valor) => onChange("sexo", valor)} />
          <Opcoes titulo="Caráter do atendimento" opcoes={["Eletivo", "Urgência", "Outros"]} valor="" disponivel={false} />
          <Opcoes titulo="Complexidade" opcoes={["Atenção básica", "Média complexidade", "Alta complexidade"]} valor="" disponivel={false} />
        </div>
      </div>
      <section className="sisab-prioritarios" aria-label="Grupos prioritários CID-10">
        <h3>Grupos prioritários (CID-10)</h3>
        <div className="sisab-opcoes-lista">{GRUPOS.map((grupo) => <button key={grupo} type="button" className="sisab-opcao" disabled>{grupo}</button>)}</div>
        <small>Indisponível: o filtro por grupos CID-10 não é suportado pela API SISAB.</small>
      </section>
    </details>
  );
}