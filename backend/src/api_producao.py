"""Consultas de produção SISAB sobre banco analítico separado, somente leitura."""
from __future__ import annotations

import csv
import io
import os
import re
from pathlib import Path
from typing import Iterator

import duckdb
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response

from src.etl_sisab import TIPOS
from src.dictionary import MUNICIPIOS_IBGE
from src.geo import ler_malha
from src.export import limite_export

router = APIRouter(prefix="/producao", tags=["SISAB produção"])
ROTULOS_TIPO = {
    "atendimento_individual": "Atendimento Individual",
    "atendimento_odontologico": "Atendimento Odontológico",
    "procedimento": "Procedimento",
    "visita_domiciliar": "Visita Domiciliar",
}
FILTRO_CATEGORIA_REAL = " AND NOT (" + " OR ".join(
    f"(tipo_producao = '{tipo}' AND categoria = '{rotulo}')"
    for tipo, rotulo in ROTULOS_TIPO.items()
) + ")"


def get_sisab_db() -> Iterator[duckdb.DuckDBPyConnection]:
    caminho = Path(os.getenv("SISAB_DUCKDB_PATH", "./data/sisab_producao.duckdb"))
    if not caminho.is_file():
        raise HTTPException(503, "Base SISAB indisponível. Execute o ETL SISAB.")
    try:
        con = duckdb.connect(str(caminho), read_only=True)
    except duckdb.Error as exc:
        raise HTTPException(503, "Não foi possível abrir a base SISAB.") from exc
    try:
        yield con
    finally:
        con.close()


def filtros(tipo: str, inicio: str = "", fim: str = "", municipio: str = "", categoria: str = "", sexo: str = "", faixa_etaria: str = ""):
    if tipo not in TIPOS:
        raise HTTPException(422, "Selecione um tipo de produção SISAB válido.")
    for valor in (inicio, fim):
        if valor and not re.fullmatch(r"2026(0[1-9]|1[0-2])", valor):
            raise HTTPException(422, "Competência deve ser AAAAMM em 2026.")
    if inicio and fim and inicio > fim:
        raise HTTPException(422, "Competência inicial posterior à final.")
    if municipio and (municipio not in MUNICIPIOS_IBGE or not MUNICIPIOS_IBGE[municipio].endswith(" - PB")):
        raise HTTPException(422, "Município inválido para PB.")
    condicoes, parametros = ["tipo_producao = ?"], [tipo]
    for coluna, operador, valor in (("competencia", ">=", inicio), ("competencia", "<=", fim), ("ibge", "=", municipio), ("categoria", "=", categoria), ("sexo", "=", sexo), ("faixa_etaria", "=", faixa_etaria)):
        if valor:
            condicoes.append(f"{coluna} {operador} ?")
            parametros.append(valor)
    return " AND ".join(condicoes), parametros


@router.get("/meta/filtros")
def meta(db=Depends(get_sisab_db)):
    def valores(coluna):
        return [linha[0] for linha in db.execute(f"SELECT DISTINCT {coluna} FROM sisab_producao WHERE {coluna} <> '' ORDER BY 1").fetchall()]
    categorias = [linha[0] for linha in db.execute(f"SELECT DISTINCT categoria FROM sisab_producao WHERE categoria <> ''{FILTRO_CATEGORIA_REAL} ORDER BY 1").fetchall()]
    return {"fonte": "SISAB - arquivo CSV", "uf": "PB", "competencias": valores("competencia"),
            "tipos": valores("tipo_producao"), "categorias": categorias, "sexos": valores("sexo"),
            "faixas_etarias": valores("faixa_etaria"),
            "municipios": [{"codigo": linha[0], "nome": linha[1]} for linha in db.execute("SELECT DISTINCT ibge, municipio FROM sisab_producao ORDER BY municipio").fetchall()]}


@router.get("/indicadores")
def indicadores(f=Depends(filtros), db=Depends(get_sisab_db)):
    where, params = f
    total, municipios, competencias = db.execute(f"SELECT sum(valor), count(DISTINCT ibge), count(DISTINCT competencia) FROM sisab_producao WHERE {where}", params).fetchone()
    serie = db.execute(f"SELECT competencia, sum(valor) FROM sisab_producao WHERE {where} GROUP BY 1 ORDER BY 1", params).fetchall()
    territorios = db.execute(f"SELECT ibge, municipio, sum(valor) FROM sisab_producao WHERE {where} GROUP BY 1, 2 ORDER BY 3 DESC, 2", params).fetchall()
    categorias = db.execute(f"SELECT categoria, sum(valor) FROM sisab_producao WHERE {where} AND categoria <> ''{FILTRO_CATEGORIA_REAL} GROUP BY 1 ORDER BY 2 DESC, 1", params).fetchall()
    demografia = db.execute(f"SELECT faixa_etaria, sexo, sum(valor) FROM sisab_producao WHERE {where} AND faixa_etaria <> '' AND sexo <> '' GROUP BY 1, 2 ORDER BY 1, 2", params).fetchall()
    return {"total": total, "municipios": municipios, "competencias": competencias,
            "serie": [{"competencia": linha[0], "valor": linha[1]} for linha in serie],
            "territorios": [{"codigo": linha[0], "nome": linha[1], "valor": linha[2]} for linha in territorios],
            "categorias": [{"nome": linha[0], "valor": linha[1]} for linha in categorias],
            "demografia": [{"faixa_etaria": linha[0], "sexo": linha[1], "valor": linha[2]} for linha in demografia]}


@router.get("/export.csv")
def exportar(f=Depends(filtros), db=Depends(get_sisab_db)):
    where, params = f
    total = db.execute(f"SELECT count(*) FROM sisab_producao WHERE {where}", params).fetchone()[0]
    if total > limite_export():
        raise HTTPException(413, "O resultado excede o limite de exportação; refine os filtros.")
    cursor = db.execute(f"SELECT competencia, uf, ibge, municipio, tipo_producao, categoria, valor, sexo, faixa_etaria FROM sisab_producao WHERE {where} ORDER BY competencia, ibge", params)
    saida = io.StringIO(newline="")
    escritor = csv.writer(saida)
    escritor.writerow([coluna[0] for coluna in cursor.description])
    for linha in cursor.fetchall():
        escritor.writerow(["'" + valor if isinstance(valor, str) and valor.lstrip().startswith(("=", "+", "-", "@")) else valor for valor in linha])
    return Response(content="\ufeff" + saida.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="sisab_producao.csv"'})


@router.get("/geojson")
def geojson():
    conteudo = ler_malha("PB")
    if conteudo is None:
        raise HTTPException(404, "Malha geográfica PB indisponível no cache.")
    return Response(content=conteudo, media_type="application/geo+json")
