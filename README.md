# RotaLivre — Navegação GPS com Copiloto IA por Voz e APK Android

Aplicativo completo de navegação GPS em português (`pt-BR`) com rastreamento ao vivo, todas as 5.571 cidades do Brasil, **ícones de carro para trânsito em tempo real**, semáforos, radares, **blitz**, **fiscalização/balanças**, **postos policiais/PRF**, lombadas, faixas de pedestre, pedágios, alertas reais de acidentes com Monitor IA offline, **conversa mãos livres por voz (com botão Parar fala e comandos de voz)**, **cache automático offline (sem precisar baixar)**, **ícone de veículo personalizável** e login Firebase.

## Recursos Principais
- **Trânsito, fiscalização e polícia no mapa**: faixas coloridas com ícones de **fila de carros** (moderado/intenso/parado), escudo de **blitz**, **semáforos**, placas R-19 de **radares**, **balanças/fiscalização** e **postos policiais/PRF**, além de menu de **Camadas** com ícones/contadores e **Legenda** rápida.
- **Offline automático (sem baixar manualmente)**: enquanto você usa o app conectado, ele salva sozinho os tiles do mapa ao redor do GPS, o grafo de ruas locais, os locais pesquisados e as rotas calculadas (com trajeto) para seguir funcionando sem internet.
- **GPS acessível e IA mãos livres**: botões grandes (**Falar IA**, **Casa**, **Trabalho**, **Parar fala**) na tela principal e na navegação, com comandos de voz (*"para de falar"*, *"silêncio"*, *"pode falar"*, *"ir para casa"*, *"ir para o trabalho"*), além de controles na **tela de bloqueio / Bluetooth do carro**.
- **Ícone de veículo sem bug de rotação**: vetores vista superior (carro, SUV/van, táxi/app e moto) com rotação suave pelo menor ângulo.
- **Tela de login e sincronização em nuvem**: Firebase Authentication + Firestore (com opção de uso local/convidado).

## Como gerar o APK no GitHub (Automático)

Este repositório já está preparado com **Capacitor Android** e **GitHub Actions** (`.github/workflows/build-apk.yml`), incluindo todas as permissões para navegação e áudio com **tela desligada**:
- `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`
- `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `FOREGROUND_SERVICE_MICROPHONE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`
- `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `POST_NOTIFICATIONS`, `WAKE_LOCK`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`

### Passo 1 — Enviar para o GitHub
1. No AI Studio, clique no botão **GitHub** para conectar e enviar todos os arquivos para seu repositório.
2. Ou envie manualmente:
   ```bash
   git init
   git add .
   git commit -m "RotaLivre APK com tela desligada, offline automatico e icones profissionais"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```

### Passo 2 — Variáveis opcionais no GitHub
Em **Settings → Secrets and variables → Actions → Variables**:
- `VITE_API_BASE_URL` — URL do seu servidor backend publicado (ex.: `https://seu-app.run.app`), para rotas online, busca e varredura real de acidentes no APK.
- `VITE_CARTO_API_KEY` — Opcional, para substituir a chave pública CARTO em novos builds.

> Mesmo sem `VITE_API_BASE_URL`, o APK abre normalmente e mantém GPS ao vivo, cache automático offline, rotas salvas, voz PT-BR e Monitor IA offline.

### Passo 3 — Baixar e instalar o APK
1. No GitHub, abra a aba **Actions**.
2. Execute ou abra o workflow **Build RotaLivre Android APK**.
3. Baixe o artifact **`RotaLivre-Android-APK`**, extraia o `.zip` e instale `RotaLivre-debug.apk` no celular Android.
4. No Android, em **Configurações → Apps → RotaLivre → Bateria**, selecione **Sem restrições** e em **Localização** permita **O tempo todo** para garantir funcionamento contínuo com a tela desligada.

## Como gerar o APK localmente (Linux/macOS)
```bash
chmod +x scripts/build-apk.sh
./scripts/build-apk.sh
```
Requisitos: Node.js 22+, Java 21 e Android SDK.
