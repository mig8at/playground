// EL PROGRAMA DE LA RASPBERRY PI (Miguel, 2026-11-30: «la Pi sólo recibe, como un televisor de antes»).
//
// Un solo binario: se conecta a la pared servida —por HTTPS a la herramienta del playground (`--from https://…/frames`,
// con el token de servicio como Bearer), o por TCP a una máquina de la red (`--from host:puerto`, con su clave)—, arma
// cada cuadro con el
// formato de tempo/wall/frames.mjs, lo comprueba con su CRC-32 y prende los LEDs con rpi-rgb-led-matrix. No sabe nada de
// Tempo: un panel nuevo o una TV distinta se cambian en el servidor, nunca acá.
//
// El formato, un mensaje por cuadro (los números en big-endian):
//     1 byte   'K' cuadro completo · 'D' sólo lo que cambió (el cuadro XOR el anterior)
//     4 bytes  CRC-32 del cuadro ya armado
//     4 bytes  largo de lo que sigue
//     N bytes  el cuadro, o la diferencia, comprimido con zlib
// Si el CRC no da, se descarta hasta el próximo 'K' y la pared se queda con el último cuadro bueno.
//
// Se compila de dos formas (Makefile):
//   - con WITH_MATRIX (en la Pi): prende los paneles; con --out además, muestra en la terminal o un PNG en vez de eso.
//   - sin él (en la Mac): sólo las salidas de prueba, para ver que arma bien los cuadros contra la pared servida.
#include <arpa/inet.h>
#include <netdb.h>
#include <signal.h>
#include <sys/socket.h>
#include <unistd.h>
#ifdef WITH_CURL
#include <curl/curl.h>
#endif
#include <zlib.h>

#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <string>
#include <thread>
#include <vector>

#ifdef WITH_MATRIX
#include "led-matrix.h"
#endif
#include "mirror.h"

static const int W = 384, H = 64, FRAME = W * H * 3, HEADER = 9;
static volatile sig_atomic_t stop_now = 0;
static void on_signal(int) { stop_now = 1; }

using Clock = std::chrono::steady_clock;
static double secs_since(Clock::time_point t) { return std::chrono::duration<double>(Clock::now() - t).count(); }

struct Options {
  std::string host = "127.0.0.1";
  int port = 5258;
  std::string out;       // "" = los paneles · term · png · raw · none
  std::string file = "wall.png";
  double seconds = 0;    // 0 = para siempre
  double at = 0;         // png: el cuadro de este segundo
  std::string token;     // la clave de la pared: TEMPO_WALL_TOKEN o --token-file
  int mirror = 0;        // el espejo por HTTP en este puerto (0 = sin espejo)
  std::string url;       // --from https://…/frames: por HTTPS con el token como Bearer (la herramienta del playground)
  std::string cert, key; // --cert/--key: el certificado de cliente (PEM) que pide el puerto 8443 del balanceador (mTLS)
  std::string cacert;    // --cacert: en quién confiar del lado del servidor (sólo para probar contra uno propio)
};

// sin espacios ni saltos al principio y al final (el archivo de la clave suele terminar en \n)
static std::string trim(std::string s) {
  const char* ws = " \t\r\n";
  s.erase(0, s.find_first_not_of(ws));
  s.erase(s.find_last_not_of(ws) + 1);
  return s;
}
static std::string read_file(const std::string& path) {
  std::string out;
  FILE* fp = fopen(path.c_str(), "r");
  if (!fp) { perror(path.c_str()); exit(2); }
  char b[256];
  size_t n;
  while ((n = fread(b, 1, sizeof b, fp)) > 0) out.append(b, n);
  fclose(fp);
  return trim(out);
}

static void usage() {
  fprintf(stderr,
          "wall-pi: recibe los cuadros de la pared de Tempo y prende los paneles.\n\n"
          "  wall-pi --from HOST:PUERTO [--led-...]       los paneles (las opciones --led-* son de rpi-rgb-led-matrix)\n"
          "  wall-pi --from HOST:PUERTO --out term         la pared en la terminal\n"
          "  wall-pi --from HOST:PUERTO --out png --at 5 --file wall.png\n"
          "  wall-pi --from HOST:PUERTO --out raw          los cuadros de 73.728 bytes por la salida estándar\n"
          "  wall-pi --from HOST:PUERTO --out none --seconds 30   sólo las cuentas\n\n"
          "  wall-pi --from https://tempo.playground.creditop.com/frames   por HTTPS, con el token de servicio\n"
          "  wall-pi --from https://tempo.playground.creditop.com:8443/wall/frames --cert pared.crt --key pared.key\n"
          "                                               desde fuera de la VPN: además, el certificado de la pared\n"
          "  wall-pi --from HOST:PUERTO --mirror 8080       además, lo que pinta en http://<la pi>:8080 (el PC como panel)\n\n"
          "La clave (TCP) o el token de servicio (HTTPS): la variable TEMPO_WALL_TOKEN o --token-file RUTA.\n"
          "Por defecto: --from 127.0.0.1:5258; en los paneles, 2 cadenas de 6 paneles de 64x32\n"
          "(--led-rows=32 --led-cols=64 --led-chain=6 --led-parallel=2).\n");
}

// ── las salidas de prueba ──
static void write_png(const std::vector<uint8_t>& f, const std::string& path) {
  std::vector<uint8_t> rows;
  rows.reserve(H * (W * 3 + 1));
  for (int y = 0; y < H; y++) {
    rows.push_back(0);
    rows.insert(rows.end(), f.begin() + y * W * 3, f.begin() + (y + 1) * W * 3);
  }
  uLongf zlen = compressBound(rows.size());
  std::vector<uint8_t> z(zlen);
  compress(z.data(), &zlen, rows.data(), rows.size());
  z.resize(zlen);
  FILE* fp = fopen(path.c_str(), "wb");
  if (!fp) { perror(path.c_str()); return; }
  auto chunk = [&](const char* type, const std::vector<uint8_t>& data) {
    uint32_t len = htonl(data.size());
    fwrite(&len, 4, 1, fp);
    std::vector<uint8_t> td(type, type + 4);
    td.insert(td.end(), data.begin(), data.end());
    fwrite(td.data(), 1, td.size(), fp);
    uint32_t c = htonl(crc32(0, td.data(), td.size()));
    fwrite(&c, 4, 1, fp);
  };
  const uint8_t sig[8] = {137, 80, 78, 71, 13, 10, 26, 10};
  fwrite(sig, 1, 8, fp);
  std::vector<uint8_t> ihdr(13, 0);
  uint32_t w = htonl(W), h = htonl(H);
  memcpy(&ihdr[0], &w, 4); memcpy(&ihdr[4], &h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  chunk("IHDR", ihdr);
  chunk("IDAT", z);
  chunk("IEND", {});
  fclose(fp);
}

// cada carácter ▀ lleva dos LEDs de alto y se toma uno de cada dos de ancho: 192 columnas × 32 líneas
static void write_term(const std::vector<uint8_t>& f) {
  std::string s = "\x1b[H";
  char cell[64];
  for (int y = 0; y < H; y += 2) {
    for (int x = 0; x < W; x += 2) {
      const uint8_t* a = &f[(y * W + x) * 3];
      const uint8_t* b = &f[((y + 1) * W + x) * 3];
      snprintf(cell, sizeof cell, "\x1b[38;2;%d;%d;%dm\x1b[48;2;%d;%d;%dm\xe2\x96\x80", a[0], a[1], a[2], b[0], b[1], b[2]);
      s += cell;
    }
    s += "\x1b[0m\n";
  }
  fwrite(s.data(), 1, s.size(), stdout);
  fflush(stdout);
}

// ── la conexión ──
static int dial(const Options& o) {
  addrinfo hints{}, *res = nullptr;
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_STREAM;
  if (getaddrinfo(o.host.c_str(), std::to_string(o.port).c_str(), &hints, &res) != 0) return -1;
  int fd = -1;
  for (addrinfo* p = res; p; p = p->ai_next) {
    fd = socket(p->ai_family, p->ai_socktype, p->ai_protocol);
    if (fd < 0) continue;
    if (connect(fd, p->ai_addr, p->ai_addrlen) == 0) break;
    close(fd);
    fd = -1;
  }
  freeaddrinfo(res);
  if (fd >= 0) {
    timeval tv{5, 0}; // sin nada en 5 s (llega un 'K' cada 2), se da por caída
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
  }
  return fd;
}

int main(int argc, char** argv) {
  Options o;
#ifdef WITH_MATRIX
  rgb_matrix::RGBMatrix::Options mo;
  mo.rows = 32; mo.cols = 64; mo.chain_length = 6; mo.parallel = 2;
  mo.hardware_mapping = "regular";
  rgb_matrix::RuntimeOptions ro;
  // las --led-* las toma la librería y las saca de argv; lo que queda es nuestro
  if (!rgb_matrix::ParseOptionsFromFlags(&argc, &argv, &mo, &ro)) { usage(); return 2; }
#endif
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    auto next = [&]() -> std::string { if (i + 1 >= argc) { usage(); exit(2); } return argv[++i]; };
    if (a == "--from") {
      std::string v = next();
      if (v.rfind("https://", 0) == 0 || v.rfind("http://", 0) == 0) { o.url = v; continue; }
      auto c = v.rfind(':');
      if (c == std::string::npos) o.host = v; else { o.host = v.substr(0, c); o.port = atoi(v.c_str() + c + 1); }
    } else if (a == "--out") o.out = next();
    else if (a == "--file") o.file = next();
    else if (a == "--seconds") o.seconds = atof(next().c_str());
    else if (a == "--at") o.at = atof(next().c_str());
    else if (a == "--token-file") o.token = read_file(next());
    else if (a == "--cert") o.cert = next();
    else if (a == "--key") o.key = next();
    else if (a == "--cacert") o.cacert = next();
    else if (a == "--mirror") o.mirror = atoi(next().c_str());
    else if (a == "-h" || a == "--help") { usage(); return 0; }
    else { fprintf(stderr, "wall-pi: no conozco %s\n", a.c_str()); usage(); return 2; }
  }
  if (const char* t = getenv("TEMPO_WALL_TOKEN")) if (*t) o.token = trim(t); // la variable gana al archivo
#ifndef WITH_MATRIX
  if (o.out.empty()) o.out = "term"; // sin la librería no hay paneles: se mira en la terminal
#endif

  signal(SIGINT, on_signal);
  signal(SIGTERM, on_signal);
  signal(SIGPIPE, SIG_IGN);

#ifdef WITH_MATRIX
  rgb_matrix::RGBMatrix* matrix = nullptr;
  rgb_matrix::FrameCanvas* canvas = nullptr;
  if (o.out.empty()) {
    matrix = rgb_matrix::RGBMatrix::CreateFromOptions(mo, ro);
    if (!matrix) { fprintf(stderr, "wall-pi: no se pudo abrir los paneles (¿corre como root? ¿el audio de la placa apagado?)\n"); return 1; }
    canvas = matrix->CreateFrameCanvas();
    if (canvas->width() != W || canvas->height() != H)
      fprintf(stderr, "wall-pi: ⚠ los paneles suman %dx%d y el cuadro es %dx%d: revisá --led-chain y --led-parallel\n",
              canvas->width(), canvas->height(), W, H);
  }
#endif
  // el espejo: lo que pinta la Pi, en un navegador de la red (mirror.h)
  MirrorStats mstats;
#ifdef WITH_MATRIX
  mstats.panels = canvas != nullptr;
#endif
  Mirror* mirror = nullptr;
  if (o.mirror > 0) { mirror = new Mirror(o.mirror, o.token, &mstats); if (!mirror->start()) { delete mirror; mirror = nullptr; } }
  if (o.out == "term") fputs("\x1b[2J\x1b[?25l", stdout);

  std::vector<uint8_t> frame(FRAME), raw(FRAME), next(FRAME);
  bool have = false; // hay un cuadro bueno al que se le pueden aplicar diferencias
  struct { long frames = 0, keys = 0, bad = 0; double bytes = 0; } total, win;
  auto started = Clock::now(), win_at = Clock::now();
  bool told_down = false, told_refused = false, png_done = false;

  auto show = [&]() {
#ifdef WITH_MATRIX
    if (canvas) {
      const int cw = canvas->width() < W ? canvas->width() : W, ch = canvas->height() < H ? canvas->height() : H;
      for (int y = 0; y < ch; y++)
        for (int x = 0; x < cw; x++) {
          const uint8_t* p = &frame[(y * W + x) * 3];
          canvas->SetPixel(x, y, p[0], p[1], p[2]);
        }
      canvas = matrix->SwapOnVSync(canvas);
      return;
    }
#endif
    if (o.out == "term") write_term(frame);
    else if (o.out == "raw") { fwrite(frame.data(), 1, FRAME, stdout); fflush(stdout); }
    else if (o.out == "png" && !png_done && secs_since(started) >= o.at) {
      write_png(frame, o.file);
      png_done = true;
      fprintf(stderr, "wall-pi: %s\n", o.file.c_str());
    }
  };

  // un mensaje entero: lo arma, lo comprueba y lo muestra
  auto take = [&](char type, uint32_t crc, const uint8_t* msg, uint32_t len) {
    const uint8_t* body = msg + HEADER;
    auto t0 = Clock::now();
    uLongf out = FRAME;
    bool ok = uncompress(raw.data(), &out, body, len) == Z_OK && out == (uLongf)FRAME;
    if (ok && type == 'K') next = raw;
    else if (ok && type == 'D' && have) for (int i = 0; i < FRAME; i++) next[i] = frame[i] ^ raw[i];
    else ok = false;
    if (ok && crc32(0, next.data(), FRAME) == crc) {
      frame.swap(next);
      have = true;
      total.frames++; win.frames++;
      if (type == 'K') total.keys++;
      show();
      // lo que tarda la Pi en armarlo y pintarlo: en una Zero es lo que hay que mirar
      double ms = std::chrono::duration<double, std::milli>(Clock::now() - t0).count();
      {
        std::lock_guard<std::mutex> g(mstats.m);
        mstats.frames = total.frames; mstats.keys = total.keys;
        mstats.take_ms_sum += ms;
        if (ms > mstats.take_ms_max) mstats.take_ms_max = ms;
      }
      if (mirror) mirror->forward(type, msg, HEADER + len);
    } else if (type == 'K' || have) { // se perdió el hilo: hasta el próximo 'K', con el último cuadro a la vista
      total.bad++;
      { std::lock_guard<std::mutex> g(mstats.m); mstats.bad = total.bad; }
      have = false;
      if (mirror) mirror->reset();
    }
  };

  // lo que llega, venga por TCP o por HTTPS: se junta y se arma mensaje por mensaje
  std::vector<uint8_t> buf;
  double got = 0; // lo que llegó por la conexión de ahora: si se corta en cero, el servidor no la quiso
  auto fresh = [&]() { buf.clear(); got = 0; have = false; if (mirror) mirror->reset(); }; // una conexión nueva empieza con un 'K'
  auto feed = [&](const uint8_t* data, size_t n) {
    buf.insert(buf.end(), data, data + n);
    win.bytes += n; total.bytes += n; got += n;
    { std::lock_guard<std::mutex> g(mstats.m); mstats.bytes = total.bytes; }
    size_t at = 0;
    while (buf.size() - at >= (size_t)HEADER) {
      const uint8_t* m = &buf[at];
      uint32_t crc = ((uint32_t)m[1] << 24) | (m[2] << 16) | (m[3] << 8) | m[4];
      uint32_t len = ((uint32_t)m[5] << 24) | (m[6] << 16) | (m[7] << 8) | m[8];
      if (len > (uint32_t)FRAME * 2) { total.bad++; at = buf.size(); have = false; break; } // basura: se descarta lo que hay
      if (buf.size() - at < HEADER + len) break;
      take((char)m[0], crc, m, len);
      at += HEADER + len;
    }
    buf.erase(buf.begin(), buf.begin() + at);
    if (secs_since(win_at) >= 30) {
      double s = secs_since(win_at);
      fprintf(stderr, "wall-pi: %.1f cuadros/s · %.0f kbps · %ld completos · %ld descartados\n",
              win.frames / s, win.bytes * 8 / 1000 / s, total.keys, total.bad);
      win = {}; win_at = Clock::now();
    }
  };
  auto done = [&]() { return stop_now || (o.seconds > 0 && secs_since(started) >= o.seconds) || (o.out == "png" && png_done); };

  if (!o.url.empty()) {
#ifndef WITH_CURL
    fprintf(stderr, "wall-pi: este binario se compiló sin HTTPS (faltaba libcurl4-openssl-dev): instalala y `make` de nuevo\n");
    return 2;
#else
    // ── HTTPS (la herramienta del playground): GET /frames con el token de servicio, por libcurl ──
    curl_global_init(CURL_GLOBAL_DEFAULT);
    std::function<size_t(const char*, size_t)> sink = [&](const char* d, size_t n) -> size_t {
      if (done()) return 0; // devolver menos corta la descarga
      feed(reinterpret_cast<const uint8_t*>(d), n);
      return n;
    };
    std::string auth = "Authorization: Bearer " + o.token;
    long told_status = 0;
    while (!done()) {
      CURL* c = curl_easy_init();
      curl_slist* headers = nullptr;
      if (!o.token.empty()) headers = curl_slist_append(headers, auth.c_str());
      curl_easy_setopt(c, CURLOPT_URL, o.url.c_str());
      curl_easy_setopt(c, CURLOPT_HTTPHEADER, headers);
      // el certificado de cliente: el 8443 del balanceador corta en el saludo TLS a quien no lo presenta
      if (!o.cert.empty()) curl_easy_setopt(c, CURLOPT_SSLCERT, o.cert.c_str());
      if (!o.key.empty()) curl_easy_setopt(c, CURLOPT_SSLKEY, o.key.c_str());
      if (!o.cacert.empty()) curl_easy_setopt(c, CURLOPT_CAINFO, o.cacert.c_str());
      curl_easy_setopt(c, CURLOPT_USERAGENT, "wall-pi");
      curl_easy_setopt(c, CURLOPT_CONNECTTIMEOUT, 10L);
      curl_easy_setopt(c, CURLOPT_LOW_SPEED_LIMIT, 1L); // sin nada en 5 s (llega un 'K' cada 2), se da por caída
      curl_easy_setopt(c, CURLOPT_LOW_SPEED_TIME, 5L);
      curl_easy_setopt(c, CURLOPT_NOSIGNAL, 1L);
      curl_easy_setopt(c, CURLOPT_FAILONERROR, 1L); // un 401 o un 404 no es un stream: no se lee como cuadros
      curl_easy_setopt(c, CURLOPT_WRITEDATA, &sink);
      curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, +[](char* d, size_t sz, size_t nm, void* u) -> size_t {
        return (*static_cast<std::function<size_t(const char*, size_t)>*>(u))(d, sz * nm);
      });
      fresh();
      if (!told_refused && !told_status) fprintf(stderr, "wall-pi: conectando a %s%s\n", o.url.c_str(), o.token.empty() ? "" : " (con token)");
      CURLcode rc = curl_easy_perform(c);
      long status = 0;
      curl_easy_getinfo(c, CURLINFO_RESPONSE_CODE, &status);
      curl_slist_free_all(headers);
      curl_easy_cleanup(c);
      if (done()) break;
      if (status == 401 || status == 403) {
        if (told_status != status)
          fprintf(stderr, "wall-pi: %ld: %s; reintento cada 5 s\n", status,
                  status == 403 ? "el balanceador niega esta ruta en este puerto (la de la Raspberry es :8443/wall/frames)"
                  : o.token.empty() ? "pide el token de servicio (TEMPO_WALL_TOKEN o --token-file)" : "el token no vale o venció (dura 90 días)");
        told_status = status;
        std::this_thread::sleep_for(std::chrono::seconds(5));
        continue;
      }
      told_status = 0;
      if (got > 0) { fprintf(stderr, "wall-pi: se cortó (%s); la pared se queda con el último cuadro\n", curl_easy_strerror(rc)); told_refused = false; }
      else if (!told_refused) {
        // sin certificado, el 8443 corta en el saludo TLS: se ve como un error de SSL, no como un 401
        bool tls = rc == CURLE_SSL_CONNECT_ERROR || rc == CURLE_RECV_ERROR || rc == CURLE_SEND_ERROR;
        fprintf(stderr, "wall-pi: no llego a %s (%s%s)%s; reintento cada 2 s\n", o.url.c_str(), curl_easy_strerror(rc),
                status ? (", HTTP " + std::to_string(status)).c_str() : "",
                tls && o.cert.empty() ? " — ¿falta el certificado de la pared (--cert/--key)?" : "");
        told_refused = true;
      }
      std::this_thread::sleep_for(std::chrono::seconds(2));
    }
    curl_global_cleanup();
#endif
  } else {
    // ── TCP (la pared servida en una máquina de la red, con su clave) ──
    std::vector<uint8_t> chunk(64 * 1024);
    while (!done()) {
      int fd = dial(o);
      if (fd < 0) {
        if (!told_down) fprintf(stderr, "wall-pi: no llego a %s:%d; reintento cada 2 s\n", o.host.c_str(), o.port);
        told_down = true;
        std::this_thread::sleep_for(std::chrono::seconds(2));
        continue;
      }
      // con clave, va primero; un servidor sin clave no la lee. Una clave que no es: el servidor corta sin mandar nada.
      if (!o.token.empty()) {
        std::string hello = "TEMPO-WALL " + o.token + "\n";
        send(fd, hello.data(), hello.size(), 0);
      }
      if (!told_refused) fprintf(stderr, "wall-pi: conectado a %s:%d%s\n", o.host.c_str(), o.port, o.token.empty() ? "" : " (con clave)");
      told_down = false;
      fresh();
      while (!done()) {
        ssize_t n = recv(fd, chunk.data(), chunk.size(), 0);
        if (n <= 0) break;
        feed(chunk.data(), (size_t)n);
      }
      close(fd);
      if (done()) break;
      if (got > 0) { fprintf(stderr, "wall-pi: se cortó; la pared se queda con el último cuadro\n"); told_refused = false; }
      else if (!told_refused) { // una vez: reintentar con la misma clave cada 2 s no llena el registro
        fprintf(stderr, "wall-pi: el servidor cortó sin mandar nada: %s; reintento cada 2 s\n",
                o.token.empty() ? "pide una clave (TEMPO_WALL_TOKEN o --token-file)" : "la clave no es la suya");
        told_refused = true;
      }
      std::this_thread::sleep_for(std::chrono::seconds(2));
    }
  }

  if (o.out == "term") fputs("\x1b[0m\x1b[?25h\n", stdout);
  double s = secs_since(started);
  fprintf(stderr, "wall-pi: %ld cuadros en %.0f s (%.1f/s) · %.0f kbps · %ld completos · %ld descartados\n",
          total.frames, s, total.frames / s, total.bytes * 8 / 1000 / s, total.keys, total.bad);
#ifdef WITH_MATRIX
  if (matrix) { matrix->Clear(); delete matrix; }
#endif
  return 0;
}
