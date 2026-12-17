import { useEffect } from "react";
import { Theme, ThemeToggle, salvarTema } from "../common/ThemeToggle";
import { SisabAccess } from "./SisabAccess";
import type { ResumoSisab } from "../../services/api";

interface HeaderProps {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  onResumoSisabChange: (resumo: ResumoSisab | null) => void;
  onSisabImportado: () => void;
  competencias?: string[];
}

export function Header({
  theme,
  onThemeChange,
  onResumoSisabChange,
  onSisabImportado,
  competencias,
}: HeaderProps) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    salvarTema(theme);
  }, [theme]);

  const handleThemeToggle = () => {
    onThemeChange(theme === "dark" ? "light" : "dark");
  };

  return (
    <header className="topo">
      <div className="topo-row">
        <div className="topo-contexto">
          <span className="topo-eyebrow">Gestão pública · Saúde</span>
          <h1>Painel SISAB</h1>
          <p>Produção da Atenção Primária na Paraíba.</p>
        </div>
        <div className="topo-ferramentas">
          <div className="topo-meta-pendente">
            <strong>Base de dados: CSV SISAB importado</strong>
            {competencias && competencias.length > 0 && <span>Competências: {competencias[0].slice(4)}/{competencias[0].slice(0, 4)} a {competencias[competencias.length - 1].slice(4)}/{competencias[competencias.length - 1].slice(0, 4)}</span>}
            <span>UF: PB</span>
          </div>
          <ThemeToggle theme={theme} onToggle={handleThemeToggle} />
          <SisabAccess onResumoChange={onResumoSisabChange} onImportado={onSisabImportado} />
        </div>
      </div>
    </header>
  );
}
// Cabecalho principal e controle visual do tema claro/escuro.
