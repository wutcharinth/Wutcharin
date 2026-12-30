#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "$(blood --version)" in
    "blood 0.0.27 "*) ;;
    *) echo "This experiment requires Blood 0.0.27" >&2; exit 1 ;;
esac
blood build flow.advance --release --offline --target wasm32-unknown-unknown --emit cdylib -o flow.wasm
