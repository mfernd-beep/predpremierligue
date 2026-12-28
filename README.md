# Premier League Predictor 2026/2027 — GitHub Actions

## Publicar de raiz, sem terminal

1. Cria um repositório **novo** em https://github.com/new, por exemplo `premier-league-predictor`. Usa a branch `main` e, no plano gratuito, um repositório público. Não inicializes com um README.
2. Extrai este ZIP. No repositório usa **Add file → Upload files**. Carrega os ficheiros e pastas do ZIP, mantendo a estrutura: `index.html`, `src/`, `data/`, `scripts/`, `test/`, `package.json`, `README.md`. A raiz do repositório deve conter o index.html diretamente (sem uma pasta exterior com o nome do ZIP).
3. Confirma que está presente `.github/workflows/pages.yml`. Se o upload através do navegador tiver ignorado a pasta oculta `.github`, cria o ficheiro pelo GitHub: **Add file → Create new file**, nome completo `.github/workflows/pages.yml`, conteúdo igual ao ficheiro `pages-workflow.txt` incluído no ZIP. Guarda o commit na branch `main`. A cópia .txt não é o workflow: o ficheiro com extensão .yml deve estar no caminho indicado.
4. Abre **Settings → Pages → Build and deployment → Source → GitHub Actions**.
5. Abre o separador **Actions → Deploy Premier League Predictor → Run workflow → main → Run workflow** se o primeiro workflow ainda não tiver sucesso.
6. Quando os dois jobs build e deploy estiverem verdes, abre **Settings → Pages → Visit site**. O URL normalmente será https://TEU_UTILIZADOR.github.io/premier-league-predictor/.

Não é necessário instalar Vite ou pacotes npm para publicar. O workflow valida os dados e prepara `_site` a partir do HTML, CSS, JS e JSON estáticos. O site funciona sem o Vite, sem variáveis de ambiente e com caminhos relativos. Não há ficheiros duplicados dist/public nem outra base JSON ativa.

## Estrutura

- `index.html`: início da aplicação.
- `src/main.js`, `src/style.css`, `src/model.js`: interface e modelo.
- `src/github.js`: ligação ao GitHub.
- `data/season.json`: único ficheiro ativo dos 380 jogos (170 resultados iniciais, 210 jogos futuros). As edições são sempre feitas neste ficheiro.
- `scripts/build.mjs`: prepara a publicação em `_site/`.
- `test/`: testes sem dependências e fixture imutável para validar o calendário.
- `.github/workflows/pages.yml`: GitHub Actions.
- `pages-workflow.txt`: cópia auxiliar para criar o workflow manualmente.

## Configurar o Backoffice

1. Cria um fine-grained PAT em https://github.com/settings/personal-access-tokens/new. Seleciona o teu repositório, com validade limitada e Repository permissions → Contents → Read and write. Metadata é automática. O PAT não precisa de permissões de Workflows/Actions.
2. Abre a aplicação, separador Backoffice. Indica o utilizador e o repositório (branch main), e o token, depois clica em Ligar ao GitHub.
3. Insere o resultado final e, opcionalmente, quem marcou primeiro. Guarda. A aplicação lê a revisão atual de `data/season.json`, deteta conflitos no jogo editado e escreve uma nova revisão no GitHub.
4. O commit inicia o Actions. Os outros dispositivos veem os novos resultados depois de o deploy estar concluído e a página atualizada.
5. Os dados também podem ser exportados para backup e importados, com confirmação explícita para substituir os resultados. Se já tinhas resultados noutro repositório ou armazenamento local, importa o backup depois de ligar ao novo GitHub.

Não partilhes o token nem o escrevas em ficheiros, commits ou no chat. Só é mantido em memória enquanto a página está aberta; ao atualizar ou desligar, volta a introduzi-lo. O GitHub Actions usa o seu próprio GITHUB_TOKEN temporário. A aplicação estática pública e os resultados publicados são visíveis a visitantes, mas não permite guardar alterações sem um token com acesso de escrita. Utiliza o PAT só na tua própria publicação de código confiável.

## Testar localmente (opcional)

Com Node.js 22 ou posterior, abre a pasta no VS Code e executa `npm run dev`, depois visita http://localhost:5173/. Não é preciso npm install. Para executar os testes: `npm test`. Para criar os ficheiros de publicação: `npm run build`.

## Dados e metodologia

Apenas época 2026/27. Foram conferidos os 380 emparelhamentos no calendário oficial da Premier League. A fonte Open Matchday fornece os 170 resultados iniciais, até 27/12/2026, com verificações pontuais e não auditoria individual. Horários futuros podem mudar. Primeiro golo inferido em jogos sem golos ou com um único lado a marcar; nos restantes foram usadas sequências de eventos e confirmações oficiais.

Fontes: https://www.premierleague.com/en/news/4675097/all-380-fixtures-2026-27 ; https://github.com/oladeeayo/open-matchday/blob/master/data/ENG_1_premier-league/results_2627.csv ; https://github.com/oladeeayo/open-matchday/blob/master/data/ENG_1_premier-league/fixtures_2627.csv ; https://github.com/oladeeayo/open-matchday/blob/master/data/ENG_1_premier-league/goals_2627.csv .

O modelo estatístico combina Poisson, Elo, casa/fora e forma recente. Parâmetros heurísticos; históricos validados retrospectivamente utilizando apenas jogos de datas anteriores. Odd justa é 1/p, sem odds de mercado. Não há API de futebol durante a utilização nem garantia de acertos.
