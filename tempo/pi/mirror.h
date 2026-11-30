// EL ESPEJO DE LA PI (Miguel, 2026-11-30: «la Pi conectada al WiFi y al servidor, empieza a transmitir y usa el PC como
// panel»). Con `--mirror PUERTO`, wall-pi sirve por HTTP lo que está pintando, para verlo en cualquier navegador de la
// red como si fueran los 12 paneles. Prueba la cadena entera sin paneles: servidor → red → Pi → pantalla.
//
//   GET /          la página que dibuja los paneles (mirror.html, metida en el binario al compilar)
//   GET /frames    los mismos mensajes K/D que la Pi recibió Y ARMÓ BIEN, reenviados tal cual: la Pi no vuelve a
//                  comprimir nada. Un navegador nuevo arranca en el próximo cuadro completo; si la Pi pierde el hilo
//                  (un CRC que no da), todos esperan el siguiente completo, igual que ella. Así lo que se ve es lo que
//                  la Pi tiene armado, no lo que manda el servidor.
//   GET /status    las cuentas de la Pi en JSON: cuadros, descartados, kbps, cuánto tarda en armar un cuadro
//
// Con clave, las tres rutas piden `?key=<la clave de la pared>`: el espejo muestra las cifras del día.
#pragma once
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cerrno>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "build/mirror_html.h" // MIRROR_HTML: mirror.html como texto (lo arma el Makefile)

#ifndef MSG_NOSIGNAL
#define MSG_NOSIGNAL 0 // macOS: SIGPIPE ya está ignorado en main
#endif

// las cuentas que lee /status desde otro hilo. Con un candado y no con atomics: en la Zero (ARM de 32 bits) un atomic de
// 8 bytes pide libatomic, que no siempre está
struct MirrorStats {
  std::mutex m;
  long frames = 0, keys = 0, bad = 0;
  double bytes = 0, take_ms_sum = 0, take_ms_max = 0;
  bool panels = false;
};

class Mirror {
 public:
  Mirror(int port, std::string token, MirrorStats* st) : port_(port), token_(std::move(token)), st_(st) {}

  bool start() {
    lfd_ = socket(AF_INET, SOCK_STREAM, 0);
    int one = 1;
    setsockopt(lfd_, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
    sockaddr_in a{};
    a.sin_family = AF_INET; a.sin_port = htons(port_); a.sin_addr.s_addr = htonl(INADDR_ANY);
    if (bind(lfd_, (sockaddr*)&a, sizeof a) < 0 || listen(lfd_, 8) < 0) {
      fprintf(stderr, "wall-pi: el espejo no pudo escuchar en el puerto %d: %s\n", port_, strerror(errno));
      return false;
    }
    std::thread([this] { loop(); }).detach();
    fprintf(stderr, "wall-pi: espejo en http://<esta pi>:%d/%s\n", port_, token_.empty() ? "" : "?key=<la clave>");
    return true;
  }

  // un mensaje que la Pi armó bien: a cada navegador que ya tenga su cuadro completo (o que empiece con este)
  void forward(char type, const uint8_t* msg, size_t len) {
    std::lock_guard<std::mutex> g(m_);
    for (auto it = viewers_.begin(); it != viewers_.end();) {
      if (it->fresh && type != 'K') { ++it; continue; }
      it->fresh = false;
      // sin esperar: un navegador lento se corta, nunca frena a los paneles
      ssize_t n = send(it->fd, msg, len, MSG_DONTWAIT | MSG_NOSIGNAL);
      if (n != (ssize_t)len) { close(it->fd); it = viewers_.erase(it); }
      else ++it;
    }
  }
  // la Pi perdió el hilo: todos esperan el próximo cuadro completo, como ella
  void reset() {
    std::lock_guard<std::mutex> g(m_);
    for (auto& v : viewers_) v.fresh = true;
  }
  size_t viewers() { std::lock_guard<std::mutex> g(m_); return viewers_.size(); }

 private:
  struct Viewer { int fd; bool fresh; };
  int port_, lfd_ = -1;
  std::string token_;
  MirrorStats* st_;
  std::mutex m_;
  std::vector<Viewer> viewers_;
  std::chrono::steady_clock::time_point started_ = std::chrono::steady_clock::now();

  static bool same(const std::string& a, const std::string& b) {
    if (a.size() != b.size()) return false;
    unsigned char d = 0;
    for (size_t i = 0; i < a.size(); i++) d |= a[i] ^ b[i];
    return d == 0;
  }
  static void reply(int fd, const char* status, const char* type, const std::string& body) {
    std::string h = std::string("HTTP/1.1 ") + status + "\r\nContent-Type: " + type +
                    "\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + std::to_string(body.size()) + "\r\n\r\n";
    send(fd, h.data(), h.size(), MSG_NOSIGNAL);
    send(fd, body.data(), body.size(), MSG_NOSIGNAL);
    close(fd);
  }

  void loop() {
    for (;;) {
      int fd = accept(lfd_, nullptr, nullptr);
      if (fd < 0) continue;
      timeval tv{2, 0};
      setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
#ifdef SO_NOSIGPIPE
      int one = 1;
      setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
      char req[2048];
      ssize_t n = recv(fd, req, sizeof req - 1, 0);
      if (n <= 0) { close(fd); continue; }
      req[n] = 0;
      // «GET /ruta?key=… HTTP/1.1»
      std::string line(req, strcspn(req, "\r\n"));
      size_t a = line.find(' '), b = line.find(' ', a + 1);
      std::string target = (a == std::string::npos || b == std::string::npos) ? "" : line.substr(a + 1, b - a - 1);
      std::string path = target.substr(0, target.find('?')), key;
      size_t k = target.find("key=");
      if (k != std::string::npos) key = target.substr(k + 4, target.find('&', k) - (k + 4));
      if (!token_.empty() && !same(key, token_)) {
        reply(fd, "403 Forbidden", "text/plain; charset=utf-8", "Falta la clave de la pared: abrí /?key=<la clave>\n");
        continue;
      }
      if (path == "/") reply(fd, "200 OK", "text/html; charset=utf-8", MIRROR_HTML);
      else if (path == "/status") reply(fd, "200 OK", "application/json", status());
      else if (path == "/frames") {
        const char* h = "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
        send(fd, h, strlen(h), MSG_NOSIGNAL);
        int big = 512 * 1024;
        setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &big, sizeof big);
        int one = 1;
        setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one);
        std::lock_guard<std::mutex> g(m_);
        viewers_.push_back({fd, true});
      } else reply(fd, "404 Not Found", "text/plain", "no\n");
    }
  }

  std::string status() {
    double up = std::chrono::duration<double>(std::chrono::steady_clock::now() - started_).count();
    size_t nv = viewers();
    std::lock_guard<std::mutex> g(st_->m);
    long fr = st_->frames;
    char b[512];
    snprintf(b, sizeof b,
             "{\"uptime\":%.1f,\"frames\":%ld,\"keys\":%ld,\"bad\":%ld,\"bytes\":%.0f,\"takeMsAvg\":%.2f,\"takeMsMax\":%.2f,"
             "\"panels\":%s,\"viewers\":%zu}",
             up, fr, st_->keys, st_->bad, st_->bytes, fr ? st_->take_ms_sum / fr : 0.0, st_->take_ms_max,
             st_->panels ? "true" : "false", nv);
    return b;
  }
};
