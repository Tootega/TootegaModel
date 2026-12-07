# Tootega Models — app

App de produção da **Tootega Models** (Android/iOS) em **Capacitor 8 + React + TypeScript** com back-end
100 % no **plano gratuito da Cloudflare** (API em `app.tootega.com.br`). Recebe o formulário de contato
do site `models.tootega.com.br` e avisa o dono por push. Derivado do template
`HermesSilva/CloudFlareFreeApp`; identidade em `identity/`. O telefone do dono existe **só** neste
repositório (`identity/owner.json`), nunca no template.
Estudo completo e fontes: `docs/estudo-01-pesquisa-stack.md`. Guia de uso: `README.md`.

## Regra nº 0 — repositório derivado do template

O hook `SessionStart` (`.claude/settings.json`) roda `scripts/identity/detect.mjs`. Se avisar que este
é um repositório derivado do template (fork/cópia com `identity/template.json` em `mode: template`),
**antes de qualquer outra tarefa** use a skill `identidade-producao` e conduza as perguntas no timeline.
Verificação manual: `node scripts/identity/detect.mjs`.

**O repositório template nunca publica.** Deploy Cloudflare, migrations remotas e releases Android/iOS
só rodam com `identity/template.json › mode = production` (job `guard` nos workflows e
`detect.mjs --require-production` nos scripts). No template: só CI (tipos, testes, build).

## Regra nº 1 — identidade fora do código

- Nome, marca, cores, logo, `appId`, contas Cloudflare, IDs OAuth e dados de loja vivem **somente**
  em `identity/*.json` e `identity/assets/` (um arquivo por assunto — ver `identity/README.md`).
- Proibido escrever nome do app, cor, domínio, ID de conta ou client ID fixo em código, CSS,
  workflow ou config. Precisa de um valor novo? Adicione ao JSON certo, ao schema em
  `scripts/identity/load.mjs` e ao gerador em `scripts/identity/targets/`.
- Arquivos gerados (`api/wrangler.jsonc`, `apps/shell/capacitor.config.json`, `apps/shell/src/generated/`,
  `apps/shell/public/{brand,_headers,manifest.webmanifest}`, `identity/assets/generated/`) e as pastas
  nativas `apps/shell/android|ios` **não são editados à mão** e ficam fora do git. Toda customização
  nativa é feita por `scripts/identity/targets/{android,ios}.mjs` (idempotente).

## Arquitetura (decidida)

- **Shell embutido** no binário (login, navegação, loader, telas offline, fachada nativa) +
  **módulos de tela remotos** publicados no Workers Static Assets, verificados por assinatura e hash.
- **Um único Worker**: serve as telas estáticas e a API em `/api/*` (`run_worker_first`).
- API: **Hono** + **Zod**; dados: **D1** (Drizzle + migrations SQL), arquivos: **R2**,
  cache/config: **KV**, jobs: **Cron Triggers + Queues**, tempo real: **Durable Objects (SQLite)**.
- Login: Google + Sign in with Apple via plugin nativo → ID token validado no Worker (JWKS) →
  tokens próprios do app (access curto + refresh rotativo). Papel de **dono** = e-mail do login listado
  em `identity/owner.json` (claim `own` no access token).
- Contato: `POST /api/v1/contact` público (site no PC/celular e app) → grava em `contacts` →
  push FCM aos aparelhos do dono (`ctx.waitUntil`). Anti-spam: campo isca, Turnstile opcional,
  limite por IP/hora dentro do INSERT. Dono: `/owner/contacts`, `/owner/settings` (telefone: valor
  inicial em `identity/owner.json`, depois no banco), `/devices` (token FCM).
- CI/CD: **tudo no GitHub Actions** — CI (tipos, testes, build, Android debug), deploy Cloudflare,
  Android Release (AAB → Play interno) e iOS Release (runner `macos-26` → TestFlight, assinatura
  automática via App Store Connect API).
- Versões: Capacitor **8.6** (a 9 saiu em 30/11/2026 e exige Xcode 27; migrar quando os plugins
  acompanharem), React 19, Vite 8, TypeScript 7, Hono 4, Zod 4, Node 24 no CI.

Pendentes: repositório público/privado (custo macOS), volume de dados esperado, login por e-mail/senha,
exclusão de conta (obrigatória nas lojas — próxima etapa), módulos remotos.

## Skills do projeto (usar sempre que o assunto se aplicar)

| Skill | Quando |
|---|---|
| `preparar-ambiente` | Máquina nova, "instalar tudo", programa ausente (git, node, gh, keytool), logins GitHub/Cloudflare, clonar o fork |
| `identidade-producao` | Fork/cópia do template, renomear o app, trocar identidade, promover a produção |
| `d1-modelagem` | Criar/alterar tabelas, índices, migrations, schema Drizzle |
| `d1-dml` | Qualquer consulta ou gravação no D1, endpoints, sync, cache |
| `frontend-modulos` | Shell, módulos remotos, manifesto, build/publicação de telas, UI |
| `app-android` | Pasta `android/`, permissões, assinatura, Play Store, CI Android |
| `app-ios` | Pasta `ios/`, privacidade, Sign in with Apple, App Store, CI iOS |

## Limites do plano Free que todo código respeita

Workers: 100 k req/dia, **10 ms de CPU por requisição**, 50 subrequests. D1: 500 MB por banco,
5 M linhas lidas/dia, 100 k escritas/dia, 50 queries por requisição. KV: **1.000 escritas/dia**.
R2: 10 GB, egress grátis. Upload via Worker: 100 MB. Static Assets: 25 MiB/arquivo, 20.000 arquivos.
Ao estourar, a operação **falha** (não cobra) → todo código trata erro de limite com mensagem amigável.

## Requisitos transversais

### Segurança
- Nenhum segredo no app, no repositório ou em `wrangler.jsonc`: só `wrangler secret` e secrets de CI.
  `.dev.vars`, keystores, `.p8` e `.env` no `.gitignore`.
- API: todo endpoint autenticado por padrão (rotas públicas em allowlist explícita); `tenant_id`/
  `user_id` sempre do token; entrada e saída validadas com Zod; CORS só para
  `capacitor://localhost`, `https://localhost` e o domínio web.
- Tokens: JWT assinado via WebCrypto (sem libs nativas pesadas), access ≤ 15 min, refresh rotativo
  com detecção de reuso (reuso → revoga a família inteira), revogação no logout e na exclusão de conta.
- Senhas (se adotadas): PBKDF2-SHA256 via WebCrypto com salt por usuário, parâmetros versionados,
  dentro do orçamento de CPU; preferir login social.
- Limite de taxa por IP/usuário em login, cadastro e envio de e-mail (Durable Object ou regra
  de Rate Limiting da Cloudflare).
- Headers de segurança em toda resposta: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, CSP nas páginas web.
- Módulos remotos: manifesto assinado no CI (ECDSA P-256), chave pública no shell, anti-rollback.
- Dependências: `npm ci` com lockfile, `npm audit` e Dependabot no CI; nada de pacote abandonado.
- LGPD: dados mínimos, finalidade declarada, exclusão real de conta, política de privacidade publicada.

### Confiabilidade
- Contrato de API **versionado** (`/api/v1`); compatível com o **shell mínimo suportado** — apps
  antigos ficam instalados por meses. Migrations no padrão expandir → migrar → contrair.
- Idempotência em criações (`id` UUIDv7 do app + `Idempotency-Key`); concorrência otimista (`version`).
- Offline: shell sempre abre; dados em IndexedDB; sincronização incremental por `updated_at`.
- Erros padronizados `{ error: { code, message, requestId } }`; `requestId` em todo log.
- Observabilidade: Workers Logs ligado; logar rota, status, duração, `rows_read`/`rows_written`;
  nunca logar token, senha ou dado pessoal completo.
- Backup: Time Travel do D1 + export agendado para o R2. Rollback de telas via manifesto; de API
  via `wrangler rollback`.
- Ambientes separados: local (`wrangler dev`), `staging`, `production` — recursos D1/KV/R2 distintos.
- CI bloqueia merge sem: lint, typecheck, testes, build e verificação do orçamento dos módulos.

### Elegância (código e produto)
- TypeScript `strict` em tudo; sem `any` sem justificativa; tipos compartilhados em `shared/`.
- Funções pequenas, nomes claros, uma responsabilidade por arquivo; sem código morto ou comentado.
- Design system único (tokens), tema claro/escuro, áreas seguras, WCAG 2.2 AA, pt-BR via i18n.
- Toda tela trata carregando, vazio, erro e offline; transições curtas; feedback tátil discreto.
- Commits pequenos e descritivos (Conventional Commits); PR descreve o porquê.

## Estrutura de pastas (alvo)

```
identity/                identidade do app (JSON por assunto + assets/logo.svg)
scripts/configure.mjs    valida identity/ e gera configs, CSS, ícones, splash; --native ajusta android/ios
scripts/native.mjs       gera/sincroniza apps/shell/android|ios (--reset após trocar appId)
scripts/identity/        load.mjs (schemas) + targets/ (wrangler, shell, assets, android, ios)
                         detect.mjs (fork? hook SessionStart) + promote.mjs (--check sobras / --apply produção)
apps/shell/              shell React embutido (login, sessão, telas base) — ver frontend-modulos
apps/shell/android|ios   projetos nativos GERADOS (fora do git)
apps/modules/<id>/       módulos de tela remotos (futuro)
api/src/                 Worker (Hono): routes/, middleware/, auth/, lib/
api/migrations/          SQL versionado do D1
api/test/                unitários + integração com D1 real (getPlatformProxy)
shared/contracts/        schemas Zod e tipos usados por app e API
.github/workflows/       ci, deploy-cloudflare, android-release, ios-release
docs/                    estudos e decisões
.claude/skills/          skills do projeto
```

## Ambiente de desenvolvimento

- Windows; shell padrão **PowerShell 7** (sem heredoc, temp = `$env:TEMP`). Git Bash/WSL só quando
  POSIX/Linux for necessário, declarado explicitamente.
- Comandos (na raiz): `npm run configure`, `npm run dev:api`, `npm run dev:shell`,
  `npm run db:migrate:local`, `npm run typecheck`, `npm test`, `npm run native:android|ios`.
- Segredo local da API em `api/.dev.vars` (modelo: `api/.dev.vars.example`).
- Builds iOS só no GitHub Actions (máquina de desenvolvimento é Windows); `native:ios` roda no Windows
  apenas para gerar/validar o projeto.
- npm 11 bloqueia scripts de instalação: novos pacotes com postinstall precisam de
  `npm install-scripts approve <pkg>` (registrado em `allowScripts` no package.json raiz).
