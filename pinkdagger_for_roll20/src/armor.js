// Armadura do personagem: uma macro armor_Nome (só uma por ficha) com os mesmos dados do Criar Personagem:
// pontuação, limiares base, modificadores de Evasão e Agilidade e a característica.
// Passar o mouse no recurso Armadura mostra a armadura; o 🛡️ ao lado do nome abre o editor, que grava a
// macro e acerta a ficha: Espaços de Armadura, limiares (base + nível) e as diferenças de Evasão e Agilidade.

const ARMOR_PREFIX = 'armor_';

function isArmorMacroName(name) {
    return String(name ?? '').trim().toLowerCase().startsWith(ARMOR_PREFIX);
}

function armorInt(value, fallback = 0) {
    const n = parseInt(String(value ?? '').replace('−', '-').trim(), 10);
    return Number.isNaN(n) ? fallback : n;
}

// Lê os dados da armadura da macro. Campos que faltam ficam vazios (ou 0 nos modificadores).
function parseArmorMacro(macro, fullName = '') {
    const fields = extractMacroFields(macro || '');
    const get = (...keys) => keys.map(k => fields[k]).find(v => v !== undefined && v !== '') ?? '';
    const thresholds = String(get('limiares', 'limiares base')).split('/').map(s => s.trim());
    return {
        name: formatTextWithNewlines(fields.name || '') || String(fullName).slice(ARMOR_PREFIX.length).trim(),
        score: String(get('pontuação', 'pontuacao', 'armadura')).trim(),
        minor: thresholds[0] || '',
        major: thresholds[1] || '',
        evasionMod: armorInt(get('evasão', 'evasao')),
        agilityMod: armorInt(get('agilidade')),
        feature: formatTextWithNewlines(get('característica', 'caracteristica'))
    };
}

function formatArmorModifier(value) {
    if (value > 0) return `+${value}`;
    if (value < 0) return `-${Math.abs(value)}`;
    return '0';
}

// "{", "}" e "=" quebrariam a macro
function cleanArmorText(text) {
    return String(text ?? '').replace(/[{}=]/g, '').trim();
}

function buildArmorMacro(armor) {
    let macro = `&{template:default} {{name=${cleanArmorText(armor.name)}\n}}`;
    if (armor.score !== '') macro += ` {{Pontuação=${armorInt(armor.score)}\n}}`;
    if (armor.minor !== '' || armor.major !== '') macro += ` {{Limiares=${armor.minor === '' ? '-' : armorInt(armor.minor)}/${armor.major === '' ? '-' : armorInt(armor.major)}\n}}`;
    if (armor.evasionMod) macro += ` {{Evasão=${formatArmorModifier(armor.evasionMod)}\n}}`;
    if (armor.agilityMod) macro += ` {{Agilidade=${formatArmorModifier(armor.agilityMod)}\n}}`;
    const feature = cleanArmorText(armor.feature);
    if (feature) macro += ` {{Característica=${feature}\n}}`;
    return macro;
}

// A armadura da ficha (a primeira macro armor_), ou null
function findSheetArmor(doc) {
    for (const abil of doc.querySelectorAll('.attributesabilities .abilities .abil')) {
        const fullName = abil.querySelector('.abilname')?.innerText?.trim() || abil.querySelector('.abilname input')?.value?.trim() || '';
        if (!isArmorMacroName(fullName)) continue;
        const macro = abil.querySelector('textarea, input[name*="action"]')?.value || '';
        return { fullName, macro, ...parseArmorMacro(macro, fullName) };
    }
    return null;
}

function getArmorCharacterLevel(doc) {
    return Math.max(armorInt(findAttributeInput(doc, ['nível', 'nivel'])?.value, 1), 1);
}

// Limiares finais: base da armadura + nível do personagem
function getArmorFinalThresholds(armor, level) {
    return {
        minor: armor.minor === '' || armor.minor === '-' ? null : armorInt(armor.minor) + level,
        major: armor.major === '' || armor.major === '-' ? null : armorInt(armor.major) + level
    };
}

// Conteúdo do tooltip do recurso Armadura
function getArmorTooltipHTML(armor, level) {
    if (!armor) {
        return `
            <div class="dh-armor-card">
                <div class="dh-armor-card-name">Sem armadura</div>
                <div class="dh-armor-card-hint">Clique no 🛡️ ao lado de Armadura para cadastrar a sua.</div>
            </div>`;
    }
    const final = getArmorFinalThresholds(armor, level);
    const rows = [
        armor.score !== '' && `<div><strong>Pontuação:</strong> ${escapeHtml(armor.score)}</div>`,
        (armor.minor !== '' || armor.major !== '') && `<div><strong>Limiares:</strong> ${escapeHtml(armor.minor || '-')} / ${escapeHtml(armor.major || '-')} <small>(na ficha, com o nível: ${final.minor ?? '-'} / ${final.major ?? '-'})</small></div>`,
        armor.evasionMod && `<div><strong>Evasão:</strong> ${formatArmorModifier(armor.evasionMod)}</div>`,
        armor.agilityMod && `<div><strong>Agilidade:</strong> ${formatArmorModifier(armor.agilityMod)}</div>`
    ].filter(Boolean).join('');
    return `
        <div class="dh-armor-card">
            <div class="dh-armor-card-name">🛡️ ${escapeHtml(armor.name)}</div>
            ${rows}
            ${armor.feature ? `<div class="dh-armor-card-feature">${formatCardText(armor.feature)}</div>` : ''}
            <div class="dh-armor-card-hint">Clique no 🛡️ ao lado de Armadura para editar.</div>
        </div>`;
}

// Botão de editar e tooltip no recurso Armadura (Clássica, Simplificada e Oficial)
function setupArmorResource(doc, root) {
    const armor = findSheetArmor(doc);
    const level = getArmorCharacterLevel(doc);
    root.querySelectorAll('[data-armor-tooltip]').forEach(elem => {
        attachCardTooltip(doc, elem, '[data-armor-tooltip]', () => getArmorTooltipHTML(armor, level));
    });
    root.querySelectorAll('[data-armor-edit]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            hideCardTooltip(doc);
            openArmorModal(doc);
        });
    });
}

function getArmorEditButtonHTML() {
    return '<button type="button" class="dh-armor-edit-btn" data-armor-edit title="Editar armadura">🛡️</button>';
}

function openArmorModal(doc) {
    doc.getElementById('dh-armor-modal')?.remove();
    const current = findSheetArmor(doc);
    const level = getArmorCharacterLevel(doc);
    const armor = current || { name: '', score: '', minor: '', major: '', evasionMod: 0, agilityMod: 0, feature: '' };

    const overlay = doc.createElement('div');
    overlay.id = 'dh-armor-modal';
    overlay.className = 'dh-modal-overlay';
    overlay.innerHTML = `
        <div class="dh-modal-box">
            <h3 class="dh-modal-title">🛡️ ${current ? 'Editar Armadura' : 'Nova Armadura'}</h3>
            <div class="dh-modal-field">
                <label>Nome</label>
                <input type="text" class="dh-modal-input" data-k="name" value="${escapeHtml(armor.name)}" placeholder="Ex.: Gibão">
            </div>
            <div class="dh-cw-grid">
                <div class="dh-modal-field"><label>Pontuação de Armadura</label><input type="number" class="dh-modal-input" data-k="score" value="${escapeHtml(armor.score)}" placeholder="Ex.: 3" step="1"></div>
                <div></div>
            </div>
            <div class="dh-cw-grid">
                <div class="dh-modal-field"><label>Limiar Menor (base)</label><input type="number" class="dh-modal-input" data-k="minor" value="${escapeHtml(armor.minor === '-' ? '' : armor.minor)}" placeholder="Ex.: 6" step="1"></div>
                <div class="dh-modal-field"><label>Limiar Maior (base)</label><input type="number" class="dh-modal-input" data-k="major" value="${escapeHtml(armor.major === '-' ? '' : armor.major)}" placeholder="Ex.: 15" step="1"></div>
            </div>
            <div class="dh-cw-grid">
                <div class="dh-modal-field"><label>Mod. de Evasão (opcional)</label><input type="number" class="dh-modal-input" data-k="evasionMod" value="${armor.evasionMod || ''}" placeholder="Ex.: -1" step="1"></div>
                <div class="dh-modal-field"><label>Mod. de Agilidade (opcional)</label><input type="number" class="dh-modal-input" data-k="agilityMod" value="${armor.agilityMod || ''}" placeholder="Ex.: -1" step="1"></div>
            </div>
            <div class="dh-modal-field">
                <label>Característica (opcional)</label>
                <textarea class="dh-modal-textarea" data-k="feature" placeholder="Ex.: Pesada: −1 na Evasão">${escapeHtml(armor.feature)}</textarea>
            </div>
            <div class="dh-cw-note" id="dh-armor-preview"></div>
            <div class="dh-import-pdf-status" id="dh-armor-status"></div>
            <div class="dh-modal-actions">
                <button type="button" class="dh-modal-btn dh-modal-btn-cancel" id="dh-armor-cancel">Cancelar</button>
                <button type="button" class="dh-modal-btn dh-modal-btn-save" id="dh-armor-save">Salvar</button>
            </div>
        </div>
    `;
    doc.body.appendChild(overlay);

    const read = () => {
        const val = (k) => overlay.querySelector(`[data-k="${k}"]`).value;
        return {
            name: val('name').replace(/\s+/g, ' ').trim(),
            score: val('score').trim(),
            minor: val('minor').trim(),
            major: val('major').trim(),
            evasionMod: armorInt(val('evasionMod')),
            agilityMod: armorInt(val('agilityMod')),
            feature: val('feature').trim()
        };
    };

    const previewElem = overlay.querySelector('#dh-armor-preview');
    const statusElem = overlay.querySelector('#dh-armor-status');
    const renderPreview = () => {
        const next = read();
        const final = getArmorFinalThresholds(next, level);
        const evasionDelta = next.evasionMod - (current?.evasionMod || 0);
        const agilityDelta = next.agilityMod - (current?.agilityMod || 0);
        const parts = [
            `Espaços de Armadura <strong>${next.score === '' ? '—' : armorInt(next.score)}</strong>`,
            `Limiares <strong>${final.minor ?? '—'} / ${final.major ?? '—'}</strong> (base + nível ${level})`,
            evasionDelta && `Evasão <strong>${formatArmorModifier(evasionDelta)}</strong>`,
            agilityDelta && `Agilidade <strong>${formatArmorModifier(agilityDelta)}</strong>`
        ].filter(Boolean);
        previewElem.innerHTML = `Na ficha: ${parts.join(' · ')}`;
    };
    overlay.addEventListener('input', () => {
        statusElem.textContent = '';
        renderPreview();
    });
    renderPreview();

    overlay.querySelector('#dh-armor-cancel').addEventListener('click', () => overlay.remove());
    overlay.querySelector('#dh-armor-save').addEventListener('click', async () => {
        const next = read();
        const setError = (text) => {
            statusElem.textContent = text;
            statusElem.classList.add('dh-import-pdf-status--error');
        };
        if (!cleanArmorText(next.name)) return setError('Dê um nome para a armadura.');
        const nameProblem = checkCardUniqueNames(doc, { rawName: current?.fullName || '', newName: cleanArmorText(next.name) });
        if (nameProblem) return setError(nameProblem);

        overlay.querySelectorAll('button, input, textarea').forEach(el => { el.disabled = true; });
        statusElem.classList.remove('dh-import-pdf-status--error');
        statusElem.textContent = 'Salvando a armadura...';
        try {
            await saveArmorToRoll20(doc, current, next, level);
            overlay.remove();
        } catch (err) {
            console.error('Erro ao salvar a armadura:', err);
            overlay.querySelectorAll('button, input, textarea').forEach(el => { el.disabled = false; });
            setError('Ocorreu um erro ao salvar a armadura. Verifique o console.');
        }
    });
}

// Grava a macro e acerta os atributos que a armadura muda
async function saveArmorToRoll20(doc, current, next, level) {
    const missingAttributes = [];
    const setAttr = (names, displayName, value, max = null) => {
        const row = Array.from(doc.querySelectorAll('.attributesabilities .attributes .attrib')).find(attr => {
            const name = (attr.querySelector('.attrname')?.innerText?.trim() || attr.querySelector('.attrname input')?.value?.trim() || '').toLowerCase();
            return names.includes(name);
        });
        if (!row) {
            missingAttributes.push({ name: displayName, current: String(value), max: max === null ? null : String(max) });
            return;
        }
        if (value !== null) updateOriginalInput(row.querySelector('.current input'), String(value));
        if (max !== null) updateOriginalInput(row.querySelector('.max input'), String(max));
    };

    // Espaços de Armadura: armadura nova (ou trocada) começa cheia; a mesma armadura só respeita o novo máximo
    if (next.score !== '') {
        const score = Math.max(armorInt(next.score), 0);
        const isNewArmor = !current || cleanArmorText(current.name).toLowerCase() !== cleanArmorText(next.name).toLowerCase();
        const currentSlots = armorInt(findAttributeInput(doc, ['armadura'])?.value, score);
        setAttr(['armadura'], 'Armadura', isNewArmor ? score : Math.min(currentSlots, score), score);
    }

    const final = getArmorFinalThresholds(next, level);
    if (final.minor !== null) setAttr(['limiar-menor', 'limiar menor'], 'Limiar-Menor', final.minor);
    if (final.major !== null) setAttr(['limiar-maior', 'limiar maior'], 'Limiar-Maior', final.major);

    // Evasão e Agilidade mudam só pela diferença entre o modificador antigo e o novo
    const evasionDelta = next.evasionMod - (current?.evasionMod || 0);
    if (evasionDelta) {
        const input = findAttributeInput(doc, ['evasão', 'evasao']);
        if (input) updateOriginalInput(input, String(armorInt(input.value) + evasionDelta));
    }
    const agilityDelta = next.agilityMod - (current?.agilityMod || 0);
    if (agilityDelta) {
        const input = findAttributeInput(doc, ['agilidade']);
        if (input) updateOriginalInput(input, String(armorInt(input.value) + agilityDelta));
    }
    await delay(150);

    const macro = buildArmorMacro(next);
    const newFullName = `${ARMOR_PREFIX}${cleanArmorText(next.name)}`;
    if (current) {
        const abil = findAbilityElementByName(doc, current.fullName);
        const field = abil?.querySelector('textarea, input[name*="action"]');
        if (field) {
            updateOriginalInput(field, macro);
            abil.querySelector('.saveabil')?.click();
            await delay(150);
        }
        if (newFullName !== current.fullName) await renameAbilityInRoll20(doc, current.fullName, newFullName);
    }

    if (!current || missingAttributes.length) {
        await importCharacterToRoll20(doc, {
            name: '',
            attributes: missingAttributes,
            macros: current ? [] : [{ name: newFullName, action: macro }]
        });
    } else {
        populateDaggerheartData(doc);
    }
}
