# Contribuindo com o LocaBR Studio

O **LocaBR Studio** é um projeto **100% open-source (licença MIT)** feito para fortalecer a comunidade gamer do Brasil. Toda ajuda é muito bem-vinda!

## Como contribuir

1. Faça um **fork** do repositório.
2. Crie uma branch para sua melhoria:
   ```bash
   git checkout -b feat/minha-melhoria
   ```
3. Instale as dependências e teste:
   ```powershell
   npm.cmd install
   npm.cmd run build
   npm.cmd run test:core
   ```
4. Envie seu **Pull Request** explicando claramente o que mudou e (se possível) inclua um print.

## Ideias ótimas para ajudar

- **Novos adaptadores de engine:** Unity (`.assets` / Localization JSON), Godot (`.translation`), RPG Maker VX Ace.
- **Melhorias no Auto-NER:** novos filtros, classificação automática por IA, gênero por personagem.
- **Tradução colaborativa:** exportar/mesclar capítulos separados de `.locabr-patch.json`.
- **Correções de bugs e acessibilidade:** atalhos, performance em projetos gigantes, feedback visual.

## Código de Conduta

Respeite a comunidade, não envie chaves de API reais, não inclua arquivos proprietários de jogos e não adicione ferramentas para burlar DRM.
