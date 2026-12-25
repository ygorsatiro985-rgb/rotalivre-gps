# RotaLivre — Navegação GPS com Modo Offline e APK Android

Aplicativo de navegação GPS em português (`pt-BR`) com rastreamento ao vivo, rotas em tempo real, todas as 5.571 cidades do Brasil, alertas reais de acidentes com Monitor IA offline, voz PT-BR e mapas offline via Cache API + IndexedDB.

## Como gerar o APK no GitHub (Automático)

Este repositório já está completo e configurado com **Capacitor Android** e **GitHub Actions** (`.github/workflows/build-apk.yml`).

### Passo 1 — Enviar o projeto para o GitHub
1. No AI Studio, clique no botão **GitHub** (ou em conectar repositório) para enviar todos os arquivos para o seu repositório no GitHub.
2. Caso prefira enviar manualmente:
   ```bash
   git init
   git add .
   git commit -m "Versao completa RotaLivre com suporte a APK"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```

### Passo 2 — (Opcional) Configurar variáveis no GitHub
No seu repositório, acesse **Settings → Secrets and variables → Actions → Variables** e adicione:
- `VITE_API_BASE_URL` — URL do seu servidor backend publicado (ex.: `https://seu-app.run.app`), para que o APK consulte rotas online, busca de ruas, notícias reais de acidentes e o servidor Express mesmo rodando instalado no celular.
- `VITE_CARTO_API_KEY` — Opcional, caso queira substituir a chave pública do mapa CARTO em novos builds.

> Mesmo sem `VITE_API_BASE_URL`, o APK abre normalmente e mantém GPS ao vivo, mapas offline baixados, cálculo de rotas offline nas regiões salvas e Monitor IA de acidentes offline.

### Passo 3 — Baixar o APK pronto
1. No GitHub, abra a aba **Actions**.
2. Selecione o workflow **Build RotaLivre Android APK** (ele roda automaticamente em todo `push` para `main`/`master` ou pode ser iniciado manualmente em **Run workflow**).
3. Quando concluir com check verde, clique na execução e baixe o arquivo **`RotaLivre-Android-APK`** na seção **Artifacts**.
4. Extraia o `.zip`, transfira `RotaLivre-debug.apk` para o celular Android e instale (permita instalação de fontes desconhecidas se solicitado).

## Como gerar o APK localmente (opcional)
Requisitos: Node.js 22+, Java 21 e Android Studio/SDK.
```bash
npm install
npm run build
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```
No Android Studio, acesse **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

## Estrutura Principal
- `src/App.tsx` — Fluxo principal de navegação, GPS ao vivo, rotas, favoritos, histórico e alertas.
- `src/components/NavigationMap.tsx` — Mapa Leaflet com CARTO Voyager (claro) / Dark Matter (escuro), cone de direção, precisão do GPS e fallback vetorial offline.
- `src/lib/mapTiles.ts` — Configuração central dos tiles PNG CARTO (online e download offline com a mesma URL).
- `src/lib/offlineDb.ts` — Armazenamento IndexedDB + Cache API para regiões e tiles offline.
- `src/lib/accidentAI.ts` — Monitor IA 100% offline para análise de risco e avisos de voz.
- `server.ts` — Backend Express para rotas, geocodificação, IBGE e varredura real de acidentes.
- `capacitor.config.ts` — Configuração do app Android (`br.com.rotalivre.gps`).
- `.github/workflows/build-apk.yml` — Pipeline automático que compila e disponibiliza `RotaLivre-debug.apk`.
