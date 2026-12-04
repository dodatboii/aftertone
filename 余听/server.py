import argparse
import datetime
import json
import math
import re
import sqlite3
import subprocess
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import ProxyHandler, Request, build_opener, urlopen


ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data'
MUSIC = 'https://music.163.com'
FILES = {'/': ('index.html', 'text/html'), '/app.js': ('app.js', 'text/javascript'), '/style.css': ('style.css', 'text/css')}


def cover_url(value):
    return value.replace('http:', 'https:', 1) if isinstance(value, str) and re.fullmatch(r'https?://[a-zA-Z0-9-]+\.music\.126\.net/[^\s?#]+', value) else ''


def fetch(path):
    response = subprocess.run(['curl', '--disable', '--fail', '--silent', '--max-time', '10', '--max-filesize', '12000000', MUSIC + path], capture_output=True)
    if response.returncode:
        raise OSError('metadata unavailable')
    result = json.loads(response.stdout)
    if result.get('code') != 200:
        raise ValueError('网易云暂未开放这次查询。可前往官网查看，或先手工录入。')
    return result


def metadata(album):
    artists = album.get('artists') or [album.get('artist') or {}]
    stamp = album.get('publishTime') or 0
    return {'id': str(album['id']), 'title': album['name'], 'artist': ' / '.join(item['name'] for item in artists if item.get('name')) or '未知艺人', 'cover': cover_url(album.get('picUrl')), 'year': str(datetime.datetime.utcfromtimestamp(stamp / 1000).year) if stamp else '', 'size': album.get('size', 0)}


def album_detail(album_id):
    result = fetch('/api/album/' + album_id)
    album = result.get('album') or {}
    songs = album.get('songs') or result.get('songs') or []
    if str(album.get('id')) != album_id or not songs:
        raise ValueError('没有取得该专辑的曲目，请检查链接或改为手工录入。')
    data = metadata(album)
    data['tracks'] = [{'title': song['name'], 'id': str(song['id']), 'score': None, 'note': ''} for song in songs]
    target = DATA / (album_id + '.jpg')
    if data['cover'] and not target.exists():
        try:
            with urlopen(Request(data['cover'] + '?param=480y480', headers={'Referer': MUSIC}), timeout=4) as response:
                image = response.read(2_000_001)
            if image.startswith(b'\xff\xd8') and len(image) <= 2_000_000:
                target.write_bytes(image)
        except OSError:
            pass
    if target.exists():
        data['cover'] = '/covers/' + target.name
    return data


def valid_score(value, optional=False):
    return (optional and value is None) or (type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 10 and abs(value * 10 - round(value * 10)) < 1e-8)


def validate(record):
    def text(obj, key, limit):
        return isinstance(obj.get(key), str) and len(obj[key]) <= limit
    if not isinstance(record, dict) or not re.fullmatch(r'(?:[0-9]{1,20}|local-[a-f0-9-]{36})', str(record.get('id'))) or not text(record, 'title', 500) or not record['title'].strip() or not text(record, 'artist', 500) or not text(record, 'year', 10) or not text(record, 'note', 20000) or not valid_score(record.get('score')):
        raise ValueError('请检查专辑资料和总评分（0–10，最多一位小数）。')
    tracks = record.get('tracks')
    if not isinstance(tracks, list) or len(tracks) > 2500 or not all(isinstance(track, dict) and text(track, 'title', 500) and text(track, 'note', 20000) and valid_score(track.get('score'), True) for track in tracks):
        raise ValueError('请检查曲目资料和评分。')
    if record.get('cover') != '/covers/' + record['id'] + '.jpg':
        record['cover'] = cover_url(record.get('cover'))
    return record


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, content='application/json'):
        if content == 'application/json':
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', content + ('; charset=utf-8' if not content.startswith('image') else ''))
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' https://*.music.126.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        return self.headers.get('Host') == '127.0.0.1:' + str(self.server.server_port)

    def do_GET(self):
        if not self.local():
            return self.reply(403, {})
        url = urlsplit(self.path)
        try:
            if url.path in FILES:
                name, mime = FILES[url.path]
                return self.reply(200, (ROOT / 'public' / name).read_bytes(), mime)
            if url.path == '/api/health':
                return self.reply(200, {'app': 'yuting-journal'})
            if url.path == '/api/reviews':
                with sqlite3.connect(DATA / 'journal.sqlite3') as db:
                    rows = db.execute('SELECT body FROM reviews ORDER BY rowid DESC')
                    return self.reply(200, [json.loads(body) for body, in rows])
            if re.fullmatch(r'/covers/[0-9]{1,20}\.jpg', url.path):
                file = DATA / Path(url.path).name
                return self.reply(200, file.read_bytes(), 'image/jpeg') if file.is_file() else self.reply(404, {})
            if url.path == '/api/search':
                query = parse_qs(url.query).get('q', [''])[0].strip()
                if not 0 < len(query) <= 200:
                    raise ValueError('请输入专辑名或艺人名（最多 200 字）。')
                result = fetch('/api/search/get/web?' + urlencode({'s': query, 'type': 10, 'limit': 16, 'offset': 0}))
                return self.reply(200, [metadata(item) for item in (result.get('result') or {}).get('albums') or []])
            if re.fullmatch(r'/api/album/[0-9]{1,20}', url.path):
                return self.reply(200, album_detail(url.path.split('/')[-1]))
            return self.reply(404, {})
        except (OSError, KeyError, json.JSONDecodeError):
            return self.reply(502, {'error': '未能连接网易云音乐。可稍后重试，或先手工录入。'})
        except ValueError as error:
            return self.reply(400, {'error': str(error)})

    def do_POST(self):
        origin = 'http://127.0.0.1:' + str(self.server.server_port)
        if not self.local() or self.headers.get('Origin') != origin or self.headers.get_content_type() != 'application/json':
            return self.reply(403, {})
        if self.path != '/api/reviews':
            return self.reply(404, {})
        try:
            length = int(self.headers.get('Content-Length', 0))
            if not 0 < length <= 8_000_000:
                return self.reply(413, {'error': '内容过长，请缩短后再保存。'})
            record = validate(json.loads(self.rfile.read(length)))
            with sqlite3.connect(DATA / 'journal.sqlite3') as db:
                db.execute('INSERT OR REPLACE INTO reviews VALUES (?, ?)', (record['id'], json.dumps(record, ensure_ascii=False)))
            self.reply(200, {'ok': True})
        except (ValueError, TypeError):
            self.reply(400, {'error': '请检查标题、评分和短评长度后重试。'})
        except (OSError, sqlite3.Error):
            self.reply(500, {'error': '本机写入失败。请保留当前页面，检查磁盘后重试。'})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--open', action='store_true')
    parser.add_argument('--port', type=int, default=8736)
    args = parser.parse_args()
    url = 'http://127.0.0.1:' + str(args.port)
    DATA.mkdir(exist_ok=True)
    with sqlite3.connect(DATA / 'journal.sqlite3') as db:
        db.execute('CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    except OSError:
        if args.open:
            try:
                with build_opener(ProxyHandler({})).open(url + '/api/health', timeout=2) as response:
                    if json.load(response).get('app') == 'yuting-journal':
                        webbrowser.open(url)
                        return
            except (OSError, ValueError):
                pass
        sys.exit('无法启动本机服务，请检查端口是否已占用。')
    print('余听 · 私人乐评志：' + url, flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
