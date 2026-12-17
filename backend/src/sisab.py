"""Autenticação e recebimento de arquivos SISAB, separados da base SIH."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import subprocess
import sys
import threading
import time
from pathlib import Path
from uuid import uuid4
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, Header, HTTPException, Query, Request
from openpyxl import load_workbook
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

router = APIRouter()
MAX_BYTES = 100 * 1024 * 1024
EXTENSOES = {".csv", ".xlsx", ".parquet", ".zip", ".db", ".sqlite", ".duckdb"}
ABAS_SISAB = ("Estabelecimentos", "Equipes", "ACS")
IMPORTACAO_LOCK = threading.Lock()


class Credenciais(BaseModel):
    usuario: str = Field(min_length=1, max_length=200)
    senha: str = Field(min_length=1, max_length=1024)


def configuracao():
    usuario = os.getenv("SISAB_USUARIO", "")
    senha = os.getenv("SISAB_SENHA", "")
    segredo = os.getenv("SISAB_SEGREDO", "")
    if not usuario or not senha or len(segredo.encode("utf-8")) < 32:
        raise HTTPException(status_code=503, detail="Login SISAB não configurado no servidor.")
    return usuario, senha, segredo.encode("utf-8")


@router.post("/auth/login")
def login(credenciais: Credenciais):
    usuario, senha, segredo = configuracao()
    usuario_valido = hmac.compare_digest(credenciais.usuario.encode("utf-8"), usuario.encode("utf-8"))
    senha_valida = hmac.compare_digest(credenciais.senha.encode("utf-8"), senha.encode("utf-8"))
    if not (usuario_valido and senha_valida):
        raise HTTPException(status_code=401, detail="Usuário ou senha inválidos.")
    payload = f"{int(time.time()) + 3600}.{secrets.token_hex(16)}"
    assinatura = hmac.new(segredo, payload.encode("ascii"), hashlib.sha256).hexdigest()
    return {"token": f"{payload}.{assinatura}", "expira_em": 3600}


def verificar_token(authorization: str | None):
    _, _, segredo = configuracao()
    try:
        esquema, token = (authorization or "").split(" ", 1)
        expira, nonce, assinatura = token.split(".")
        payload = f"{expira}.{nonce}"
        esperado = hmac.new(segredo, payload.encode("ascii"), hashlib.sha256).hexdigest()
        if esquema.lower() != "bearer" or int(expira) <= time.time() or not hmac.compare_digest(assinatura.encode("ascii"), esperado.encode("ascii")):
            raise ValueError
    except (ValueError, UnicodeEncodeError):
        raise HTTPException(status_code=401, detail="Sessão inválida ou expirada.") from None


def importar_csv(caminho: Path) -> int:
    with IMPORTACAO_LOCK:
        try:
            resultado = subprocess.run([sys.executable, "-m", "src.etl_sisab", "--entrada", str(caminho)], capture_output=True, text=True, timeout=300, check=False)
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(status_code=503, detail="A importação excedeu o tempo permitido.") from exc
        if resultado.returncode:
            detalhe = resultado.stderr.strip().splitlines()
            mensagem = detalhe[-1].removeprefix("ValueError: ") if detalhe and detalhe[-1].startswith("ValueError: ") else "Não foi possível importar o CSV. Verifique o formato."
            raise HTTPException(status_code=422, detail=mensagem)
        try:
            return int(resultado.stdout.strip().split(":")[-1])
        except ValueError as exc:
            raise HTTPException(status_code=500, detail="Não foi possível confirmar o resultado da importação.") from exc


@router.post("/sisab/arquivos", status_code=201)
async def enviar_sisab(request: Request, nome: str = Query(max_length=255), authorization: str | None = Header(default=None)):
    verificar_token(authorization)
    extensao = Path(nome).suffix.lower()
    if extensao not in EXTENSOES:
        raise HTTPException(status_code=400, detail="Formato de arquivo não permitido.")
    pasta = Path(os.getenv("SISAB_DIRETORIO", "data/sisab"))
    pasta.mkdir(parents=True, exist_ok=True, mode=0o700)
    destino = pasta / f"{uuid4().hex}{extensao}"
    tamanho = 0
    try:
        with os.fdopen(os.open(destino, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as arquivo:
            async for bloco in request.stream():
                tamanho += len(bloco)
                if tamanho > MAX_BYTES:
                    raise HTTPException(status_code=413, detail="Arquivo excede o limite de 100 MB.")
                arquivo.write(bloco)
        if tamanho == 0:
            raise HTTPException(status_code=400, detail="Arquivo vazio.")
    except BaseException:
        destino.unlink(missing_ok=True)
        raise
    if extensao == ".csv":
        registros = await run_in_threadpool(importar_csv, destino)
        return {"id": destino.stem, "tamanho": tamanho, "formato": extensao[1:], "importado": True, "registros": registros}
    return {"id": destino.stem, "tamanho": tamanho, "formato": extensao[1:], "importado": False,
            "motivo": "Arquivo armazenado, mas somente CSVs SISAB compatíveis atualizam o painel de produção."}


@router.get("/sisab/resumo")
def resumo_sisab(authorization: str | None = Header(default=None)):
    verificar_token(authorization)
    pasta = Path(os.getenv("SISAB_DIRETORIO", "data/sisab"))
    arquivos = [arquivo for arquivo in pasta.iterdir() if arquivo.is_file() and arquivo.suffix.lower() in EXTENSOES] if pasta.is_dir() else []
    if not arquivos:
        return {"disponivel": False}
    arquivo = max(arquivos, key=lambda item: item.stat().st_mtime_ns)
    if arquivo.suffix.lower() != ".xlsx":
        return {"disponivel": False, "motivo": "A visualização agregada está disponível para planilhas XLSX de estabelecimentos, equipes e ACS."}
    try:
        with ZipFile(arquivo) as compactado:
            if sum(item.file_size for item in compactado.infolist()) > 100 * 1024 * 1024:
                raise ValueError("Planilha descompactada excede o limite permitido.")
        planilha = load_workbook(arquivo, read_only=True, data_only=True, keep_links=False)
        try:
            if not all(aba in planilha.sheetnames for aba in ABAS_SISAB):
                raise ValueError("A planilha precisa conter as abas Estabelecimentos, Equipes e ACS.")
            totais = {}
            for aba in ABAS_SISAB:
                linhas = planilha[aba].iter_rows(values_only=True)
                cabecalho = next(linhas, ())
                if not cabecalho or str(cabecalho[0]).strip() != "Comp. CNES" or "Município" not in cabecalho:
                    raise ValueError("A estrutura da planilha SISAB não é reconhecida.")
                total = 0
                for linha in linhas:
                    if linha and linha[0] is not None:
                        total += 1
                        if total > 200000:
                            raise ValueError("A aba excede o limite de registros permitido.")
                totais[aba.lower()] = total
        finally:
            planilha.close()
    except (BadZipFile, OSError, ValueError, KeyError) as exc:
        return {"disponivel": False, "motivo": str(exc) if isinstance(exc, ValueError) else "Não foi possível ler a planilha XLSX."}
    return {"disponivel": True, "id": arquivo.stem, "totais": totais}