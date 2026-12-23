function setupMoneyControl(doc, root, key, moneyObj, possibleNames) {
    const inputElem = root.querySelector(`#dh-money-${key}`);
    const btnUp = root.querySelector(`#dh-${key}-up`);
    const btnDown = root.querySelector(`#dh-${key}-down`);

    if (btnUp && btnDown && inputElem) {
        const save = (val) => {
            // Busca o campo novamente: o Roll20 recria a linha do atributo e a referência antiga fica solta
            const targetInput = findAttributeInput(doc, possibleNames) || moneyObj.input;
            if (targetInput) updateOriginalInput(targetInput, val);
        };

        btnUp.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            let val = parseInt(inputElem.value, 10);
            if (isNaN(val)) val = 0;
            val++;
            inputElem.value = val;
            save(val);
        });

        btnDown.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            let val = parseInt(inputElem.value, 10);
            if (isNaN(val)) val = 0;
            if (val > 0) val--;
            inputElem.value = val;
            save(val);
        });
    }
}

// Tempo sem digitar até salvar a caixa de texto na macro do Roll20
const MACRO_TEXT_SAVE_DELAY_MS = 1000;

// Salva agora todas as caixas de texto com alterações pendentes. Chamado antes de
// redesenhar a ficha e quando a janela vai ser fechada, para nada se perder.
function flushPendingMacroTextSaves(doc) {
    const pending = doc.__pinkdaggerPendingTextSaves;
    if (!pending) return;
    Array.from(pending).forEach(flush => flush());
}

// Caixa de texto ligada ao conteúdo inteiro de uma macro (Inventário e macros txt_)
function setupMacroTextarea(doc, textarea, macroName, originalField) {
    // Busca a macro novamente: o Roll20 recria a linha ao salvar e a referência antiga fica solta
    const findAbil = () => findAbilityElementByName(doc, macroName);
    const findField = (abil) => abil?.querySelector('textarea, input[name*="action"]') || originalField;

    if (!doc.__pinkdaggerPendingTextSaves) {
        doc.__pinkdaggerPendingTextSaves = new Set();
        const flushAll = () => flushPendingMacroTextSaves(doc);
        doc.defaultView?.addEventListener('pagehide', flushAll);
        doc.addEventListener('visibilitychange', () => {
            if (doc.visibilityState === 'hidden') flushAll();
        });
    }
    const pending = doc.__pinkdaggerPendingTextSaves;

    let saveTimer = null;

    // O texto só fica gravado no Roll20 ao clicar em Salvar na macro. Antes isso só
    // acontecia no evento "change" (ao sair do campo), que não dispara se a ficha for
    // redesenhada, fechada ou recarregada com o cursor ainda na caixa: o texto se perdia.
    const flush = () => {
        clearTimeout(saveTimer);
        saveTimer = null;
        pending.delete(flush);

        const abil = findAbil();
        updateOriginalInput(findField(abil), textarea.value);
        const saveBtn = abil?.querySelector('.saveabil');
        if (!saveBtn) return;

        // Salvar recria a linha da macro no Roll20; se isso tirar o foco de quem
        // ainda está digitando, o cursor volta para o mesmo lugar
        const hadFocus = textarea.ownerDocument.activeElement === textarea;
        const { selectionStart, selectionEnd } = textarea;
        saveBtn.click();
        if (hadFocus && textarea.isConnected && textarea.ownerDocument.activeElement !== textarea) {
            textarea.focus();
            textarea.setSelectionRange(selectionStart, selectionEnd);
        }
    };

    textarea.addEventListener('input', () => {
        updateOriginalInput(findField(findAbil()), textarea.value);
        pending.add(flush);
        clearTimeout(saveTimer);
        saveTimer = setTimeout(flush, MACRO_TEXT_SAVE_DELAY_MS);
    });

    const flushIfPending = () => {
        if (pending.has(flush)) flush();
    };
    textarea.addEventListener('change', flushIfPending);
    textarea.addEventListener('blur', flushIfPending);

    const savedHeight = getSavedTextareaHeight(doc, macroName);
    if (savedHeight) textarea.style.height = `${savedHeight}px`;

    // Só grava com o mouse pressionado na caixa: a troca de aba também muda o tamanho (0 quando oculta)
    let pressed = false;
    textarea.addEventListener('mousedown', () => { pressed = true; });
    textarea.addEventListener('mouseup', () => { pressed = false; });
    new ResizeObserver(() => {
        const height = textarea.offsetHeight;
        if (pressed && height > 0 && height !== getSavedTextareaHeight(doc, macroName)) {
            saveTextareaHeight(doc, macroName, height);
        }
    }).observe(textarea);
}

function findAttributeInput(doc, possibleNames) {
    const attributeElements = doc.querySelectorAll('.attributesabilities .attributes .attrib');
    for (let i = 0; i < attributeElements.length; i++) {
        const attr = attributeElements[i];
        const nameElem = attr.querySelector('.attrname');
        const name = nameElem?.innerText?.trim().toLowerCase() || (attr.querySelector('.attrname input')?.value?.trim().toLowerCase() || '');
        if (possibleNames.includes(name)) {
            return attr.querySelector('.current input');
        }
    }
    return null;
}

function setupDefenseControl(doc, root, key, defObj, possibleNames) {
    const valElem = root.querySelector(`#dh-defense-val-${key}`);
    const btnUp = root.querySelector(`#dh-def-${key}-up`);
    const btnDown = root.querySelector(`#dh-def-${key}-down`);

    if (btnUp && btnDown && valElem) {
        btnUp.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            let val = parseInt(valElem.innerText, 10);
            if (isNaN(val)) val = 0;
            val++;
            valElem.innerText = val;
            defObj.val = val;
            const targetInput = findAttributeInput(doc, possibleNames) || defObj.input;
            if (targetInput) updateOriginalInput(targetInput, val);
        });

        btnDown.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            let val = parseInt(valElem.innerText, 10);
            if (isNaN(val)) val = 0;
            if (val > 0) val--;
            valElem.innerText = val;
            defObj.val = val;
            const targetInput = findAttributeInput(doc, possibleNames) || defObj.input;
            if (targetInput) updateOriginalInput(targetInput, val);
        });
    }
}

function getTrackerBarHTML(trackerKey, tracker) {
    const totalDots = Math.max(tracker.max, tracker.current, 1);
    let dotsHTML = '';
    for (let i = 1; i <= totalDots; i++) {
        dotsHTML += `<div class="dh-dot ${trackerKey} ${i <= tracker.current ? 'active' : 'inactive'}"></div>`;
    }
    return `
        <div class="dh-tracker-bar" data-tracker="${trackerKey}">
            <button type="button" class="dh-defense-spin-btn dh-tracker-down" title="Diminuir">−</button>
            <div class="dh-dots-container">${dotsHTML}</div>
            <button type="button" class="dh-defense-spin-btn dh-tracker-up" title="Aumentar">+</button>
        </div>
    `;
}

function setupTrackerBars(doc, root, trackers) {
    root.querySelectorAll('.dh-tracker-bar').forEach(bar => {
        const trackerKey = bar.getAttribute('data-tracker');
        const tracker = trackers[trackerKey];
        const dots = bar.querySelectorAll('.dh-dot');
        const valueElem = bar.closest('.dh-stat-box').querySelector('.dh-stat-value');
        let current = tracker.current;

        const changeTracker = (e, delta) => {
            e.preventDefault();
            e.stopPropagation();
            const newVal = current + delta;
            if (newVal < 0 || newVal > dots.length) return;

            // Busca o campo novamente: o Roll20 recria a linha do atributo e a referência antiga fica solta
            const targetInput = findAttributeInput(doc, [trackerKey]);
            if (!targetInput) return;

            current = newVal;
            updateOriginalInput(targetInput, current);
            valueElem.innerText = `${current} / ${tracker.max}`;
            dots.forEach((dot, idx) => {
                dot.classList.toggle('active', idx < current);
                dot.classList.toggle('inactive', idx >= current);
            });
        };

        bar.querySelector('.dh-tracker-down').addEventListener('click', (e) => changeTracker(e, -1));
        bar.querySelector('.dh-tracker-up').addEventListener('click', (e) => changeTracker(e, 1));
    });
}

function renderFearSheet(doc, root, medoStats) {
    const headerMeta = doc.querySelector('.dh-header-meta');
    if (headerMeta) {
        headerMeta.style.display = 'none';
    }

    if (!medoStats.exists) {
        root.innerHTML = `
            <div class="dh-fear-container">
                <div class="dh-fear-label">Medo</div>
                <button class="dh-add-missing-btn" id="dh-fear-create-attr">+ Criar atributo Medo</button>
            </div>
        `;
        root.querySelector('#dh-fear-create-attr')?.addEventListener('click', () => {
            addNewAttributeToRoll20(doc, 'Medo', null, '0', false, false, true);
        });
        return;
    }

    const maxVal = medoStats.max || FEAR_DEFAULT_MAX;
    let currentVal = Math.min(Math.max(medoStats.val, 0), maxVal);

    root.innerHTML = `
        <div class="dh-fear-container">
            <div class="dh-fear-label">Medo</div>
            <div class="dh-fear-controls">
                <button type="button" class="dh-fear-btn" id="dh-fear-down" title="Gastar Medo">−</button>
                <div class="dh-fear-value"><span id="dh-fear-val">${currentVal}</span><span class="dh-fear-max">/ ${maxVal}</span></div>
                <button type="button" class="dh-fear-btn" id="dh-fear-up" title="Ganhar Medo">+</button>
            </div>
            <div class="dh-fear-pips" id="dh-fear-pips"></div>
        </div>
    `;

    const valElem = root.querySelector('#dh-fear-val');
    const pipsElem = root.querySelector('#dh-fear-pips');
    const renderPips = () => {
        let pipsHTML = '';
        for (let i = 1; i <= maxVal; i++) {
            pipsHTML += `<span class="dh-fear-pip${i <= currentVal ? ' dh-fear-pip-filled' : ''}"></span>`;
        }
        pipsElem.innerHTML = pipsHTML;
    };
    renderPips();

    let busy = false;
    const changeFear = async (delta, macro) => {
        if (busy) return;
        const newVal = currentVal + delta;
        if (newVal < 0 || newVal > maxVal) return;

        busy = true;
        currentVal = newVal;
        valElem.innerText = currentVal;
        renderPips();

        // Busca o campo novamente: o Roll20 recria a linha do atributo e a referência antiga fica solta
        const targetInput = findAttributeInput(doc, [medoStats.attrName.toLowerCase()]) || medoStats.input;
        if (targetInput) updateOriginalInput(targetInput, currentVal);

        // Aguarda o Roll20 registrar o novo valor antes de o macro ler @{medo}
        await delay(300);
        await ensureMacroAndTrigger(doc, macro.name, macro.action(medoStats.attrName));
        busy = false;
    };

    root.querySelector('#dh-fear-down')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        changeFear(-1, FEAR_MACROS.menos);
    });

    root.querySelector('#dh-fear-up')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        changeFear(1, FEAR_MACROS.mais);
    });
}

// Modo simplificado: o CSS esconde os detalhes e o tooltip mostra o card completo
function applySimpleCardView(doc, root, containerSelectors) {
    if (getPinkDaggerSettings().cardView !== 'simple') return;
    root.classList.add('dh-cards-simple');
    containerSelectors.forEach(selector => {
        const container = root.querySelector(selector);
        if (!container) return;
        attachCardTooltip(doc, container, '.dh-heritage-card, .dh-weapon-card, .dh-domain-card', (cardElem) => {
            const clone = cardElem.cloneNode(true);
            clone.querySelectorAll('.dh-card-edit-btn, .dh-weapon-edit-btn, .dh-card-counter-btn').forEach(btn => btn.remove());
            return clone.outerHTML;
        });
    });
}

// Itens, nos cards (#dh-items-container) e na faixa Em Mãos da Oficial (#dh-inhand-container):
// clicar usa (rola) a macro no chat, −/+ muda a quantidade, ⭐ marca/desmarca Em Mãos e ✏️ abre o editor
function setupItemCards(doc, root, itemItems) {
    const onClick = (e) => {
        const qtyBtn = e.target.closest('[data-qty-step]');
        if (qtyBtn) {
            e.preventDefault();
            e.stopPropagation();
            const rawName = qtyBtn.closest('.dh-item-qty').getAttribute('data-card-fullname');
            const newValue = updateItemQuantityInRoll20(doc, rawName, parseInt(qtyBtn.getAttribute('data-qty-step'), 10));
            // O mesmo item pode aparecer no Equipamento e em Em Mãos: atualiza os dois
            if (newValue !== null) {
                root.querySelectorAll('.dh-item-qty').forEach(qtyElem => {
                    if (qtyElem.getAttribute('data-card-fullname') === rawName) qtyElem.querySelector('.dh-item-qty-val').textContent = newValue;
                });
            }
            return;
        }
        if (e.target.closest('.dh-item-qty')) return;

        const starBtn = e.target.closest('.dh-item-star');
        if (starBtn) {
            e.preventDefault();
            e.stopPropagation();
            if (toggleItemInHandInRoll20(doc, starBtn.getAttribute('data-card-fullname')) !== null) {
                setTimeout(() => populateDaggerheartData(doc), 150);
            }
            return;
        }

        const editBtn = e.target.closest('.dh-item-edit-btn');
        if (editBtn) {
            e.preventDefault();
            e.stopPropagation();
            openEditItemModalForMacro(doc, editBtn.getAttribute('data-card-fullname'));
            return;
        }
        const card = e.target.closest('[data-card-fullname]');
        if (card) triggerRollForAbilityName(doc, card.getAttribute('data-card-fullname'));
    };

    // Na Oficial, os itens do Equipamento e de Em Mãos são chips; nas outras, cards
    ['#dh-items-container', '#dh-inhand-container'].forEach(selector => {
        const container = root.querySelector(selector);
        if (!container) return;
        container.addEventListener('click', onClick);
        // Passar o mouse num chip mostra a carta inteira do item (sem os botões). Só nos chips:
        // nos cards do Simplificado o tooltip já vem do applySimpleCardView
        if (!container.querySelector('.dh-of-inhand-chip')) return;
        attachCardTooltip(doc, container, '.dh-of-inhand-chip', (chip) => {
            const item = itemItems.find(i => i.rawName === chip.getAttribute('data-card-fullname'));
            if (!item) return '';
            const wrapper = doc.createElement('div');
            wrapper.className = 'dh-of dh-of-inhand-tooltip';
            wrapper.innerHTML = getOfficialItemCardHTML(item);
            wrapper.querySelectorAll('.dh-card-edit-btn, .dh-card-counter-btn, .dh-item-star').forEach(btn => btn.remove());
            return wrapper.outerHTML;
        });
    });
}

// −/+ dos contadores das cartas: muda o valor na hora e salva na macro do Roll20
function setupCardCounters(doc, root) {
    // A quantidade dos itens usa o mesmo visual, mas tem o próprio clique (no #dh-items-container)
    root.querySelectorAll('.dh-card-counter:not(.dh-item-qty) .dh-card-counter-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation(); // o clique no card rola a macro
            const counterElem = btn.closest('.dh-card-counter');
            const newValue = updateCardCounterInRoll20(
                doc,
                counterElem.getAttribute('data-card-fullname'),
                counterElem.getAttribute('data-counter-name'),
                parseInt(btn.getAttribute('data-counter-step'), 10)
            );
            if (newValue !== null) {
                counterElem.querySelector('.dh-card-counter-current').textContent = newValue;
            }
        });
    });
}

function populateDaggerheartData(doc) {
    const root = doc.getElementById('dh-content-root');
    if (!root) return;

    // O re-render recria as caixas de texto: o que ainda não foi salvo vai para o Roll20 antes
    flushPendingMacroTextSaves(doc);

    // O Repouso só aparece na ficha de personagem (ligado mais abaixo)
    const restElem = doc.getElementById('dh-rest');
    if (restElem) restElem.style.display = 'none';

    // O re-render remove os cards; o tooltip e o modo simplificado são reaplicados abaixo
    hideCardTooltip(doc);
    root.classList.remove('dh-cards-simple');

    const charNameElem = doc.getElementById('dh-char-name');
    if (charNameElem) {
        const charName = getSheetCharacterName(doc);
        charNameElem.innerText = charName ? `${charName} (PinkDagger)` : 'PinkDagger';
    }

    const attributeElements = doc.querySelectorAll('.attributesabilities .attributes .attrib');
    
    const fixedTraits = FIXED_TRAITS;
    const fixedTrackers = FIXED_TRACKERS;

    let traitsMap = {};
    let trackersMap = {};
    let defenses = { evasao: null, menor: null, maior: null };
    let unmappedStats = [];
    let moneyMap = { 
        punhado: { val: 0, input: null, exists: false }, 
        bolsa: { val: 0, input: null, exists: false }, 
        bau: { val: 0, input: null, exists: false } 
    };
    let nivelVal = null;
    // Domínios do personagem (atributos Dominio1 e Dominio2)
    const domainSlots = [{ val: '', exists: false }, { val: '', exists: false }];
    let profVal = null;
    let isNpc = false;
    let isPc = false;
    let isFear = false;
    let isCompanion = false;
    let medoStats = { val: 0, max: null, input: null, attrName: 'medo', exists: false };
    let npcStats = { 
        dificuldade: { val: '-', exists: false }, 
        atq: { val: '-', exists: false }, 
        alcance: { val: '-', exists: false }, 
        dano: { val: '-', exists: false }, 
        tipo_dano: { val: '', exists: false },
        nome_ataque: { val: '', exists: false },
        limiares: { val: '', exists: false },
        tipo: { val: '', exists: false },
        tier: { val: '-', exists: false },
        description: { val: '', exists: false },
        motiv_tatic: { val: '', exists: false }
    };

    attributeElements.forEach(attr => {
        const nameElem = attr.querySelector('.attrname');
        const name = nameElem?.innerText?.trim() || (attr.querySelector('.attrname input')?.value?.trim() || '');
        const currentInput = attr.querySelector('.current input');
        const currentSpan = attr.querySelector('.current span');
        const currentVal = currentInput ? currentInput.value : (currentSpan ? currentSpan.innerText : '-');
        
        const maxInput = attr.querySelector('.max input');
        const maxSpan = attr.querySelector('.max span');
        const maxVal = maxInput ? maxInput.value : (maxSpan ? maxSpan.innerText : null);

        const lowerName = name.toLowerCase();

        if (fixedTraits.includes(lowerName)) {
            traitsMap[lowerName] = { current: currentVal, originalName: name, exists: true };
        } else if (fixedTrackers.includes(lowerName)) {
            trackersMap[lowerName] = { 
                current: parseInt(currentVal, 10) || 0, 
                max: parseInt(maxVal || currentVal, 10) || 0,
                exists: true
            };
        } else if (lowerName === 'evasão' || lowerName === 'evasao') {
            defenses.evasao = { val: currentVal, input: currentInput, exists: true };
        } else if (lowerName === 'limiar-menor' || lowerName === 'limiar menor') {
            defenses.menor = { val: currentVal, input: currentInput, exists: true };
        } else if (lowerName === 'limiar-maior' || lowerName === 'limiar maior') {
            defenses.maior = { val: currentVal, input: currentInput, exists: true };
        } else if (/^dom[ií]nio[\s_-]?[12]$/.test(lowerName)) {
            domainSlots[parseInt(lowerName.slice(-1), 10) - 1] = { val: String(currentVal ?? '').trim(), exists: true };
        } else if (lowerName === 'nivel' || lowerName === 'nível') {
            nivelVal = currentVal;
        } else if (lowerName === 'proficiência' || lowerName === 'proficiencia') {
            profVal = currentVal;
        } else if (lowerName === 'punhado' || lowerName === 'moeda_punhado') {
            moneyMap.punhado = { val: parseInt(currentVal, 10) || 0, input: currentInput, exists: true };
        } else if (lowerName === 'bolsa' || lowerName === 'moeda_bolsa') {
            moneyMap.bolsa = { val: parseInt(currentVal, 10) || 0, input: currentInput, exists: true };
        } else if (lowerName === 'baú' || lowerName === 'bau' || lowerName === 'moeda_bau') {
            moneyMap.bau = { val: parseInt(currentVal, 10) || 0, input: currentInput, exists: true };
        } else if (lowerName === 'pinkdagger_npc') {
            isNpc = true;
        } else if (lowerName === 'pinkdagger_pc') {
            isPc = true;
        } else if (lowerName === 'pinkdagger_fear') {
            isFear = true;
        } else if (lowerName === 'pinkdagger_companion') {
            isCompanion = true;
        } else if (lowerName === 'medo') {
            medoStats = {
                val: parseInt(currentVal, 10) || 0,
                max: parseInt(maxVal, 10) || null,
                input: currentInput,
                attrName: name,
                exists: true
            };
        } else if (lowerName === 'dificuldade') {
            npcStats.dificuldade = { val: currentVal, exists: true };
        } else if (lowerName === 'limiares' || lowerName === 'limiar') {
            // Formato novo: menor no atual e maior no máximo. O antigo ("19/33" no atual) continua valendo.
            const thresholdsVal = String(maxVal ?? '').trim() && !String(currentVal).includes('/')
                ? `${String(currentVal).trim()}/${String(maxVal).trim()}`
                : currentVal;
            npcStats.limiares = { val: thresholdsVal, exists: true };
            if (thresholdsVal && thresholdsVal.includes('/')) {
                const parts = thresholdsVal.split('/');
                if (!defenses.menor) defenses.menor = { val: parts[0].trim(), exists: true };
                if (!defenses.maior) defenses.maior = { val: parts[1].trim(), exists: true };
            }
        } else if (lowerName === 'atq' || lowerName === 'ataque') {
            npcStats.atq = { val: currentVal, exists: true, attrName: name };
        } else if (lowerName === 'nome_ataque' || lowerName === 'nome-ataque' || lowerName === 'nome ataque' || lowerName === 'arma' || lowerName === 'nome_arma') {
            npcStats.nome_ataque = { val: currentVal, exists: true, attrName: name };
        } else if (lowerName === 'alcance') {
            npcStats.alcance = { val: currentVal, exists: true, attrName: name };
        } else if (lowerName === 'dano') {
            npcStats.dano = { val: currentVal, exists: true, attrName: name };
        } else if (lowerName === 'tipo_dano' || lowerName === 'tipo-dano' || lowerName === 'tipo de dano' || lowerName === 'tipo do dano' || lowerName === 'dano_tipo') {
            npcStats.tipo_dano = { val: currentVal, exists: true, attrName: name };
        } else if (lowerName === 'tipo') {
            npcStats.tipo = { val: currentVal, exists: true };
        } else if (lowerName === 'tier') {
            npcStats.tier = { val: currentVal, exists: true };
        } else if (lowerName === 'flavor' || lowerName === 'description' || lowerName === 'descrição' || lowerName === 'descricao' || lowerName === 'desc') {
            npcStats.description = { val: currentVal, exists: true };
        } else if (lowerName === 'motiv_tatic' || lowerName === 'motiv_tatics' || lowerName === 'motivações e táticas' || lowerName === 'motivacoes e taticas' || lowerName === 'motivação e tática' || lowerName === 'motivacao e tatica' || lowerName === 'motivacoes_taticas' || lowerName === 'táticas' || lowerName === 'taticas' || lowerName === 'motivação' || lowerName === 'motivacao') {
            npcStats.motiv_tatic = { val: currentVal, exists: true };
        } else if (name) {
            unmappedStats.push({ name, current: currentVal, max: maxVal, originalInput: currentInput });
        }
    });

    // ========== FEAR SHEET RENDERING ==========
    if (isFear) {
        renderFearSheet(doc, root, medoStats);
        return;
    }

    // ========== COMPANION SHEET RENDERING ==========
    if (isCompanion) {
        renderCompanionSheet(doc, root, {
            profVal,
            evasao: defenses.evasao,
            fadiga: trackersMap['fadiga'],
            atq: npcStats.atq
        });
        return;
    }

    // ========== NPC SHEET RENDERING ==========
    if (isNpc) {
        const headerMeta = doc.querySelector('.dh-header-meta');
        if (headerMeta) {
            headerMeta.style.display = 'none';
        }

        const abilityElements = doc.querySelectorAll('.attributesabilities .abilities .abil');

        // --- Vida e Fadiga (apenas máximas) ---
        const vidaData = trackersMap['vida'];
        const fadigaData = trackersMap['fadiga'];
        const vidaMax = vidaData ? (vidaData.max || vidaData.current || '-') : '-';
        const fadigaMax = fadigaData ? (fadigaData.max || fadigaData.current || '-') : '-';

        // --- Mapa de atributos para resolução de variáveis nos macros ---
        const attrMap = {
            'atq': npcStats.atq.exists ? npcStats.atq.val : '',
            'ataque': npcStats.atq.exists ? npcStats.atq.val : '',
            'dano': npcStats.dano.exists ? npcStats.dano.val : '',
            'damage': npcStats.dano.exists ? npcStats.dano.val : '',
            'tipo_dano': npcStats.tipo_dano.exists ? npcStats.tipo_dano.val : '',
            'tipo-dano': npcStats.tipo_dano.exists ? npcStats.tipo_dano.val : '',
            'dano_tipo': npcStats.tipo_dano.exists ? npcStats.tipo_dano.val : '',
            'tipo': npcStats.tipo.exists ? npcStats.tipo.val : '',
            'alcance': npcStats.alcance.exists ? npcStats.alcance.val : '',
            'proficiência': profVal || '',
            'proficiencia': profVal || ''
        };

        // --- 1. FORA DE QUALQUER SEÇÃO (Topo da ficha) ---
        let tierTipoHTML = '';
        if (npcStats.tipo.exists && npcStats.tier.exists) {
            const tNum = parseInt(npcStats.tier.val, 10);
            const patamarStr = !isNaN(tNum) ? `${tNum}º patamar` : `${npcStats.tier.val}`;
            tierTipoHTML = `<div class="dh-npc-tier-tipo">${npcStats.tipo.val} (${patamarStr})</div>`;
        } else {
            let tierPart = npcStats.tier.exists 
                ? `Tier ${npcStats.tier.val}` 
                : `Tier <button class="dh-add-missing-btn" data-missing-npc-attr="tier" data-default="1">+</button>`;

            let tipoPart = npcStats.tipo.exists 
                ? npcStats.tipo.val 
                : `<button class="dh-add-missing-btn" data-missing-npc-attr="tipo" data-default="Solo">+ Tipo</button>`;

            tierTipoHTML = `<div class="dh-npc-tier-tipo">${tipoPart} ${tierPart}</div>`;
        }

        let descPart = npcStats.description.exists 
            ? `<div class="dh-npc-desc">${formatTextWithNewlines(npcStats.description.val)}</div>`
            : `<div style="margin: 3px 0;"><button class="dh-add-missing-btn" data-missing-npc-attr="flavor" data-default="">+ Flavor / Descrição</button></div>`;

        let motivPart = npcStats.motiv_tatic.exists 
            ? `<div class="dh-npc-tactics"><span class="dh-npc-tactics-label">Motivações e táticas:</span> ${formatTextWithNewlines(npcStats.motiv_tatic.val)}</div>`
            : `<div style="margin: 3px 0;"><button class="dh-add-missing-btn" data-missing-npc-attr="motiv_tatic" data-default="">+ Motivações e táticas</button></div>`;

        let npcHeaderHTML = `
            <div class="dh-npc-header-info">
                ${tierTipoHTML}
                ${descPart}
                ${motivPart}
            </div>
        `;

        // --- 2. Busca de Macros: Arma/Ataque, Experiências e Habilidades ---
        let attackCardHTML = '';
        let abilityCardsHTML = '';
        let expCardsHTML = '';
        let expCount = 0;
        let attackMacroFullName = null;
        let attackEditData = null;
        // Os mesmos dados em texto corrido, para o bloco de monstro da visualização Oficial
        let officialAttack = null;
        const officialExps = [];
        const officialAbilities = [];

        if (abilityElements.length > 0) {
            abilityElements.forEach((abil, abilIdx) => {
                const nameElem = abil.querySelector('.abilname');
                const rawName = nameElem?.innerText?.trim() || (abil.querySelector('.abilname input')?.value?.trim() || '');
                const lowerName = rawName.toLowerCase();

                if (rawName.startsWith('=====')) return;

                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const isAttackMacro = lowerName === 'ataque' || 
                                     lowerName.startsWith('wea_') || 
                                     lowerName.startsWith('ataque_') ||
                                     (npcStats.nome_ataque.exists && lowerName === npcStats.nome_ataque.val.toLowerCase().trim());

                if (isAttackMacro) {
                    attackMacroFullName = rawName;
                    const fields = extractMacroFields(macroContent);
                    const macroNameField = fields['name'] ? formatTextWithNewlines(fields['name']) : '';
                    const attackTitle = npcStats.nome_ataque.exists 
                        ? npcStats.nome_ataque.val 
                        : (macroNameField || (rawName.startsWith('wea_') ? rawName.substring(4).trim() : 'Ataque'));
                    
                    // Tradução do dano e tipo_dano usando o helper de resolução de variáveis de macro
                    const rawDamage = fields['dano'] || fields['damage'] || '';
                    let resolvedDamage = resolveMacroVariables(rawDamage, attrMap);
                    if (!resolvedDamage && npcStats.dano.exists) {
                        resolvedDamage = `${npcStats.dano.val} ${npcStats.tipo_dano.exists ? npcStats.tipo_dano.val : ''}`.trim();
                    }

                    let damageTagHTML = '';
                    if (resolvedDamage) {
                        damageTagHTML = `<span class="dh-weapon-damage-tag">${resolvedDamage}</span>`;
                    } else {
                        let missingDmgParts = [];
                        if (!npcStats.dano.exists) {
                            missingDmgParts.push(`<button class="dh-add-missing-btn" data-missing-npc-attr="dano" data-default="4d12+15" title="Adicionar Dano">+ Dano</button>`);
                        }
                        if (!npcStats.tipo_dano.exists) {
                            missingDmgParts.push(`<button class="dh-add-missing-btn" data-missing-npc-attr="tipo_dano" data-default="fís" title="Adicionar Tipo de Dano">+ Tipo de Dano</button>`);
                        }
                        damageTagHTML = missingDmgParts.join(' ');
                    }

                    // Tradução do alcance
                    const rawAlcance = fields['alcance'] || '';
                    let resolvedAlcance = resolveMacroVariables(rawAlcance, attrMap);
                    if (!resolvedAlcance) {
                        resolvedAlcance = npcStats.alcance.exists ? npcStats.alcance.val : '';
                    }
                    let alcanceTagHTML = resolvedAlcance 
                        ? `<span class="dh-weapon-trait-tag">${resolvedAlcance}</span>`
                        : `<button class="dh-add-missing-btn" data-missing-npc-attr="alcance" data-default="próximo" title="Adicionar Alcance">+ Alcance</button>`;

                    // Bônus de ataque
                    let atqTagHTML = '';
                    if (npcStats.atq.exists) {
                        const valStr = String(npcStats.atq.val).trim();
                        const prefix = valStr.startsWith('+') || valStr.startsWith('-') ? '' : '+';
                        atqTagHTML = `<span class="dh-weapon-trait-tag" style="color: #f1c40f; border-color: rgba(241, 196, 15, 0.4); background: rgba(241, 196, 15, 0.15);">ATQ ${prefix}${valStr}</span>`;
                    } else {
                        atqTagHTML = `<button class="dh-add-missing-btn" data-missing-npc-attr="atq" data-default="10" title="Adicionar Atributo Atq">+ Atq</button>`;
                    }

                    const atqText = npcStats.atq.exists
                        ? `${/^[+-]/.test(String(npcStats.atq.val).trim()) ? '' : '+'}${String(npcStats.atq.val).trim()}`
                        : atqTagHTML;
                    officialAttack = {
                        rawName,
                        title: attackTitle,
                        atqHTML: atqText,
                        alcanceHTML: resolvedAlcance || alcanceTagHTML,
                        damageHTML: resolvedDamage || damageTagHTML
                    };

                    // Valores atuais para o modal de edição (atributos que faltam são criados com o nome padrão)
                    attackEditData = {
                        nome_ataque: { attrName: npcStats.nome_ataque.attrName || 'Nome_Ataque', value: npcStats.nome_ataque.exists ? npcStats.nome_ataque.val : attackTitle },
                        atq: { attrName: npcStats.atq.attrName || 'Atq', value: npcStats.atq.exists ? npcStats.atq.val : '' },
                        alcance: { attrName: npcStats.alcance.attrName || 'Alcance', value: npcStats.alcance.exists ? npcStats.alcance.val : resolvedAlcance },
                        dano: { attrName: npcStats.dano.attrName || 'Dano', value: npcStats.dano.exists ? npcStats.dano.val : resolvedDamage },
                        tipo_dano: { attrName: npcStats.tipo_dano.attrName || 'Tipo_Dano', value: npcStats.tipo_dano.exists ? npcStats.tipo_dano.val : '' }
                    };

                    attackCardHTML = `
                        <div class="dh-weapon-card dh-npc-weapon-card" data-card-fullname="${rawName}">
                            <div class="dh-weapon-header">
                                ${alcanceTagHTML}
                                <div style="display: flex; gap: 6px; align-items: center;">
                                    ${damageTagHTML}
                                    ${atqTagHTML}
                                    <button class="dh-weapon-edit-btn" id="dh-npc-attack-edit" title="Editar Ataque">✏️</button>
                                </div>
                            </div>
                            <div class="dh-weapon-title">⚔️ ${attackTitle}</div>
                        </div>
                    `;
                } else if (lowerName.startsWith('exp_')) {
                    expCount++;
                    const fields = extractMacroFields(macroContent);
                    const expName = fields['name'] ? formatTextWithNewlines(fields['name']) : rawName.substring(4).trim();
                    const expMod = fields['modificador'] || fields['mod'] || '+0';
                    officialExps.push({ rawName, name: expName, mod: expMod });

                    expCardsHTML += `
                        <div class="dh-exp-card" data-card-fullname="${rawName}">
                            <span class="dh-exp-name">${expName}</span>
                            <span class="dh-exp-mod">${expMod}</span>
                        </div>
                    `;
                } else if (lowerName.startsWith('hab_') || lowerName.startsWith('habilidade') || lowerName.startsWith('esp_')) {
                    const fields = extractMacroFields(macroContent);
                    const cardTitle = fields['name'] ? formatTextWithNewlines(fields['name']) : rawName.replace(/^hab_/i, '').trim();
                    const image = getCardImageUrl(macroContent);
                    const counters = getCardCounters(macroContent);
                    let effectsHTML = '';
                    const officialEffects = [];

                    Object.keys(fields).forEach(key => {
                        const text = stripCardImageLinks(fields[key]);
                        // Contadores ({{Nome=atual/máximo}}) ganham − e + embaixo, como na ficha de jogador
                        if (key !== 'name' && text && !parseCardCounter(fields[key])) {
                            if (key === '__raw_desc__' || key === 'desc' || key === 'descrição' || key === 'descricao' || key === 'efeito') {
                                effectsHTML += `<div class="dh-heritage-effect">${formatCardText(text)}</div>`;
                                officialEffects.push({ key: '', text });
                            } else {
                                const formattedKey = key.charAt(0).toUpperCase() + key.slice(1);
                                effectsHTML += `<div class="dh-heritage-effect"><span class="dh-heritage-effect-name">${formattedKey}:</span>${formatCardText(text)}</div>`;
                                officialEffects.push({ key: formattedKey, text });
                            }
                        }
                    });
                    officialAbilities.push({ rawName, abilIdx, title: cardTitle, effects: officialEffects, image, counters });

                    abilityCardsHTML += `
                        <div class="dh-heritage-card dh-npc-ability-card" data-card-fullname="${rawName}">
                            <div class="dh-card-header">
                                <div class="dh-heritage-tag">HABILIDADE</div>
                                <button class="dh-card-edit-btn" data-abil-idx="${abilIdx}" data-card-fullname="${rawName}" data-card-type="Habilidade" title="Editar Habilidade">✏️</button>
                            </div>
                            <div class="dh-heritage-title">${cardTitle}</div>
                            ${getCardImageHTML(image)}
                            ${effectsHTML || (counters.length || image ? '' : '<div class="dh-heritage-effect">Sem descrição informada.</div>')}
                            ${getCardCountersHTML(rawName, counters)}
                        </div>
                    `;
                }
            });
        }

        // Se não houver macro de ataque criado, mostra botão de adicionar macro
        if (!attackCardHTML) {
            attackCardHTML = `
                <div class="dh-weapon-card dh-npc-weapon-card dh-npc-missing-weapon" style="border-style: dashed; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center;">
                    <span style="color: #a0aec0; font-size: 0.85em;">Macro de Ataque não cadastrado</span>
                    <button class="dh-add-missing-btn" id="dh-npc-add-attack-macro">+ Criar Macro de Ataque</button>
                </div>
            `;
        }

        // --- 3. SEÇÃO ATRIBUTOS ---
        // Primeira linha: Dificuldade, Limiares, Vida (apenas máxima), Fadiga (apenas máxima)
        const difHTML = npcStats.dificuldade.exists 
            ? `<span class="dh-npc-attr-value">${npcStats.dificuldade.val}</span>`
            : `<button class="dh-add-missing-btn" data-missing-npc-attr="dificuldade" data-default="18">+</button>`;

        let limiaresHTML = '';
        if (npcStats.limiares.exists) {
            limiaresHTML = `<span class="dh-npc-attr-value">${npcStats.limiares.val}</span>`;
        } else if (defenses.menor?.exists && defenses.maior?.exists) {
            limiaresHTML = `<span class="dh-npc-attr-value">${defenses.menor.val} / ${defenses.maior.val}</span>`;
        } else if (defenses.menor?.exists) {
            limiaresHTML = `<span class="dh-npc-attr-value">${defenses.menor.val} / <button class="dh-add-missing-btn" data-missing-def="maior" title="Adicionar Limiar-Maior">+</button></span>`;
        } else if (defenses.maior?.exists) {
            limiaresHTML = `<span class="dh-npc-attr-value"><button class="dh-add-missing-btn" data-missing-def="menor" title="Adicionar Limiar-Menor">+</button> / ${defenses.maior.val}</span>`;
        } else {
            limiaresHTML = `<div style="display:flex; gap:3px;"><button class="dh-add-missing-btn" data-missing-npc-attr="limiares" data-default="29/55" title="Adicionar Limiares">+</button></div>`;
        }

        const vidaHTML = trackersMap['vida']?.exists 
            ? `<span class="dh-npc-attr-value">${vidaMax}</span>`
            : `<button class="dh-add-missing-btn" data-missing-npc-tracker="vida" data-default="8">+</button>`;

        const fadigaHTML = trackersMap['fadiga']?.exists 
            ? `<span class="dh-npc-attr-value">${fadigaMax}</span>`
            : `<button class="dh-add-missing-btn" data-missing-npc-tracker="fadiga" data-default="5">+</button>`;

        let npcAttrsHTML = `
            <div class="dh-section-title"><span>Atributos</span></div>
            <div class="dh-npc-attrs-grid-4">
                <div class="dh-npc-attr-item">
                    <span class="dh-npc-attr-label">Dificuldade</span>
                    ${difHTML}
                </div>
                <div class="dh-npc-attr-item">
                    <span class="dh-npc-attr-label">Limiares</span>
                    ${limiaresHTML}
                </div>
                <div class="dh-npc-attr-item">
                    <span class="dh-npc-attr-label">Vida</span>
                    ${vidaHTML}
                </div>
                <div class="dh-npc-attr-item">
                    <span class="dh-npc-attr-label">Fadiga</span>
                    ${fadigaHTML}
                </div>
            </div>
            <div class="dh-npc-weapon-row">${attackCardHTML}</div>
        `;

        // --- 4. SEÇÃO EXPERIÊNCIAS ---
        let npcExpSectionHTML = `
            <div class="dh-section-title">
                <span>Experiências</span>
                <button class="dh-add-btn" id="dh-npc-add-exp" title="Adicionar Experiência">+</button>
            </div>
            <div class="dh-npc-experiences-grid" id="dh-npc-experiences-container">
                ${expCount > 0 ? expCardsHTML : '<span style="color: #718096; font-size: 0.8em; padding: 4px;">Nenhuma experiência cadastrada.</span>'}
            </div>
        `;

        // --- 5. SEÇÃO HABILIDADES ---
        let npcAbilitiesSectionHTML = `
            <div class="dh-section-title">
                <span>Habilidades</span>
                <button class="dh-add-btn" id="dh-npc-add-hab" title="Adicionar Habilidade">+</button>
            </div>
            <div class="dh-npc-abilities-list" id="dh-npc-abilities-container">
                ${abilityCardsHTML || '<div style="color: #718096; font-size: 0.8em; padding: 6px 0;">Nenhuma habilidade cadastrada. Clique no + acima para adicionar.</div>'}
            </div>
        `;

        if (getPinkDaggerSettings().cardView === 'official') {
            // Visualização Oficial: um bloco de monstro como o do livro, com os mesmos ids e classes,
            // para os cliques e botões abaixo valerem igual
            root.innerHTML = buildOfficialNpcHTML({
                name: getSheetCharacterName(doc),
                tierTipoHTML, descPart, motivPart,
                difHTML, limiaresHTML, vidaHTML, fadigaHTML,
                attack: officialAttack,
                exps: officialExps,
                abilities: officialAbilities
            });
        } else {
            root.innerHTML = npcHeaderHTML + npcAttrsHTML + npcExpSectionHTML + npcAbilitiesSectionHTML;
            applySimpleCardView(doc, root, ['#dh-npc-abilities-container']);
        }

        // --- Listeners do NPC ---
        // Rolagem da arma
        const npcWeaponCard = root.querySelector('.dh-npc-weapon-card:not(.dh-npc-missing-weapon)');
        if (npcWeaponCard) {
            npcWeaponCard.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                const fullName = npcWeaponCard.getAttribute('data-card-fullname');
                triggerRollForAbilityName(doc, fullName);
            });

            npcWeaponCard.querySelector('#dh-npc-attack-edit')?.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openEditNpcAttackModal(doc, attackMacroFullName, attackEditData);
            });
        }

        // Rolagem de experiências
        const npcExpContainer = root.querySelector('#dh-npc-experiences-container');
        if (npcExpContainer) {
            npcExpContainer.querySelectorAll('.dh-exp-card').forEach(card => {
                card.addEventListener('click', () => {
                    const fullName = card.getAttribute('data-card-fullname');
                    triggerRollForAbilityName(doc, fullName);
                });
            });
        }

        // Rolagem de habilidades
        const npcAbilitiesContainer = root.querySelector('#dh-npc-abilities-container');
        if (npcAbilitiesContainer) {
            npcAbilitiesContainer.querySelectorAll('.dh-npc-ability-card').forEach(card => {
                card.addEventListener('click', () => {
                    const fullName = card.getAttribute('data-card-fullname');
                    triggerRollForAbilityName(doc, fullName);
                });
            });

            npcAbilitiesContainer.querySelectorAll('.dh-card-edit-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCardEditClick(doc, btn, abilityElements);
                });
            });
        }

        // − e + dos contadores das habilidades (não rolam a habilidade)
        setupCardCounters(doc, root);

        // Botões de atributos ausentes do NPC
        root.querySelectorAll('[data-missing-npc-attr]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const attrName = btn.getAttribute('data-missing-npc-attr');
                const defaultVal = btn.getAttribute('data-default') || "0";
                const properName = attrName.charAt(0).toUpperCase() + attrName.slice(1);
                addNewAttributeToRoll20(doc, properName, `Valor para ${properName}:`, defaultVal, false);
            });
        });

        // Botões de trackers ausentes (Vida / Fadiga)
        root.querySelectorAll('[data-missing-npc-tracker]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const trackerName = btn.getAttribute('data-missing-npc-tracker');
                const defaultVal = btn.getAttribute('data-default') || "6";
                const properName = trackerName.charAt(0).toUpperCase() + trackerName.slice(1);
                addNewAttributeToRoll20(doc, properName, `Valor máximo de ${properName}:`, defaultVal, true);
            });
        });

        // Botões de defesas ausentes (Limiar-Menor / Limiar-Maior)
        root.querySelectorAll('[data-missing-def]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const defKey = btn.getAttribute('data-missing-def');
                let attrName = "Limiar-Menor";
                let defaultVal = "5";
                if (defKey === 'maior') { attrName = "Limiar-Maior"; defaultVal = "10"; }
                addNewAttributeToRoll20(doc, attrName, `Valor inicial para ${attrName}:`, defaultVal, false);
            });
        });

        // Botão para criar Macro de Ataque
        const addNpcAttackBtn = root.querySelector('#dh-npc-add-attack-macro');
        if (addNpcAttackBtn) {
            addNpcAttackBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                addNewMacroToRoll20(doc, 'ataque', null, 'Ataque');
            });
        }

        // Botão para criar nova Experiência
        const addNpcExpBtn = root.querySelector('#dh-npc-add-exp');
        if (addNpcExpBtn) {
            addNpcExpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                addNewMacroToRoll20(doc, 'exp', 'Nome da nova Experiência:');
            });
        }

        // Botão para criar nova Habilidade
        const addNpcHabBtn = root.querySelector('#dh-npc-add-hab');
        if (addNpcHabBtn) {
            addNpcHabBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                addNewMacroToRoll20(doc, 'hab', 'Nome da nova Habilidade:');
            });
        }

        return; // Skip normal player sheet rendering
    }
    // ========== END NPC SHEET RENDERING ==========

    // ========== CHOICE SCREEN (IF NEITHER NPC NOR PC) ==========
    if (!isPc) {
        const headerMeta = doc.querySelector('.dh-header-meta');
        if (headerMeta) {
            headerMeta.style.display = 'none';
        }

        root.innerHTML = `
            <div class="dh-choice-container">
                <div class="dh-choice-title">Configurar Ficha PinkDagger</div>
                <div class="dh-choice-subtitle">Esta ficha ainda não foi configurada. Selecione abaixo se ela representa um Personagem de Jogador (PC) ou uma Criatura / Monstro (NPC):</div>
                <div class="dh-choice-grid">
                    <div class="dh-choice-card" id="dh-choose-pc-card">
                        <div class="dh-choice-icon">🛡️</div>
                        <div class="dh-choice-card-title">Personagem de Jogador (PC)</div>
                        <div class="dh-choice-card-desc">Ficha completa de herói com Atributos Principais, Rastreadores (Vida, Fadiga, Armadura, Esperança), Armas, Heranças, Classes, Domínio e Inventário.</div>
                        <button type="button" class="dh-choice-action-btn">Criar como Jogador (PC)</button>
                        <button type="button" class="dh-choice-secondary-btn" id="dh-create-pc-wizard-btn" title="Preencher a ficha passo a passo: classe, herança, atributos, itens, experiências e cartas de domínio">${getCharacterWizardDraft(doc) ? '🧙 Continuar Personagem' : '🧙 Criar Passo a Passo'}</button>
                        <button type="button" class="dh-choice-secondary-btn" id="dh-import-pc-pdf-btn" title="Preencher a ficha a partir do PDF da ficha oficial preenchível">📄 Importar de PDF</button>
                    </div>
                    <div class="dh-choice-card" id="dh-choose-npc-card">
                        <div class="dh-choice-icon">🐉</div>
                        <div class="dh-choice-card-title">Criatura / Monstro (NPC)</div>
                        <div class="dh-choice-card-desc">Ficha simplificada para o mestre com Dificuldade, Limiares, Vida, Fadiga, Bônus de Ataque, Dano, Experiências e lista de Habilidades.</div>
                        <button type="button" class="dh-choice-action-btn">Criar como Monstro (NPC)</button>
                    </div>
                </div>
                <details class="dh-choice-more">
                    <summary>Outros tipos de ficha</summary>
                    <div class="dh-choice-more-list">
                        <button type="button" class="dh-choice-more-btn" data-sheet-type="pinkdagger_companion">
                            <span class="dh-choice-more-icon">🐾</span>
                            <span class="dh-choice-more-text">
                                <strong>Companheiro Animal</strong>
                                <small>Proficiência, Evasão, Fadiga, um Ataque, Experiências e Habilidades.</small>
                            </span>
                        </button>
                        <button type="button" class="dh-choice-more-btn" data-sheet-type="pinkdagger_fear">
                            <span class="dh-choice-more-icon">😱</span>
                            <span class="dh-choice-more-text">
                                <strong>Medo (Mestre)</strong>
                                <small>Contador de Medo com botões −/+ que anunciam a mudança no chat.</small>
                            </span>
                        </button>
                    </div>
                </details>
            </div>
        `;

        root.querySelector('#dh-create-pc-wizard-btn')?.addEventListener('click', (e) => {
            e.stopPropagation(); // o clique no card cria a ficha vazia
            openCharacterWizardModal(doc);
        });

        root.querySelector('#dh-import-pc-pdf-btn')?.addEventListener('click', (e) => {
            e.stopPropagation(); // o clique no card cria a ficha vazia
            openImportPcPdfModal(doc);
        });

        root.querySelector('#dh-choose-pc-card')?.addEventListener('click', () => {
            addNewAttributeToRoll20(doc, 'pinkdagger_pc', null, '1', false, false, true);
        });

        root.querySelectorAll('.dh-choice-more-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                addNewAttributeToRoll20(doc, btn.getAttribute('data-sheet-type'), null, '1', false, false, true);
            });
        });

        root.querySelector('#dh-choose-npc-card')?.addEventListener('click', () => {
            openImportNpcModal(doc);
        });

        return; // Aguarda a escolha do usuário
    }

    // ========== PLAYER (PC) SHEET RENDERING ==========
    const headerMeta = doc.querySelector('.dh-header-meta');
    if (headerMeta) {
        headerMeta.style.display = 'flex';
    }
    if (restElem) restElem.style.display = '';

    const nivelElem = doc.getElementById('dh-char-nivel');
    const profElem = doc.getElementById('dh-char-prof');

    if (nivelElem) {
        nivelElem.parentElement.style.display = ''; // a ficha de companheiro esconde o Nível
        if (nivelVal !== null) {
            nivelElem.innerText = nivelVal;
        } else {
            nivelElem.innerHTML = `<button class="dh-add-missing-btn" id="dh-add-nivel-btn">+</button>`;
            doc.getElementById('dh-add-nivel-btn')?.addEventListener('click', () => {
                addNewAttributeToRoll20(doc, "Nível", "Digite o Nível do personagem:", "1");
            });
        }
    }

    if (profElem) {
        if (profVal !== null) {
            profElem.innerText = profVal;
        } else {
            profElem.innerHTML = `<button class="dh-add-missing-btn" id="dh-add-prof-btn">+</button>`;
            doc.getElementById('dh-add-prof-btn')?.addEventListener('click', () => {
                addNewAttributeToRoll20(doc, "Proficiência", "Digite a Proficiência do personagem:", "1");
            });
        }
    }

    // Domínios no topo (na Oficial eles ficam ao lado do escudo de Nível, e este topo fica escondido)
    const domainsElem = doc.getElementById('dh-char-domains');
    if (domainsElem) {
        const domainNames = domainSlots.map(d => d.val).filter(Boolean);
        domainsElem.parentElement.style.display = ''; // a ficha de companheiro esconde os Domínios
        domainsElem.innerHTML = domainNames.map(escapeHtml).join(' &amp; ')
            + (domainNames.length < 2 ? `${domainNames.length ? ' &amp; ' : ''}<button type="button" class="dh-add-missing-btn" title="Adicionar domínio">+</button>` : '');
        // onclick (e não addEventListener): o topo não é recriado a cada re-render
        domainsElem.parentElement.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            promptCharacterDomains(doc, domainSlots);
        };
    }

    // O atributo de conjuração da subclasse ganha um selo "Conjuração" (nas visualizações Clássica, Simplificada e Oficial)
    const spellcastTrait = getSpellcastTraitKey(doc);

    let traitsHTML = '<div class="dh-section-title"><span>Atributos Principais</span></div><div class="dh-traits-grid" id="dh-traits-container">';
    fixedTraits.forEach(traitKey => {
        const data = traitsMap[traitKey];
        const displayName = traitKey.charAt(0).toUpperCase() + traitKey.slice(1);
        const isSpellcast = traitKey === spellcastTrait;
        const spellcastClass = isSpellcast ? ' dh-trait-card--spellcast' : '';
        const spellcastBadge = isSpellcast ? getSpellcastBadgeHTML() : '';
        if (data && data.exists) {
            traitsHTML += `<div class="dh-trait-card${spellcastClass}" data-trait="${traitKey}"><div class="dh-trait-name">${displayName}</div><div class="dh-trait-val">${data.current}</div>${spellcastBadge}</div>`;
        } else {
            traitsHTML += `<div class="dh-trait-card${spellcastClass}" data-missing-attr="${traitKey}"><div class="dh-trait-name">${displayName}</div><button class="dh-add-missing-btn" style="margin-top:4px;">+</button>${spellcastBadge}</div>`;
        }
    });
    traitsHTML += '</div>';

    let statsHTML = `<div class="dh-section-title"><span>Recursos e Status</span><button class="dh-add-btn" id="dh-add-custom-tracker" title="Adicionar Recurso Personalizado">+</button></div><div class="dh-stats-grid">`;
    fixedTrackers.forEach(trackerKey => {
        const item = trackersMap[trackerKey];
        const displayName = trackerKey.charAt(0).toUpperCase() + trackerKey.slice(1);
        
        // Armadura: o tooltip mostra a armadura (armor_) e o 🛡️ abre o editor dela
        const isArmor = trackerKey === 'armadura';
        const armorAttrs = isArmor ? ' data-armor-tooltip' : '';
        const armorBtn = isArmor ? getArmorEditButtonHTML() : '';

        if (item && item.exists) {
            statsHTML += `
                <div class="dh-stat-box"${armorAttrs}>
                    <div class="dh-stat-header">
                        <span class="dh-stat-label">${displayName}${armorBtn}</span>
                        <span class="dh-stat-value">${item.current} / ${item.max}</span>
                    </div>
                    ${getTrackerBarHTML(trackerKey, item)}
                </div>
            `;
        } else {
            statsHTML += `
                <div class="dh-stat-box"${armorAttrs}>
                    <div class="dh-stat-header">
                        <span class="dh-stat-label">${displayName}${armorBtn}</span>
                        <button class="dh-add-missing-btn" data-missing-tracker="${trackerKey}">+ Adicionar</button>
                    </div>
                    <div style="font-size: 0.75em; color: #718096; margin-top: 4px;">Não cadastrado</div>
                </div>
            `;
        }
    });

    statsHTML += '</div>';

    // Grid de Recursos Personalizados — renderizado após Defesas e Experiências
    let customStatsHTML = '';
    if (unmappedStats.length > 0) {
        customStatsHTML = '<div class="dh-stats-grid dh-custom-stats-grid">';
        unmappedStats.forEach((stat, index) => {
            customStatsHTML += `
                <div class="dh-stat-box dh-custom-stat-box" data-index="${index}">
                    <div class="dh-stat-header">
                        <span class="dh-stat-label dh-custom-stat-label">${stat.name}</span>
                        <div class="dh-spinner-group">
                            <input type="text" class="dh-spinner-input" value="${stat.current}" readonly>
                            <div class="dh-spinner-btns">
                                <button class="dh-spin-btn dh-btn-up">▲</button>
                                <button class="dh-spin-btn dh-btn-down">▼</button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });
        customStatsHTML += '</div>';
    }

    const getDefHTML = (label, key) => {
        const def = defenses[key];
        if (def && def.exists) {
            return `
                <div class="dh-defense-item">
                    <div class="dh-defense-sublabel">${label}</div>
                    <div class="dh-defense-value-group">
                        <button type="button" class="dh-defense-spin-btn" id="dh-def-${key}-down" title="Diminuir ${label}">−</button>
                        <span class="dh-defense-val" id="dh-defense-val-${key}">${def.val}</span>
                        <button type="button" class="dh-defense-spin-btn" id="dh-def-${key}-up" title="Aumentar ${label}">+</button>
                    </div>
                </div>
            `;
        } else {
            return `<div class="dh-defense-item"><div class="dh-defense-sublabel">${label}</div><button class="dh-add-missing-btn" data-missing-def="${key}">+</button></div>`;
        }
    };

    const abilityElements = doc.querySelectorAll('.attributesabilities .abilities .abil');
    let expCardsHTML = '';
    let expCount = 0;
    let heritageCardsHTML = '';
    let heritageCount = 0;
    let classCardsHTML = '';
    let classCount = 0;
    let weaponCardsHTML = '';
    let weaponCount = 0;
    let domainCardsHTML = '';
    let domainCount = 0;
    let levelCardsHTML = '';
    let levelCount = 0;
    const levelMacroNames = new Set();
    // Dados dos cards para a visualização Oficial, que monta os mesmos cards com outro layout
    const heritageItems = [];
    const classItems = [];
    const weaponItems = [];
    const domainItems = [];
    const itemItems = [];
    let generalAbilitiesHTML = '<div class="dh-section-title"><span>Outros Macros</span></div><ul class="dh-abilities-list" id="dh-other-macros-container">';
    let validAbilitiesCount = 0;
    
    let inventoryText = '';
    let inventoryTextareaElem = null;
    let inventoryMacroName = null;
    let textMacros = [];

    if (abilityElements.length > 0) {
        abilityElements.forEach((abil, abilIdx) => {
            const nameElem = abil.querySelector('.abilname');
            const rawName = nameElem?.innerText?.trim() || (abil.querySelector('.abilname input')?.value?.trim() || '');
            const lowerName = rawName.toLowerCase();

            if (rawName.startsWith('=====')) {
                return;
            }

            if (lowerName.startsWith('exp_')) {
                expCount++;
                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const fields = extractMacroFields(macroContent);
                const expName = fields['name'] ? formatTextWithNewlines(fields['name']) : rawName.substring(4).trim();
                const expMod = fields['modificador'] || fields['mod'] || '+0';

                expCardsHTML += `
                    <div class="dh-exp-card" data-card-fullname="${rawName}">
                        <span class="dh-exp-name">${expName}</span>
                        <span class="dh-exp-mod">${expMod}</span>
                    </div>
                `;
            } else if (lowerName.startsWith('anc_') || lowerName.startsWith('com_')) {
                heritageCount++;
                let typeTag = lowerName.startsWith('anc_') ? 'ANCESTRALIDADE' : 'COMUNIDADE';

                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const fields = extractMacroFields(macroContent);
                let cardTitle = fields['name'] ? formatTextWithNewlines(fields['name']) : rawName.substring(4).trim();
                let effectsHTML = '';

                const counters = getCardCounters(macroContent);
                const image = getCardImageUrl(macroContent);

                Object.keys(fields).forEach(key => {
                    const text = stripCardImageLinks(fields[key]);
                    if (key !== 'name' && text && !parseCardCounter(fields[key])) {
                        const formattedKey = key.charAt(0).toUpperCase() + key.slice(1);
                        effectsHTML += `<div class="dh-heritage-effect"><span class="dh-heritage-effect-name">${formattedKey}:</span>${formatCardText(text)}</div>`;
                    }
                });

                heritageItems.push({ rawName, abilIdx, typeTag, title: cardTitle, effectsHTML, counters, image });
                heritageCardsHTML += `
                    <div class="dh-heritage-card" data-card-fullname="${rawName}">
                        <div class="dh-card-header">
                            <div class="dh-heritage-tag">${typeTag}</div>
                            <button class="dh-card-edit-btn" data-abil-idx="${abilIdx}" data-card-fullname="${rawName}" data-card-type="${typeTag}" title="Editar ${typeTag}">✏️</button>
                        </div>
                        <div class="dh-heritage-title">${cardTitle}</div>
                        ${getCardImageHTML(image)}
                        ${effectsHTML || (counters.length || image ? '' : '<div class="dh-heritage-effect">Sem efeitos informados.</div>')}
                        ${getCardCountersHTML(rawName, counters)}
                    </div>
                `;
            } else if (lowerName.startsWith('cla_') || lowerName.startsWith('sub_') || lowerName.startsWith('esp_')) {
                classCount++;
                let typeTag = 'CLASSE';
                if (lowerName.startsWith('sub_')) typeTag = 'SUBCLASSE';
                if (lowerName.startsWith('esp_')) typeTag = 'ESPERANÇA';

                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const fields = extractMacroFields(macroContent);
                let cardTitle = fields['name'] ? formatTextWithNewlines(fields['name']) : rawName.substring(4).trim();
                let effectsHTML = '';

                const counters = getCardCounters(macroContent);
                const image = getCardImageUrl(macroContent);

                Object.keys(fields).forEach(key => {
                    const text = stripCardImageLinks(fields[key]);
                    if (key !== 'name' && text && !parseCardCounter(fields[key])) {
                        if (key === '__raw_desc__') {
                            effectsHTML += `<div class="dh-heritage-effect">${formatCardText(text)}</div>`;
                        } else {
                            const formattedKey = key.charAt(0).toUpperCase() + key.slice(1);
                            effectsHTML += `<div class="dh-heritage-effect"><span class="dh-heritage-effect-name">${formattedKey}:</span>${formatCardText(text)}</div>`;
                        }
                    }
                });

                classItems.push({ rawName, abilIdx, typeTag, title: cardTitle, effectsHTML, counters, image });
                classCardsHTML += `
                    <div class="dh-heritage-card" data-card-fullname="${rawName}">
                        <div class="dh-card-header">
                            <div class="dh-heritage-tag">${typeTag}</div>
                            <button class="dh-card-edit-btn" data-abil-idx="${abilIdx}" data-card-fullname="${rawName}" data-card-type="${typeTag}" title="Editar ${typeTag}">✏️</button>
                        </div>
                        <div class="dh-heritage-title">${cardTitle}</div>
                        ${getCardImageHTML(image)}
                        ${effectsHTML || (counters.length || image ? '' : '<div class="dh-heritage-effect">Sem efeitos informados.</div>')}
                        ${getCardCountersHTML(rawName, counters)}
                    </div>
                `;
            } else if (isArmorMacroName(lowerName)) {
                // A armadura (armor_) aparece no recurso Armadura (tooltip e 🛡️), não em Outros Macros
            } else if (lowerName.startsWith('lvl_')) {
                levelCount++;
                levelMacroNames.add(lowerName);
                const fallbackName = rawName.substring(4).trim();
                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const fields = extractMacroFields(macroContent);
                const levelTitle = fields['name'] ? formatTextWithNewlines(fields['name']) : fallbackName;
                let blocksHTML = '';
                let searchFrom = 0;

                extractMacroFieldsList(macroContent).forEach(field => {
                    const fieldPos = macroContent.indexOf(field.value, searchFrom);
                    searchFrom = fieldPos + field.value.length;
                    if (field.isName) return;

                    const lowerKey = field.key.toLowerCase();
                    const formattedKey = lowerKey.charAt(0).toUpperCase() + lowerKey.slice(1);
                    const firstCbIndex = (macroContent.slice(0, fieldPos).match(/\(\s*[xX]?\s*\)/g) || []).length;
                    const renderedText = renderCheckboxesInText(field.value, abilIdx, firstCbIndex);
                    blocksHTML += `
                        <div class="dh-level-block">
                            <span class="dh-level-block-name">${formattedKey}:</span>
                            <div class="dh-level-block-text">${renderedText}</div>
                        </div>
                    `;
                });

                levelCardsHTML += `
                    <div class="dh-level-card" title="Clique para subir de nível" data-abil-idx="${abilIdx}" data-card-fullname="${rawName}">
                        <div class="dh-level-title">${levelTitle}</div>
                        ${blocksHTML || '<div class="dh-level-block">Sem dados.</div>'}
                    </div>
                `;
            } else if (lowerName === 'inventario' || lowerName === 'inventário' || lowerName === 'inv_inventario') {
                inventoryTextareaElem = abil.querySelector('textarea, input[name*="action"]');
                inventoryMacroName = rawName;
                inventoryText = inventoryTextareaElem ? inventoryTextareaElem.value : '';
            } else if (lowerName.startsWith('wea_')) {
                weaponCount++;
                const fallbackName = rawName.substring(4).trim();
                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const traitMatch = macroContent.match(/#Atributo-([^\s{]+)/i);
                const weaponTrait = traitMatch ? traitMatch[1].trim() : 'ATAQUE';

                const fields = extractMacroFields(macroContent);
                const weaponTitle = fields['name'] ? formatTextWithNewlines(fields['name']) : fallbackName;
                const weaponDamageRaw = fields['dano'] || fields['damage'] || '';
                const weaponDesc = fields['desc'] || fields['descrição'] || fields['descricao'] || '';
                const weaponRange = getWeaponRange(fields);

                const formattedDamage = formatDamageFormula(weaponDamageRaw, profVal || '-');

                weaponItems.push({ rawName, abilIdx, trait: weaponTrait, title: weaponTitle, damage: formattedDamage, desc: weaponDesc, range: weaponRange });
                weaponCardsHTML += `
                    <div class="dh-weapon-card" data-card-fullname="${rawName}">
                        <div class="dh-weapon-header">
                            <div class="dh-weapon-tags">
                                <span class="dh-weapon-trait-tag">${weaponTrait}</span>
                                ${weaponRange ? `<span class="dh-weapon-trait-tag dh-weapon-range-tag">${weaponRange}</span>` : ''}
                            </div>
                            <div style="display: flex; gap: 6px; align-items: center;">
                                <span class="dh-weapon-damage-tag">${formattedDamage}</span>
                                <button class="dh-weapon-edit-btn" data-abil-idx="${abilIdx}" data-card-fullname="${rawName}" title="Editar Arma">✏️</button>
                            </div>
                        </div>
                        <div class="dh-weapon-title">${weaponTitle}</div>
                        ${weaponDesc ? `<div class="dh-weapon-desc">${formatCardText(weaponDesc)}</div>` : ''}
                    </div>
                `;
            } else if (lowerName.startsWith('dom_')) {
                domainCount++;
                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const card = parseDomainCardMacro(macroContent, rawName);
                const cardName = card.name;
                const cardNivel = card.nivel || '-';
                const cardCusto = card.custo || '-';
                const image = card.image;
                const cardDesc = formatCardText(card.desc) || (image || card.isBook ? '' : 'Sem descrição.');
                const counters = card.counters;

                domainItems.push({ rawName, abilIdx, name: cardName, nivel: cardNivel, custo: cardCusto, desc: cardDesc, counters, image, isBook: card.isBook, effects: card.effects });
                domainCardsHTML += `
                    <div class="dh-domain-card${card.isBook ? ' dh-domain-card--book' : ''}" data-card-fullname="${rawName}">
                        <div class="dh-domain-header">
                            <div style="display: flex; gap: 8px; align-items: center;">
                                <span>Nível: ${cardNivel}</span>
                                <span>Custo: ${cardCusto}</span>
                                ${card.isBook ? '<span class="dh-book-tag">📖 Livro</span>' : ''}
                            </div>
                            <button class="dh-card-edit-btn" data-abil-idx="${abilIdx}" data-card-fullname="${rawName}" title="Editar Carta de Domínio">✏️</button>
                        </div>
                        <div class="dh-domain-name">${cardName}</div>
                        ${card.isBook ? getDomainBookEffectsHTML(card.effects) : `
                            ${getCardImageHTML(image)}
                            ${cardDesc ? `<div class="dh-domain-desc">${cardDesc}</div>` : ''}
                        `}
                        ${getCardCountersHTML(rawName, counters)}
                    </div>
                `;
            } else if (lowerName.startsWith('vau_')) {
                // Cartas na reserva só aparecem no modal da Reserva
            } else if (lowerName.startsWith(ITEM_PREFIX)) {
                const macroTextarea = abil.querySelector('textarea, input[name*="action"]');
                const item = parseItemCardMacro(macroTextarea ? macroTextarea.value : '', rawName);
                itemItems.push({ rawName, abilIdx, ...item });
            } else if (lowerName.startsWith('txt_')) {
                const field = abil.querySelector('textarea, input[name*="action"]');
                textMacros.push({ rawName, title: rawName.substring(4).trim(), text: field ? field.value : '', field });
            } else if (!fixedTraits.includes(lowerName) && rawName !== '') {
                validAbilitiesCount++;
                generalAbilitiesHTML += `<li class="dh-ability-item" data-card-fullname="${rawName}"><span>${rawName}</span></li>`;
            }
        });
    }

    let defensesHTML = `
        <div class="dh-top-row-grid">
            <div class="dh-defenses-box">
                <div class="dh-defenses-header">Defesas e Limiares</div>
                <div class="dh-defenses-content">
                    <div class="dh-defense-row-full">
                        ${getDefHTML('Evasão', 'evasao')}
                    </div>
                    <div class="dh-defense-row-split">
                        ${getDefHTML('L. Menor', 'menor')}
                        ${getDefHTML('L. Maior', 'maior')}
                    </div>
                </div>
            </div>
            <div class="dh-experiences-box">
                <div class="dh-experiences-header">
                    <span>Experiências</span>
                    <button class="dh-add-btn" id="dh-add-exp" title="Adicionar Experiência">+</button>
                </div>
                <div class="dh-experiences-grid" id="dh-experiences-container">
                    ${expCount > 0 ? expCardsHTML : '<span style="color: #718096; font-size: 0.8em;">Nenhuma experiência cadastrada.</span>'}
                </div>
            </div>
        </div>
    `;

    let finalHeritageHTML = `
        <div class="dh-section-title">
            <span>Herança (Ancestralidade & Comunidade)</span>
            <div style="display: flex; gap: 5px;">
                <button class="dh-add-btn dh-add-btn--labeled" id="dh-add-anc" title="Adicionar Ancestralidade"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">Anc</span></button>
                <button class="dh-add-btn dh-add-btn--labeled" id="dh-add-com" title="Adicionar Comunidade"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">Com</span></button>
            </div>
        </div>
        <div class="dh-heritage-grid" id="dh-heritage-container">
            ${heritageCount > 0 ? heritageCardsHTML : '<span style="color: #718096; font-size: 0.8em; grid-column: 1/-1;">Nenhuma herança cadastrada.</span>'}
        </div>
    `;

    let finalClassHTML = `
        <div class="dh-section-title">
            <span>Classe (Classe, Sub-classe e Esperança)</span>
            <div style="display: flex; gap: 5px;">
                <button class="dh-add-btn dh-add-btn--labeled" id="dh-add-cla" title="Adicionar Classe"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">Cla</span></button>
                <button class="dh-add-btn dh-add-btn--labeled" id="dh-add-sub" title="Adicionar Sub-classe"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">Sub</span></button>
                <button class="dh-add-btn dh-add-btn--labeled" id="dh-add-esp" title="Adicionar Habilidade de Esperança"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">Esp</span></button>
            </div>
        </div>
        <div class="dh-heritage-grid" id="dh-class-container">
            ${classCount > 0 ? classCardsHTML : '<span style="color: #718096; font-size: 0.8em; grid-column: 1/-1;">Nenhum item cadastrado nesta seção.</span>'}
        </div>
    `;

    let finalWeaponsHTML = `
        <div class="dh-section-title">
            <span>Armas</span>
            <button class="dh-add-btn" id="dh-add-weapon" title="Adicionar Arma">+</button>
        </div>
        <div class="dh-weapons-grid" id="dh-weapons-container">
            ${weaponCount > 0 ? weaponCardsHTML : '<span style="color: #718096; font-size: 0.8em; grid-column: 1/-1;">Nenhuma arma cadastrada.</span>'}
        </div>
    `;

    let finalDomainsHTML = `
        <div class="dh-section-title">
            <span>Cartas de Domínio</span>
            <div class="dh-section-actions">
                <button class="dh-add-btn dh-vault-btn" id="dh-open-vault" title="Abrir Reserva">🗃️</button>
                <button class="dh-add-btn" id="dh-add-domain" title="Adicionar Carta de Domínio">+</button>
            </div>
        </div>
        <div class="dh-domains-grid" id="dh-domains-container">
            ${domainCount > 0 ? domainCardsHTML : '<span style="color: #718096; font-size: 0.8em; grid-column: 1/-1;">Nenhuma carta de domínio cadastrada.</span>'}
        </div>
    `;

    const getMoneyHtml = (key, label) => {
        const m = moneyMap[key];
        if (m.exists) {
            return `
                <div class="dh-money-item">
                    <span class="dh-money-label">${label}</span>
                    <div class="dh-spinner-group">
                        <input type="text" class="dh-spinner-input" id="dh-money-${key}" value="${m.val}" readonly>
                        <div class="dh-spinner-btns">
                            <button type="button" class="dh-spin-btn" id="dh-${key}-up">▲</button>
                            <button type="button" class="dh-spin-btn" id="dh-${key}-down">▼</button>
                        </div>
                    </div>
                </div>
            `;
        } else {
            return `
                <div class="dh-money-item">
                    <span class="dh-money-label">${label}</span>
                    <button class="dh-add-missing-btn" data-missing-money="${key}">+ Adicionar</button>
                </div>
            `;
        }
    };

    const inventoryHTML = `
        <div class="dh-section-title">
            <span>Inventário e Moedas</span>
            ${!inventoryTextareaElem ? '<button class="dh-add-btn" id="dh-add-inv" title="Criar Campo de Inventário no Roll20">+</button>' : ''}
        </div>
        <div class="dh-inventory-grid">
            <div class="dh-inventory-textbox">
                <span class="dh-inventory-label">Inventário</span>
                <textarea class="dh-inventory-textarea" id="dh-inv-text" ${!inventoryTextareaElem ? 'disabled' : ''} placeholder="${inventoryTextareaElem ? 'Digite os itens do inventário aqui...' : 'Clique no botão + acima para criar o campo de inventário primeiro.'}">${escapeHtml(inventoryText)}</textarea>
            </div>
            <div class="dh-money-box" id="dh-money-container">
                <span class="dh-inventory-label" style="text-align: center;">Dinheiro</span>
                ${getMoneyHtml('punhado', 'Punhado')}
                ${getMoneyHtml('bolsa', 'Bolsa')}
                ${getMoneyHtml('bau', 'Baú')}
            </div>
        </div>
    `;

    // Itens (item_): cards com nome, imagem e descrição, logo embaixo do Inventário
    const itemsHTML = `
        <div class="dh-section-title">
            <span>Itens</span>
            <button class="dh-add-btn" id="dh-add-item" title="Adicionar Item">+</button>
        </div>
        <div class="dh-heritage-grid dh-items-grid" id="dh-items-container">
            ${itemItems.length > 0 ? itemItems.map(getItemCardHTML).join('') : '<span style="color: #718096; font-size: 0.8em; grid-column: 1/-1;">Nenhum item cadastrado.</span>'}
        </div>
    `;

    // Fichas criadas antes dos patamares (ou sem o assistente) ganham um botão para criar os que faltam
    const missingLevelTiers = getMissingLevelTiers(levelMacroNames);
    const addTiersBtnHTML = missingLevelTiers.length
        ? `<button class="dh-add-btn dh-add-btn--labeled" id="dh-add-level-tiers" title="Criar ${missingLevelTiers.map(tier => tier.name).join(', ')}"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">Patamares</span></button>`
        : '';
    const finalLevelHTML = `<div class="dh-section-title"><span>Passando de Nível</span>${addTiersBtnHTML}</div>`
        + (levelCount > 0
            ? `<div class="dh-level-grid" id="dh-level-container">${levelCardsHTML}</div>`
            : '<div class="dh-level-empty">Clique em <strong>+ Patamares</strong> para criar os cartões do Segundo, Terceiro e Quarto Patamar.</div>');

    if (validAbilitiesCount === 0) {
        generalAbilitiesHTML += '<li style="color: #718096; padding: 5px;">Nenhum outro macro cadastrado.</li>';
    }
    generalAbilitiesHTML += '</ul>';

    const textMacrosHTML = textMacros.map(textMacro => `
        <div class="dh-inventory-textbox">
            <span class="dh-inventory-label">${escapeHtml(textMacro.title)}</span>
            <textarea class="dh-inventory-textarea dh-text-macro-textarea" placeholder="Digite o texto aqui...">${escapeHtml(textMacro.text)}</textarea>
        </div>
    `).join('');

    const textsHTML = `
        <div class="dh-section-title">
            <span>Textos</span>
            <button class="dh-add-btn" id="dh-add-txt" title="Adicionar Texto">+</button>
        </div>
        <div class="dh-text-list">
            ${textMacrosHTML || '<span style="color: #718096; font-size: 0.8em;">Nenhum texto cadastrado.</span>'}
        </div>
    `;

    const isOfficialView = getPinkDaggerSettings().cardView === 'official';

    if (isOfficialView) {
        // Nível e Proficiência aparecem dentro da própria ficha Oficial
        if (headerMeta) headerMeta.style.display = 'none';
        root.innerHTML = buildOfficialSheetHTML({
            charName: getSheetCharacterName(doc),
            nivelVal, profVal, traitsMap, spellcastTrait, trackersMap, defenses,
            expCardsHTML, expCount,
            heritageItems, classItems, weaponItems, domainItems, itemItems,
            customStatsHTML, generalAbilitiesHTML, finalLevelHTML, textsHTML,
            moneyMap, inventoryText, hasInventory: !!inventoryTextareaElem,
            domains: domainSlots,
            activeTab: getOfficialActiveTab(root.dataset.activeTab)
        });
        setupOfficialSheet(doc, root, moneyMap, domainSlots);
    } else {
        // A aba ativa fica guardada no root para sobreviver aos re-renders da ficha
        const activeTab = root.dataset.activeTab === 'textos' ? 'textos' : 'ficha';
        const getTabHTML = (tab, label) => `<button type="button" class="dh-sheet-tab${activeTab === tab ? ' dh-sheet-tab--active' : ''}" data-sheet-tab="${tab}">${label}</button>`;
        const getPanelHTML = (tab, content) => `<div class="dh-sheet-panel${activeTab === tab ? ' dh-sheet-panel--active' : ''}" data-sheet-panel="${tab}">${content}</div>`;

        root.innerHTML = `<div class="dh-sheet-tabs">${getTabHTML('ficha', 'Ficha')}${getTabHTML('textos', 'Textos')}</div>`
            + getPanelHTML('ficha', traitsHTML + statsHTML + defensesHTML + customStatsHTML + finalHeritageHTML + finalClassHTML + finalWeaponsHTML + finalDomainsHTML + inventoryHTML + itemsHTML + generalAbilitiesHTML + finalLevelHTML)
            + getPanelHTML('textos', textsHTML);

        applySimpleCardView(doc, root, ['#dh-heritage-container', '#dh-class-container', '#dh-weapons-container', '#dh-domains-container', '#dh-items-container']);
    }

    const invTextarea = root.querySelector('#dh-inv-text');
    if (invTextarea && inventoryTextareaElem) {
        setupMacroTextarea(doc, invTextarea, inventoryMacroName, inventoryTextareaElem);
    }

    root.querySelectorAll('.dh-sheet-tab').forEach(tabBtn => {
        tabBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = tabBtn.getAttribute('data-sheet-tab');
            root.dataset.activeTab = tab;
            root.querySelectorAll('.dh-sheet-tab').forEach(btn => {
                btn.classList.toggle('dh-sheet-tab--active', btn === tabBtn);
            });
            root.querySelectorAll('.dh-sheet-panel').forEach(panel => {
                panel.classList.toggle('dh-sheet-panel--active', panel.getAttribute('data-sheet-panel') === tab);
            });
        });
    });

    root.querySelectorAll('.dh-text-macro-textarea').forEach((textarea, idx) => {
        setupMacroTextarea(doc, textarea, textMacros[idx].rawName, textMacros[idx].field);
    });

    const addTxtBtn = root.querySelector('#dh-add-txt');
    if (addTxtBtn) {
        addTxtBtn.addEventListener('click', () => {
            // As caixas acham a macro pelo nome: um nome repetido gravaria sempre na primeira
            const textName = promptUniqueName(doc, 'Nome do novo Texto:');
            if (!textName) return;
            addNewMacroToRoll20(doc, 'txt', null, `txt_${textName}`);
        });
    }

    const addInvBtn = root.querySelector('#dh-add-inv');
    if (addInvBtn) {
        addInvBtn.addEventListener('click', () => {
            addNewMacroToRoll20(doc, 'inv', null, 'inventario');
        });
    }

    root.querySelectorAll('[data-missing-attr]').forEach(el => {
        el.querySelector('button').addEventListener('click', () => {
            const attrName = el.getAttribute('data-missing-attr');
            const properName = attrName.charAt(0).toUpperCase() + attrName.slice(1);
            addNewAttributeToRoll20(doc, properName, `Valor inicial para ${properName}:`, "0", false, true);
        });
    });

    root.querySelectorAll('[data-missing-tracker]').forEach(btn => {
        btn.addEventListener('click', () => {
            const trackerName = btn.getAttribute('data-missing-tracker');
            const properName = trackerName.charAt(0).toUpperCase() + trackerName.slice(1);
            const defaultTrackerVal = trackerName.toLowerCase() === 'esperança' ? "2" : "6";
            addNewAttributeToRoll20(doc, properName, `Valor total/máximo de ${properName}:`, defaultTrackerVal, true);
        });
    });

    root.querySelectorAll('[data-missing-def]').forEach(btn => {
        btn.addEventListener('click', () => {
            const defKey = btn.getAttribute('data-missing-def');
            let attrName = "Evasão";
            let defaultVal = "10";
            if (defKey === 'menor') { attrName = "Limiar-Menor"; defaultVal = "5"; }
            if (defKey === 'maior') { attrName = "Limiar-Maior"; defaultVal = "10"; }
            addNewAttributeToRoll20(doc, attrName, `Valor inicial para ${attrName}:`, defaultVal, false);
        });
    });

    root.querySelectorAll('[data-missing-money]').forEach(btn => {
        btn.addEventListener('click', () => {
            const moneyKey = btn.getAttribute('data-missing-money');
            const properName = moneyKey.charAt(0).toUpperCase() + moneyKey.slice(1);
            addNewAttributeToRoll20(doc, `moeda_${moneyKey}`, `Quantidade inicial de moedas em ${properName}:`, "0", false);
        });
    });

    const addExpBtn = root.querySelector('#dh-add-exp');
    if (addExpBtn) addExpBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'exp', 'Nome da nova Experiência:'));

    const addAncBtn = root.querySelector('#dh-add-anc');
    if (addAncBtn) addAncBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'anc', 'Nome da nova Ancestralidade:'));

    const addComBtn = root.querySelector('#dh-add-com');
    if (addComBtn) addComBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'com', 'Nome da nova Comunidade:'));

    const addClaBtn = root.querySelector('#dh-add-cla');
    if (addClaBtn) addClaBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'cla', 'Nome da Classe:'));

    const addSubBtn = root.querySelector('#dh-add-sub');
    if (addSubBtn) addSubBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'sub', 'Nome da nova Subclasse:'));

    const addEspBtn = root.querySelector('#dh-add-esp');
    if (addEspBtn) addEspBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'esp', 'Nome da nova Habilidade de Esperança:'));

    const addWeaponBtn = root.querySelector('#dh-add-weapon');
    if (addWeaponBtn) addWeaponBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'wea', 'Nome da nova Arma:'));

    const addDomainBtn = root.querySelector('#dh-add-domain');
    if (addDomainBtn) addDomainBtn.addEventListener('click', () => addNewMacroToRoll20(doc, 'dom', 'Nome da nova Carta de Domínio:'));
    const openVaultBtn = root.querySelector('#dh-open-vault');
    if (openVaultBtn) openVaultBtn.addEventListener('click', () => openVaultModal(doc));

    setupTrackerBars(doc, root, trackersMap);

    if (moneyMap.punhado.exists) setupMoneyControl(doc, root, 'punhado', moneyMap.punhado, ['punhado', 'moeda_punhado']);
    if (moneyMap.bolsa.exists) setupMoneyControl(doc, root, 'bolsa', moneyMap.bolsa, ['bolsa', 'moeda_bolsa']);
    if (moneyMap.bau.exists) setupMoneyControl(doc, root, 'bau', moneyMap.bau, ['baú', 'bau', 'moeda_bau']);

    if (defenses.evasao && defenses.evasao.exists) {
        setupDefenseControl(doc, root, 'evasao', defenses.evasao, ['evasão', 'evasao']);
    }
    if (defenses.menor && defenses.menor.exists) {
        setupDefenseControl(doc, root, 'menor', defenses.menor, ['limiar-menor', 'limiar menor']);
    }
    if (defenses.maior && defenses.maior.exists) {
        setupDefenseControl(doc, root, 'maior', defenses.maior, ['limiar-maior', 'limiar maior']);
    }

    const traitsContainer = root.querySelector('#dh-traits-container');
    if (traitsContainer) {
        traitsContainer.querySelectorAll('.dh-trait-card[data-trait]').forEach(card => {
            card.addEventListener('click', () => {
                const traitKey = card.getAttribute('data-trait');
                rollTraitOrCreateMacro(doc, traitKey);
            });
        });
    }

    const experiencesContainer = root.querySelector('#dh-experiences-container');
    if (experiencesContainer) {
        experiencesContainer.querySelectorAll('.dh-exp-card').forEach(card => {
            card.addEventListener('click', () => {
                const fullName = card.getAttribute('data-card-fullname');
                triggerRollForAbilityName(doc, fullName);
            });
        });
    }

    const heritageContainer = root.querySelector('#dh-heritage-container');
    if (heritageContainer) {
        heritageContainer.querySelectorAll('.dh-heritage-card').forEach(card => {
            card.addEventListener('click', () => {
                const fullName = card.getAttribute('data-card-fullname');
                triggerRollForAbilityName(doc, fullName);
            });
        });

        heritageContainer.querySelectorAll('.dh-card-edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                handleCardEditClick(doc, btn, abilityElements);
            });
        });
    }

    const classContainer = root.querySelector('#dh-class-container');
    if (classContainer) {
        classContainer.querySelectorAll('.dh-heritage-card').forEach(card => {
            card.addEventListener('click', () => {
                const fullName = card.getAttribute('data-card-fullname');
                triggerRollForAbilityName(doc, fullName);
            });
        });

        classContainer.querySelectorAll('.dh-card-edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                handleCardEditClick(doc, btn, abilityElements);
            });
        });
    }

    const weaponsContainer = root.querySelector('#dh-weapons-container');
    if (weaponsContainer) {
        weaponsContainer.querySelectorAll('.dh-weapon-card').forEach(card => {
            card.addEventListener('click', () => {
                const fullName = card.getAttribute('data-card-fullname');
                triggerRollForAbilityName(doc, fullName);
            });
        });

        weaponsContainer.querySelectorAll('.dh-weapon-edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();

                const abilIdx = parseInt(btn.getAttribute('data-abil-idx'), 10);
                const rawName = btn.getAttribute('data-card-fullname');
                const targetAbil = abilityElements[abilIdx];
                const macroTextarea = targetAbil?.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const traitMatch = macroContent.match(/#Atributo-([^\s{]+)/i);
                const weaponTrait = traitMatch ? traitMatch[1].trim() : 'Agilidade';

                const fields = extractMacroFields(macroContent);
                const weaponTitle = fields['name'] ? formatTextWithNewlines(fields['name']) : (rawName.startsWith('wea_') ? rawName.substring(4).trim() : rawName);
                const weaponDamageRaw = fields['dano'] || fields['damage'] || '';
                const weaponDesc = fields['desc'] || fields['descrição'] || fields['descricao'] || '';

                openEditWeaponModal(doc, abilIdx, rawName, {
                    title: weaponTitle,
                    trait: weaponTrait,
                    range: getWeaponRange(fields),
                    damageRaw: weaponDamageRaw,
                    desc: weaponDesc
                });
            });
        });
    }

    const domainsContainer = root.querySelector('#dh-domains-container');
    if (domainsContainer) {
        domainsContainer.querySelectorAll('.dh-domain-card').forEach(card => {
            card.addEventListener('click', (e) => {
                const fullName = card.getAttribute('data-card-fullname');
                // Livro: cada feitiço rola sozinho; clicar fora deles não rola a carta inteira
                const isBook = card.classList.contains('dh-domain-card--book') || card.classList.contains('dh-of-card--book');
                if (isBook) {
                    const effectElem = e.target.closest('[data-effect-idx]');
                    if (effectElem) rollDomainBookEffect(doc, fullName, parseInt(effectElem.getAttribute('data-effect-idx'), 10));
                    return;
                }
                triggerRollForAbilityName(doc, fullName);
            });
        });

        domainsContainer.querySelectorAll('.dh-card-edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();

                const abilIdx = parseInt(btn.getAttribute('data-abil-idx'), 10);
                const rawName = btn.getAttribute('data-card-fullname');
                const targetAbil = abilityElements[abilIdx];
                const macroTextarea = targetAbil?.querySelector('textarea, input[name*="action"]');
                const macroContent = macroTextarea ? macroTextarea.value : '';

                const card = parseDomainCardMacro(macroContent, rawName.startsWith('dom_') ? rawName : `dom_${rawName}`);
                openEditDomainModal(doc, abilIdx, rawName, { ...card, nivel: card.nivel || '1', custo: card.custo || '0' });
            });
        });
    }

    setupItemCards(doc, root, itemItems);
    setupArmorResource(doc, root);
    root.querySelector('#dh-add-item')?.addEventListener('click', () => addNewMacroToRoll20(doc, 'item', 'Nome do novo Item:'));
    root.querySelector('#dh-add-level-tiers')?.addEventListener('click', (e) => {
        e.currentTarget.disabled = true;
        addMissingLevelTiersToRoll20(doc, missingLevelTiers);
    });

    setupCardCounters(doc, root);

    const otherMacrosContainer = root.querySelector('#dh-other-macros-container');
    if (otherMacrosContainer) {
        otherMacrosContainer.querySelectorAll('.dh-ability-item').forEach(item => {
            item.addEventListener('click', () => {
                const fullName = item.getAttribute('data-card-fullname');
                if (fullName) {
                    triggerRollForAbilityName(doc, fullName);
                }
            });
        });
    }

    const levelContainer = root.querySelector('#dh-level-container');
    if (levelContainer) {
        // Clicar no cartão (fora das caixinhas) abre o Subir de Nível
        levelContainer.querySelectorAll('.dh-level-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('input, label, button, a')) return;
                openLevelUpModal(doc);
            });
        });

        levelContainer.querySelectorAll('.dh-level-checkbox').forEach(cb => {
            cb.addEventListener('change', (e) => {
                // Busca a macro novamente: o Roll20 recria a linha ao salvar e a referência antiga fica solta
                const fullName = cb.closest('.dh-level-card').getAttribute('data-card-fullname');
                const targetAbil = findAbilityElementByName(doc, fullName);
                if (!targetAbil) return;

                const macroTextarea = targetAbil.querySelector('textarea, input[name*="action"]');
                if (!macroTextarea) return;

                let currentVal = macroTextarea.value;
                let targetCbIndex = parseInt(cb.getAttribute('data-cb-idx'), 10);
                let count = 0;

                let newVal = currentVal.replace(/\(\s*[xX]?\s*\)/g, (match) => {
                    if (count === targetCbIndex) {
                        count++;
                        return e.target.checked ? '(X)' : '( )';
                    }
                    count++;
                    return match;
                });

                updateOriginalInput(macroTextarea, newVal);

                const saveBtn = targetAbil.querySelector('.saveabil');
                if (saveBtn) saveBtn.click();

                setTimeout(() => {
                    populateDaggerheartData(doc);
                }, 150);
            });
        });
    }

    // Listeners dos recursos personalizados integrados no grid de Recursos e Status
    root.querySelectorAll('.dh-custom-stat-box').forEach(box => {
        const index = box.getAttribute('data-index');
        const statObj = unmappedStats[index];
        const inputElem = box.querySelector('.dh-spinner-input');

        box.querySelector('.dh-btn-up').addEventListener('click', () => {
            let val = parseInt(inputElem.value, 10);
            if (isNaN(val)) val = 0;
            val++;
            inputElem.value = val;
            updateOriginalInput(findAttributeInput(doc, [statObj.name.toLowerCase()]) || statObj.originalInput, val);
        });

        box.querySelector('.dh-btn-down').addEventListener('click', () => {
            let val = parseInt(inputElem.value, 10);
            if (isNaN(val)) val = 0;
            val--;
            inputElem.value = val;
            updateOriginalInput(findAttributeInput(doc, [statObj.name.toLowerCase()]) || statObj.originalInput, val);
        });
    });

    // Botão + para adicionar novo recurso personalizado
    const addCustomTrackerBtn = root.querySelector('#dh-add-custom-tracker');
    if (addCustomTrackerBtn) {
        addCustomTrackerBtn.addEventListener('click', () => {
            addNewAttributeToRoll20(doc, null, 'Nome do novo Recurso Personalizado:', '0', false);
        });
    }
}

