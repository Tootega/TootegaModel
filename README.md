# Tootega Models — app

App **Android e iOS** da Tootega Models (modelos digitais criadas por IA), em **Capacitor 8 + React +
TypeScript**, com back-end no **plano gratuito da Cloudflare** e build no **GitHub Actions**.

- API: `https://app.tootega.com.br` (Worker `tootega-app`, banco D1 `tootega-app-db`).
- Recebe o **formulário de contato** do site [models.tootega.com.br](https://models.tootega.com.br) (no PC,
  no celular e no app) e avisa o dono por push.
- Login Google e Sign in with Apple; o dono vê e trata os contatos no app.

Derivado do template [HermesSilva/CloudFlareFreeApp](https://github.com/HermesSilva/CloudFlareFreeApp).
Toda a identidade (nome, logo, cores, IDs, contas) fica em [`identity/`](identity/README.md). As seções
abaixo são o guia técnico herdado do template.

## O que já funciona

- Login Google (Android, iOS, web) e Apple (iOS), validado no servidor (assinatura, `aud`, `iss`, nonce).
- Sessão própria: access token de 15 min + refresh token rotativo com detecção de reuso, guardado no
  Keychain/Keystore. Logout revoga no servidor.
- API (Hono) com CORS restrito, cabeçalhos de segurança, erros padronizados e limites do plano Free tratados.
- Banco D1 com migrations de autenticação e contato (padrão das skills `d1-modelagem` / `d1-dml`).
- **Formulário de contato** (`POST /api/v1/contact`): o mesmo endpoint atende o site no PC, no celular e o
  app. Grava o contato e avisa o **dono por push (FCM, grátis)**. Anti-spam: campo isca, limite por IP e
  Turnstile opcional. O dono vê e trata os contatos no app e troca o próprio telefone.
- **O repositório template não publica**: deploy e releases só rodam em fork promovido a produção.
- Ícones, splash e projetos nativos gerados a partir da identidade.
- CI: tipos, testes (incluindo integração com D1 real), build web e Android a cada PR.
- Release: AAB assinado (Google Play interno) e IPA no TestFlight, ambos no GitHub Actions.

## Criar um app a partir deste template

**Com o Claude Code (recomendado):** faça um fork ou "Use this template", clone e abra o projeto no
Claude Code. Ele detecta que é uma cópia do template e conduz as perguntas de identidade (nome, appId,
marca, Cloudflare, login, lojas, repositório), aplica tudo, remove os restos do template e valida.

**Manualmente:** siga os passos abaixo e finalize com `node scripts/identity/promote.mjs --apply`
(confira sobras com `--check`).

### 1. Identidade
Edite `identity/app.json`, `brand.json` e substitua `identity/assets/logo.svg`. Rode:
```
npm ci
npm run configure
```
O comando lista o que ainda falta configurar.

### 2. Cloudflare
```
cd api
npx wrangler login
npx wrangler d1 create <nome-do-banco>      # copie o id para identity/cloudflare.json › d1.id
npx wrangler secret put JWT_SECRET          # valor aleatório com 32+ caracteres
npx wrangler secret put FCM_SERVICE_ACCOUNT # JSON da conta de serviço do Firebase (push ao dono)
npx wrangler secret put TURNSTILE_SECRET_KEY # opcional: anti-robô do formulário
```
Preencha `workersDevSubdomain` (ou `customDomain`) em `identity/cloudflare.json`.

### 3. Google (login)
No Google Cloud Console › APIs e serviços › Credenciais, crie clientes OAuth:
- **Aplicativo da Web** → `auth.json › google.webClientId`
- **iOS** (Bundle ID = `appId`) → `auth.json › google.iosClientId`
- **Android** (pacote = `appId`) com os SHA-1 do certificado de debug, de upload **e** o de
  App Signing do Play (Play Console › Integridade do app). Esse client não vai para o JSON — o Google
  o reconhece pelo pacote + SHA-1.

### 4. Apple
- Apple Developer › Identifiers: App ID com a capability **Sign in with Apple**.
- `stores.json › ios.teamId` com o seu Team ID.
- App Store Connect: crie o app com o mesmo Bundle ID e uma chave de API (função Admin).

### 5. Secrets do GitHub (Settings › Secrets and variables › Actions)
| Secret | Workflow |
|---|---|
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploy Cloudflare |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Android Release |
| `PLAY_SERVICE_ACCOUNT_JSON` (opcional) | Android Release → trilha interna |
| `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_KEY_P8` | iOS Release |

Gerar a keystore de upload (uma vez, guarde com segurança):
```
keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

### 6. Publicar
- Push na `main` → **Deploy Cloudflare** (migrations + Worker + telas).
- Tag `vX.Y.Z` → **Android Release** e **iOS Release**.
- Manual → **Android APK (teste)**: APK para instalar direto no aparelho (artefato do workflow).

## Formulário de contato em um site

Qualquer página (de outro domínio inclusive) pode enviar contatos. Inclua a origem do site em
`identity/cloudflare.json › extraAllowedOrigins` e faça um `POST` JSON:

```js
await fetch("https://<api>/api/v1/contact", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name, email, phone, company, interest, subject, message,
    preferredChannel: "whatsapp",          // email | phone | whatsapp
    consent: true,                          // aceite LGPD (obrigatório)
    source: location.host + location.pathname,
    website: "",                            // campo isca: deixar vazio (oculto no formulário)
    turnstileToken,                         // se Turnstile estiver ativo
  }),
});
```
Respostas: `201 {id}`, `400` (dados inválidos), `429` (muitos envios do mesmo IP).

## Desenvolvimento local

```
npm run db:migrate:local   # cria as tabelas no D1 local
npm run dev:api            # API + telas em http://localhost:8787
npm run dev:shell          # front-end com hot reload em http://localhost:5173 (proxy /api → 8787)
npm test                   # testes (API usa D1 local real)
npm run native:android     # gera/atualiza apps/shell/android (abrir no Android Studio)
npm run native:ios         # gera/atualiza apps/shell/ios (build só em macOS/CI)
```

## Estrutura

```
identity/            identidade do app (único lugar para trocar nome, marca, IDs, contas)
scripts/             configure.mjs e native.mjs — aplicam a identidade
api/                 Worker (Hono) + migrations D1
apps/shell/          shell React embutido no app (login, sessão, telas base)
shared/contracts/    schemas Zod compartilhados entre app e API
.github/workflows/   CI, deploy Cloudflare, releases Android e iOS
.claude/skills/      regras do projeto (banco, DML, front-end, Android, iOS)
docs/                estudos e decisões
```

## Custos

Cloudflare Free: US$ 0. GitHub Actions: grátis em repositório público; em privado, o build iOS
(macOS) consome o crédito mensal do plano. Lojas: Apple Developer US$ 99/ano e Google Play US$ 25 (uma vez).
