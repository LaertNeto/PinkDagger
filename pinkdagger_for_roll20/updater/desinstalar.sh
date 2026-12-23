#!/usr/bin/env bash
# PinkDagger - remove o auxiliar de atualizacao no Linux.
# Uso: bash desinstalar.sh
cd "$(dirname "$0")" || exit 1
exec python3 install.py --uninstall
