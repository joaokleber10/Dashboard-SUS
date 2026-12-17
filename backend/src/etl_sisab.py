"""Importa CSV normalizado SISAB 2026 de PB em Parquet e DuckDB separados."""
from __future__ import annotations

import argparse
import csv
import io
import os
import re
import math
import shutil
from decimal import Decimal, InvalidOperation
from pathlib import Path
from uuid import uuid4

import duckdb
import pandas as pd

from src.dictionary import MUNICIPIOS_IBGE, uf_valida
from src import geo

COLUNAS = ("competencia", "uf", "ibge", "tipo_producao", "categoria", "valor")
OPCIONAIS = ("sexo", "faixa_etaria")
TIPOS = {"atendimento_individual", "atendimento_odontologico", "procedimento", "visita_domiciliar", "ciap_cid"}
MESES = {nome: f"{numero:02d}" for numero, nome in enumerate(("JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"), 1)}
TIPOS_RELATORIO = {"Atendimento Individual": "atendimento_individual", "Atendimento Odontológico": "atendimento_odontologico", "Procedimento": "procedimento", "Visita Domiciliar": "visita_domiciliar"}


def ler_relatorio_oficial(caminho: Path, texto: str) -> pd.DataFrame:
    linhas = list(csv.reader(io.StringIO(texto), delimiter=";"))
    cabecalho_indice = next((indice for indice, linha in enumerate(linhas) if len(linha) >= 4 and [celula.strip().lower() for celula in linha[:3]] == ["uf", "ibge", "municipio"]), None)
    if cabecalho_indice is None:
        raise ValueError(f"{caminho.name}: cabeçalho do relatório SISAB não reconhecido")
    descricao = "\n".join(";".join(linha) for linha in linhas[:cabecalho_indice])
    tipo_match = re.search(r"(?m)^Tipo de Produção:\s*(.*?)\.\s*$", descricao)
    estado_match = re.search(r"(?m)^Estado:\s*(.*?)\.\s*$", descricao)
    tipo = TIPOS_RELATORIO.get(tipo_match.group(1).strip()) if tipo_match else None
    competencia_match = re.search(r"(?m)^Competência:\s*([A-Z]{3}/2026)\.\s*$", descricao)
    if not tipo or not estado_match or estado_match.group(1).strip() != "PB" or not competencia_match:
        raise ValueError(f"{caminho.name}: relatório deve declarar estado PB e um tipo de produção reconhecido")
    colunas_mes = [(indice, re.fullmatch(r"(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)/2026", coluna.strip().upper())) for indice, coluna in enumerate(linhas[cabecalho_indice][3:], start=3) if coluna.strip()]
    if not colunas_mes or any(not mes for _, mes in colunas_mes):
        raise ValueError(f"{caminho.name}: o relatório precisa conter apenas competências mensais de 2026")
    if len(colunas_mes) != 1 or colunas_mes[0][1].group(0) != competencia_match.group(1):
        raise ValueError(f"{caminho.name}: a competência deve corresponder à coluna do relatório")
    for linha in descricao.splitlines():
        if ":" in linha and not linha.startswith(("Competência:", "Estado:", "Tipo de Produção:")):
            raise ValueError(f"{caminho.name}: filtros adicionais do relatório ainda não são suportados")
    registros = []
    for linha in linhas[cabecalho_indice + 1:]:
        if not linha or not any(celula.strip() for celula in linha):
            continue
        if linha[0].startswith(("Fonte:", "Dado gerado em:")):
            continue
        if len(linha) < 3 or linha[0].strip().upper() != "PB":
            raise ValueError(f"{caminho.name}: linha não reconhecida no relatório SISAB")
        for indice, mes in colunas_mes:
            valor = linha[indice].strip() if indice < len(linha) else ""
            if not re.fullmatch(r"(?:\d{1,3}(?:\.\d{3})+|\d+)", valor):
                raise ValueError(f"{caminho.name}: valor de produção inválido ou ausente")
            # O relatório oficial soma por município e tipo; o nome do tipo não é uma categoria.
            registros.append({"competencia": "2026" + MESES[mes.group(1)], "uf": "PB", "ibge": linha[1], "tipo_producao": tipo, "categoria": "", "valor": valor.replace(".", ""), "sexo": "", "faixa_etaria": ""})
    return pd.DataFrame(registros, columns=[*COLUNAS, *OPCIONAIS])


def ler_csv(caminho: Path) -> pd.DataFrame:
    bruto = caminho.read_bytes()
    try:
        texto = bruto.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = bruto.decode("latin-1")
    relatorio_oficial = texto.lstrip().startswith("Secretaria de Atenção Primária")
    if relatorio_oficial:
        dados = ler_relatorio_oficial(caminho, texto)
    else:
        dados = pd.read_csv(io.StringIO(texto), sep=None, engine="python", dtype=str, keep_default_na=False)
    dados.columns = [str(coluna).strip().lower() for coluna in dados.columns]
    faltantes = set(COLUNAS) - set(dados.columns)
    if faltantes:
        raise ValueError(f"{caminho.name}: colunas obrigatórias ausentes: {', '.join(sorted(faltantes))}")
    for coluna in OPCIONAIS:
        if coluna not in dados:
            dados[coluna] = ""
    resultado = []
    for numero, linha in enumerate(dados.to_dict("records"), start=2):
        uf = linha["uf"].strip().upper()
        if not uf_valida(uf):
            raise ValueError(f"{caminho.name}:{numero}: UF inválida")
        if uf != "PB":
            continue
        competencia = linha["competencia"].strip().replace("-", "")
        ibge = linha["ibge"].strip()
        codigo = ibge[:6] if re.fullmatch(r"\d{6,7}", ibge) else ""
        if len(ibge) == 7:
            soma = sum(sum(divmod(int(digito) * (2 if indice % 2 == 0 else 1), 10)) for indice, digito in enumerate(reversed(ibge[:6])))
            if int(ibge[-1]) != (10 - soma % 10) % 10:
                codigo = ""
        tipo = linha["tipo_producao"].strip()
        categoria = linha["categoria"].strip()
        try:
            valor = Decimal(linha["valor"].strip().replace(",", "."))
        except InvalidOperation:
            raise ValueError(f"{caminho.name}:{numero}: valor inválido") from None
        if not re.fullmatch(r"2026(0[1-9]|1[0-2])", competencia):
            raise ValueError(f"{caminho.name}:{numero}: competência deve ser de 2026 (AAAAMM)")
        if not codigo.startswith("25") or codigo not in MUNICIPIOS_IBGE or not MUNICIPIOS_IBGE[codigo].endswith(" - PB"):
            raise ValueError(f"{caminho.name}:{numero}: município IBGE inválido para PB")
        if tipo not in TIPOS or (not categoria and not relatorio_oficial) or not valor.is_finite() or valor < 0 or not math.isfinite(float(valor)):
            raise ValueError(f"{caminho.name}:{numero}: tipo, categoria ou valor inválido")
        resultado.append({"competencia": competencia, "uf": "PB", "ibge": codigo,
                          "municipio": MUNICIPIOS_IBGE[codigo].removesuffix(" - PB"),
                          "tipo_producao": tipo, "categoria": categoria, "valor": float(valor),
                          "sexo": linha["sexo"].strip(), "faixa_etaria": linha["faixa_etaria"].strip()})
    return pd.DataFrame(resultado, columns=["competencia", "uf", "ibge", "municipio", "tipo_producao", "categoria", "valor", "sexo", "faixa_etaria"])


def executar(entrada: Path, data_dir: Path, banco: Path) -> int:
    arquivos = [entrada] if entrada.is_file() and entrada.suffix.lower() == ".csv" else sorted(entrada.glob("*.csv"))
    if not arquivos:
        raise ValueError(f"Nenhum CSV encontrado em {entrada}")
    dados = pd.concat([ler_csv(arquivo) for arquivo in arquivos], ignore_index=True)
    if dados.empty:
        raise ValueError("Nenhum registro de PB disponível nos arquivos")
    chaves = ["competencia", "ibge", "tipo_producao", "categoria", "sexo", "faixa_etaria"]
    if dados.duplicated(chaves).any():
        raise ValueError("Registros duplicados para a mesma competência, município e dimensões; revise os arquivos de entrada")
    pasta = data_dir / "processed" / "sisab"
    pasta.mkdir(parents=True, exist_ok=True)
    banco.parent.mkdir(parents=True, exist_ok=True)
    parquet = pasta / "producao_2026_pb.parquet"
    identificador = uuid4().hex
    temporario = pasta / f"producao_2026_pb.{identificador}.tmp.parquet"
    banco_tmp = banco.with_name(f".{banco.name}.{identificador}.tmp")
    try:
        dados.to_parquet(temporario, index=False)
        con = duckdb.connect(str(banco_tmp))
        try:
            con.execute("CREATE TABLE sisab_producao AS SELECT * FROM read_parquet(?)", [str(temporario)])
        finally:
            con.close()
        if banco.exists():
            shutil.copy2(banco, banco.with_name(f"{banco.name}.{identificador}.bak"))
        if parquet.exists():
            shutil.copy2(parquet, parquet.with_name(f"{parquet.name}.{identificador}.bak"))
        os.replace(temporario, parquet)
        os.replace(banco_tmp, banco)
    finally:
        temporario.unlink(missing_ok=True)
        banco_tmp.unlink(missing_ok=True)
    return len(dados)


def main() -> None:
    parser = argparse.ArgumentParser(description="Importa CSV normalizado SISAB 2026 para PB")
    parser.add_argument("--entrada", type=Path, default=Path(os.getenv("SISAB_CSV_DIR", "dados-locais/sisab")))
    parser.add_argument("--data-dir", type=Path, default=Path(os.getenv("DATA_DIR", "./data")))
    parser.add_argument("--banco", type=Path, default=Path(os.getenv("SISAB_DUCKDB_PATH", "./data/sisab_producao.duckdb")))
    parser.add_argument("--geo", action="store_true", help="baixa a malha PB caso não esteja em cache")
    args = parser.parse_args()
    print(f"Registros SISAB PB carregados: {executar(args.entrada, args.data_dir, args.banco)}")
    if args.geo:
        print(f"Malha PB: {geo.garantir_malha(args.data_dir / 'geo', 'PB')}")


if __name__ == "__main__":
    main()
