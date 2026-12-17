from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook

from src.app import app
from src import sisab


def test_login_e_envio_protegido(tmp_path, monkeypatch):
    monkeypatch.setenv("SISAB_USUARIO", "admin")
    monkeypatch.setenv("SISAB_SENHA", "senha-de-teste")
    monkeypatch.setenv("SISAB_SEGREDO", "x" * 32)
    monkeypatch.setenv("SISAB_DIRETORIO", str(tmp_path))
    client = TestClient(app)
    assert client.post("/sisab/arquivos?nome=dados.csv", content=b"a,b\n1,2").status_code == 401
    assert client.post("/auth/login", json={"usuario": "admin", "senha": "errada"}).status_code == 401
    resposta = client.post("/auth/login", json={"usuario": "admin", "senha": "senha-de-teste"})
    token = resposta.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/sisab/arquivos?nome=dados.exe", content=b"dados", headers=headers).status_code == 400
    assert client.post("/sisab/arquivos?nome=dados.csv", content=b"", headers=headers).status_code == 400
    resposta = client.post("/sisab/arquivos?nome=../../dados.xlsx", content=b"a,b\n1,2", headers=headers)
    assert resposta.status_code == 201
    arquivos = list(tmp_path.iterdir())
    assert len(arquivos) == 1 and arquivos[0].read_bytes() == b"a,b\n1,2"
    assert arquivos[0].name == f'{resposta.json()["id"]}.xlsx'
    assert resposta.json()["importado"] is False
    assert client.post("/sisab/arquivos?nome=dados.csv", content=b"x", headers={"Authorization": f"Bearer {token}x"}).status_code == 401
    assert client.post("/sisab/arquivos?nome=dados.csv", content=b"x", headers=[(b"authorization", b"Bearer 9999999999.nonce.\xe9")]).status_code == 401


def test_login_sem_configuracao(monkeypatch):
    monkeypatch.delenv("SISAB_USUARIO", raising=False)
    assert TestClient(app).post("/auth/login", json={"usuario": "admin", "senha": "senha"}).status_code == 503


def test_limite_e_sessao_expirada(tmp_path, monkeypatch):
    monkeypatch.setenv("SISAB_USUARIO", "admin")
    monkeypatch.setenv("SISAB_SENHA", "senha")
    monkeypatch.setenv("SISAB_SEGREDO", "x" * 32)
    monkeypatch.setenv("SISAB_DIRETORIO", str(tmp_path))
    monkeypatch.setattr(sisab, "MAX_BYTES", 3)
    client = TestClient(app)
    token = client.post("/auth/login", json={"usuario": "admin", "senha": "senha"}).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/sisab/arquivos?nome=dados.csv", content=b"1234", headers=headers).status_code == 413
    assert list(tmp_path.iterdir()) == []
    monkeypatch.setattr(sisab.time, "time", lambda: 10**12)
    assert client.post("/sisab/arquivos?nome=dados.csv", content=b"123", headers=headers).status_code == 401


def test_resumo_agregado_da_planilha(tmp_path, monkeypatch):
    monkeypatch.setenv("SISAB_USUARIO", "admin")
    monkeypatch.setenv("SISAB_SENHA", "senha")
    monkeypatch.setenv("SISAB_SEGREDO", "x" * 32)
    monkeypatch.setenv("SISAB_DIRETORIO", str(tmp_path))
    client = TestClient(app)
    assert client.get("/sisab/resumo").status_code == 401
    token = client.post("/auth/login", json={"usuario": "admin", "senha": "senha"}).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/sisab/resumo", headers=headers).json() == {"disponivel": False}
    planilha = Workbook()
    planilha.remove(planilha.active)
    for nome in ("Estabelecimentos", "Equipes", "ACS"):
        aba = planilha.create_sheet(nome)
        aba.append(["Comp. CNES", "Município", "CNS"])
        aba.append(["202501", "Patos", "identificador privado"])
        aba.append(["202502", "Patos", "outro identificador"])
    dados = BytesIO()
    planilha.save(dados)
    resposta = client.post("/sisab/arquivos?nome=dados.xlsx", content=dados.getvalue(), headers=headers)
    resumo = client.get("/sisab/resumo", headers=headers).json()
    assert resumo == {"disponivel": True, "id": resposta.json()["id"], "totais": {"estabelecimentos": 2, "equipes": 2, "acs": 2}}
    assert "identificador" not in str(resumo)


def test_upload_csv_importa_no_banco_sisab(tmp_path, monkeypatch):
    monkeypatch.setenv("SISAB_USUARIO", "admin")
    monkeypatch.setenv("SISAB_SENHA", "senha")
    monkeypatch.setenv("SISAB_SEGREDO", "x" * 32)
    monkeypatch.setenv("SISAB_DIRETORIO", str(tmp_path / "uploads"))
    monkeypatch.setenv("DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("SISAB_DUCKDB_PATH", str(tmp_path / "data" / "sisab.duckdb"))
    client = TestClient(app)
    token = client.post("/auth/login", json={"usuario": "admin", "senha": "senha"}).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}
    csv = b"competencia;uf;ibge;tipo_producao;categoria;valor\n202601;PB;250750;atendimento_individual;Atendimentos;42\n"
    resposta = client.post("/sisab/arquivos?nome=producao.csv", content=csv, headers=headers)
    assert resposta.status_code == 201 and resposta.json()["importado"] is True
    assert resposta.json()["registros"] == 1
    assert client.get("/producao/indicadores?tipo=atendimento_individual").json()["total"] == 42
    invalido = client.post("/sisab/arquivos?nome=invalido.csv", content=b"a,b\n1,2", headers=headers)
    assert invalido.status_code == 422
    assert client.get("/producao/indicadores?tipo=atendimento_individual").json()["total"] == 42