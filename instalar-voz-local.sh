#!/bin/bash
#
# Deixa a CapiCasa te ouvindo sem depender da internet nem de chave de API.
# Instala o Whisper que roda no proprio Mac (Apple Silicon) e baixa o modelo.
#
#   bash instalar-voz-local.sh
#
set -e

MODELOS="$HOME/.capicasa/whisper"
MODELO="${1:-small}"   # tiny | base | small | medium

echo "🦫 Instalando os ouvidos locais da CapiCasa"
echo

# --- 1. os programas -------------------------------------------------------

if ! command -v brew >/dev/null; then
  echo "❌ Precisa do Homebrew. Instale em https://brew.sh e rode de novo."
  exit 1
fi

for p in whisper-cpp ffmpeg; do
  if brew list "$p" >/dev/null 2>&1; then
    echo "✅ $p já instalado"
  else
    echo "⬇️  instalando $p…"
    brew install "$p"
  fi
done

# --- 2. o modelo -----------------------------------------------------------

mkdir -p "$MODELOS"
ARQUIVO="$MODELOS/ggml-$MODELO.bin"

if [ -f "$ARQUIVO" ]; then
  echo "✅ modelo $MODELO já baixado"
else
  echo "⬇️  baixando o modelo $MODELO (uma vez só)…"
  curl -L --progress-bar \
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$MODELO.bin" \
    -o "$ARQUIVO"
fi

# --- 3. teste de verdade ---------------------------------------------------

echo
echo "🎙  testando com uma frase falada pelo próprio Mac…"
TESTE=$(mktemp -d)
say -v Luciana -o "$TESTE/t.aiff" "Oi capivara, anota aí na lista do mercado: café e pão."
ffmpeg -y -loglevel error -i "$TESTE/t.aiff" -ar 16000 -ac 1 -c:a pcm_s16le "$TESTE/t.wav"

BIN=$(command -v whisper-cli || command -v whisper-cpp)
RESULTADO=$("$BIN" -m "$ARQUIVO" -f "$TESTE/t.wav" -l pt -np -nt --no-prints 2>/dev/null | tr -d '\n' | sed 's/^ *//')
rm -rf "$TESTE"

echo
echo "   ouvi: \"$RESULTADO\""
echo
if [ -n "$RESULTADO" ]; then
  echo "✅ Pronto! A capivara já te ouve, offline e de graça."
  echo "   Modelo em: $ARQUIVO"
  echo "   Se quiser mais precisão: bash instalar-voz-local.sh medium"
else
  echo "⚠️  O Whisper não devolveu texto. Tente um modelo maior:"
  echo "   bash instalar-voz-local.sh medium"
fi
