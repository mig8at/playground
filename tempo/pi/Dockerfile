# Compila wall-pi como en la Pi: Debian bookworm ARM de 64 bits (la base de Raspberry Pi OS Lite) y la librería real de
# los paneles. No prende nada (en Docker no hay pines), pero prueba que compila y enlaza. `make arm`.
FROM debian:bookworm
RUN apt-get update && apt-get install -y --no-install-recommends build-essential git ca-certificates zlib1g-dev libcurl4-openssl-dev file \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# la librería, fija en la versión con la que se probó (la misma del Makefile)
ARG RGB_COMMIT=a8dd6854580b7e2b18d0f697cec94415dd8824cd
RUN git clone https://github.com/hzeller/rpi-rgb-led-matrix.git && git -C rpi-rgb-led-matrix checkout -q $RGB_COMMIT \
  && make -C rpi-rgb-led-matrix/lib
COPY wall-pi.cc mirror.h mirror.html Makefile ./
RUN make && file build/wall-pi
