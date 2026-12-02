import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import { build } from './build.mjs';

const H = 'CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;GRUPO_DFP;MOEDA;ESCALA_MOEDA;ORDEM_EXERC;DT_FIM_EXERC;CD_CONTA;DS_CONTA;VL_CONTA;ST_CONTA_FIXA';
const row = (cnpj, cod, v, ord = 'ÚLTIMO', ver = 1) => `${cnpj};2025-12-31;${ver};EMPRESA ${cnpj} S.A.;1;DF Consolidado;REAL;MIL;${ord};2025-12-31;${cod};x;${v};S`;
const z = (o) => zipSync(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Buffer.from(v, 'latin1')])));
const dre = [H, row('11', '3.01', 1000, 'ÚLTIMO', 2), row('11', '3.05', 300, 'ÚLTIMO', 2), row('11', '3.11', 150, 'ÚLTIMO', 1), row('11', '3.11', 999, 'PENÚLTIMO', 2), row('11', '3.11', 160, 'ÚLTIMO', 2), row('22', '3.01', 500), row('22', '3.11', -50)].join('\n');
const bpa = [H, row('11', '1', 2000), row('11', '1.01.01', 100), row('11', '1.01.02', 200), row('22', '1', 800)].join('\n');
const bpp = [H, row('11', '2.03', 1000), row('11', '2.01.04', 400), row('11', '2.02.01', 600), row('22', '2.03', 300)].join('\n');
const cap = 'CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;QT_ACAO_ORDINARIA_CAPITAL_INTEGR;QT_ACAO_PREF_CAPITAL_INTEGR;QT_ACAO_TOTAL_CAPITAL_INTEGR;QT_ACAO_TOTAL_TESOURO\n11;2025-12-31;1;E;100;100;200;10';
const fca = 'CNPJ_Companhia;Data_Referencia;Valor_Mobiliario;Codigo_Negociacao;Data_Fim_Negociacao\n11;2025-12-31;Ações;ABCD3, ABCD4;\n22;2025-12-31;Ações;WXYZ3;\n22;2025-12-31;Ações;OLDD3;2020-01-01';
const get = async (url) => {
  if (url.includes('dfp_cia_aberta_2025')) return z({ 'dfp_cia_aberta_DRE_con_2025.csv': dre, 'dfp_cia_aberta_BPA_con_2025.csv': bpa, 'dfp_cia_aberta_BPP_con_2025.csv': bpp, 'dfp_cia_aberta_composicao_capital_2025.csv': cap });
  if (url.includes('fca_cia_aberta_2026')) return z({ 'fca_cia_aberta_valor_mobiliario_2026.csv': fca });
  const e = new Error('HTTP 404'); e.status = 404; throw e;
};
const out = await build({ year: 2026, get, log: () => {} });
assert.equal(out.count, 3);
const a = out.items.find((i) => i.ticker === 'ABCD4');
assert.equal(a.revenue, 1000000); assert.equal(a.net_income, 160000); // versão 2 vale
assert.equal(a.roe, 16); assert.equal(a.net_margin, 16); assert.equal(a.ebit_margin, 30); assert.equal(a.roa, 8);
assert.equal(a.gross_debt, 1000000); assert.equal(a.cash, 300000); assert.equal(a.net_debt, 700000); assert.equal(a.net_debt_equity, 0.7);
assert.equal(a.shares, 190);
assert.ok(out.items.find((i) => i.ticker === 'ABCD3'));
assert.equal(out.items.find((i) => i.ticker === 'WXYZ3').roe, -16.67);
assert.ok(!out.items.find((i) => i.ticker === 'OLDD3'));
console.log('ok – build com dados de teste');
