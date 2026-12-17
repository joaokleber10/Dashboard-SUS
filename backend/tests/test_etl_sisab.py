import duckdb
import pytest
from fastapi.testclient import TestClient

from src.etl_sisab import executar, ler_csv
from src.app import app


def test_importa_pb_2026_e_soma_por_competencia(tmp_path):
    entrada = tmp_path / "entrada"
    entrada.mkdir()
    arquivo = entrada / "producao.csv"
    arquivo.write_text("competencia;uf;ibge;tipo_producao;categoria;valor\n202601;PB;250750;atendimento_individual;Consultas;10\n202601;PB;250400;atendimento_individual;Consultas;7\n202602;PB;250750;atendimento_individual;Consultas;3\n202601;PE;261160;atendimento_individual;Consultas;100\n", encoding="utf-8")
    banco = tmp_path / "sisab.duckdb"
    assert executar(entrada, tmp_path, banco) == 3
    con = duckdb.connect(str(banco), read_only=True)
    assert con.execute("SELECT competencia, sum(valor) FROM sisab_producao GROUP BY competencia ORDER BY competencia").fetchall() == [("202601", 17), ("202602", 3)]
    con.close()
    assert (tmp_path / "processed/sisab/producao_2026_pb.parquet").exists()
    assert executar(entrada, tmp_path, banco) == 3


@pytest.mark.parametrize("linha", ["202513;PB;250750;atendimento_individual;Consultas;1", "202613;PB;250750;atendimento_individual;Consultas;1", "202601;PB;259999;atendimento_individual;Consultas;1", "202601;PB;2507500;atendimento_individual;Consultas;1", "202601;XX;250750;atendimento_individual;Consultas;1", "202601;PB;250750;outro;Consultas;1", "202601;PB;250750;atendimento_individual;;1", "202601;PB;250750;atendimento_individual;Consultas;-1"])
def test_rejeita_registros_invalidos(tmp_path, linha):
    arquivo = tmp_path / "dados.csv"
    arquivo.write_text("competencia;uf;ibge;tipo_producao;categoria;valor\n" + linha, encoding="utf-8")
    with pytest.raises(ValueError):
        ler_csv(arquivo)


def test_aceita_codigo_ibge_completo(tmp_path):
    arquivo = tmp_path / "dados.csv"
    arquivo.write_text("competencia;uf;ibge;tipo_producao;categoria;valor\n202601;PB;2507507;atendimento_individual;Consultas;1", encoding="utf-8")
    assert ler_csv(arquivo).iloc[0]["ibge"] == "250750"


def test_relatorio_oficial_sisab_latin1(tmp_path):
    arquivo = tmp_path / "relatorio.csv"
    arquivo.write_bytes("Secretaria de Atenção Primária à Saúde - SAPS/MS\nDados sujeitos à alteração\n---Descrição dos Filtros Utilizados---\nCompetência: JAN/2026.\nEstado: PB.\nTipo de Produção: Atendimento Individual.\n\nUf;Ibge;Municipio;JAN/2026;\nPB;250750;PATOS;1.693;\nPB;250400;CAMPINA GRANDE;617;\n\nFonte: Sistema de Informação em Saúde para a Atenção Básica - SISAB;\nDado gerado em: 17 de Dezembro de 2026\n".encode("latin-1"))
    dados = ler_csv(arquivo)
    assert dados["competencia"].tolist() == ["202601", "202601"]
    assert dados["valor"].sum() == 2310
    assert set(dados["tipo_producao"]) == {"atendimento_individual"}
    assert dados["categoria"].tolist() == ["", ""]


def test_relatorio_oficial_rejeita_outro_ano(tmp_path):
    arquivo = tmp_path / "relatorio.csv"
    arquivo.write_text("Secretaria de Atenção Primária à Saúde - SAPS/MS\nEstado: PB.\nTipo de Produção: Atendimento Individual.\nUf;Ibge;Municipio;JAN/2025;\nPB;250750;PATOS;3;\n", encoding="utf8")
    with pytest.raises(ValueError):
        ler_csv(arquivo)


def test_api_soma_e_separa_tipos(tmp_path, monkeypatch):
    entrada = tmp_path / "entrada"
    entrada.mkdir()
    (entrada / "dados.csv").write_text("competencia;uf;ibge;tipo_producao;categoria;valor\n202601;PB;250750;atendimento_individual;Consulta;5\n202601;PB;250400;atendimento_individual;Consulta;3\n202602;PB;250750;atendimento_individual;Consulta;2\n202601;PB;250750;atendimento_individual;Atendimento Individual;50\n202601;PB;250750;procedimento;Procedimento;99\n", encoding="utf-8")
    banco = tmp_path / "sisab.duckdb"
    executar(entrada, tmp_path, banco)
    monkeypatch.setenv("SISAB_DUCKDB_PATH", str(banco))
    client = TestClient(app)
    metadados = client.get("/meta/filtros").json()
    assert metadados["uf"] == "PB"
    assert "Atendimento Individual" not in metadados["categorias"]
    assert "Procedimento" not in metadados["categorias"]
    resposta = client.get("/producao/indicadores", params={"tipo": "atendimento_individual"})
    assert resposta.status_code == 200
    assert resposta.json()["total"] == 60
    assert resposta.json()["categorias"] == [{"nome": "Consulta", "valor": 10}]
    assert resposta.json()["serie"] == [{"competencia": "202601", "valor": 58}, {"competencia": "202602", "valor": 2}]
    assert client.get("/producao/indicadores", params={"tipo": "atendimento_individual", "municipio": "250750", "inicio": "202602"}).json()["total"] == 2
    assert client.get("/producao/indicadores").status_code == 422
    assert client.get("/producao/export.csv", params={"tipo": "procedimento"}).text.count("Procedimento") == 1


def test_api_demografia_soma_apenas_dimensoes_disponiveis(tmp_path, monkeypatch):
    entrada = tmp_path / "entrada"
    entrada.mkdir()
    (entrada / "dados.csv").write_text("competencia;uf;ibge;tipo_producao;categoria;valor;sexo;faixa_etaria\n202601;PB;250750;atendimento_individual;Consulta;5;F;30-49\n202601;PB;250400;atendimento_individual;Consulta;3;F;30-49\n202601;PB;250750;atendimento_individual;Consulta;2;M;30-49\n202601;PB;250750;atendimento_individual;Consulta;4;;\n", encoding="utf-8")
    banco = tmp_path / "sisab.duckdb"
    executar(entrada, tmp_path, banco)
    monkeypatch.setenv("SISAB_DUCKDB_PATH", str(banco))
    client = TestClient(app)
    dados = client.get("/producao/indicadores", params={"tipo": "atendimento_individual"}).json()
    assert dados["total"] == 14
    assert dados["demografia"] == [{"faixa_etaria": "30-49", "sexo": "F", "valor": 8}, {"faixa_etaria": "30-49", "sexo": "M", "valor": 2}]
    filtrado = client.get("/producao/indicadores", params={"tipo": "atendimento_individual", "municipio": "250750"}).json()
    assert filtrado["demografia"][0]["valor"] == 5
