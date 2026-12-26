<div align="center">
  <img src="docs/images/logo.png" alt="LocaBR Studio Logo" width="128" />
  <h1>LocaBR Studio</h1>
  <p><strong>Estúdio open-source de tradução e revisão de jogos para Português do Brasil (PT-BR)</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Licen%C3%A7a-MIT%20Open%20Source-f43f5e?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Plataforma-Windows%20x64-0ea5e9?style=flat-square" alt="Windows" />
    <img src="https://img.shields.io/badge/Electron-33-47848f?style=flat-square" alt="Electron" />
    <img src="https://img.shields.io/badge/React-18-61dafb?style=flat-square" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square" alt="TypeScript" />
    <img src="https://img.shields.io/badge/IA-Ollama%20%7C%20Gemini%20%7C%20DeepL-10b981?style=flat-square" alt="AI Providers" />
  </p>

  <p>
    <a href="#-como-começar">Como Começar</a> •
    <a href="#-screenshots">Screenshots</a> •
    <a href="#-tutoriais">Tutoriais</a> •
    <a href="#-engines-suportadas">Engines</a> •
    <a href="#-contribuindo">Contribuir</a>
  </p>
</div>

---

## 🎮 Por que o LocaBR Studio nasceu?

Eu estava querendo jogar **Final Fantasy Resonance**, mas o jogo não tinha tradução para PT-BR. Aí pensei: *por que não criar um programa para ajudar a traduzir o jogo?*

O projeto cresceu e virou o **LocaBR Studio** — uma ferramenta **100% open-source (licença MIT)**, feita para toda a comunidade gamer do Brasil conseguir extrair textos, traduzir com IA (inclusive grátis e offline!), revisar linha por linha e gerar patches/mods prontos para jogar em português.

---

## ✨ Principais Funcionalidades

- **Extração automática de textos:** detecta a engine do jogo sozinho, ignora arquivos da Steam (`steam_api.ini`, `steam_emu.ini`) e arquivos internos (`Engine.locres`, `DebugMenu.locres`), filtrando automaticamente os diálogos, menus e itens reais (`Game.locres`).
- **Suporte nativo a Unreal Engine `.pak` / `.locres`:** lê e re-injeta arquivos binários `.locres` (v0–v3), integra **`repak.exe`** e **`retoc.exe`** e gera o mod **`LocaBR_PTBR_P.pak`** pronto para `Content/Paks/~mods/` em 1 clique.
- **Múltiplos motores de IA:**
  - **Ollama Local** (100% gratuito e offline direto no seu PC, ex.: `qwen2.5:7b` e `llama3.2`) com **detecção automática dos modelos instalados**.
  - **Gemini API** (Google) para máxima naturalidade em RPGs gigantes.
  - **DeepL API** (suporte ao plano gratuito e pago).
  - **Modo Demonstração (offline)** para testar o fluxo sem configurar nada.
- **Auto-NER + Glossário:** varre o jogo em `< 1 segundo`, sugere nomes de personagens e localidades (ignorando palavras comuns e elementos como `Water`, `Fire`, `Wind`, `Crystal`) e trava tudo como *"não traduzir"*.
- **Editor de Revisão Manual:**
  - Abas rápidas com contagem ao vivo: **Todas**, **Pendentes**, **Já Traduzidas**, **Revisadas** e **Erro de Tag**.
  - Paginação leve (100 linhas/página) para rodar liso mesmo em jogos com **25.000+ linhas**.
  - Filtro por **Namespace / Grupo** (separando diálogos, menus, itens e habilidades).
  - Proteção automática de variáveis e tags (`{player}`, `%d`, `\N[1]`, `<color>`).
  - Botão **Parar** na tradução em lote e **Traduzir Página (100)**.
- **Segurança total:**
  - **Auto-salvamento contínuo** + botão **Retomar Projeto** e **Projetos Recentes** no Bento Hub.
  - **Memória de Tradução (TM)** para reaproveitar frases já traduzidas entre sessões e updates.
  - **Backup automático restaurável** antes de modificar arquivos originais.
- **Patches da Comunidade (`.locabr-patch.json`):** exporte apenas suas traduções e glossário para compartilhar em Discord/fóruns e mescle facilmente mesmo após atualizações do jogo.

---

## 📸 Screenshots

| Scanner Unreal Engine (`.pak` / `.utoc` / `.ucas`) | Glossário (Visual Bento Rose) |
| :---: | :---: |
| ![Scanner Unreal](docs/images/scanner-unreal.jpg) | ![Glossário Bento](docs/images/bento-glossary.png) |

| Auto-NER em *Final Fantasy Resonance* | Editor com tradução local `qwen2.5:7b` |
| :---: | :---: |
| ![Auto-NER](docs/images/auto-ner.png) | ![Editor Qwen](docs/images/editor-qwen.png) |

---

## 🕹 Engines e Formatos Suportados

| Engine / Formato | Extensão | Extração | Re-injeção | Mod / Patch |
| :--- | :--- | :---: | :---: | :---: |
| **Unreal Engine (UE4/UE5)** | `.pak` / `.locres` | ✅ | ✅ | ✅ `LocaBR_PTBR_P.pak` |
| **Unreal Engine 3 (PS3 / X360 / PC)** | `.int`, `.eng`, `.loc` | ✅ | ✅ | ✅ Texto INI/aspas |
| **Bethesda (Skyrim / Fallout / Starfield)** | `.dlstrings`, `.ilstrings` | ✅ | ✅ | ✅ Binário nativo |
| **FromSoftware (Bloodborne / Souls / Elden Ring)** | `.fmg` *(v1/v2)* | ✅ | ✅ | ✅ Binário nativo |
| **Nintendo 3DS / Wii U / Switch** | `.msbt` *(MsgStdBn)* / `.sarc` | ✅ | ✅ | ✅ Binário nativo |
| **RPG Maker MV / MZ** | `.json` | ✅ | ✅ | ✅ |
| **Ren'Py Visual Novel** | `.rpy` | ✅ | ✅ | ✅ |
| **Legendas / Cutscenes** | `.srt`, `.vtt` | ✅ | ✅ | ✅ |
| **Java / Minecraft / Indies** | `.properties`, `.strings` | ✅ | ✅ | ✅ |
| **Estruturados / Dumps Retrô** | `.json`, `.csv`, `.tsv`, `.ini`, `.po`, `.xml`, `.txt` | ✅ | ✅ | ✅ |
| *ROMs compactadas (.3ds/.gba) / Unity* | *`.garc` / `.assets`* | 🔜 | 🔜 | 🔜 |

---

## 🚀 Como Começar

### Opção 1: Instalador Windows (Recomendado)
1. Baixe o **`LocaBR Studio Setup 1.9.4.exe`** na aba [Releases](../../releases).
2. Instale normalmente (já inclui atalho na Área de Trabalho).
3. Abra o **LocaBR Studio** e clique em **Testar Jogo de Exemplo** ou **Selecionar Pasta do Jogo**.

### Opção 2: Rodar do Código-Fonte (Open Source)
Pré-requisitos: [Node.js](https://nodejs.org/) (v20+).

```powershell
git clone https://github.com/Doug-metria/locabr-studio.git
cd locabr-studio
npm.cmd install
npm.cmd run build
npm.cmd start
```

> **Dica no Windows PowerShell:** use `npm.cmd` se o `npm.ps1` estiver bloqueado pela política de scripts do sistema.

Para rodar os testes automatizados dos motores principais:
```powershell
npm.cmd run test:core
```

Para gerar o instalador `.exe` (coloque `repak.exe` e `retoc.exe` em `tools/` se quiser incluí-los no pacote):
```powershell
npm.cmd run dist:win
```

---

## 📚 Tutoriais

- 🤖 **[Tutorial completo: Instalar e configurar o Ollama Local (IA grátis e offline)](docs/TUTORIAL_OLLAMA.md)**
- ☁️ **[Tutorial: Configurar Gemini API e DeepL API](docs/TUTORIAL_GEMINI_DEEPL.md)**
- 🎮 **[Tutorial: Traduzir jogos Unreal Engine 4/5 e instalar o mod `~mods/`](docs/TUTORIAL_UNREAL_PAK.md)**
- 🕹️ **[Tutorial: Consoles Clássicos (PS1, PS2, SNES, GBA, 3DS, PS3, Xbox 360) e módulo `.tbl`](docs/TUTORIAL_CONSOLES_RETRO.md)**

---

## ⌨️ Atalhos de Teclado no Editor

| Atalho | Ação |
| :--- | :--- |
| `Ctrl + Enter` | Marcar linha como **Revisada** e avançar para a próxima |
| `Ctrl + T` | Traduzir apenas a linha selecionada (força tradução nova) |
| `Ctrl + S` | Salvar o arquivo de projeto (`.locabr.json`) |
| `Alt + ↓` / `Alt + ↑` | Navegar para a próxima / linha anterior |

---

## 📁 Estrutura do Projeto

```text
locabr-studio/
├── electron/
│   ├── main.ts              # Processo principal Electron e handlers IPC
│   ├── preload.ts           # Ponte segura contextBridge
│   └── core/
│       ├── scanner.ts       # Detecção de engines e filtros inteligentes
│       ├── extractor.ts     # Extração de strings de múltiplos formatos
│       ├── injector.ts      # Backup automático e re-injeção segura
│       ├── locres.ts        # Leitor/escritor binário nativo de .locres (UE4/UE5)
│       ├── unrealPak.ts     # Integração com repak/retoc e gerador de .pak
│       ├── translator.ts    # Ollama, Gemini, DeepL, Demo + proteção de tags
│       ├── communityPatch.ts # Memória de Tradução (TM) e patches .locabr-patch
│       └── projectStore.ts  # Configurações, autosave e projetos recentes
├── src/
│   ├── components/          # Bento Hub, Scanner, Editor, Glossário, Exportar, Config
│   └── lib/                 # Validação de placeholders e detector Auto-NER
├── sample-game/             # Jogo de exemplo multi-formato (inclui .locres)
├── scripts/verify-core.mjs  # Testes automatizados de ponta a ponta
└── docs/                    # Tutoriais e imagens
```

---

## 🤝 Contribuindo

O **LocaBR Studio é open-source (MIT)** — todo mundo pode estudar o código, abrir *issues*, sugerir melhorias, criar adaptadores para novas engines (Unity, Godot, etc.) e compartilhar patches de tradução!

Veja o guia em [CONTRIBUTING.md](CONTRIBUTING.md).

---

## ⚖️ Aviso Legal

O LocaBR Studio é uma ferramenta educacional e de localização criada pela comunidade. Ele **não inclui arquivos de jogos** e **não quebra DRM/criptografia** — utilize apenas em jogos que você possui legalmente.

Feito com ❤️ para a comunidade gamer do Brasil.
