# central-indicadores

Gera o arquivo `indicadores.json` (ROE, margens, dívida, lucro...) de todas as empresas da B3 usando os dados abertos da CVM.
O app Central lê esse arquivo na aba Investir › Buscar › Indicadores.

## Passo a passo (uma vez só)
1. Entre em github.com e crie um repositório **público** chamado `central-indicadores` (sem README, vazio).
   - Precisa ser público para o app conseguir baixar o arquivo sem senha.
2. Coloque nele estes arquivos, mantendo as pastas: `package.json`, `build.mjs`, `test.mjs`, `.github/workflows/atualizar.yml`.
   - Mais fácil: no repositório vazio clique em "uploading an existing file" e arraste tudo (a pasta `.github` também).
3. Vá em **Settings › Actions › General › Workflow permissions**, marque **Read and write permissions** e salve.
4. Vá na aba **Actions**, escolha **Atualizar indicadores** e clique em **Run workflow**. Leva alguns minutos.
5. Quando ficar verde, o repositório ganha o arquivo `indicadores.json`.
   O endereço dele é `https://raw.githubusercontent.com/SEU_USUARIO/central-indicadores/main/indicadores.json`.
6. No app: Ajustes › Indicadores (CVM) e cole esse endereço (se seu usuário for `fernandohoffmann` e o repositório `central-indicadores`, já vem preenchido).

Depois disso atualiza sozinho toda segunda-feira. Para forçar, repita o passo 4.

## Rodar no computador (opcional)
`npm install` e `npm run build` geram o `indicadores.json` na pasta. `npm test` roda um teste com dados fictícios.

## O que o arquivo contém
Por código de negociação: receita, EBIT, lucro líquido, patrimônio líquido, ativo, dívida bruta, caixa, ROE, ROA, margem líquida, margem EBIT e dívida líquida/PL.
Baseado no último balanço anual (DFP) da CVM. P/L e P/VP o app calcula com o valor de mercado da brapi.
Bancos e seguradoras têm demonstrações em outro formato: alguns campos (dívida, margem EBIT) podem sair vazios ou pouco comparáveis.
