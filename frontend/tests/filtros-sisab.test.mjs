import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const fonte = await readFile(new URL("../src/components/filters/FiltrosSisabAvancados.tsx", import.meta.url), "utf8");
const compilado = ts.transpileModule(fonte, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
  .replace(/from "(react\/jsx-runtime)"/g, (_, modulo) => `from ${JSON.stringify(pathToFileURL(require.resolve(modulo)).href)}`);
const { FiltrosSisabAvancados } = await import(`data:text/javascript;base64,${Buffer.from(compilado).toString("base64")}`);
const filtros = { tipo: "atendimento_individual", inicio: "", fim: "", municipio: "", categoria: "", sexo: "", faixa_etaria: "" };
const meta = { fonte: "SISAB", uf: "PB", competencias: [], tipos: [], categorias: [], sexos: [], faixas_etarias: [], municipios: [] };

test("Filtros da main permanecem visíveis quando dimensões estão ausentes", () => {
  const html = renderToStaticMarkup(FiltrosSisabAvancados({ meta, filtros, onChange() {} }));
  assert.match(html, /Capítulos CID-10/);
  assert.match(html, /Grupos prioritários/);
  assert.match(html, /Masculino/);
  assert.match(html, /0-14/);
  assert.match(html, /Caráter do atendimento/);
  assert.match(html, /Complexidade/);
  assert.match(html, /<fieldset class="sisab-opcoes" disabled=""/);
  assert.match(html, /filtro por grupos CID-10 não é suportado/);
});

test("Dimensões SISAB presentes ficam selecionáveis", () => {
  const html = renderToStaticMarkup(FiltrosSisabAvancados({ meta: { ...meta, sexos: ["F"], faixas_etarias: ["30-49"], categorias: ["Consultas"] }, filtros, onChange() {} }));
  assert.match(html, /<input type="checkbox"\/>F/);
  assert.match(html, /<input type="checkbox"\/>30-49/);
  assert.match(html, /<option>Consultas<\/option>/);
});