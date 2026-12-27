#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Una Realtime Database de mentira, en memoria, para los tests: GET, PUT, PATCH y
DELETE con `if-match`, y fallos cuando se le piden. Contesta como el emulador."""
import hashlib
import json
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import nube


class FirebaseFalso:
    def __init__(self):
        self.datos = None
        self.caido = False           # no contesta bien a nada
        self.cerradas = set()        # raíces que no se pueden leer enteras (las reglas)
        self.antes_de_escribir = None  # se llama una vez, justo antes de la próxima escritura
        self.pedidas = []
        self._hilo = threading.RLock()
        yo = self

        class Pide(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *_):
                pass

            def _todo(self):
                largo = int(self.headers.get("Content-Length") or 0)
                cuerpo = json.loads(self.rfile.read(largo)) if largo else None
                ruta = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)[1:].removesuffix(".json")
                estado, valor, etag = yo._pide(self.command, ruta, cuerpo, self.headers.get("if-match"))
                b = json.dumps(valor).encode()
                self.send_response(estado)
                self.send_header("ETag", etag)
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            do_GET = do_PUT = do_PATCH = do_DELETE = _todo

        self._s = ThreadingHTTPServer(("127.0.0.1", 0), Pide)
        self.url = f"http://127.0.0.1:{self._s.server_port}"
        threading.Thread(target=self._s.serve_forever, args=(0.01,), daemon=True).start()

    def cierra(self):
        self._s.shutdown()
        self._s.server_close()

    def _pide(self, metodo, ruta, cuerpo, si):
        self.pedidas.append((metodo, ruta))
        if self.caido:
            return 503, {"error": "caído"}, ""
        if metodo == "GET" and ruta in self.cerradas:
            return 401, {"error": "Permission denied"}, ""
        if metodo != "GET" and self.antes_de_escribir:
            f, self.antes_de_escribir = self.antes_de_escribir, None
            f()
        with self._hilo:
            if metodo == "PATCH":
                for k, v in cuerpo.items():
                    self.pon(f"{ruta}/{k}", v)
                return 200, cuerpo, ""
            etag = self._etag(self.lee(ruta))
            if si is not None and si != etag:
                return 412, self.lee(ruta), etag
            if metodo != "GET":
                self.pon(ruta, cuerpo)
            return 200, self.lee(ruta), self._etag(self.lee(ruta))

    @staticmethod
    def _etag(x):
        return "null_etag" if x is None else hashlib.sha1(json.dumps(x, sort_keys=True).encode()).hexdigest()

    # Como si fuera una app de las de antes, que habla con Firebase directamente.

    def lee(self, ruta):
        with self._hilo:
            x = self.datos
            for p in ruta.split("/"):
                x = x.get(p) if isinstance(x, dict) else None
            return json.loads(json.dumps(x))

    def pon(self, ruta, valor):
        with self._hilo:
            raiz = self.datos or {}
            *de, ultimo = ruta.split("/")
            x = raiz
            for p in de:
                if not isinstance(x.get(p), dict):
                    x[p] = {}
                x = x[p]
            x[ultimo] = json.loads(json.dumps(valor))
            self.datos = nube.limpio(raiz)
