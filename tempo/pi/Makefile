# wall-pi: el programa de la Raspberry Pi. Ver README.md.
#
#   make            en la Pi: con rpi-rgb-led-matrix (RGB_LIB, por defecto ./rpi-rgb-led-matrix), prende los paneles
#   make test       en la Mac (o cualquier lado): sin la librería, sólo las salidas de prueba (term, png, raw, none)
#   make arm        compila la versión de la Pi en un Debian ARM con Docker, contra la librería real (no prende nada)

RGB_LIB ?= rpi-rgb-led-matrix
# la versión de la librería con la que se probó (2026-11-16); la misma del Dockerfile
RGB_COMMIT ?= a8dd6854580b7e2b18d0f697cec94415dd8824cd
CXXFLAGS ?= -O2 -std=c++17 -Wall -Wextra
BUILD := build

.PHONY: all test arm clean
all: $(BUILD)/wall-pi
test: $(BUILD)/wall-pi-test

$(BUILD)/wall-pi: wall-pi.cc $(RGB_LIB)/lib/librgbmatrix.a
	@mkdir -p $(BUILD)
	$(CXX) $(CXXFLAGS) -DWITH_MATRIX -isystem $(RGB_LIB)/include $< -o $@ -L$(RGB_LIB)/lib -lrgbmatrix -lrt -lm -lpthread -lz

$(RGB_LIB)/lib/librgbmatrix.a:
	@test -d $(RGB_LIB) || { git clone https://github.com/hzeller/rpi-rgb-led-matrix.git $(RGB_LIB) && git -C $(RGB_LIB) checkout -q $(RGB_COMMIT); }
	$(MAKE) -C $(RGB_LIB)/lib

$(BUILD)/wall-pi-test: wall-pi.cc
	@mkdir -p $(BUILD)
	$(CXX) $(CXXFLAGS) $< -o $@ -lz

arm:
	docker build --platform linux/arm64 -t tempo-wall-pi .
	@mkdir -p $(BUILD)
	docker run --rm --platform linux/arm64 -v "$(CURDIR)/$(BUILD):/out" tempo-wall-pi cp /src/build/wall-pi /out/wall-pi-arm64
	@file $(BUILD)/wall-pi-arm64

clean:
	rm -rf $(BUILD)
