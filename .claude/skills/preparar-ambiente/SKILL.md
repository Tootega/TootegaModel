---
name: preparar-ambiente
description: Prepara o PC de uma pessoa não programadora para usar este template — confere e instala Git, Node.js 24+, GitHub CLI, Java (keytool), extensões do VS Code, faz os logins (GitHub, Cloudflare), clona o fork, instala as dependências e valida o projeto. Use quando o usuário pedir para "instalar tudo", "preparar o ambiente/PC", "configurar o computador", quando um comando falhar por programa ausente (git, node, gh, keytool, npx), ou no primeiro uso do projeto em uma máquina nova.
---

# Preparar o ambiente

Objetivo: deixar a máquina pronta para criar o app, **sem exigir conhecimento técnico** do usuário.
Ao final, o projeto está clonado, as dependências instaladas, os logins feitos e a próxima etapa
(skill `identidade-producao`) pronta para começar.

## 0. Regras

- **Perguntas só no timeline**, em texto da resposta — **nunca** usar a ferramenta AskUserQuestion.
- Linguagem simples: diga **o que** vai instalar e **para que serve** antes de instalar; nada de jargão
  sem explicação curta.
- **Conferir antes de instalar** (idempotente): só instala o que falta ou está abaixo da versão mínima.
  Nunca desinstalar nem rebaixar versões que o usuário já tem.
- Peça **uma confirmação única** com a lista do que falta ("Vou instalar: Git, Node.js 24, … Posso?")
  e então instale tudo em sequência. Avise que o Windows pode mostrar a janela **"Permitir alterações?"**
  e que ele deve clicar em **Sim**.
- **Nunca** pedir senha, token ou chave no chat. Logins são feitos pelo navegador.
- Comandos **interativos** (que esperam Enter ou código no terminal) não rodam bem pela ferramenta:
  peça ao usuário para digitá-los no chat do Claude Code com o prefixo `!` (ex.: `! gh auth login`)
  ou no terminal do VS Code, e espere ele confirmar.
- Shell: no **Windows use PowerShell** (sem heredoc, temp = `$env:TEMP`). macOS/Linux: shell padrão.
- Um passo falhou? Explique a causa em uma frase, tente a correção óbvia **uma** vez; se persistir,
  pare e mostre ao usuário o erro e a alternativa manual (README, seção 3).

## 1. Diagnóstico

Descubra o sistema e o que já existe. No Windows:

```powershell
[Environment]::OSVersion.VersionString
foreach ($c in 'git','node','npm','gh','code','keytool','winget') {
  $p = (Get-Command $c -ErrorAction SilentlyContinue).Source
  "{0,-8} {1}" -f $c, ($p ?? 'AUSENTE')
}
git --version; node --version; npm --version; gh --version | Select-Object -First 1
```

(No PowerShell 5.1 o operador `??` não existe: use `if ($p) { $p } else { 'AUSENTE' }`.)

Versões mínimas:

| Programa | Mínimo | Por quê |
|---|---|---|
| Git | 2.40 | Clonar e enviar o projeto; traz o Git Bash usado pelo hook de início de sessão |
| Node.js | **24** (`engines` do `package.json`) | Ferramentas do projeto, Wrangler, build |
| npm | 11 | Vem com o Node 24; bloqueia scripts de instalação não aprovados (`allowScripts`) |
| GitHub CLI | 2.40 | Login no GitHub, secrets, disparar builds |
| Java (JDK) | 17 (recomendado 21) | `keytool` para a chave de assinatura Android |
| VS Code | atual | Editor; `code` no PATH para instalar extensões |

Mostre ao usuário uma tabela curta: ✅ já tem / ⬆️ desatualizado / ❌ falta.

## 2. Instalação

### Windows (winget)

```powershell
$ids = @{
  git  = 'Git.Git'
  node = 'OpenJS.NodeJS.LTS'
  gh   = 'GitHub.cli'
  java = 'Microsoft.OpenJDK.21'
  code = 'Microsoft.VisualStudioCode'
}
# Para cada item que falta:
winget install --id <ID> -e --silent --accept-package-agreements --accept-source-agreements
# Node desatualizado:
winget upgrade --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
```

Sem `winget` (Windows antigo): peça para instalar o **App Installer** pela Microsoft Store e repita.

Depois de instalar, **recarregue o PATH** na mesma sessão (o terminal não enxerga programas novos):

```powershell
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
```

`keytool` ainda ausente após instalar o JDK: procure em `C:\Program Files\Microsoft\jdk-*\bin\keytool.exe`
(ou `C:\Program Files\Java\jdk-*\bin`) e use o caminho completo; informe o usuário.

### macOS

Instale o Homebrew se faltar (`/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"`,
interativo: peça ao usuário com `!`), depois `brew install git node gh openjdk@21` e
`brew install --cask visual-studio-code`. Node precisa ser ≥ 24 (`brew install node@24` se a versão
corrente do Homebrew for outra).

### Linux

Git e GitHub CLI pelo gerenciador da distro (`apt`/`dnf`; o `gh` tem repositório oficial),
Node 24 via `nvm` (`nvm install 24`), JDK via `apt install openjdk-21-jdk`.

## 3. Extensões do VS Code

```powershell
code --install-extension anthropic.claude-code
code --install-extension MS-CEINTL.vscode-language-pack-pt-BR
code --install-extension GitHub.vscode-pull-request-github
```

Se `code` não estiver no PATH: VS Code › `Ctrl+Shift+P` › *Shell Command: Install 'code' command in PATH*
(macOS) ou reinstalar o VS Code marcando "Adicionar ao PATH" (Windows).

## 4. Git e GitHub

```powershell
git config --global user.name     # vazio? pergunte o nome a usar nos commits
git config --global user.email    # vazio? pergunte o e-mail (pode ser o noreply do GitHub)
git config --global init.defaultBranch main
gh auth status
```

Sem login no GitHub: peça ao usuário para digitar no chat `! gh auth login --hostname github.com --git-protocol https --web`
— copiar o código exibido, colar na página que abre e autorizar. Confira de novo com `gh auth status`
e rode `gh auth setup-git` (o Git passa a usar o login do `gh`).

## 5. Projeto

Se ainda **não** estiver dentro do projeto (sem `identity/template.json` na pasta atual):

1. Descubra o fork do usuário: `gh repo list --fork --limit 50 --json nameWithOwner,parent`
   (procure o que tem `parent` = `HermesSilva/CloudFlareFreeApp`). Achou mais de um, ou nenhum?
   Pergunte o endereço.
2. Pergunte a pasta [sugestão: `Documentos`] e clone: `gh repo clone <dono>/<repo> <pasta>`.

Dentro do projeto:

```powershell
npm ci                  # dependências exatas do lockfile
npm run configure       # valida identity/ e gera os arquivos (avisos de "vazio" são normais agora)
npm run typecheck
npm test
```

- `npm ci` acusando script bloqueado (npm 11): só aprove pacotes **já listados** em `allowScripts`
  do `package.json`; qualquer outro, explique e pergunte antes.
- Tudo verde = ambiente pronto. Falhou? Mostre a mensagem e corrija antes de seguir.

## 6. Cloudflare

```powershell
cd api
npx wrangler whoami
```

Sem login: `npx wrangler login` (abre o navegador; o usuário clica em **Allow**). Confira com
`npx wrangler whoami` e anote o **ID da conta** exibido (vai para `identity/cloudflare.json`).
Sem conta Cloudflare: oriente o cadastro (README, seção 2) e retome depois.

## 7. Encerramento

1. Mostre o resumo final:

   | Item | Situação |
   |---|---|
   | Git, Node, GitHub CLI, Java, VS Code | versões instaladas |
   | Extensões do VS Code | instaladas |
   | Login GitHub / Cloudflare | conta usada (sem exibir tokens) |
   | Projeto | pasta clonada; `npm ci`, `configure`, `typecheck`, `test` ok |

2. Liste o que ficou **pendente** (ex.: conta Cloudflare a criar) com o passo exato.
3. Próximo passo: abrir a pasta do projeto no VS Code (`code <pasta>`), abrir o Claude Code **nessa
   janela** e dizer *"vamos criar o meu app"* — o aviso de cópia do template aparece e a skill
   `identidade-producao` conduz as perguntas. Se já estiver na pasta do projeto, siga direto para ela.
