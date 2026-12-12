# harness/Makefile — YA NO ES UNA PUERTA (2026-12-12). El `make` del harness es el de la RAÍZ de my-tools.
#
# Este archivo era una segunda puerta que nadie citaba: apuntaba a DEV por defecto y su `make test` corría Playwright
# entero, que incluye `dev/guided.spec.ts` (interactivo) y escribe donde diga `E2E_TARGET`. Queda sólo para que la
# costumbre no falle en silencio: cualquier target dice cuál es el de la raíz y sale 2, sin correr nada.
SHELL := /bin/bash
.DEFAULT_GOAL := help

define ROOT_MAKE
  Este Makefile ya no corre nada: el make del harness es el de la raíz de my-tools
  (cd ~/Desktop/CREDITOP/my-tools && make, que lista todo). Lo que hacía cada target, hoy:

    up · down        make -C ~/Desktop/CREDITOP/github/legacy-backend up|down     (skill harness-local)
    wizard           make harness-wizard TARGET=local            (sólo diagnostica; FIX=1 lo levanta de nuevo)
    ready · env      make harness-doctor TARGET=local · make harness-environment TARGET=local LIVE=1
    login            make harness-sessions                       (cuáles sirven; sólo lee)
    login <t>        make harness-login TARGET=<t> MERCHANT=<comercio>
    run · auto       make panel                                  (el camino visual; por terminal:
                     cd harness && CFE_TARGET=<t> bin/advisor <comercio> [auto] — fuera de local pide
                     I_KNOW_THIS_TOUCHES_SHARED_DEV=1 exportado por vos)
    vtex             make harness-vtex TARGET=qa                 (la tienda VTEX de verdad)
    test             cd harness && npx playwright test <ruta>    (siempre con ruta: pelado incluye specs
                     interactivos) · los tipos: make harness-check

endef
export ROOT_MAKE

.PHONY: help
help:
	@printf '%s\n' "$$ROOT_MAKE" >&2; exit 2

%:
	@printf '%s\n' "$$ROOT_MAKE" >&2; exit 2
