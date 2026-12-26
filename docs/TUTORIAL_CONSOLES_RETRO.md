# 🕹️ Tutorial: Consoles Clássicos (PS1, PS2, SNES, GBA, 3DS, PS3, Xbox 360)

O **LocaBR Studio** ajuda tanto em jogos modernos de PC quanto em **clássicos de console** — cada geração tem um fluxo recomendado:

---

## 1. Nintendo 3DS / Wii U / Switch (`.msbt`)
- Suporte **nativo binário** ao formato `MsgStdBn` (`.msbt`).
- Extraia o `.msbt` (ex.: com *Kuriimu2* ou *pk3DS*) e abra a pasta direto no **LocaBR Studio**.
- O app preserva automaticamente códigos de controle internos (`<MSBT:...>`), traduz com IA + **Auto-NER** (ideal para travar nomes de Pokémon, treinadores e cidades!) e re-injeta em binário.

## 2. PS3 / Xbox 360 / Unreal Engine 3 (`.int`, `.eng`, `.loc`)
- Suporte **nativo** aos arquivos de localização estilo INI usados por centenas de jogos da Unreal Engine 3.
- As aspas originais são preservadas automaticamente na re-injeção.

## 3. PS4 / Xbox One (Unreal Engine 4)
- Se o jogo usar `.pak` / `.locres`, o **LocaBR Studio** já lê e re-injeta nativamente com os mesmos recursos da versão de PC.

## 4. PS1 / PS2 / SNES / GBA / NDS (ROM Hacking)
Como cada estúdio antigo criava seu próprio formato binário dentro da ISO/ROM, existem dois fluxos:

### Fluxo A (Recomendado — `.txt`, `.csv`, `.tsv`)
1. Extraia o roteiro do jogo usando a ferramenta específica da comunidade (ex.: *HexManiacAdvance* para GBA, *Kuriimu2* para NDS/3DS, *Atlas/Cartographer* para SNES/PS1/PS2).
2. Abra a pasta com os arquivos `.txt` / `.csv` / `.tsv` no **LocaBR Studio**.
3. Use o **Auto-NER** para travar nomes próprios, traduza com **`qwen2.5:7b`** (grátis/offline) ou **Gemini API**, faça a revisão manual e exporte de volta.

### Fluxo B (Módulo `.tbl` — Tabela de Caracteres)
O **LocaBR Studio** inclui o módulo open-source [`electron/core/tbl.ts`](../electron/core/tbl.ts) para ler e gravar blocos de texto não compactados usando tabelas **`.tbl`** clássicas:

```tbl
# Exemplo de tabela .tbl
41=A
42=B
20= 
FE=\n
FF=[END]
```

- `parseTbl()` lê a tabela (incluindo suporte a códigos de 2 bytes / DTE / MTE).
- `decodeWithTbl()` extrai as strings com `offset` e `byteLength` exatos.
- `encodeWithTbl()` re-codifica a tradução em PT-BR e avisa (`overflow: true`) caso o texto traduzido ultrapasse o espaço original dos ponteiros!
