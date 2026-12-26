# ☁️ Tutorial: Configurar Gemini API e DeepL API

Se você quer **máxima qualidade e velocidade** (especialmente para RPGs gigantes com 25 mil+ linhas), pode usar a **Gemini API** (Google) ou o **DeepL**.

---

## Opção A: Gemini API (Google)

1. Acesse o **Google AI Studio**: https://aistudio.google.com/apikey
2. Faça login com sua conta Google e clique em **Create API Key**.
3. Copie a chave gerada (`AIza...`).
4. No **LocaBR Studio**:
   - Clique em **Configurações**.
   - Escolha **Gemini API**.
   - Cole sua chave em **Chave da API Gemini** *(ela fica salva localmente apenas no seu PC)*.
   - Modelo recomendado: `gemini-3.6-flash` (rápido e excelente para PT-BR).
   - Tamanho do lote sugerido: `15` a `25` linhas por lote.
   - Clique em **Salvar Configurações**.

---

## Opção B: DeepL API

1. Crie uma conta em https://www.deepl.com/pro-api (existe o plano **DeepL API Free** com limite mensal gratuito).
2. Copie sua chave de autenticação nas configurações da conta DeepL.
3. No **LocaBR Studio**:
   - Clique em **Configurações**.
   - Escolha **DeepL API**.
   - Cole sua chave.
   - Se for chave gratuita (geralmente termina em `:fx`), deixe marcada a opção **"Usar endpoint gratuito"**.
   - Clique em **Salvar Configurações**.

---

## Dica de Ouro

Use o **Glossário + Auto-NER** antes de traduzir em lote com qualquer provedor! Assim nomes de personagens e cidades (`Rain`, `Fina`, `Olderion`, etc.) são preservados corretamente em todo o jogo.
