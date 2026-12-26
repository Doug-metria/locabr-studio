# 🤖 Tutorial: Instalar e Configurar o Ollama Local (IA Grátis e Offline)

Com o **Ollama**, você traduz jogos inteiros **direto no seu computador**, sem pagar por API e sem enviar nenhum arquivo para a nuvem.

---

## 1. Instalar o Ollama no Windows

1. Acesse o site oficial: **https://ollama.com**
2. Clique em **Download** → **Windows** → **Download manually** (`OllamaSetup.exe`).
3. Execute o instalador normalmente.
4. Após instalar, o Ollama fica rodando em segundo plano (ícone da lhama perto do relógio do Windows).

> **Dica:** prefira sempre baixar diretamente de `ollama.com`. O Ollama é *open-source* e totalmente confiável.

---

## 2. Baixar o modelo de tradução recomendado

Abra o **PowerShell** e escolha **um** dos modelos abaixo:

### ⭐ Recomendado (melhor equilíbrio qualidade × velocidade)
```powershell
ollama pull qwen2.5:7b
```
- Tamanho: **~4.7 GB**
- Excelente concordância e naturalidade em Português do Brasil para RPGs.
- Ideal para PCs com **8 GB+ de VRAM** (ou 16 GB+ de RAM).

### ⚡ Mais leve (para PCs mais simples)
```powershell
ollama pull llama3.2
```
- Tamanho: **~2.0 GB**
- Bem rápido, mas pode cometer alguns erros de gênero/concordância em diálogos complexos.

---

## 3. Configurar no LocaBR Studio

1. Abra o **LocaBR Studio**.
2. Clique em **Configurações** (canto inferior esquerdo).
3. Selecione **Ollama Local**.
4. O endereço padrão já vem preenchido: `http://localhost:11434`.
5. No campo **Modelo local**, o LocaBR Studio **detecta automaticamente** os modelos instalados no seu PC — basta escolher `qwen2.5:7b`.
6. Clique em **Salvar Configurações**.

---

## 4. Problemas Comuns

### `TypeError: fetch failed` ou "Ollama offline"
- O aplicativo Ollama está fechado.
- Abra o menu Iniciar do Windows, pesquise por **`Ollama`** e abra o programa.
- Depois volte às Configurações do LocaBR Studio e clique em **Atualizar**.

### "Tradução está usando o texto antigo"
- A **Memória de Tradução (TM)** guarda frases já traduzidas para economizar tempo.
- Ao clicar em **"Traduzir esta linha"** (ou apertar `Ctrl+T`), o app ignora o cache e sempre retraduz do zero usando o modelo novo.

### "A primeira linha demorou muito"
- É normal! Na primeira chamada o Ollama carrega o modelo inteiro na memória RAM/VRAM.
- O LocaBR Studio usa `keep_alive: '30m'`, então nas próximas falas a resposta fica muito mais rápida.
