# El sumidero del laboratorio: contesta TODO nombre DNS con su propia IP y anota qué nombre se pidió;
# escucha en 80 y 443 y anota a qué host se quiso entrar (Host de HTTP, SNI de TLS) y corta.
# No guarda cuerpos ni cabeceras de autenticación: sólo la primera línea y el host.
import socket, struct, threading, datetime, sys, json

MY_IP = sys.argv[1]
LOG = open('/lab/egress.log', 'a', buffering=1)

def log(kind, **kw):
    kw.update(t=datetime.datetime.utcnow().isoformat(timespec='seconds'), kind=kind)
    LOG.write(json.dumps(kw) + '\n')

def qname(data, off=12):
    parts = []
    while data[off]:
        n = data[off]; parts.append(data[off+1:off+1+n].decode(errors='replace')); off += n + 1
    return '.'.join(parts), off + 1

def dns():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.bind(('0.0.0.0', 53))
    while True:
        data, addr = s.recvfrom(512)
        try:
            name, end = qname(data); qtype = struct.unpack('>H', data[end:end+2])[0]
            log('dns', name=name, qtype=qtype, src=addr[0])
            hdr = data[:2] + b'\x81\x80' + data[4:6] + (b'\x00\x01' if qtype == 1 else b'\x00\x00') + b'\x00\x00\x00\x00'
            ans = (b'\xc0\x0c\x00\x01\x00\x01\x00\x00\x00\x05\x00\x04' + socket.inet_aton(MY_IP)) if qtype == 1 else b''
            s.sendto(hdr + data[12:end+4] + ans, addr)
        except Exception as e:
            log('dns-error', err=str(e))

def sni(hello):
    try:
        p = 5 + 4 + 2 + 32; p += 1 + hello[p]
        p += 2 + struct.unpack('>H', hello[p:p+2])[0]; p += 1 + hello[p]
        end = p + 2 + struct.unpack('>H', hello[p:p+2])[0]; p += 2
        while p < end:
            t, l = struct.unpack('>HH', hello[p:p+4])
            if t == 0: return hello[p+9:p+4+l].decode(errors='replace')
            p += 4 + l
    except Exception:
        return None

def tcp(port):
    s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(('0.0.0.0', port)); s.listen(64)
    while True:
        c, addr = s.accept()
        try:
            c.settimeout(3); data = c.recv(4096)
            if port == 443 or data[:1] == b'\x16':
                log('tls', port=port, sni=sni(data), src=addr[0])
            else:
                lines = data.decode(errors='replace').split('\r\n')
                host = next((l.split(':', 1)[1].strip() for l in lines if l.lower().startswith('host:')), None)
                log('http', port=port, line=lines[0][:200], host=host, src=addr[0])
        except Exception as e:
            log('tcp-error', port=port, err=str(e))
        finally:
            c.close()

for p in (80, 443, 8080, 8443):
    threading.Thread(target=tcp, args=(p,), daemon=True).start()
log('start', ip=MY_IP)
dns()
