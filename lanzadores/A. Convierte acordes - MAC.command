#!/usr/bin/env bash
# Cambia al directorio del script
cd "$(dirname "$0")"
# Ejecuta el script
python3 ../scripts/tab2chordpro.py
# Mantén la ventana abierta hasta que pulses Enter
echo
echo "🔒 Presiona ENTER para cerrar..."
read