const GITHUB_REPO = 'LaertNeto/PinkDagger';
const RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const NATIVE_HOST = 'com.pinkdagger.updater';
const UPDATED_FLAG_KEY = 'pinkdaggerJustUpdated';

const currentVersion = chrome.runtime.getManifest().version;

const els = {
    updatedBanner: document.getElementById('updated-banner'),
    currentVersion: document.getElementById('current-version'),
    latestVersion: document.getElementById('latest-version'),
    releaseStatus: document.getElementById('release-status'),
    helperStatus: document.getElementById('helper-status'),
    updateBtn: document.getElementById('update-btn'),
    notesSection: document.getElementById('notes-section'),
    releaseNotes: document.getElementById('release-notes')
};

// Cada parágrafo é uma lista de pedaços: texto puro, { code } ou { link, text }
function setStatus(el, kind, paragraphs) {
    el.className = `status ${kind}`;
    el.hidden = false;
    el.replaceChildren(...paragraphs.map((parts) => {
        const p = document.createElement('p');
        for (const part of [].concat(parts)) {
            if (typeof part === 'string') {
                p.append(part);
            } else if (part.code) {
                const code = document.createElement('code');
                code.textContent = part.code;
                p.append(code);
            } else if (part.link) {
                const a = document.createElement('a');
                a.href = part.link;
                a.target = '_blank';
                a.rel = 'noopener';
                a.textContent = part.text;
                p.append(a);
            }
        }
        return p;
    }));
}

function compareVersions(a, b) {
    const pa = String(a).replace(/^v/i, '').split('.').map(Number);
    const pb = String(b).replace(/^v/i, '').split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const diff = (pa[i] || 0) - (pb[i] || 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

async function fetchLatestRelease() {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store'
    });
    if (!response.ok) throw new Error(`GitHub respondeu ${response.status}`);
    return response.json();
}

async function callHelper(action) {
    try {
        return await chrome.runtime.sendNativeMessage(NATIVE_HOST, { action });
    } catch (err) {
        return { ok: false, error: 'native', detail: err.message || String(err) };
    }
}

const IS_FIREFOX = navigator.userAgent.includes('Firefox');
// No Linux o auxiliar é o instalar.sh (Python), rodado no terminal; no Windows, o instalar.bat
const IS_LINUX = /Linux/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent)
    && !/Android|CrOS/i.test(navigator.userAgent);

const INSTALLER = IS_LINUX
    ? { file: 'instalar.sh', command: 'bash instalar.sh', step: ['abra um terminal na pasta ', { code: 'updater' }, ' e rode ', { code: 'bash instalar.sh' }], idFlag: '--extension-id' }
    : { file: 'instalar.bat', command: 'instalar.bat', step: ['entre na pasta ', { code: 'updater' }, ' e dê dois cliques em ', { code: 'instalar.bat' }], idFlag: '-ExtensionId' };
const FILE_MANAGER = IS_LINUX ? 'no gerenciador de arquivos' : 'no Explorer';

const INSTALL_STEPS = [
    ['Para atualizar com um clique, instale o auxiliar uma vez:'],
    ['1. Na pasta da extensão, ', ...INSTALLER.step, '.'],
    ['2. Recarregue a extensão em ', { code: 'chrome://extensions' }, ' (ou ', { code: 'edge://extensions' }, ') e abra esta janela de novo.'],
    ...(IS_LINUX ? [['O auxiliar precisa do Python 3 e não funciona em navegadores instalados como Snap ou Flatpak.']] : [])
];

// O navegador não deixa a extensão abrir uma pasta do sistema nem saber onde ela está instalada.
// O mais perto disso é a página de detalhes da extensão: lá, o caminho em "Carregada de" é um link
// que abre a pasta no Explorer (ou no gerenciador de arquivos, no Linux).
const INSTALL_STEPS_WITH_FOLDER = [
    ['O auxiliar de atualização ainda não foi instalado. Abrimos a página da extensão numa aba nova:'],
    ['1. Lá, clique no caminho em ', { code: 'Carregada de' }, ` para abrir a pasta da extensão ${FILE_MANAGER}.`],
    ['2. Depois, ', ...INSTALLER.step, '.'],
    ['3. Na mesma página, clique em ↻ (Recarregar) e abra esta janela de novo.'],
    ...(IS_LINUX ? [['O auxiliar precisa do Python 3 e não funciona em navegadores instalados como Snap ou Flatpak.']] : [])
];

function openExtensionDetailsPage() {
    const url = `chrome://extensions/?id=${chrome.runtime.id}`;
    chrome.tabs.create({ url }).catch(() => {
        setStatus(els.helperStatus, 'warn', [
            ['Não foi possível abrir a página da extensão. Abra ', { code: url }, ' na barra de endereços e siga os passos:'],
            ...INSTALL_STEPS_WITH_FOLDER.slice(1)
        ]);
    });
}

// Sem o auxiliar, o botão leva até a pasta onde está o instalador do auxiliar (o mais perto que o navegador deixa)
function installHelperClick() {
    setStatus(els.helperStatus, 'warn', INSTALL_STEPS_WITH_FOLDER);
    openExtensionDetailsPage();
}

// Traduz a resposta do auxiliar em uma mensagem; devolve 'ready' se ele pode atualizar,
// 'missing' se ainda não foi instalado e 'blocked' nos outros casos
function showHelperStatus(result) {
    if (result.ok && result.gitRepo) {
        setStatus(els.helperStatus, 'warn', [
            ['A pasta da extensão é um repositório git, então o auxiliar não vai sobrescrevê-la.'],
            ['Atualize com ', { code: 'git pull' }, ' e recarregue a extensão.']
        ]);
        return 'blocked';
    }
    if (result.ok) {
        setStatus(els.helperStatus, 'ok', [['Auxiliar de atualização instalado ✓']]);
        return 'ready';
    }

    const detail = result.detail || '';
    if (/not found|no such native application/i.test(detail)) {
        setStatus(els.helperStatus, 'warn', INSTALL_STEPS);
        // No Firefox a página de detalhes não mostra a pasta: ficam só as instruções
        return IS_FIREFOX ? 'blocked' : 'missing';
    } else if (/forbidden/i.test(detail)) {
        setStatus(els.helperStatus, 'warn', [
            ['O auxiliar está instalado, mas não reconheceu esta extensão. Rode na pasta ', { code: 'updater' }, ':'],
            [{ code: `${INSTALLER.command} ${INSTALLER.idFlag} ${chrome.runtime.id}` }]
        ]);
    } else if (result.error === 'config_missing') {
        setStatus(els.helperStatus, 'error', [['A instalação do auxiliar está incompleta. Rode o ', { code: INSTALLER.file }, ' de novo.']]);
    } else {
        setStatus(els.helperStatus, 'error', [['Erro ao falar com o auxiliar:'], [{ code: detail || result.error }]]);
    }
    return 'blocked';
}

function showUpdateError(result) {
    const messages = {
        git_repo: [['A pasta é um repositório git; use ', { code: 'git pull' }, '.']],
        extension_dir_invalid: [['O auxiliar não achou a extensão em ', { code: result.detail }, '. Rode o ', { code: INSTALLER.file }, ' de novo.']],
        manifest_not_found: [['A release baixada não contém a extensão. Baixe manualmente em ', { link: RELEASES_URL, text: 'GitHub' }, '.']]
    };
    setStatus(els.releaseStatus, 'error', messages[result.error] || [
        ['A atualização falhou. Nenhum arquivo ficou pela metade: o auxiliar restaura a versão anterior em caso de erro.'],
        [{ code: result.detail || result.error }]
    ]);
}

async function runUpdate() {
    els.updateBtn.disabled = true;
    els.updateBtn.textContent = 'Baixando e instalando…';
    setStatus(els.releaseStatus, 'highlight', [['Baixando a nova versão do GitHub. Não feche esta janela.']]);

    const result = await callHelper('update');
    if (!result.ok) {
        showUpdateError(result);
        els.updateBtn.disabled = false;
        els.updateBtn.textContent = 'Tentar de novo';
        return;
    }

    await chrome.storage.local.set({ [UPDATED_FLAG_KEY]: result.version });
    els.updateBtn.textContent = 'Recarregando a extensão…';
    setStatus(els.releaseStatus, 'ok', [[`Arquivos atualizados para a versão ${result.version}. Recarregando a extensão…`]]);
    setTimeout(() => chrome.runtime.reload(), 1200);
}

async function init() {
    els.currentVersion.textContent = currentVersion;

    if (new URLSearchParams(location.search).has('updated')) {
        setStatus(els.updatedBanner, 'ok', [
            [`PinkDagger atualizado para a versão ${currentVersion}!`],
            ['Agora é só dar F5 na aba do Roll20.']
        ]);
    }

    const [releaseResult, helperResult] = await Promise.allSettled([fetchLatestRelease(), callHelper('ping')]);

    if (releaseResult.status === 'rejected') {
        els.latestVersion.textContent = '?';
        setStatus(els.releaseStatus, 'error', [
            ['Não foi possível consultar o GitHub agora.'],
            [{ code: releaseResult.reason.message }],
            ['Confira em ', { link: RELEASES_URL, text: 'github.com' }, '.']
        ]);
        return;
    }

    const release = releaseResult.value;
    const latestVersion = release.tag_name.replace(/^v/i, '');
    els.latestVersion.textContent = latestVersion;

    if (compareVersions(latestVersion, currentVersion) <= 0) {
        setStatus(els.releaseStatus, 'ok', [['Você já está com a versão mais recente.']]);
        return;
    }

    setStatus(els.releaseStatus, 'highlight', [
        [`Nova versão disponível: ${latestVersion}. `, { link: release.html_url, text: 'Ver no GitHub' }]
    ]);
    if (release.body) {
        els.releaseNotes.textContent = release.body.replace(/\r\n/g, '\n');
        els.notesSection.hidden = false;
    }

    const helperState = showHelperStatus(helperResult.value);
    els.updateBtn.hidden = false;
    if (helperState === 'missing') {
        // Sem o auxiliar, o botão continua clicável e leva até a pasta do instalador do auxiliar
        els.updateBtn.disabled = false;
        els.updateBtn.textContent = 'Instalar auxiliar de atualização';
        els.updateBtn.addEventListener('click', installHelperClick);
        return;
    }
    els.updateBtn.disabled = helperState !== 'ready';
    els.updateBtn.addEventListener('click', runUpdate);
}

init();
