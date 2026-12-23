// Subir de Nível: ao clicar num cartão de patamar (lvl_), abre um formulário em etapas, no estilo do
// Criar Personagem, para ir do nível atual ao próximo. As etapas mudam conforme o nível de destino:
//   1. Novo nível (todo nível): nível, limiares (+1) e uma carta de domínio nova.
//   2. Novo patamar (só nos níveis 2, 5 e 8): Proficiência +1 e uma Experiência nova (+2).
//   3. Pega 2: duas opções do cartão do patamar, com o que cada uma pede aparecendo conforme a escolha.
// No fim, grava tudo na ficha e marca as caixinhas usadas no cartão do patamar.

// Opções do "Pega 2". `match` reconhece a linha no cartão do patamar pelo texto logo depois das caixinhas;
// `boxes` é o padrão do livro, usado quando a ficha não tem o cartão; `cost` é quantas escolhas a opção gasta.
const LEVEL_UP_OPTIONS = [
    { key: 'traits', label: '+1 em dois atributos', boxes: 3, cost: 1, match: /^\+1 em dois atributos/i },
    { key: 'hp', label: '+1 PV', boxes: 2, cost: 1, match: /^\+1 PV\b/i },
    { key: 'stress', label: '+1 PF', boxes: 2, cost: 1, match: /^\+1 PF\b/i },
    { key: 'exp', label: '+1 em duas experiências', boxes: 1, cost: 1, match: /^\+1 em duas experi/i },
    { key: 'dom', label: '+1 carta de domínio', boxes: 1, cost: 1, match: /^\+1 carta de dom/i },
    { key: 'evasion', label: '+1 evasão', boxes: 1, cost: 1, match: /^\+1 evas/i },
    { key: 'sub', label: 'Subclasse aprimorada', boxes: 1, cost: 1, match: /^subclasse aprimorada/i, advanced: true },
    { key: 'prof', label: '+1 Proficiência', boxes: 2, cost: 2, match: /^\+1 profici/i, advanced: true },
    { key: 'multi', label: 'Multiclasse', boxes: 2, cost: 2, match: /^multiclasse/i, advanced: true }
];

// Subclasse aprimorada e Multiclasse se excluem: pegar uma corta a outra no patamar
const LEVEL_UP_EXCLUSIVE = { sub: 'multi', multi: 'sub' };

const LEVEL_UP_BOX_REGEX = /\(\s*[xX]?\s*\)/g;
// Um grupo de caixinhas e o texto logo depois, até o fim da linha ou do campo ("}}"):
// assim funciona também com vários campos escritos na mesma linha
const LEVEL_UP_GROUP_REGEX = /((?:\(\s*[xX]?\s*\)[ \t]*)+)([^\n{}]*)/g;

function getLevelUpTier(level) {
    return WIZARD_LEVEL_TIERS.find(tier => level >= tier.first && level <= tier.last) || null;
}

// Atributos da ficha pelo nome (minúsculo): linha, valor atual e máximo
function readLevelUpAttributes(doc) {
    const attrs = {};
    doc.querySelectorAll('.attributesabilities .attributes .attrib').forEach(row => {
        const name = (row.querySelector('.attrname')?.innerText?.trim() || row.querySelector('.attrname input')?.value?.trim() || '').toLowerCase();
        if (!name || attrs[name]) return;
        attrs[name] = {
            current: row.querySelector('.current input')?.value ?? '',
            max: row.querySelector('.max input')?.value ?? ''
        };
    });
    return attrs;
}

// Inputs (atual e máximo) de um atributo, buscados na hora: o Roll20 recria as linhas ao salvar
function findLevelUpAttributeInputs(doc, names) {
    const row = Array.from(doc.querySelectorAll('.attributesabilities .attributes .attrib')).find(attr => {
        const name = (attr.querySelector('.attrname')?.innerText?.trim() || attr.querySelector('.attrname input')?.value?.trim() || '').toLowerCase();
        return names.includes(name);
    });
    return row ? { current: row.querySelector('.current input'), max: row.querySelector('.max input') } : null;
}

function getAbilityMacroText(abil) {
    return abil?.querySelector('textarea, input[name*="action"]')?.value || '';
}

// Lê do cartão do patamar quantas caixinhas cada opção tem e quantas já foram marcadas,
// e quais atributos já estão marcados nele
function readLevelUpTierCard(macro, tier) {
    const options = {};
    const markedTraits = new Set();
    if (macro) {
        for (const m of macro.matchAll(LEVEL_UP_GROUP_REGEX)) {
            const boxes = m[1].match(LEVEL_UP_BOX_REGEX) || [];
            const text = m[2].trim();
            const used = boxes.filter(b => /x/i.test(b)).length;
            const option = LEVEL_UP_OPTIONS.find(o => o.match.test(text));
            if (option) {
                if (!options[option.key]) options[option.key] = { total: boxes.length, used };
                continue;
            }
            const trait = WIZARD_TRAITS.find(t => t.toLowerCase() === text.toLowerCase());
            if (trait && used) markedTraits.add(trait);
        }
    }
    // Sem o cartão (ou sem a linha), vale o padrão do livro
    LEVEL_UP_OPTIONS.forEach(option => {
        if (options[option.key]) return;
        const exists = !option.advanced || tier.advanced;
        options[option.key] = { total: exists ? option.boxes : 0, used: 0 };
    });
    return { options, markedTraits, found: !!macro };
}

// Marca no texto do cartão as caixinhas das opções escolhidas (`add`: quantas caixinhas por opção),
// cruza a opção excluída e marca os atributos escolhidos
function markLevelUpTierCard(macro, add, crossOut, traits) {
    const traitSet = new Set(traits.map(t => t.toLowerCase()));
    return macro.replace(LEVEL_UP_GROUP_REGEX, (all, boxGroup, rest) => {
        const text = rest.trim();
        const option = LEVEL_UP_OPTIONS.find(o => o.match.test(text));
        let toMark = 0;
        if (option && crossOut.includes(option.key)) toMark = Infinity;
        else if (option) toMark = add[option.key] || 0;
        else if (traitSet.has(text.toLowerCase())) toMark = Infinity;
        if (!toMark) return all;
        const boxes = boxGroup.replace(LEVEL_UP_BOX_REGEX, (box) => {
            if (/x/i.test(box) || toMark <= 0) return box;
            toMark--;
            return '(X)';
        });
        return `${boxes}${rest}`;
    });
}

// Tudo o que o formulário precisa saber da ficha, lido uma vez ao abrir
function readLevelUpSheet(doc) {
    const attrs = readLevelUpAttributes(doc);
    const get = (...names) => names.map(n => attrs[n]).find(Boolean) || null;
    const level = wizardInt(get('nível', 'nivel')?.current, 1);
    const experiences = [];
    const tierMacros = {};
    doc.querySelectorAll('.attributesabilities .abilities .abil').forEach(abil => {
        const rawName = abil.querySelector('.abilname')?.innerText?.trim() || abil.querySelector('.abilname input')?.value?.trim() || '';
        const lower = rawName.toLowerCase();
        if (lower.startsWith('exp_')) {
            const fields = extractMacroFields(getAbilityMacroText(abil));
            experiences.push({
                fullName: rawName,
                name: formatTextWithNewlines(fields.name || '') || rawName.substring(4).trim(),
                mod: wizardInt(fields.modificador ?? fields.mod, 0)
            });
        } else if (lower.startsWith('lvl_')) {
            tierMacros[lower] = { fullName: rawName, macro: getAbilityMacroText(abil) };
        }
    });
    const num = (attr, key = 'current') => (attr && attr[key] !== '' ? wizardInt(attr[key]) : null);
    return {
        level,
        prof: num(get('proficiência', 'proficiencia')) ?? 1,
        hasLevelAttr: !!get('nível', 'nivel'),
        hasProfAttr: !!get('proficiência', 'proficiencia'),
        minor: num(get('limiar-menor', 'limiar menor')),
        major: num(get('limiar-maior', 'limiar maior')),
        hpMax: num(get('vida'), 'max') ?? num(get('vida')),
        stressMax: num(get('fadiga'), 'max'),
        evasion: num(get('evasão', 'evasao')),
        traits: Object.fromEntries(WIZARD_TRAITS.map(t => [t, num(attrs[t.toLowerCase()])])),
        experiences,
        tierMacros,
        // Dominio1, Dominio2 e Dominio3 (o da multiclasse)
        domains: [1, 2, 3].map(slot => String(getDomainAttributeNames(slot).map(n => attrs[n]).find(Boolean)?.current ?? '').trim())
    };
}

function formatLevelUpTraitValue(value) {
    return value === null ? '—' : formatWizardModifier(value);
}

function openLevelUpModal(doc) {
    doc.getElementById('dh-level-up-modal')?.remove();

    const sheet = readLevelUpSheet(doc);
    const fromLevel = sheet.level;
    const toLevel = fromLevel + 1;
    const tier = getLevelUpTier(toLevel);
    if (!tier) {
        alert(fromLevel >= 10 ? 'O personagem já está no nível máximo (10).' : `Não há patamar para o nível ${toLevel}.`);
        return;
    }
    const isTierStart = toLevel === tier.first;
    const tierMacroEntry = sheet.tierMacros[`lvl_${tier.name}`.toLowerCase()] || null;
    const tierCard = readLevelUpTierCard(tierMacroEntry?.macro || '', tier);
    // A Proficiência do novo patamar já conta antes do "Pega 2"
    const profAfterTier = sheet.prof + (isTierStart ? 1 : 0);

    const STEPS = isTierStart ? ['Novo Nível', 'Novo Patamar', 'Pega 2'] : ['Novo Nível', 'Pega 2'];
    const PICK_STEP = STEPS.length - 1;

    const state = {
        step: 0,
        newExp: '',
        multiDomain: '',
        picks: {},
        traits: [],
        exps: [],
        cards: { dom: [], sub: [], cla: [] }
    };

    const overlay = doc.createElement('div');
    overlay.id = 'dh-level-up-modal';
    overlay.className = 'dh-modal-overlay';
    overlay.innerHTML = `
        <div class="dh-modal-box dh-cw-box">
            <h3 class="dh-modal-title">⬆️ Subir de Nível · ${escapeHtml(tier.name)}</h3>
            <div class="dh-cw-steps" id="dh-lu-steps"></div>
            <div class="dh-cw-body" id="dh-lu-body"></div>
            <div class="dh-import-pdf-status" id="dh-lu-status"></div>
            <div class="dh-modal-actions dh-cw-actions" id="dh-lu-actions"></div>
        </div>
    `;
    doc.body.appendChild(overlay);

    const stepsElem = overlay.querySelector('#dh-lu-steps');
    const bodyElem = overlay.querySelector('#dh-lu-body');
    const statusElem = overlay.querySelector('#dh-lu-status');
    const actionsElem = overlay.querySelector('#dh-lu-actions');
    let busy = false;

    const setStatus = (text, isError = false) => {
        statusElem.textContent = text;
        statusElem.classList.toggle('dh-import-pdf-status--error', isError);
    };

    // --- Contas das escolhas ---
    const pickCount = (key) => state.picks[key] || 0;
    const optionOf = (key) => LEVEL_UP_OPTIONS.find(o => o.key === key);
    const spent = () => LEVEL_UP_OPTIONS.reduce((sum, o) => sum + pickCount(o.key) * o.cost, 0);
    const freeBoxes = (key) => tierCard.options[key].total - tierCard.options[key].used;
    const unmarkedTraits = WIZARD_TRAITS.filter(t => !tierCard.markedTraits.has(t));
    const isCrossedOut = (key) => {
        const other = LEVEL_UP_EXCLUSIVE[key];
        return !!other && (tierCard.options[other].used > 0 || pickCount(other) > 0);
    };
    // Quantas vezes a opção ainda pode ser escolhida neste nível
    const maxPicks = (key) => {
        const option = optionOf(key);
        if (isCrossedOut(key)) return 0;
        let max = Math.floor(freeBoxes(key) / option.cost);
        if (key === 'traits') max = Math.min(max, Math.floor(unmarkedTraits.length / 2));
        // A experiência nova do patamar também conta
        if (key === 'exp' && sheet.experiences.length + (isTierStart ? 1 : 0) < 2) max = 0;
        return Math.max(max, 0);
    };
    const neededTraits = () => pickCount('traits') * 2;
    const neededExps = () => pickCount('exp') * 2;
    const domSlots = () => 1 + pickCount('dom');

    // Cartas que vão mesmo para a ficha (as de opções desmarcadas ficam de fora)
    const activeCards = () => ({
        dom: state.cards.dom.slice(0, domSlots()),
        sub: pickCount('sub') ? state.cards.sub.slice(0, 1) : [],
        cla: pickCount('multi') ? state.cards.cla.slice(0, 1) : []
    });

    // Nomes novos deste formulário (cartas e a experiência nova), menos a carta `skip` ("slotKey:idx")
    const pendingNameEntries = (skip = '') => [
        ...getPendingCardNameEntries(state.cards, 'levelup', skip),
        ...(isTierStart ? getPendingExperienceNameEntry(state.newExp, 'levelup:exp') : [])
    ];

    // Mantém as escolhas dependentes coerentes quando uma opção sai
    const trimDependents = () => {
        state.traits = state.traits.slice(0, neededTraits());
        state.exps = state.exps.slice(0, neededExps());
    };

    // --- Pedaços de HTML ---
    const diff = (label, from, to) => `
        <div class="dh-lu-diff">
            <span class="dh-lu-diff-label">${label}</span>
            <span class="dh-lu-diff-values"><span class="dh-lu-from">${from}</span><span class="dh-lu-arrow">→</span><span class="dh-lu-to">${to}</span></span>
        </div>`;

    const cardSlot = (slotKey, idx, label) => (state.cards[slotKey][idx]
        ? renderWizardCard(slotKey, state.cards[slotKey][idx], idx)
        : `<div class="dh-cw-slot"><span>${label}</span>${wizardAddButton(slotKey)}</div>`);

    const thresholdsText = (bonus) => (sheet.minor === null && sheet.major === null
        ? null
        : `${sheet.minor === null ? '—' : sheet.minor + bonus} / ${sheet.major === null ? '—' : sheet.major + bonus}`);

    const renderStepLevel = () => `
        <div class="dh-cw-section-head"><span>O que todo nível ganha</span></div>
        <div class="dh-lu-diffs">
            ${diff('Nível', fromLevel, toLevel)}
            ${thresholdsText(0) !== null ? diff('Limiares', thresholdsText(0), thresholdsText(1)) : '<div class="dh-cw-note">A ficha não tem os atributos <strong>Limiar-Menor</strong> e <strong>Limiar-Maior</strong>, então os limiares não mudam.</div>'}
        </div>
        <div class="dh-cw-section-head"><span>Nova carta de domínio</span></div>
        <div class="dh-cw-note">Escolha uma carta de domínio de nível <strong>${toLevel} ou menor</strong>, de um domínio ao qual você tem acesso.</div>
        <div class="dh-cw-slots">${cardSlot('dom', 0, 'Carta de Domínio')}</div>
    `;

    const renderStepTier = () => `
        <div class="dh-cw-section-head"><span>Novo patamar</span></div>
        <div class="dh-cw-note">O nível ${toLevel} abre o <strong>${escapeHtml(tier.name)}</strong> (níveis ${tier.first} a ${tier.last}).</div>
        <div class="dh-lu-diffs">${diff('Proficiência', sheet.prof, profAfterTier)}</div>
        <div class="dh-cw-section-head"><span>Nova experiência</span></div>
        <div class="dh-cw-exp-row">
            <input type="text" class="dh-modal-input" data-k="newExp" value="${escapeHtml(state.newExp)}" placeholder="Ex.: Caçador de recompensas">
            <span class="dh-cw-exp-bonus">+2</span>
        </div>
    `;

    // Caixinhas de cada opção, como no cartão: as já usadas ficam apagadas, as livres podem ser marcadas
    const renderOptionRow = (option) => {
        const info = tierCard.options[option.key];
        if (!info.total) return '';
        const picked = pickCount(option.key);
        const crossed = isCrossedOut(option.key);
        const canAdd = !crossed && picked < maxPicks(option.key) && spent() + option.cost <= 2;
        const groups = [];
        const groupCount = Math.floor(info.total / option.cost);
        const usedGroups = Math.ceil(info.used / option.cost);
        for (let i = 0; i < groupCount; i++) {
            const wide = option.cost > 1 ? ' dh-lu-box--wide' : '';
            if (i < usedGroups) {
                groups.push(`<span class="dh-lu-box dh-lu-box--used${wide}" title="Já marcada em outro nível">✓</span>`);
            } else if (i < usedGroups + picked) {
                groups.push(`<button type="button" class="dh-lu-box dh-lu-box--on${wide}" data-act="unpick" data-key="${option.key}" title="Desmarcar">✓</button>`);
            } else {
                groups.push(`<button type="button" class="dh-lu-box${wide}" data-act="pick" data-key="${option.key}"${canAdd && !crossed ? '' : ' disabled'} title="Marcar"></button>`);
            }
        }
        const note = crossed ? ' <small>(cortada)</small>' : (option.cost > 1 ? ' <small>(gasta as 2 escolhas)</small>' : '');
        return `
            <div class="dh-lu-option${picked ? ' dh-lu-option--on' : ''}${crossed ? ' dh-lu-option--off' : ''}">
                <span class="dh-lu-boxes">${groups.join('')}</span>
                <span class="dh-lu-option-label">${escapeHtml(option.label)}${note}</span>
            </div>`;
    };

    const renderTraitsDetail = () => {
        if (!pickCount('traits')) return '';
        const needed = neededTraits();
        const rows = WIZARD_TRAITS.map(trait => {
            const marked = tierCard.markedTraits.has(trait);
            const on = state.traits.includes(trait);
            const disabled = marked || (!on && state.traits.length >= needed);
            const value = sheet.traits[trait];
            return `
                <button type="button" class="dh-lu-trait${on ? ' dh-lu-trait--on' : ''}" data-act="trait" data-trait="${trait}"${disabled ? ' disabled' : ''} title="${marked ? 'Já marcado neste patamar' : ''}">
                    <span class="dh-lu-trait-name">${trait}</span>
                    <span class="dh-lu-trait-val">${on ? `${formatLevelUpTraitValue(value)} → <strong>${formatLevelUpTraitValue((value ?? 0) + 1)}</strong>` : formatLevelUpTraitValue(value)}</span>
                    ${marked ? '<small>marcado</small>' : ''}
                </button>`;
        }).join('');
        return `
            <div class="dh-cw-section">
                <div class="dh-cw-subhead">+1 em atributos: escolha ${needed} (${state.traits.length}/${needed})</div>
                <div class="dh-lu-traits">${rows}</div>
            </div>`;
    };

    const renderExpDetail = () => {
        if (!pickCount('exp')) return '';
        const needed = neededExps();
        const list = sheet.experiences.map(exp => ({ id: exp.fullName, name: exp.name, mod: exp.mod }));
        if (isTierStart && state.newExp.trim()) list.push({ id: '__new__', name: `${state.newExp.trim()} (nova)`, mod: 2 });
        const rows = list.map(exp => {
            const on = state.exps.includes(exp.id);
            const disabled = !on && state.exps.length >= needed;
            return `
                <label class="dh-cw-choice-option${on ? ' dh-cw-choice-option--on' : ''}">
                    <input type="checkbox" data-act="exp" data-exp="${escapeHtml(exp.id)}"${on ? ' checked' : ''}${disabled ? ' disabled' : ''}>
                    <span>${escapeHtml(exp.name)} ${formatWizardModifier(exp.mod)}${on ? ` → <strong>${formatWizardModifier(exp.mod + 1)}</strong>` : ''}</span>
                </label>`;
        }).join('');
        return `
            <div class="dh-cw-section">
                <div class="dh-cw-subhead">+1 em duas experiências (${state.exps.length}/${needed})</div>
                <div class="dh-cw-choice dh-lu-exps">${rows || '<span class="dh-cw-empty">Nenhuma experiência na ficha.</span>'}</div>
            </div>`;
    };

    const renderDiffsDetail = () => {
        const diffs = [];
        const hp = pickCount('hp');
        const stress = pickCount('stress');
        const evasion = pickCount('evasion');
        const prof = pickCount('prof');
        if (hp) diffs.push(diff('PV máximos', sheet.hpMax ?? '—', sheet.hpMax === null ? `+${hp}` : sheet.hpMax + hp));
        if (stress) diffs.push(diff('PF máximos', sheet.stressMax ?? '—', sheet.stressMax === null ? `+${stress}` : sheet.stressMax + stress));
        if (evasion) diffs.push(diff('Evasão', sheet.evasion ?? '—', sheet.evasion === null ? `+${evasion}` : sheet.evasion + evasion));
        if (prof) diffs.push(diff('Proficiência', profAfterTier, profAfterTier + prof));
        return diffs.length ? `<div class="dh-lu-diffs">${diffs.join('')}</div>` : '';
    };

    const renderCardsDetail = () => {
        const parts = [];
        const extraDom = pickCount('dom');
        if (extraDom) {
            parts.push(`
                <div class="dh-cw-section">
                    <div class="dh-cw-subhead">+1 carta de domínio${tier.maxCardLevel ? ` (nível máx.: ${tier.maxCardLevel})` : ''}</div>
                    <div class="dh-cw-slots">${Array.from({ length: extraDom }, (_, i) => cardSlot('dom', i + 1, 'Carta de Domínio')).join('')}</div>
                </div>`);
        }
        if (pickCount('sub')) {
            parts.push(`
                <div class="dh-cw-section">
                    <div class="dh-cw-subhead">Subclasse aprimorada</div>
                    <div class="dh-cw-slots">${cardSlot('sub', 0, 'Subclasse')}</div>
                </div>`);
        }
        if (pickCount('multi')) {
            parts.push(`
                <div class="dh-cw-section">
                    <div class="dh-cw-subhead">Multiclasse</div>
                    <div class="dh-cw-note">Escolha uma classe adicional: crie a carta com as habilidades da nova classe. Um dos domínios dela passa a ser seu.</div>
                    <div class="dh-cw-slots">${cardSlot('cla', 0, 'Classe')}</div>
                    <div class="dh-cw-subhead">Novo domínio</div>
                    <div class="dh-cw-note">Escolha um dos domínios da nova classe. Ele fica gravado como o terceiro domínio da ficha (<strong>Dominio3</strong>).</div>
                    <input type="text" class="dh-modal-input" data-k="multiDomain" value="${escapeHtml(state.multiDomain)}" placeholder="Ex.: Lâmina">
                </div>`);
        }
        return parts.join('');
    };

    const renderStepPicks = () => {
        const options = LEVEL_UP_OPTIONS.map(renderOptionRow).join('');
        return `
            <div class="dh-cw-section-head"><span>Pega 2</span><span class="dh-lu-budget">${spent()}/2</span></div>
            ${tierCard.found ? '' : `<div class="dh-cw-note">A ficha não tem o cartão <strong>${escapeHtml(tier.name)}</strong>: as opções aparecem todas livres e nada é marcado.</div>`}
            <div class="dh-lu-options">${options}</div>
            ${renderDiffsDetail()}
            ${renderTraitsDetail()}
            ${renderExpDetail()}
            ${renderCardsDetail()}
        `;
    };

    const STEP_RENDERERS = isTierStart ? [renderStepLevel, renderStepTier, renderStepPicks] : [renderStepLevel, renderStepPicks];

    const validateStep = (step) => {
        const name = STEPS[step];
        if (name === 'Novo Nível' && !state.cards.dom[0]) return 'Escolha a nova carta de domínio (botão + Dom).';
        if (name === 'Novo Patamar') {
            if (!cleanPdfMacroKey(state.newExp)) return 'Escreva a nova experiência.';
            const problem = findUniqueNameConflict([...getSheetUniqueNameEntries(doc), ...getPendingCardNameEntries(state.cards, 'levelup')], cleanPdfMacroKey(state.newExp));
            if (problem) return problem;
        }
        if (name === 'Pega 2') {
            if (spent() < 2) return 'Marque duas opções no Pega 2.';
            if (state.traits.length < neededTraits()) return `Escolha ${neededTraits()} atributos para o +1.`;
            if (state.exps.length < neededExps()) return 'Escolha as duas experiências que ganham +1.';
            for (let i = 1; i < domSlots(); i++) if (!state.cards.dom[i]) return 'Escolha a carta de domínio extra (botão + Dom).';
            if (pickCount('sub') && !state.cards.sub[0]) return 'Crie a carta da subclasse aprimorada (botão + Sub).';
            if (pickCount('multi') && !state.cards.cla[0]) return 'Crie a carta da nova classe (botão + Cla).';
            if (pickCount('multi')) {
                const newDomain = state.multiDomain.replace(/\s+/g, ' ').trim();
                if (!newDomain) return 'Escreva o domínio novo da multiclasse.';
                if (sheet.domains.slice(0, 2).some(d => d.toLowerCase() === newDomain.toLowerCase())) return `O personagem já tem o domínio ${newDomain}.`;
            }
        }
        return '';
    };

    const render = () => {
        stepsElem.innerHTML = STEPS.map((label, i) => `
            <button type="button" class="dh-cw-step${i === state.step ? ' dh-cw-step--on' : ''}${i < state.step ? ' dh-cw-step--done' : ''}" data-act="goto" data-step="${i}">
                <span class="dh-cw-step-num">${i + 1}</span><span class="dh-cw-step-label">${label}</span>
            </button>`).join('');
        const scrollTop = bodyElem.scrollTop;
        bodyElem.innerHTML = STEP_RENDERERS[state.step]();
        bodyElem.scrollTop = scrollTop;
        const isLast = state.step === STEPS.length - 1;
        actionsElem.innerHTML = `
            <button type="button" class="dh-modal-btn dh-modal-btn-cancel" data-act="close">Cancelar</button>
            <span class="dh-cw-actions-spacer"></span>
            ${state.step > 0 ? '<button type="button" class="dh-modal-btn dh-modal-btn-cancel" data-act="back">← Voltar</button>' : ''}
            ${isLast
                ? `<button type="button" class="dh-modal-btn dh-modal-btn-save" data-act="apply">⬆️ Subir para o nível ${toLevel}</button>`
                : '<button type="button" class="dh-modal-btn dh-modal-btn-save" data-act="next">Próximo →</button>'}
        `;
    };

    const goTo = (step) => {
        state.step = Math.max(0, Math.min(step, STEPS.length - 1));
        setStatus('');
        render();
        bodyElem.scrollTop = 0;
    };

    const apply = async () => {
        for (let step = 0; step < STEPS.length; step++) {
            const problem = validateStep(step);
            if (problem) {
                goTo(step);
                setStatus(problem, true);
                return;
            }
        }
        const nameProblem = findPendingUniqueNameProblem(getSheetUniqueNameEntries(doc), [
            ...getPendingCardNameEntries(activeCards(), 'levelup'),
            ...(isTierStart ? getPendingExperienceNameEntry(state.newExp, 'levelup:exp') : [])
        ]);
        if (nameProblem) {
            setStatus(nameProblem, true);
            return;
        }
        busy = true;
        overlay.querySelectorAll('button, input').forEach(el => { el.disabled = true; });
        try {
            await applyLevelUpToRoll20(doc, {
                sheet, tier, toLevel, isTierStart, profAfterTier,
                tierMacroEntry,
                picks: { ...state.picks },
                traits: [...state.traits],
                exps: [...state.exps],
                newExp: cleanPdfMacroKey(state.newExp),
                multiDomain: pickCount('multi') ? state.multiDomain.replace(/\s+/g, ' ').trim() : '',
                cards: {
                    dom: state.cards.dom.slice(0, domSlots()),
                    sub: pickCount('sub') ? state.cards.sub.slice(0, 1) : [],
                    cla: pickCount('multi') ? state.cards.cla.slice(0, 1) : []
                }
            }, (message) => setStatus(message));
            overlay.remove();
        } catch (err) {
            console.error('Erro ao subir de nível:', err);
            busy = false;
            render();
            setStatus('Ocorreu um erro ao subir de nível. Verifique o console.', true);
        }
    };

    // --- Eventos ---
    overlay.addEventListener('input', (e) => {
        if (busy) return;
        const key = e.target.getAttribute('data-k');
        if (key === 'multiDomain') { state.multiDomain = e.target.value; return; }
        if (key !== 'newExp') return;
        state.newExp = e.target.value;
        // A experiência nova também pode ganhar o +1 do Pega 2
        if (!state.newExp.trim()) state.exps = state.exps.filter(id => id !== '__new__');
    });

    overlay.addEventListener('change', (e) => {
        const target = e.target;
        if (busy || target.getAttribute('data-act') !== 'exp') return;
        const id = target.getAttribute('data-exp');
        state.exps = target.checked ? [...state.exps, id] : state.exps.filter(x => x !== id);
        render();
    });

    overlay.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn || busy || btn.disabled || btn.tagName === 'INPUT') return;
        const act = btn.getAttribute('data-act');
        const slotKey = btn.getAttribute('data-type');
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        if (act !== 'next' && act !== 'apply') setStatus('');

        if (act === 'pick') {
            const key = btn.getAttribute('data-key');
            const option = optionOf(key);
            if (spent() + option.cost > 2 || pickCount(key) >= maxPicks(key)) return;
            state.picks[key] = pickCount(key) + 1;
            render();
        } else if (act === 'unpick') {
            const key = btn.getAttribute('data-key');
            state.picks[key] = Math.max(pickCount(key) - 1, 0);
            trimDependents();
            render();
        } else if (act === 'trait') {
            const trait = btn.getAttribute('data-trait');
            if (state.traits.includes(trait)) state.traits = state.traits.filter(t => t !== trait);
            else if (state.traits.length < neededTraits()) state.traits.push(trait);
            render();
        } else if (act === 'add-card') {
            let macro = createWizardCardMacro(doc, slotKey, pendingNameEntries());
            if (!macro) return;
            // A subclasse aprimorada não repete o atributo de conjuração (ele já está na subclasse de base)
            if (slotKey === 'sub') macro = setWizardSpellcastField(macro, '');
            state.cards[slotKey].push(macro);
            render();
        } else if (act === 'edit-card') {
            editWizardCardMacro(doc, slotKey, state.cards[slotKey][idx], (newMacro) => {
                state.cards[slotKey][idx] = newMacro;
                render();
            }, pendingNameEntries(`${slotKey}:${idx}`));
        } else if (act === 'remove-card') {
            state.cards[slotKey].splice(idx, 1);
            render();
        } else if (act === 'goto') {
            const step = parseInt(btn.getAttribute('data-step'), 10);
            // Para pular para a frente, as etapas do meio precisam estar completas
            for (let s = state.step; s < step; s++) {
                const problem = validateStep(s);
                if (problem) {
                    goTo(s);
                    setStatus(problem, true);
                    return;
                }
            }
            goTo(step);
        } else if (act === 'back') {
            goTo(state.step - 1);
        } else if (act === 'next') {
            const problem = validateStep(state.step);
            if (problem) {
                setStatus(problem, true);
                return;
            }
            goTo(state.step + 1);
        } else if (act === 'close') {
            overlay.remove();
        } else if (act === 'apply') {
            apply();
        }
    });

    render();
    if (!LEVEL_UP_OPTIONS.some(o => maxPicks(o.key) > 0)) {
        setStatus(`Todas as caixinhas do ${tier.name} já foram marcadas.`, true);
    }
}

// Grava o novo nível na ficha: atributos que mudam, experiências com +1, caixinhas do cartão do patamar
// e as macros novas (cartas e experiência), estas pelo mesmo caminho do Criar Personagem
async function applyLevelUpToRoll20(doc, data, onProgress) {
    const { sheet, picks } = data;
    const pick = (key) => picks[key] || 0;
    const missingAttributes = [];

    const setAttr = (names, current, max = null) => {
        const inputs = findLevelUpAttributeInputs(doc, names);
        if (!inputs) return false;
        if (current !== null && inputs.current) updateOriginalInput(inputs.current, String(current));
        if (max !== null && inputs.max) updateOriginalInput(inputs.max, String(max));
        return true;
    };

    onProgress?.('Atualizando atributos...');
    if (!setAttr(['nível', 'nivel'], data.toLevel)) missingAttributes.push({ name: 'Nível', current: String(data.toLevel), max: null });

    const profFinal = data.profAfterTier + pick('prof');
    if (profFinal !== sheet.prof && !setAttr(['proficiência', 'proficiencia'], profFinal)) {
        missingAttributes.push({ name: 'Proficiência', current: String(profFinal), max: null });
    }

    if (sheet.minor !== null) setAttr(['limiar-menor', 'limiar menor'], sheet.minor + 1);
    if (sheet.major !== null) setAttr(['limiar-maior', 'limiar maior'], sheet.major + 1);

    data.traits.forEach(trait => {
        const value = (sheet.traits[trait] ?? 0) + 1;
        if (!setAttr([trait.toLowerCase()], value)) missingAttributes.push({ name: trait, current: String(value), max: null });
    });

    // A Vida da ficha conta os PV livres (começa cheia), então o espaço novo entra livre; a Fadiga conta os marcados
    if (pick('hp')) {
        const inputs = findLevelUpAttributeInputs(doc, ['vida']);
        if (inputs) {
            const current = wizardInt(inputs.current?.value, 0) + pick('hp');
            setAttr(['vida'], current, (sheet.hpMax ?? 0) + pick('hp'));
        }
    }
    if (pick('stress') && sheet.stressMax !== null) setAttr(['fadiga'], null, sheet.stressMax + pick('stress'));
    if (pick('evasion') && sheet.evasion !== null) setAttr(['evasão', 'evasao'], sheet.evasion + pick('evasion'));

    // Domínio da multiclasse: vai para o Dominio3
    if (data.multiDomain && !setAttr(getDomainAttributeNames(3), data.multiDomain)) {
        missingAttributes.push({ name: 'Dominio3', current: data.multiDomain, max: null });
    }

    await delay(150);

    // Experiências que ganham +1 (a nova já nasce com +3 se foi escolhida)
    const saveMacro = async (fullName, transform) => {
        const abil = findAbilityElementByName(doc, fullName);
        const textarea = abil?.querySelector('textarea, input[name*="action"]');
        if (!textarea) return;
        const newVal = transform(textarea.value);
        if (newVal === textarea.value) return;
        updateOriginalInput(textarea, newVal);
        abil.querySelector('.saveabil')?.click();
        await delay(150);
    };

    for (const id of data.exps.filter(x => x !== '__new__')) {
        onProgress?.('Atualizando experiências...');
        await saveMacro(id, (macro) => {
            const regex = /(\{\{\s*(?:modificador|mod)\s*=\s*)([+\-−]?\s*\d+)/i;
            if (!regex.test(macro)) return `${macro} {{Modificador=+1\n}}`;
            return macro.replace(regex, (all, head, value) => `${head}${formatWizardModifier(wizardInt(value) + 1).replace('−', '-')}`);
        });
    }

    // Caixinhas do cartão do patamar
    if (data.tierMacroEntry) {
        onProgress?.(`Marcando o ${data.tier.name}...`);
        const add = {};
        LEVEL_UP_OPTIONS.forEach(o => { if (pick(o.key)) add[o.key] = pick(o.key) * o.cost; });
        const crossOut = Object.keys(LEVEL_UP_EXCLUSIVE).filter(key => pick(key)).map(key => LEVEL_UP_EXCLUSIVE[key]);
        await saveMacro(data.tierMacroEntry.fullName, (macro) => markLevelUpTierCard(macro, add, crossOut, data.traits));
    }

    // Macros novas
    const macros = [];
    if (data.isTierStart && data.newExp) {
        const mod = data.exps.includes('__new__') ? '+3' : '+2';
        macros.push({ name: `exp_${data.newExp}`, action: `&{template:default} {{name=${data.newExp}\n}} {{Modificador=${mod}\n}}` });
    }
    const pushCards = (slotKey, list) => list.forEach(macro => {
        const name = cleanPdfMacroKey(getWizardCardName(macro));
        if (name) macros.push({ name: `${WIZARD_CARD_SLOTS[slotKey].prefix}_${name}`, action: macro });
    });
    pushCards('dom', data.cards.dom);
    pushCards('sub', data.cards.sub);
    pushCards('cla', data.cards.cla);

    if (macros.length || missingAttributes.length) {
        await importCharacterToRoll20(doc, { name: '', attributes: missingAttributes, macros }, onProgress);
    } else {
        populateDaggerheartData(doc);
    }
}
