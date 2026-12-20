# El sumidero del harness: el DNS del backend local. Anota cada nombre de AFUERA que el backend quiere resolver y,
# según el modo, lo deja pasar (vigía) o lo ataja (encierro). Corre en un contenedor conectado a las mismas redes que
# el backend, así que los nombres de adentro (mysql, redis, host.docker.internal…) los resuelve el DNS de Docker
# (127.0.0.11) de su propio contenedor.
#
#   modo «seal» (encierro, por defecto): lo de afuera que no esté en `seal_allow` se contesta con la IP del sumidero, que escucha en
#   80 y 443, anota a qué host se quiso entrar (Host o SNI) y corta. No se guardan cuerpos ni cabeceras.
#   Las consultas que no buscan una dirección (MX, TXT…) pasan en los dos modos, anotadas: no abren conexión con nadie,
#   y el backend valida el dominio de un correo por su MX (sin ella, «gmail.com no es un registro válido»).
#   modo «watch» (vigía): todo se resuelve de verdad; lo de afuera queda anotado.
#
# El modo y la lista se leen de /egress/mode y /egress/config.json en cada consulta: cambiar de modo no pide reiniciar.
# El registro: /egress/egress.jsonl, una línea JSON por evento.
import json, os, socket, struct, sys, threading, time, datetime

EGRESS = '/egress'
LOG_PATH = f'{EGRESS}/egress.jsonl'
MAX_LOG = 20 * 1024 * 1024
UPSTREAM = ('127.0.0.11', 53)
lock = threading.Lock()


def my_ip_for(src):
    # El sumidero está en varias redes de Docker: contesta con su IP en la red de quien pregunta (la que el núcleo usaría
    # para llegarle), para que la conexión atajada llegue acá.
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((src, 53))
        return s.getsockname()[0]
    finally:
        s.close()


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds')


def log(**kw):
    kw['t'] = now()
    line = json.dumps(kw, ensure_ascii=False) + '\n'
    with lock:
        try:
            if os.path.exists(LOG_PATH) and os.path.getsize(LOG_PATH) > MAX_LOG:
                os.replace(LOG_PATH, LOG_PATH + '.1')
        except OSError:
            pass
        with open(LOG_PATH, 'a') as f:
            f.write(line)


_cache = {'mtime': None, 'mode': 'seal', 'allow': set()}


def settings():
    """El modo y la lista de lo que pasa en encierro. Se releen si cambió el archivo."""
    try:
        m = max(os.path.getmtime(f'{EGRESS}/mode'), os.path.getmtime(f'{EGRESS}/config.json'))
    except OSError:
        m = None
    if m != _cache['mtime']:
        _cache['mtime'] = m
        try:
            _cache['mode'] = 'watch' if open(f'{EGRESS}/mode').read().strip() == 'watch' else 'seal'
        except OSError:
            _cache['mode'] = 'seal'
        try:
            _cache['allow'] = set(json.load(open(f'{EGRESS}/config.json')).get('seal_allow', []))
        except (OSError, ValueError):
            _cache['allow'] = set()
    return _cache['mode'], _cache['allow']


def qname(data):
    off, parts = 12, []
    while data[off]:
        n = data[off]
        parts.append(data[off + 1:off + 1 + n].decode(errors='replace'))
        off += n + 1
    return '.'.join(parts).lower(), off + 1


def is_inside(name):
    """De adentro: un nombre sin punto (un contenedor), lo de Docker y el host, y las búsquedas inversas."""
    return ('.' not in name or name.endswith('.internal') or name.endswith('.local') or name == 'localhost'
            or name.endswith('.localhost') or name.endswith('.arpa'))


def allowed_in_seal(name, allow):
    return any(name == a or name.endswith('.' + a) for a in allow)


def forward_udp(data):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.settimeout(3)
    try:
        s.sendto(data, UPSTREAM)
        return s.recvfrom(4096)[0]
    finally:
        s.close()


def sinkhole_answer(data, end, qtype, src):
    # NOERROR con una respuesta A (la IP del sumidero) o vacía para cualquier otro tipo.
    an = 1 if qtype == 1 else 0
    hdr = data[:2] + b'\x81\x80' + data[4:6] + struct.pack('>H', an) + b'\x00\x00\x00\x00'
    body = data[12:end + 4]
    if an:
        body += b'\xc0\x0c\x00\x01\x00\x01\x00\x00\x00\x05\x00\x04' + socket.inet_aton(my_ip_for(src))
    return hdr + body


def answer(data, src):
    name, end = qname(data)
    qtype = struct.unpack('>H', data[end:end + 2])[0]
    if is_inside(name):
        return forward_udp(data)
    mode, allow = settings()
    if qtype not in (1, 28):
        # MX, TXT, SRV…: una consulta al DNS, no una conexión (el backend valida el dominio de un correo por su MX). Pasa
        # también en encierro, anotada como «lookup».
        log(kind='dns', name=name, qtype=qtype, src=src, mode=mode, verdict='lookup')
        return forward_udp(data)
    if mode == 'seal' and not allowed_in_seal(name, allow):
        if qtype in (1, 28):
            log(kind='dns', name=name, qtype=qtype, src=src, mode=mode, verdict='blocked')
        return sinkhole_answer(data, end, qtype, src)
    if qtype in (1, 28):
        log(kind='dns', name=name, qtype=qtype, src=src, mode=mode, verdict='passed')
    return forward_udp(data)


def serve_udp():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind(('0.0.0.0', 53))
    while True:
        data, addr = s.recvfrom(4096)

        def handle(data=data, addr=addr):
            try:
                s.sendto(answer(data, addr[0]), addr)
            except Exception as e:  # una consulta rota no tumba el sumidero
                log(kind='error', where='dns', err=str(e)[:200])
        threading.Thread(target=handle, daemon=True).start()


def serve_tcp_dns():
    # DNS por TCP (respuestas truncadas): se reenvía tal cual, con la misma regla.
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(('0.0.0.0', 53))
    s.listen(32)
    while True:
        c, addr = s.accept()

        def handle(c=c, addr=addr):
            try:
                c.settimeout(5)
                ln = struct.unpack('>H', c.recv(2))[0]
                data = b''
                while len(data) < ln:
                    data += c.recv(ln - len(data))
                name, end = qname(data)
                qtype = struct.unpack('>H', data[end:end + 2])[0]
                mode, allow = settings()
                if not is_inside(name) and qtype in (1, 28) and mode == 'seal' and not allowed_in_seal(name, allow):
                    out = sinkhole_answer(data, end, qtype, addr[0])
                else:
                    u = socket.create_connection(UPSTREAM, timeout=3)
                    u.sendall(struct.pack('>H', len(data)) + data)
                    n = struct.unpack('>H', u.recv(2))[0]
                    out = b''
                    while len(out) < n:
                        out += u.recv(n - len(out))
                    u.close()
                c.sendall(struct.pack('>H', len(out)) + out)
            except Exception as e:
                log(kind='error', where='dns-tcp', err=str(e)[:200])
            finally:
                c.close()
        threading.Thread(target=handle, daemon=True).start()


def sni(hello):
    try:
        p = 5 + 4 + 2 + 32
        p += 1 + hello[p]
        p += 2 + struct.unpack('>H', hello[p:p + 2])[0]
        p += 1 + hello[p]
        end = p + 2 + struct.unpack('>H', hello[p:p + 2])[0]
        p += 2
        while p < end:
            t, ln = struct.unpack('>HH', hello[p:p + 4])
            if t == 0:
                return hello[p + 9:p + 4 + ln].decode(errors='replace')
            p += 4 + ln
    except Exception:
        return None


def serve_trap(port):
    # Lo que se atajó en encierro llega acá: se anota a qué host iba y se corta.
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(('0.0.0.0', port))
    s.listen(64)
    while True:
        c, addr = s.accept()
        try:
            c.settimeout(3)
            data = c.recv(4096)
            if data[:1] == b'\x16':
                log(kind='trap', port=port, host=sni(data), proto='tls', src=addr[0])
            else:
                lines = data.decode(errors='replace').split('\r\n')
                host = next((ln.split(':', 1)[1].strip() for ln in lines if ln.lower().startswith('host:')), None)
                method_path = lines[0].split(' ')[:2] if lines and lines[0] else []
                log(kind='trap', port=port, host=host, proto='http', request=' '.join(method_path)[:200], src=addr[0])
        except Exception as e:
            log(kind='error', where=f'trap:{port}', err=str(e)[:200])
        finally:
            c.close()


if __name__ == '__main__':
    for p in (80, 443, 8080, 8443):
        threading.Thread(target=serve_trap, args=(p,), daemon=True).start()
    threading.Thread(target=serve_tcp_dns, daemon=True).start()
    log(kind='start', mode=settings()[0])
    serve_udp()
