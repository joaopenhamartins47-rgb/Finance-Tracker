# Plano de refatoração do frontend do Finance Tracker

**Objetivo** — Substituir a interface Streamlit por uma aplicação responsiva em HTML5, CSS3 e JavaScript modular que demonstre os fluxos do FastAPI em um projeto de portfólio.

**Arquitetura proposta** — O FastAPI entrega a página em `/app` e os arquivos estáticos em `/app/assets/`. O navegador usa `fetch` com caminhos relativos para consumir a API na mesma origem. A navegação usa links com fragmentos e mantém o histórico do navegador, com um módulo JavaScript por área funcional.

## Diagnóstico

- `UI/app.py` controla login, cadastro, sessão e a navegação para Dashboard, Transações, Importar CSV, Contas e Categorias e Meu Perfil. `UI/api_client.py` encapsula as requisições com `requests` e usa um endereço local fixo.
- `UI/views/dashboard.py` calcula métricas com pandas e produz cinco gráficos com Plotly. A análise financeira usa o tipo da conta para interpretar o sinal do valor. A comparação mensal usa os dois meses mais recentes que contêm transações.
- O formulário de transação manual em `UI/views/transactions.py` omite `transaction_date`. O campo é obrigatório em `CreateTransactionRequest`.
- `services/service_classification.py` usa expressões regulares e palavras-chave. A nova interface chamará esse fluxo de “Classificação automática”. Machine learning e integração com LLM permanecem no roadmap do projeto.
- Os routers declaram 22 operações em 12 caminhos. `CategoriesResponse` expõe `id`, `user_id` e `name`. As regras de proteção de categorias padrão e de exclusão permanecem no backend. O campo `exclude_from_reports` existe no modelo do banco, mas o dashboard atual e o contrato de categorias não o usam.

## Decisões de arquitetura e design

Uma página com seções compartilha navegação e sessão entre as telas. Páginas HTML independentes ofereceriam endereços distintos e carregamento por documento, com mais trabalho para manter o menu, as mensagens e o estado de autenticação coerentes. A proposta usa uma página e módulos por área, com endereços como `/app#transacoes`.

A proposta visual segue a orientação da frontend-skill para aplicações operacionais. O Dashboard abre com o saldo, indicadores e fluxo de caixa. As análises detalhadas aparecem abaixo, agrupadas por assunto. A interface usa superfícies claras, uma cor de destaque, tipografia legível, divisórias e espaço entre seções. Em telas estreitas, a navegação fica recolhível, os gráficos se empilham e as tabelas mantêm a rolagem na própria região. Os estados de ação têm texto, foco visível e transições curtas que respeitam a preferência por movimento reduzido.

- `UI/web/index.html` contém a estrutura semântica, a navegação e as seções. `UI/web/assets/css/` reúne variáveis, estilos de base, layout e componentes de uso recorrente.
- `UI/web/assets/js/` contém `app.js`, `api.js`, `auth.js`, `dashboard.js`, `dashboard-data.js`, `transactions.js`, `import-csv.js`, `accounts-categories.js`, `profile.js` e utilitários compartilhados de formatação e interface quando houver reutilização. O cálculo dos indicadores fica em funções testáveis, separado do DOM e do Chart.js.
- `UI/web/assets/vendor/` guarda a distribuição oficial do Chart.js e os SVGs Lucide utilizados, com versões fixadas e licenças. O Chart.js é carregado ao abrir o Dashboard. Os ícones decorativos ficam ocultos para leitores de tela, e ações que usam apenas um ícone recebem nome acessível.
- `main.py` ganha apenas a configuração de entrega da página e dos arquivos estáticos. `pyproject.toml`, `uv.lock` e `README.md` acompanham a remoção da interface antiga e a execução em um só processo. Playwright para Python fica nas dependências de desenvolvimento. A aplicação usa Python e arquivos estáticos, sem Node.js, gerenciador de pacotes JavaScript ou build.
- O JavaScript usa funções curtas, nomes descritivos e controle de fluxo explícito. O `return` fica fora dos laços, e `break` é reservado para `switch`.

## Plano de execução

1. **Registrar a API e montar a interface base.** Gerar a referência de `app.openapi()` com o ambiente Python funcional e compará-la depois da migração. Servir `/app` e os assets, montar o menu e criar estados comuns de carregamento, vazio, sucesso e erro. Validar o carregamento da página e dos assets junto com `/docs` e `/openapi.json`.
2. **Migrar autenticação e perfil.** Centralizar o Bearer token no cliente Fetch. Usar `URLSearchParams` no login, JSON no cadastro e nas atualizações de perfil e `FormData` na importação. Manter a sessão na aba com `sessionStorage`, limpar ao sair e tratar expiração em requisições autenticadas. Distinguir token inválido de senha atual incorreta na troca de senha, pois ambos podem retornar `401`. Tratar erros de validação `422` e respostas `204` vazias. Validar cadastro, login, recarga, logout, edição de perfil e senha.
3. **Migrar transações, contas, categorias e CSV.** Manter a busca por descrição, o lançamento manual, a troca de categoria, a exclusão e a classificação em lote. Enviar a data obrigatória no lançamento e usar IDs nos seletores. Replicar as operações que a interface já oferece para contas e categorias, com confirmação para exclusões e atenção ao efeito em cascata das contas. Pré-visualizar até cinco registros do CSV no navegador, incluindo campos entre aspas, e enviar o arquivo original com `account_id` e `file`. Exibir os contadores `importadas`, `duplicadas` e `classificadas` retornados pela API. Renderizar valores informados pelo usuário como texto e bloquear envios duplicados enquanto o pedido estiver em andamento.
4. **Migrar o Dashboard e conferir os cálculos.** Preservar receita, despesa, saldo, taxa de poupança, insights, estatísticas, comparativo mensal, top 5 e tabela pesquisável e ordenável. Recriar os cinco gráficos de fluxo de caixa, volume diário, despesas por categoria, movimento por conta e classificação. Usar centavos nas agregações, formatação `pt-BR` e dados em tabela ou resumo textual para acesso às informações dos gráficos. Conferir o sinal invertido entre conta corrente e cartão, valores zero, meses com lacunas e categorias ausentes. Atualizar os indicadores após mudanças nos dados e liberar instâncias dos gráficos quando o canvas for reutilizado.
5. **Validar e concluir a migração.** Rodar Playwright para Python em Chromium em desktop, tablet e celular, com dados fictícios. Cobrir navegação por teclado, foco em formulários e diálogos, viewport estreito, erros de API, sessão expirada e estados vazios. Capturar e inspecionar cada tela em desktop e celular. Validar os payloads com respostas controladas e rodar pelo menos cadastro, login, lançamento manual, importação repetida e recategorização contra FastAPI e PostgreSQL de teste. Comparar o OpenAPI, remover Streamlit e Plotly, manter pandas para o CSV do backend e atualizar o guia de execução.

## Critérios de aceite

- Os fluxos da interface atual estão acessíveis pelo navegador. O cadastro de transação manual envia a data exigida pela API.
- As operações existentes mantêm seus caminhos, métodos, esquemas, status e comportamento. Os testes incluem a resposta ao tentar alterar categorias padrão, a exclusão em cascata de conta e a deduplicação do CSV.
- Os indicadores conferem com os resultados do Dashboard atual para uma amostra conhecida de contas correntes, cartões e transações em meses distintos. Os cinco gráficos são interativos e os dados principais podem ser lidos sem o canvas.
- O teste visual cobre todas as áreas em desktop e celular, incluindo navegação, foco, mensagens e tabelas. A aplicação pode ser executada pelo FastAPI e os testes pelo Playwright para Python.

## Referências consultadas

- [Frontend Skill publicada pela OpenAI](https://developers.openai.com/blog/designing-delightful-frontends-with-gpt-5-4#bringing-it-all-together-with-the-frontend-skill)
- [Integração do Chart.js](https://github.com/chartjs/Chart.js/blob/master/docs/getting-started/integration.md)
- [SVGs estáticos do Lucide](https://lucide.dev/guide/static/link-as-image)
- [Emulação de dispositivos com Playwright para Python](https://playwright.dev/python/docs/emulation)
