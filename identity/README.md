# identity/ — tudo que identifica o app

Esta pasta é a **única** fonte de nome, marca, IDs e contas. Nada disso aparece fixo no código:
`npm run configure` valida estes arquivos e gera o resto (Wrangler, Capacitor, telas, ícones,
splash, Android e iOS). Arquivos gerados ficam fora do git.

| Arquivo | Conteúdo | Usado em |
|---|---|---|
| `app.json` | Nome, nome curto, descrição, `appId`, slug, versão, idioma, URL scheme | Capacitor, Android, iOS, HTML, manifest web |
| `brand.json` | Cores (primária, claro/escuro), fundo da splash, fonte, raio | CSS do app, ícones, splash |
| `cloudflare.json` | Conta, nome do Worker, subdomínio/domínio, banco D1, origens extras | `api/wrangler.jsonc`, URL da API no app, CORS, CSP |
| `auth.json` | Google (client IDs Web/iOS), Apple (Services ID), duração da sessão | Login no app, validação na API |
| `stores.json` | Team ID Apple, deployment target iOS, backup Android | Projetos nativos, assinatura iOS |
| `owner.json` | Dono: nome, e-mails do login (papel de dono) e **telefone obrigatório em produção** (E.164) | Caixa de contatos, push, telefone inicial |
| `push.json` | Push ligado/desligado e Project ID do Firebase | Envio FCM (API) e registro no app |
| `content.json` | `homeUrl`: página web (https) exibida em tela cheia como tela inicial do app; vazio = tela padrão | Tela inicial do app |
| `contact.json` | Limite de contatos por IP/hora e site key do Turnstile | Formulário de contato |
| `firebase/google-services.json` | Config Firebase do app Android (console Firebase) | Projeto Android |
| `firebase/GoogleService-Info.plist` | Config Firebase do app iOS (console Firebase) | Projeto iOS |
| `assets/logo.svg` | Símbolo do app (branco, fundo transparente, quadrado) | Ícones, splash, tela de login |
| `template.json` | Marcador: `mode` (`template`/`production`), repositório do template e valores originais | Detecção de fork e verificação de sobras |

> **Não edite `template.json` à mão.** Em um fork, o Claude Code detecta a cópia ao abrir o projeto e
> conduz a troca de identidade (skill `identidade-producao`); ao final, `scripts/identity/promote.mjs`
> muda o modo para `production`.

## Campos

### app.json
- `name` — nome completo (loja, título da web, tela de login).
- `shortName` — nome sob o ícone (até ~12 caracteres para não truncar).
- `appId` — **definitivo após publicar**: Android `applicationId` e iOS Bundle ID (`com.empresa.app`).
- `slug` — identificador técnico (minúsculas e hífen).
- `version` — versão exibida (`X.Y.Z`). O número de build vem do CI (`--build-number`).
- `locale` — idioma principal (`pt-BR`).
- `urlScheme` — esquema de deep link (`meuapp://`).

### brand.json
`primary` é a cor da marca; `onPrimary` é a cor de texto/ícone sobre ela. `light`/`dark` definem
fundo, superfície, texto e borda nos temas claro e escuro.

### cloudflare.json
- `accountId` — opcional (pode vir do secret `CLOUDFLARE_ACCOUNT_ID`).
- `workerName` — nome do Worker (também forma a URL `*.workers.dev`).
- `workersDevSubdomain` — seu subdomínio `xxxx.workers.dev` (painel › Workers).
- `customDomain` — domínio próprio (opcional; tem prioridade sobre o workers.dev).
- `d1.name` / `d1.id` — banco criado com `npx wrangler d1 create <nome>`.
- `extraAllowedOrigins` — origens web adicionais liberadas no CORS.

### auth.json
- `loginRequired` — `true` (padrão): o app abre na tela de login. `false`: o app abre direto como
  visitante; um botão "Entrar" discreto aparece se houver provedor configurado (ex.: para o dono
  ver os contatos).
- `google.webClientId` — Client OAuth "Aplicativo da Web" (Android e web usam este).
- `google.iosClientId` — Client OAuth "iOS".
- `apple.servicesId` — só se houver login Apple fora do iOS (web/Android).
- `session` — duração do access token (segundos) e do refresh token (dias).

### owner.json
- `emails` — e-mails das contas Google/Apple com papel de dono (veem os contatos e recebem push).
- `phone` — telefone do dono em E.164 (`+5511999998888`). **Obrigatório em produção** (`configure`
  falha sem ele). É só o valor inicial: depois o dono troca pelo app e o valor passa a viver no banco
  (`app_settings`), sem novo deploy.
- Atenção: em repositório **público** estes dados ficam visíveis no GitHub.

### push.json e firebase/
- `firebaseProjectId` — ID do projeto no console do Firebase.
- Baixe do console os arquivos do app Android e do app iOS (mesmo `appId`) para `identity/firebase/`.
- Secret da API: `npx wrangler secret put FCM_SERVICE_ACCOUNT` com o JSON da conta de serviço
  (Firebase › Configurações › Contas de serviço › Gerar nova chave privada). Nunca versionar esse JSON.
- iOS: envie a chave APNs (.p8) ao Firebase (Configurações › Cloud Messaging).

### contact.json
- `maxPerIpPerHour` — envios aceitos por IP por hora [5].
- `turnstileSiteKey` — site key do Cloudflare Turnstile (grátis) usada no formulário web; com ela, cadastre
  o secret `TURNSTILE_SECRET_KEY` na API. Vazio = sem Turnstile (fica o campo isca e o limite por IP).

### stores.json
- `ios.teamId` — Team ID da conta Apple Developer (10 caracteres).
- `ios.deploymentTarget` — iOS mínimo.
- `android.allowBackup` — mantenha `false` (tokens e dados não vão para backup).

## Imagens

Para trocar a marca basta substituir `assets/logo.svg`. Para controle total, coloque PNGs próprios
em `assets/` com estes nomes — eles substituem os gerados:

| Arquivo | Tamanho | Observação |
|---|---|---|
| `icon-only.png` | 1024×1024 | Sem transparência (exigência da App Store) |
| `icon-foreground.png` | 1024×1024 | Ícone adaptativo Android, símbolo na zona central de 66% |
| `icon-background.png` | 1024×1024 | Fundo do ícone adaptativo |
| `splash.png` / `splash-dark.png` | 2732×2732 | Conteúdo centralizado |

Depois de alterar qualquer arquivo: `npm run configure` (e `npm run native:android|ios` para
atualizar os projetos nativos). Trocar o `appId` exige `-- --reset` nos comandos nativos.
