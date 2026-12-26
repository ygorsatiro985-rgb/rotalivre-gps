# RotaLivre — Navegação GPS com Copiloto IA por Voz e APK Android

Aplicativo completo de navegação GPS em português (`pt-BR`) com rastreamento ao vivo, todas as 5.571 cidades do Brasil, semáforos, radares, lombadas, faixas de pedestre, pedágios, postos policiais, alertas reais de acidentes com Monitor IA offline, **conversa mãos livres por voz ao dirigir**, **ícone de veículo personalizável (carro, SUV/van, táxi/app e moto)** e mapas offline.

## Recursos Principais
- **Ícone de veículo real sem bug de rotação**: vetores vista superior sempre alinhados ao norte (0°), rotação suave pelo menor ângulo (sem girar 358° ao passar por 0°/360°) e trava de direção quando o veículo está parado.
- **Copiloto IA mãos livres ao dirigir**: ao iniciar a rota, apresenta o trajeto por voz e ativa a conversa contínua em `pt-BR` (offline para alertas/comandos e Gemini online para perguntas abertas), pausando o microfone enquanto fala e mantendo a tela acesa.
- **Mapa real com chave CARTO e modo offline**: tiles PNG claro/escuro com download local (Cache API + IndexedDB) e roteamento offline A* em regiões salvas.
- **Sinalização real (OpenStreetMap)**: semáforos, radares com limite, lombadas, placas de PARE, pedágios, polícia/PRF e faixas de pedestre em qualquer cidade do Brasil.

## Como gerar o APK no GitHub (Automático)

Este repositório já está completo com **Capacitor Android** e **GitHub Actions** (`.github/workflows/build-apk.yml`), incluindo todas as permissões necessárias (`INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `RECORD_AUDIO`, `WAKE_LOCK`).

### Passo 1 — Enviar para o GitHub
1. No AI Studio, clique no botão **GitHub** para conectar e enviar todos os arquivos para seu repositório.
2. Ou envie manualmente:
   ```bash
   git init
   git add .
   git commit -m "RotaLivre completo com veiculo 3D topo, IA maos livres e APK"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```

### Passo 2 — Variáveis opcionais no GitHub
Em **Settings → Secrets and variables → Actions → Variables**:
- `VITE_API_BASE_URL` — URL do seu servidor backend publicado (ex.: `https://seu-app.run.app`), para rotas online, busca e varredura real de acidentes no APK.
- `VITE_CARTO_API_KEY` — Opcional, para substituir a chave pública CARTO em novos builds.

> Mesmo sem `VITE_API_BASE_URL`, o APK abre normalmente e mantém GPS ao vivo, mapas offline salvos, rotas offline e Monitor IA offline.

### Passo 3 — Baixar e instalar o APK
1. No GitHub, abra a aba **Actions**.
2. Execute ou abra o workflow **Build RotaLivre Android APK**.
3. Baixe o artifact **`RotaLivre-Android-APK`**, extraia o `.zip` e instale `RotaLivre-debug.apk` no celular Android.

## Como gerar o APK localmente (Linux/macOS)
```bash
chmod +x scripts/build-apk.sh
./scripts/build-apk.sh
```
Requisitos: Node.js 22+, Java 21 e Android SDK.
