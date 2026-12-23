#!/usr/bin/env python3
# PinkDagger - instala (ou remove) o auxiliar de atualizacao no Linux.
#
# Uso normal, num terminal aberto na pasta updater da extensao:
#   bash instalar.sh       (ou bash desinstalar.sh para remover)
# O ID da extensao e descoberto sozinho; se o navegador recusar o auxiliar,
# rode de novo passando o ID mostrado na janela de atualizacao:
#   bash instalar.sh --extension-id abcdefghijklmnopabcdefghijklmnop

import argparse
import hashlib
import json
import os
import re
import shutil
import sys

HOST_NAME = 'com.pinkdagger.updater'
EXTENSION_NAME = 'PinkDagger for Roll20'
FIREFOX_EXTENSION_ID = 'pinkdagger@laertneto'
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

HOME = os.path.expanduser('~')
CONFIG_HOME = os.environ.get('XDG_CONFIG_HOME') or os.path.join(HOME, '.config')
DATA_HOME = os.environ.get('XDG_DATA_HOME') or os.path.join(HOME, '.local', 'share')
INSTALL_DIR = os.path.join(DATA_HOME, 'PinkDagger', 'updater')

# Pasta de configuracao de cada navegador baseado no Chromium (o auxiliar e
# registrado em <pasta>/NativeMessagingHosts e os perfis ficam dentro dela)
CHROMIUM_CONFIG_DIRS = {
    'Google Chrome': os.path.join(CONFIG_HOME, 'google-chrome'),
    'Google Chrome Beta': os.path.join(CONFIG_HOME, 'google-chrome-beta'),
    'Chromium': os.path.join(CONFIG_HOME, 'chromium'),
    'Microsoft Edge': os.path.join(CONFIG_HOME, 'microsoft-edge'),
    'Brave': os.path.join(CONFIG_HOME, 'BraveSoftware', 'Brave-Browser'),
    'Vivaldi': os.path.join(CONFIG_HOME, 'vivaldi'),
}
FIREFOX_DIR = os.path.join(HOME, '.mozilla')

# Navegadores em Snap ou Flatpak rodam isolados e em geral nao conseguem chamar o auxiliar
SANDBOXED_BROWSER_DIRS = {
    'Chromium (Snap)': os.path.join(HOME, 'snap', 'chromium'),
    'Firefox (Snap)': os.path.join(HOME, 'snap', 'firefox'),
    'Chrome (Flatpak)': os.path.join(HOME, '.var', 'app', 'com.google.Chrome'),
    'Chromium (Flatpak)': os.path.join(HOME, '.var', 'app', 'org.chromium.Chromium'),
    'Brave (Flatpak)': os.path.join(HOME, '.var', 'app', 'com.brave.Browser'),
    'Edge (Flatpak)': os.path.join(HOME, '.var', 'app', 'com.microsoft.Edge'),
    'Firefox (Flatpak)': os.path.join(HOME, '.var', 'app', 'org.mozilla.firefox'),
}

GREEN, YELLOW, RED, RESET = '\033[32m', '\033[33m', '\033[31m', '\033[0m'


def say(text, color=''):
    print(f'{color}{text}{RESET if color else ""}')


def write_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=4, ensure_ascii=False)
        f.write('\n')


# Mesmo calculo do Chromium para extensoes sem compactacao no Linux: SHA-256 do
# caminho absoluto (bytes UTF-8), 16 primeiros bytes em hex, com os digitos
# 0-f trocados pelas letras a-p.
def unpacked_extension_id(path):
    digest = hashlib.sha256(path.encode('utf-8')).hexdigest()[:32]
    return ''.join(chr(ord('a') + int(c, 16)) for c in digest)


# Procura nos perfis dos navegadores qual ID foi dado a esta pasta.
def find_extension_ids_in_profiles(directory):
    found = []
    for config_dir in CHROMIUM_CONFIG_DIRS.values():
        if not os.path.isdir(config_dir):
            continue
        for profile in os.listdir(config_dir):
            for prefs_name in ('Secure Preferences', 'Preferences'):
                prefs_path = os.path.join(config_dir, profile, prefs_name)
                if not os.path.isfile(prefs_path):
                    continue
                try:
                    with open(prefs_path, encoding='utf-8') as f:
                        settings = json.load(f).get('extensions', {}).get('settings', {})
                except (OSError, ValueError):
                    continue  # Arquivo bloqueado ou em formato inesperado
                for ext_id, info in settings.items():
                    if isinstance(info, dict) and str(info.get('path', '')).rstrip('/') == directory:
                        found.append(ext_id)
    return found


def manifest_dirs():
    """Pastas NativeMessagingHosts dos navegadores encontrados: [(nome, pasta, firefox?)]."""
    targets = [(name, os.path.join(d, 'NativeMessagingHosts'), False)
               for name, d in CHROMIUM_CONFIG_DIRS.items() if os.path.isdir(d)]
    if os.path.isdir(FIREFOX_DIR):
        targets.append(('Firefox', os.path.join(FIREFOX_DIR, 'native-messaging-hosts'), True))
    if not targets:
        # Nenhum navegador encontrado ainda: registra para o Chrome, o mais comum
        targets.append(('Google Chrome', os.path.join(CHROMIUM_CONFIG_DIRS['Google Chrome'], 'NativeMessagingHosts'), False))
    return targets


def all_manifest_paths():
    paths = [os.path.join(d, 'NativeMessagingHosts', f'{HOST_NAME}.json') for d in CHROMIUM_CONFIG_DIRS.values()]
    paths.append(os.path.join(FIREFOX_DIR, 'native-messaging-hosts', f'{HOST_NAME}.json'))
    return paths


def uninstall():
    for path in all_manifest_paths():
        if os.path.isfile(path):
            os.remove(path)
    if os.path.isdir(INSTALL_DIR):
        shutil.rmtree(INSTALL_DIR)
    print()
    say('Auxiliar de atualizacao do PinkDagger removido.', GREEN)


def is_inside_git_repo(directory):
    current = directory
    while True:
        if os.path.exists(os.path.join(current, '.git')):
            return True
        parent = os.path.dirname(current)
        if parent == current:
            return False
        current = parent


def install(extension_ids, extension_dir):
    extension_dir = os.path.realpath(extension_dir or os.path.dirname(SCRIPT_DIR)).rstrip('/')

    manifest_path = os.path.join(extension_dir, 'manifest.json')
    try:
        with open(manifest_path, encoding='utf-8-sig') as f:
            valid = json.load(f).get('name') == EXTENSION_NAME
    except (OSError, ValueError):
        valid = False
    if not valid:
        say(f'Nao encontrei o PinkDagger em: {extension_dir}', RED)
        say('Rode o instalar.sh que fica dentro da pasta updater da extensao.')
        return 1

    ids = [i.strip().lower() for i in extension_ids]
    ids.append(unpacked_extension_id(extension_dir))
    ids.extend(find_extension_ids_in_profiles(extension_dir))
    ids = list(dict.fromkeys(i for i in ids if re.fullmatch(r'[a-p]{32}', i)))

    os.makedirs(INSTALL_DIR, exist_ok=True)
    host_path = os.path.join(INSTALL_DIR, 'host.py')
    shutil.copyfile(os.path.join(SCRIPT_DIR, 'host.py'), host_path)
    os.chmod(host_path, 0o755)
    write_json(os.path.join(INSTALL_DIR, 'config.json'), {'extensionDir': extension_dir})

    registered = []
    for name, directory, is_firefox in manifest_dirs():
        os.makedirs(directory, exist_ok=True)
        manifest = {
            'name': HOST_NAME,
            'description': 'PinkDagger - auxiliar de atualizacao',
            'path': host_path,
            'type': 'stdio',
        }
        if is_firefox:
            manifest['allowed_extensions'] = [FIREFOX_EXTENSION_ID]
        else:
            manifest['allowed_origins'] = [f'chrome-extension://{i}/' for i in ids]
        write_json(os.path.join(directory, f'{HOST_NAME}.json'), manifest)
        registered.append(name)

    print()
    say('Auxiliar de atualizacao do PinkDagger instalado!', GREEN)
    print(f'  Pasta da extensao: {extension_dir}')
    print(f'  Navegadores:       {", ".join(registered)}')
    print(f'  IDs autorizados:   {", ".join(ids)}')
    print()
    print('Agora recarregue a extensao em chrome://extensions uma vez e use:')
    print('botao direito no icone do PinkDagger > Verificar atualizacoes.')

    sandboxed = [name for name, d in SANDBOXED_BROWSER_DIRS.items() if os.path.isdir(d)]
    if sandboxed:
        print()
        say(f'Aviso: encontrei navegador instalado como Snap ou Flatpak ({", ".join(sandboxed)}).', YELLOW)
        say('Esses navegadores rodam isolados e em geral nao conseguem chamar o auxiliar;', YELLOW)
        say('neles, atualize baixando a release no GitHub.', YELLOW)

    if is_inside_git_repo(extension_dir):
        print()
        say('Aviso: esta pasta esta dentro de um repositorio git. O auxiliar nao vai', YELLOW)
        say('sobrescrever os arquivos aqui; use git pull para atualizar.', YELLOW)
    return 0


def main():
    parser = argparse.ArgumentParser(description='Instala o auxiliar de atualizacao do PinkDagger.')
    parser.add_argument('--extension-id', action='append', default=[], help='ID da extensao (pode repetir)')
    parser.add_argument('--extension-dir', help='Pasta da extensao (padrao: a pasta acima de updater)')
    parser.add_argument('--uninstall', action='store_true', help='Remove o auxiliar')
    args = parser.parse_args()
    if args.uninstall:
        uninstall()
        return 0
    return install(args.extension_id, args.extension_dir)


if __name__ == '__main__':
    sys.exit(main())
