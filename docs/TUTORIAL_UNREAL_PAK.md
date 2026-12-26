# 🎮 Tutorial: Traduzir Jogos Unreal Engine 4/5 e Gerar Mod `~mods/`

O **LocaBR Studio** tem suporte nativo ao formato binário **`.locres`** (Unreal Engine v0–v3) e integração com **`repak.exe`** e **`retoc.exe`**.

---

## 1. Escanear a pasta do jogo

1. Abra o **LocaBR Studio** e clique em **Selecionar Pasta do Jogo**.
2. Aponte para a pasta raiz do jogo (onde ficam `Engine/` e `Content/`).
3. O scanner vai:
   - Identificar automaticamente **Unreal Engine (UE4/UE5)**.
   - Ignorar arquivos de sistema/Steam (`steam_api.ini`, `steam_emu.ini`).
   - Contar os pacotes `.pak`, `.utoc` e `.ucas`.

---

## 2. Extrair os textos (`.locres`)

1. No card azul da Unreal Engine, clique em **Extrair Textos (.pak) Automaticamente**.
2. O app extrai os arquivos `.locres` para uma pasta oculta `.locabr_extracted/` dentro do jogo.
3. Automaticamente, o scanner **marca apenas os arquivos reais do jogo em inglês (`Game.locres`)**, ignorando:
   - `Engine.locres` / `Editor.locres` / `DebugMenu.locres` (textos internos da engine)
   - Outros idiomas duplicados (`es`, `fr`, `ja`, `ko`, `zh-Hans`, etc.)
4. Clique em **Extrair Linhas & Abrir Editor**.

> **Nota sobre jogos criptografados ou IoStore (`.utoc`/`.ucas`):**
> O LocaBR Studio não quebra criptografia/DRM. Se o pacote exigir chave AES ou estiver exclusivamente em IoStore, extraia o `.locres` usando **FModel** e selecione a pasta extraída no LocaBR Studio.

---

## 3. Proteger nomes próprios (Auto-NER)

1. Vá na aba **Glossário**.
2. Clique em **Detectar Nomes & Locais (Auto-NER)**.
3. Revise a lista sugerida, desmarque o que não for nome próprio e clique em **Travar Selecionado(s) como "Não Traduzir"**.

---

## 4. Traduzir e Revisar

1. Vá na aba **Editor**.
2. Use o filtro **Todos os grupos** para focar em diálogos (`ST_...`), menus (`UI_...`) ou itens.
3. Comece testando com **Traduzir Página (100)** — você pode clicar em **Parar** a qualquer momento.
4. Use as abas rápidas (**Todas**, **Pendentes**, **Já Traduzidas**, **Revisadas**, **Erro de Tag**) para revisar suas traduções com segurança.

---

## 5. Gerar e Instalar o Mod `LocaBR_PTBR_P.pak`

1. Vá na aba **Exportar / .pak**.
2. No card azul **Gerar Mod Unreal Engine**, clique em **Gerar LocaBR_PTBR_P.pak**.
3. Clique em **Instalar em `~mods/`** — o app copia automaticamente para `Content/Paks/~mods/LocaBR_PTBR_P.pak`.
4. Abra o jogo e veja suas traduções em PT-BR ao vivo!

> Para desinstalar o mod depois, basta clicar em **Remover** no mesmo card.
