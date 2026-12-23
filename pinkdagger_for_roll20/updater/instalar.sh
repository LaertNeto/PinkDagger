#!/usr/bin/env bash
# PinkDagger - instala o auxiliar de atualizacao no Linux.
# Uso: bash instalar.sh   (opcional: --extension-id <ID>)
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
    echo "O auxiliar precisa do Python 3. Instale com o gerenciador de pacotes (ex.: sudo apt install python3) e rode de novo."
    exit 1
fi
exec python3 install.py "$@"
