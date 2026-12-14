"""Loopback-only fixture and black-box checks for smoke.sh."""
from contextlib import closing
import gzip
import http.client
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HTML = b'<html><head><title>mock</title></head><body>upstream</body></html>'
LINK = b'<link rel="stylesheet" href="/spatic/theme/spatic.css"><script defer src="/spatic/motion.js"></script>'
HOST = 'preview.example:8443'
CSP = "default-src 'none'; frame-ancestors 'none'"
release = threading.Event()


class Mock(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        if self.path == '/ws':
            assert self.headers['Upgrade'].lower() == 'websocket'
            assert self.headers['Connection'].lower() == 'upgrade'
            self.send_response(101)
            self.send_header('Connection', 'Upgrade')
            self.send_header('Upgrade', 'websocket')
            self.send_header('Sec-WebSocket-Accept', 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=')
            self.end_headers()
            self.close_connection = True
            if self.rfile.read(7) == b'\x81\x81abcd\x19':
                self.wfile.write(b'\x81\x01x')
            return
        if self.path == '/live':
            release.clear()
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Connection', 'close')
            self.end_headers()
            self.wfile.write(b'data: </head>\n\n')
            if release.wait(8):
                self.wfile.write(b'data: done\n\n')
            return
        if self.path == '/ack':
            release.set()
        body = HTML
        mime = 'text/html; charset=utf-8'
        if self.path == '/json':
            body, mime = b'"</head>"', 'application/json'
        if self.command == 'POST':
            body = self.rfile.read(int(self.headers['Content-Length']))
        self.send_response(403 if self.path == '/denied' else 200)
        if self.path == '/compressed':
            body = gzip.compress(body)
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Content-Security-Policy', CSP)
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('X-Host', self.headers['Host'])
        self.send_header('X-Path', self.path)
        self.send_header('X-Encoding', self.headers.get('Accept-Encoding', ''))
        self.send_header('X-Proto', self.headers.get('X-Forwarded-Proto', ''))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    do_POST = do_HEAD = do_GET


def request(path, method='GET', status=200, body=None, **headers):
    conn = http.client.HTTPConnection('127.0.0.1', 4180, timeout=4)
    with closing(conn):
        conn.request(method, path, body, {'Host': HOST, 'X-Forwarded-Proto': 'https',
                                         'Accept-Encoding': 'gzip', **headers})
        r = conn.getresponse()
        data = r.read()
        assert r.status == status, (path, r.status, data[:200])
        if 'X-Host' in r.headers:
            assert r.headers['X-Host'] == HOST and r.headers['X-Proto'] == 'https'
            assert r.headers['X-Path'] == path, (path, r.headers['X-Path'])
            assert r.headers.get_all('Content-Security-Policy') == [CSP]
            assert r.headers.get_all('X-Frame-Options') == ['DENY']
        return r.headers, data


def streams():
    with closing(http.client.HTTPConnection('127.0.0.1', 4180, timeout=4)) as conn:
        conn.request('GET', '/live', headers={'Accept': 'text/event-stream'})
        r = conn.getresponse()
        assert r.readline() == b'data: </head>\n'
        request('/ack')
        assert r.read() == b'\ndata: done\n\n'
    with socket.create_connection(('127.0.0.1', 4180), timeout=4) as sock:
        sock.sendall(b'GET /ws HTTP/1.1\r\nHost: preview.example\r\nUpgrade: websocket\r\n'
                     b'Connection: Upgrade\r\nSec-WebSocket-Version: 13\r\n'
                     b'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n')
        with sock.makefile('rb') as stream:
            assert stream.readline().startswith(b'HTTP/1.1 101 ')
            headers = http.client.parse_headers(stream)
            assert headers['Sec-WebSocket-Accept'] == 's3pPLMBiTxaQ9kYGzzhZRbK+xOo='
            sock.sendall(b'\x81\x81abcd\x19')
            assert stream.read(3) == b'\x81\x01x'


def check(inject, preview, dist):
    for attempt in range(60):
        try:
            h, page = request('/spatic/')
            break
        except ConnectionRefusedError:
            if attempt == 59:
                raise
            time.sleep(.2)
    assert page == (dist / 'index.html').read_bytes()
    assert h['X-Frame-Options'] == 'SAMEORIGIN'
    for rule in ("frame-ancestors 'self'", "script-src 'self'", "font-src 'self' data:", "connect-src 'self'"):
        assert rule in h['Content-Security-Policy']
    assert request('/spatic?x=1', status=308)[0]['Location'] == '/spatic/?x=1'
    for name in ('home.js', 'motion.js', 'theme/spatic.css'):
        h, data = request('/spatic/' + name)
        assert data == (dist / name).read_bytes() and data
        if name.endswith('.css'):
            assert h.get_content_type() == 'text/css'
    request('/spatic/missing.js', status=404)
    expected = HTML.replace(b'</head>', LINK + b'</head>') if inject else HTML
    if preview:
        assert request('/?src=test', status=302)[0]['Location'] == '/spatic/?src=test'
    else:
        assert request('/?src=test')[1] == expected
    h, data = request('/login?next=%2Fapi')
    assert data == expected and h['X-Encoding'] == ('' if inject else 'gzip'), (data, h)
    for path in ('/api/v1/a%2Fb//c?q=%2B&x=1&x=2', '/v1/chat/completions', '/v1beta/models',
                 '/api', '/auth/callback', '/payment/webhook', '/oauth/return', '/ws/test'):
        h, data = request(path)
        assert data == HTML and h['X-Encoding'] == 'gzip', path
    for path in ('/', '/login', '/api/v1/test'):
        assert request(path, 'POST', body=HTML)[1] == HTML
    assert request('/login', 'HEAD')[0]['Content-Length'] == str(len(HTML))
    assert request('/login', Accept='text/event-stream')[1] == HTML
    assert request('/denied', status=403)[1] == HTML
    assert request('/json')[1] == b'"</head>"'
    assert gzip.decompress(request('/compressed')[1]) == HTML
    streams()
    print(f'PASS inject={inject} preview={preview}')


if __name__ == '__main__':
    if sys.argv[1] == 'serve':
        ThreadingHTTPServer(('127.0.0.1', 8080), Mock).serve_forever()
    else:
        check(sys.argv[1] == '1', sys.argv[2] == '1', Path(sys.argv[3]))
