// Gera indicadores.json (ROE, margens, dívida...) de todas as empresas da B3 a partir dos dados abertos da CVM.
// Roda sozinho no GitHub Actions (ver .github/workflows/atualizar.yml) ou na mão: `npm install && npm run build`.
import { unzipSync } from 'fflate';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BASE = 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC';
const dec = new TextDecoder('windows-1252');

// ---------- CSV ----------
function splitLine(line, d = ';') {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length);
  if (!lines.length) return [];
  const head = splitLine(lines[0]).map((h) => h.trim().replace(/^﻿/, '').toUpperCase());
  return lines.slice(1).map((l) => { const c = splitLine(l); const o = {}; head.forEach((h, i) => { o[h] = (c[i] ?? '').trim(); }); return o; });
}
const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const scale = (r) => (/MIL/i.test(r.ESCALA_MOEDA || '') ? 1000 : 1);

// ---------- download ----------
export async function download(url) {
  const res = await fetch(url);
  if (!res.ok) { const e = new Error(`HTTP ${res.status} em ${url}`); e.status = res.status; throw e; }
  return new Uint8Array(await res.arrayBuffer());
}
function zipFiles(buf) {
  const out = {};
  for (const [name, data] of Object.entries(unzipSync(buf))) out[name] = dec.decode(data);
  return out;
}
const pick = (files, re) => { const k = Object.keys(files).find((n) => re.test(n)); return k ? files[k] : null; };

// ---------- cálculo ----------
// Do conjunto de linhas de uma demonstração, devolve Map cnpj → { name, ref, accounts: Map(código → valor em reais) }
function collect(rows, into) {
  const best = new Map(); // cnpj → { ref, versao }
  for (const r of rows) {
    if (!/^.LTIMO$/i.test(r.ORDEM_EXERC || '')) continue; // só o exercício mais recente (ÚLTIMO)
    const key = r.CNPJ_CIA; const ref = r.DT_REFER; const ver = Number(r.VERSAO || 0);
    const b = best.get(key);
    if (!b || ref > b.ref || (ref === b.ref && ver > b.ver)) best.set(key, { ref, ver });
  }
  for (const r of rows) {
    if (!/^.LTIMO$/i.test(r.ORDEM_EXERC || '')) continue;
    const b = best.get(r.CNPJ_CIA);
    if (!b || r.DT_REFER !== b.ref || Number(r.VERSAO || 0) !== b.ver) continue;
    const v = num(r.VL_CONTA); if (v === null) continue;
    let e = into.get(r.CNPJ_CIA);
    if (!e) { e = { name: r.DENOM_CIA, ref: b.ref, accounts: new Map() }; into.set(r.CNPJ_CIA, e); }
    if (b.ref >= e.ref) { e.ref = b.ref; e.accounts.set(r.CD_CONTA, v * scale(r)); }
  }
}

export function computeYear(files) {
  const companies = new Map();
  const dre = pick(files, /_DRE_con_/i) && parseCsv(pick(files, /_DRE_con_/i));
  const bpa = pick(files, /_BPA_con_/i) && parseCsv(pick(files, /_BPA_con_/i));
  const bpp = pick(files, /_BPP_con_/i) && parseCsv(pick(files, /_BPP_con_/i));
  for (const rows of [dre, bpa, bpp]) if (rows) collect(rows, companies);
  // empresas sem demonstração consolidada: usa a individual
  for (const [re, ] of [[/_DRE_ind_/i], [/_BPA_ind_/i], [/_BPP_ind_/i]]) {
    const t = pick(files, re); if (!t) continue;
    const tmp = new Map(); collect(parseCsv(t), tmp);
    for (const [k, v] of tmp) if (!companies.has(k)) companies.set(k, v);
    for (const [k, v] of tmp) { const c = companies.get(k); for (const [a, x] of v.accounts) if (!c.accounts.has(a)) c.accounts.set(a, x); }
  }
  const shares = new Map();
  const cap = pick(files, /composicao_capital/i);
  if (cap) {
    const rows = parseCsv(cap); const bestRef = new Map();
    for (const r of rows) { const b = bestRef.get(r.CNPJ_CIA); const k = r.DT_REFER + String(r.VERSAO || 0).padStart(4, '0'); if (!b || k > b.k) bestRef.set(r.CNPJ_CIA, { k, r }); }
    for (const [cnpj, { r }] of bestRef) {
      const total = num(r.QT_ACAO_TOTAL_CAPITAL_INTEGR) ?? ((num(r.QT_ACAO_ORDINARIA_CAPITAL_INTEGR) || 0) + (num(r.QT_ACAO_PREF_CAPITAL_INTEGR) || 0));
      const tes = num(r.QT_ACAO_TOTAL_TESOURO) || 0;
      if (total) shares.set(cnpj, total - tes);
    }
  }
  const out = new Map();
  for (const [cnpj, c] of companies) {
    const a = c.accounts; const g = (k) => (a.has(k) ? a.get(k) : null);
    const revenue = g('3.01'); const ebit = g('3.05'); const net = g('3.11');
    const equity = g('2.03'); const assets = g('1');
    const debt = (g('2.01.04') || 0) + (g('2.02.01') || 0);
    const cash = (g('1.01.01') || 0) + (g('1.01.02') || 0);
    const ratio = (x, y) => (x !== null && y !== null && y !== 0 ? Math.round((x / y) * 10000) / 100 : null); // em %
    out.set(cnpj, {
      name: c.name, ref_date: c.ref, revenue, ebit, net_income: net, equity, assets, gross_debt: debt || null, cash: cash || null,
      net_debt: debt || cash ? debt - cash : null, shares: shares.get(cnpj) ?? null,
      roe: ratio(net, equity), roa: ratio(net, assets), net_margin: ratio(net, revenue), ebit_margin: ratio(ebit, revenue),
      net_debt_equity: equity ? Math.round(((debt - cash) / equity) * 100) / 100 : null,
    });
  }
  return out;
}

// cnpj → [tickers]
export function tickersFromFca(files) {
  const t = pick(files, /valor_mobiliario/i); const map = new Map();
  if (!t) return map;
  for (const r of parseCsv(t)) {
    const code = r.CODIGO_NEGOCIACAO || ''; if (!code || (r.DATA_FIM_NEGOCIACAO || '').length) continue;
    const cnpj = r.CNPJ_COMPANHIA || r.CNPJ_CIA; if (!cnpj) continue;
    for (const c of code.toUpperCase().split(/[,;\s]+/)) {
      if (!/^[A-Z]{4}\d{1,2}$/.test(c)) continue;
      if (!map.has(cnpj)) map.set(cnpj, new Set());
      map.get(cnpj).add(c);
    }
  }
  return map;
}

export async function build({ year = new Date().getFullYear(), get = download, log = console.log } = {}) {
  // O balanço anual de um ano sai no ano seguinte: tenta o ano passado e o retrasado, e usa o mais novo de cada empresa.
  const result = new Map(); const used = [];
  for (const y of [year - 1, year - 2]) {
    try {
      const data = computeYear(zipFiles(await get(`${BASE}/DFP/DADOS/dfp_cia_aberta_${y}.zip`)));
      used.push(y); log(`DFP ${y}: ${data.size} empresas`);
      for (const [k, v] of data) if (!result.has(k)) result.set(k, { ...v, fiscal_year: y });
    } catch (e) { log(`DFP ${y}: ${e.message}`); }
  }
  if (!result.size) throw new Error('Não consegui baixar nenhum balanço da CVM.');
  let tickers = new Map();
  for (const y of [year, year - 1, year - 2]) {
    try { tickers = tickersFromFca(zipFiles(await get(`${BASE}/FCA/DADOS/fca_cia_aberta_${y}.zip`))); log(`FCA ${y}: ${tickers.size} empresas com código`); if (tickers.size) break; }
    catch (e) { log(`FCA ${y}: ${e.message}`); }
  }
  if (!tickers.size) throw new Error('Não consegui os códigos de negociação (FCA) da CVM.');
  const items = [];
  for (const [cnpj, set] of tickers) {
    const d = result.get(cnpj); if (!d) continue;
    for (const ticker of [...set].sort()) items.push({ ticker, cnpj, ...d });
  }
  items.sort((a, b) => a.ticker.localeCompare(b.ticker));
  return { updated_at: new Date().toISOString(), source: 'CVM – Dados Abertos (DFP anual, FCA)', note: 'Valores em reais; indicadores em %. Baseado no último balanço anual (DFP).', years: used, count: items.length, items };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  build().then((out) => { writeFileSync('indicadores.json', JSON.stringify(out)); console.log(`indicadores.json: ${out.count} ativos`); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
