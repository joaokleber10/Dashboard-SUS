import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, entrarSisab, enviarSisab } from "../../services/api";
import type { ResumoSisab } from "../../services/api";

export function SisabAccess({ onResumoChange, onImportado }: { onResumoChange: (resumo: ResumoSisab | null) => void; onImportado: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (aberto && dialogo.current && !dialogo.current.open) dialogo.current.showModal();
    if (!aberto && dialogo.current?.open) dialogo.current.close();
  }, [aberto]);

  async function autenticar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro("");
    setOcupado(true);
    try {
      const resposta = await entrarSisab(usuario, senha);
      setToken(resposta.token);
      setSenha("");
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Erro ao entrar.");
    } finally {
      setOcupado(false);
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!arquivo || !token) return;
    const formulario = evento.currentTarget;
    setErro("");
    setMensagem("");
    setOcupado(true);
    try {
      const resposta = await enviarSisab(arquivo, token);
      setArquivo(null);
      formulario.reset();
      if (resposta.importado) {
        onImportado();
        await queryClient.invalidateQueries({ queryKey: ["meta-producao"] });
        await queryClient.invalidateQueries({ queryKey: ["producao"] });
        setMensagem(`Importação concluída: ${resposta.registros ?? 0} registros.`);
        setAberto(false);
      } else {
        setMensagem(resposta.motivo ?? "Arquivo armazenado, mas não importado.");
      }
    } catch (falha) {
      if (falha instanceof ApiError && falha.status === 401) {
        setToken(null);
        onResumoChange(null);
      }
      setErro(falha instanceof Error ? falha.message : "Erro ao enviar arquivo.");
    } finally {
      setOcupado(false);
    }
  }

  function sair() {
    setToken(null);
    setArquivo(null);
    setMensagem("");
    setErro("");
    onResumoChange(null);
  }

  return (
    <>
      <button className="sisab-trigger" type="button" onClick={() => setAberto(true)}>
        {token ? "SISAB" : "Login"}
      </button>
      <dialog ref={dialogo} className="sisab-dialog" onClose={() => setAberto(false)} aria-labelledby="sisab-titulo">
        <div className="sisab-heading">
          <h2 id="sisab-titulo">{token ? "Enviar arquivo SISAB" : "Acesso SISAB"}</h2>
          <button type="button" onClick={() => setAberto(false)} aria-label="Fechar">×</button>
        </div>
        {token ? (
          <form onSubmit={enviar} className="sisab-form">
            <label htmlFor="sisab-arquivo">Arquivo SISAB</label>
            <small>CSVs compatíveis substituem a base de produção atual. Outros arquivos são apenas armazenados.</small>
            <input id="sisab-arquivo" type="file" accept=".csv,.xlsx,.parquet,.zip,.db,.sqlite,.duckdb" required onChange={(evento) => setArquivo(evento.target.files?.[0] ?? null)} />
            <small>Limite: 100 MB</small>
            <div className="sisab-actions">
              <button type="submit" disabled={ocupado || !arquivo}>{ocupado ? "Enviando..." : "Enviar arquivo"}</button>
              <button type="button" onClick={sair} disabled={ocupado}>Sair</button>
            </div>
          </form>
        ) : (
          <form onSubmit={autenticar} className="sisab-form">
            <label htmlFor="sisab-usuario">Usuário</label>
            <input id="sisab-usuario" autoComplete="username" required value={usuario} onChange={(evento) => setUsuario(evento.target.value)} />
            <label htmlFor="sisab-senha">Senha</label>
            <input id="sisab-senha" type="password" autoComplete="current-password" required value={senha} onChange={(evento) => setSenha(evento.target.value)} />
            <div className="sisab-actions"><button type="submit" disabled={ocupado}>{ocupado ? "Entrando..." : "Entrar"}</button></div>
          </form>
        )}
        {erro && <p className="sisab-error" role="alert">{erro}</p>}
        {mensagem && <p className="sisab-success" role="status">{mensagem}</p>}
      </dialog>
    </>
  );
}