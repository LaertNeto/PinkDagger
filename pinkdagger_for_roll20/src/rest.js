// Repouso: botão no topo da ficha (à esquerda dos Domínios). Passar o mouse mostra Repouso Curto e Longo;
// cada um abre uma janela com as ações do livro para marcar (quantas quiser), o atalho para a Reserva
// de cartas de domínio e o OK, que manda as ações escolhidas para o chat. No curto, as ações de
// recuperar já vão com a rolagem (1d4 + patamar).

const REST_OPTIONS = {
    short: [
        { key: 'prepare', name: 'Preparar-se', desc: 'Descreva como você se prepara para seguir se aventurando e ganhe 1 Ponto de Esperança. Caso se prepare com um ou mais membros do grupo, cada um de vocês recebe 2 Pontos de Esperança.' },
        { key: 'armor', name: 'Reparar Armadura', roll: true, desc: 'Descreva como você conserta sua armadura rapidamente, então recupere um número de PD igual a 1d4 + seu patamar. Você também pode fazer este movimento para recuperar a Armadura de um aliado.' },
        { key: 'stress', name: 'Reduzir Fadiga', roll: true, desc: 'Descreva como você descarrega suas frustrações ou se concentra, então recupere uma quantidade de PF igual a 1d4 + seu patamar.' },
        { key: 'wounds', name: 'Tratar Feridas', roll: true, desc: 'Descreva como cuida de seus ferimentos às pressas. Em seguida, recupere uma quantidade de Pontos de Vida igual a 1d4 + seu patamar. Você também pode fazer este movimento para tratar as feridas de um aliado.' }
    ],
    long: [
        { key: 'prepare', name: 'Preparar-se', desc: 'Descreva como você se prepara para seguir se aventurando e ganhe 1 Ponto de Esperança. Caso se prepare com um ou mais membros do grupo, cada um de vocês recebe 2 Pontos de Esperança.' },
        { key: 'armor', name: 'Reparar Armadura por Completo', desc: 'Descreva como você passa um bom tempo consertando sua armadura, então recupere todos seus Pontos de Armadura. Você pode fazer este movimento para recuperar a Armadura de um aliado.' },
        { key: 'wounds', name: 'Tratar Todas as Feridas', desc: 'Descreva como você cuida de suas feridas, então recupere todos os seus Pontos de Vida. Você também pode fazer este movimento para tratar as feridas de um aliado.' },
        { key: 'stress', name: 'Zerar Fadiga', desc: 'Descreva como você descarrega suas frustrações ou se concentra, então recupere seus Pontos de Fadiga por completo.' },
        { key: 'project', name: 'Trabalhar em um Projeto', project: true, desc: 'Inicie ou continue o trabalho em um projeto.' }
    ]
};

const REST_TITLES = { short: 'Repouso Curto', long: 'Repouso Longo' };

// Patamar do personagem pelo nível: 1 no nível 1, 2 nos níveis 2 a 4, 3 de 5 a 7 e 4 de 8 a 10
function getRestTier(level) {
    if (level <= 1) return 1;
    if (level <= 4) return 2;
    if (level <= 7) return 3;
    return 4;
}

function getRestCharacterLevel(doc) {
    const input = findAttributeInput(doc, ['nível', 'nivel']);
    return Math.max(parseInt(input?.value, 10) || 1, 1);
}

// "{", "}" e "=" quebrariam o campo do template; quebras de linha viram espaço
function cleanRestText(text) {
    return String(text ?? '').replace(/[{}=]/g, '').replace(/\s+/g, ' ').trim();
}

// Mensagem do chat: só o título e as ações escolhidas, uma por linha, num campo sem nome
function buildRestMessage(charName, kind, selectedKeys, projectText, tier) {
    const lines = REST_OPTIONS[kind]
        .filter(option => selectedKeys.includes(option.key))
        .map(option => {
            if (option.project) return `${option.name}: ${cleanRestText(projectText)}`;
            if (option.roll) return `${option.name} [[1d4+${tier}]]`;
            return option.name;
        });
    const title = cleanRestText(`Repouso ${charName}`.trim());
    return `&{template:default} {{name=${title}\n}} {{${lines.join('\n')}\n}}`;
}

function openRestModal(doc, kind) {
    doc.getElementById('dh-rest-modal')?.remove();
    const options = REST_OPTIONS[kind];
    if (!options) return;

    const level = getRestCharacterLevel(doc);
    const tier = getRestTier(level);
    const hasRoll = options.some(option => option.roll);

    const overlay = doc.createElement('div');
    overlay.id = 'dh-rest-modal';
    overlay.className = 'dh-modal-overlay';
    overlay.innerHTML = `
        <div class="dh-modal-box dh-rest-box">
            <h3 class="dh-modal-title">🛏️ ${REST_TITLES[kind]}</h3>
            <div class="dh-rest-hint">Marque as ações que vai fazer. Passe o mouse no nome para ver o que ela faz.${hasRoll ? ` As recuperações rolam <strong>1d4 + ${tier}</strong> (seu patamar).` : ''}</div>
            <div class="dh-rest-options">
                ${options.map(option => `
                    <label class="dh-rest-option" data-key="${option.key}">
                        <input type="checkbox" data-key="${option.key}">
                        <span class="dh-rest-name" title="${escapeHtml(option.desc)}">${escapeHtml(option.name)}${option.roll ? ` <small>1d4+${tier}</small>` : ''}</span>
                        ${option.project ? '<input type="text" class="dh-modal-input dh-rest-project" placeholder="Qual projeto? Ex.: Desvendar o mapa" disabled>' : ''}
                    </label>`).join('')}
            </div>
            <button type="button" class="dh-rest-vault-btn" id="dh-rest-vault">🗃️ Trocar cartas de domínio com a Reserva</button>
            <div class="dh-import-pdf-status" id="dh-rest-status"></div>
            <div class="dh-modal-actions">
                <button type="button" class="dh-modal-btn dh-modal-btn-cancel" id="dh-rest-cancel">Cancelar</button>
                <button type="button" class="dh-modal-btn dh-modal-btn-save" id="dh-rest-ok">OK</button>
            </div>
        </div>
    `;
    doc.body.appendChild(overlay);

    const statusElem = overlay.querySelector('#dh-rest-status');
    const projectInput = overlay.querySelector('.dh-rest-project');
    const setStatus = (text) => {
        statusElem.textContent = text;
        statusElem.classList.toggle('dh-import-pdf-status--error', !!text);
    };

    overlay.addEventListener('change', (e) => {
        const checkbox = e.target.closest('input[type="checkbox"][data-key]');
        if (!checkbox) return;
        checkbox.closest('.dh-rest-option').classList.toggle('dh-rest-option--on', checkbox.checked);
        // O projeto só pode ser escrito com a caixa marcada
        if (projectInput && checkbox.getAttribute('data-key') === 'project') {
            projectInput.disabled = !checkbox.checked;
            if (checkbox.checked) projectInput.focus();
        }
        setStatus('');
    });

    // Clicar na caixa de texto não pode desmarcar a ação (ela fica dentro do label)
    projectInput?.addEventListener('click', (e) => e.preventDefault());

    overlay.querySelector('#dh-rest-vault').addEventListener('click', () => openVaultModal(doc));
    overlay.querySelector('#dh-rest-cancel').addEventListener('click', () => overlay.remove());

    overlay.querySelector('#dh-rest-ok').addEventListener('click', () => {
        const selected = Array.from(overlay.querySelectorAll('input[type="checkbox"][data-key]:checked')).map(cb => cb.getAttribute('data-key'));
        if (!selected.length) {
            setStatus('Marque pelo menos uma ação.');
            return;
        }
        if (selected.includes('project') && !cleanRestText(projectInput?.value)) {
            setStatus('Escreva em qual projeto você vai trabalhar.');
            projectInput?.focus();
            return;
        }
        const chat = getRoll20Chat(doc);
        if (!chat) {
            setStatus('Não foi possível encontrar o chat do Roll20. Abra a ficha pela janela do Roll20 (não em pop-out sozinha).');
            return;
        }
        const message = buildRestMessage(getSheetCharacterName(doc), kind, selected, projectInput?.value, tier);
        sendChatAsSheetCharacter(chat, doc, isGmRollEnabled(doc) ? `/w gm ${message}` : message);
        overlay.remove();
    });
}

// Botão "Repouso" do topo: o menu aparece ao passar o mouse (e ao focar pelo teclado)
function setupRestButton(doc, wrapper) {
    wrapper.addEventListener('click', (e) => {
        const item = e.target.closest('[data-rest]');
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        wrapper.blur?.();
        openRestModal(doc, item.getAttribute('data-rest'));
    });
}
