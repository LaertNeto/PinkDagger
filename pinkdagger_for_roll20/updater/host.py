#!/usr/bin/env python3
# PinkDagger - auxiliar de atualizacao para Linux (native messaging host).
#
# Faz o mesmo que o host.ps1 do Windows. O navegador inicia este script e
# conversa pelo stdin/stdout: cada mensagem e um inteiro de 4 bytes (na ordem
# nativa da maquina) com o tamanho, seguido do JSON em UTF-8. NADA alem das
# respostas pode ir para o stdout.
#
# Acoes aceitas:
#   { "action": "ping" }    -> confirma que o auxiliar esta instalado
#   { "action": "update" }  -> baixa a ultima release do GitHub e extrai por
#                              cima da pasta da extensao

import json
import os
import shutil
import struct
import sys
import tempfile
import urllib.request
import zipfile

HOST_VERSION = '1.0.0'
REPO = 'LaertNeto/PinkDagger'
EXTENSION_NAME = 'PinkDagger for Roll20'
INSTALL_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(INSTALL_DIR, 'config.json')
HEADERS = {'User-Agent': 'PinkDagger-Updater', 'Accept': 'application/vnd.github+json'}


class ConfigMissing(Exception):
    pass


def read_message():
    raw_length = sys.stdin.buffer.read(4)
    if len(raw_length) < 4:
        return None
    length = struct.unpack('=I', raw_length)[0]
    data = sys.stdin.buffer.read(length)
    if len(data) < length:
        return None
    return json.loads(data.decode('utf-8'))


def send_message(message):
    data = json.dumps(message, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    sys.stdout.buffer.write(struct.pack('=I', len(data)))
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()


def get_config():
    if not os.path.isfile(CONFIG_PATH):
        raise ConfigMissing('config_missing')
    with open(CONFIG_PATH, encoding='utf-8') as f:
        return json.load(f)


def get_manifest_version(directory):
    path = os.path.join(directory, 'manifest.json')
    if not os.path.isfile(path):
        return None
    try:
        with open(path, encoding='utf-8-sig') as f:
            manifest = json.load(f)
    except (OSError, ValueError):
        return None
    if manifest.get('name') != EXTENSION_NAME:
        return None
    return manifest.get('version')


# Quem desenvolve usa git: sobrescrever a pasta apagaria trabalho nao commitado.
def is_inside_git_repo(directory):
    current = os.path.abspath(directory)
    while True:
        if os.path.exists(os.path.join(current, '.git')):
            return True
        parent = os.path.dirname(current)
        if parent == current:
            return False
        current = parent


def copy_tree(source, destination):
    shutil.copytree(source, destination, dirs_exist_ok=True)


def fetch_json(url):
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode('utf-8'))


def download(url, path):
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=300) as response, open(path, 'wb') as f:
        shutil.copyfileobj(response, f)


def find_new_root(extract_dir):
    # A raiz da extensao e a pasta mais rasa com o manifest.json do PinkDagger.
    candidates = []
    for root, _dirs, files in os.walk(extract_dir):
        if 'manifest.json' in files and get_manifest_version(root):
            candidates.append(root)
    if not candidates:
        return None
    return min(candidates, key=lambda p: p.count(os.sep))


def run_update():
    config = get_config()
    extension_dir = config.get('extensionDir', '')
    previous_version = get_manifest_version(extension_dir)
    if not previous_version:
        return {'ok': False, 'error': 'extension_dir_invalid', 'detail': extension_dir}
    if is_inside_git_repo(extension_dir):
        return {'ok': False, 'error': 'git_repo', 'detail': extension_dir}

    release = fetch_json(f'https://api.github.com/repos/{REPO}/releases/latest')

    # Um .zip anexado a release tem preferencia; senao usa o codigo-fonte da tag.
    asset = next((a for a in release.get('assets', []) if a.get('name', '').endswith('.zip')), None)
    zip_url = asset['browser_download_url'] if asset else release['zipball_url']

    work_dir = tempfile.mkdtemp(prefix='pinkdagger-update-')
    backup_dir = os.path.join(INSTALL_DIR, 'backup')
    try:
        zip_path = os.path.join(work_dir, 'release.zip')
        extract_dir = os.path.join(work_dir, 'extracted')
        download(zip_url, zip_path)
        with zipfile.ZipFile(zip_path) as archive:
            archive.extractall(extract_dir)

        new_root = find_new_root(extract_dir)
        if not new_root:
            return {'ok': False, 'error': 'manifest_not_found', 'detail': zip_url}
        new_version = get_manifest_version(new_root)

        if os.path.exists(backup_dir):
            shutil.rmtree(backup_dir)
        copy_tree(extension_dir, backup_dir)

        try:
            copy_tree(new_root, extension_dir)
        except Exception:
            copy_tree(backup_dir, extension_dir)
            raise

        # Atualiza a copia instalada do proprio auxiliar (o Python ja carregou
        # este arquivo inteiro, entao sobrescreve-lo agora e seguro).
        new_host = os.path.join(new_root, 'updater', 'host.py')
        if os.path.isfile(new_host):
            installed_host = os.path.join(INSTALL_DIR, 'host.py')
            shutil.copyfile(new_host, installed_host)
            os.chmod(installed_host, 0o755)

        return {
            'ok': True,
            'previousVersion': previous_version,
            'version': new_version,
            'tag': release.get('tag_name')
        }
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def main():
    try:
        message = read_message()
        if message is None:
            return
        action = message.get('action')
        if action == 'ping':
            config = get_config()
            send_message({
                'ok': True,
                'hostVersion': HOST_VERSION,
                'extensionDir': config.get('extensionDir'),
                'gitRepo': is_inside_git_repo(config.get('extensionDir', ''))
            })
        elif action == 'update':
            send_message(run_update())
        else:
            send_message({'ok': False, 'error': 'unknown_action', 'detail': str(action)})
    except ConfigMissing:
        send_message({'ok': False, 'error': 'config_missing', 'detail': 'config_missing'})
    except Exception as err:  # noqa: BLE001 - qualquer erro vira resposta para a extensao
        send_message({'ok': False, 'error': 'exception', 'detail': str(err)})


if __name__ == '__main__':
    main()
