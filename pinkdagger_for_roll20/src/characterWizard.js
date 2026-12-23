// Criar personagem passo a passo: um formulário em 6 passos (Classe, Herança, Atributos, Itens,
// Experiências e Cartas de Domínio) que, ao final, monta os atributos e macros da ficha e grava tudo
// pelo mesmo caminho da importação de PDF (importCharacterToRoll20, em pdfImport.js).

const WIZARD_STEPS = ['Classe', 'Herança', 'Atributos', 'Itens', 'Experiências', 'Domínio'];

const WIZARD_TRAITS = ['Agilidade', 'Força', 'Acuidade', 'Instinto', 'Presença', 'Conhecimento'];

// Valores que o jogador distribui entre os atributos, um de cada
const WIZARD_TRAIT_POOL = [2, 1, 1, 0, 0, -1];

const WIZARD_POTIONS = {
    vida: 'Poção de Vida Menor (1d4 PV)',
    vigor: 'Poção de Vigor Menor (1d4 PF)'
};

// Kit inicial do livro que todo personagem recebe (o punhado de ouro vai na barra de Ouro)
const WIZARD_STARTING_KIT = ['Tocha', '15 metros de corda', 'Suprimentos básicos'];

// Cartas do formulário. Cada uma é guardada como o texto da macro e criada e editada como na ficha:
// o "+" pede o nome (mesma pergunta da ficha) e usa o mesmo modelo, e o ✏️ abre o editor original
// daquele tipo de carta (editor: 'card' = Classe/Herança, 'weapon' = Arma, 'domain' = Carta de Domínio).
const WIZARD_CARD_SLOTS = {
    esp: { prefix: 'esp', label: 'Esp', title: 'Habilidade de Esperança', tag: 'ESPERANÇA', max: 1, editor: 'card', prompt: 'Nome da nova Habilidade de Esperança:' },
    cla: { prefix: 'cla', label: 'Cla', title: 'Classe', tag: 'CLASSE', max: 1, editor: 'card', prompt: 'Nome da Classe:' },
    sub: { prefix: 'sub', label: 'Sub', title: 'Subclasse', tag: 'SUBCLASSE', max: 1, editor: 'card', prompt: 'Nome da nova Subclasse:' },
    anc: { prefix: 'anc', label: 'Anc', title: 'Ancestralidade', tag: 'ANCESTRALIDADE', max: 2, editor: 'card', prompt: 'Nome da nova Ancestralidade:' },
    com: { prefix: 'com', label: 'Com', title: 'Comunidade', tag: 'COMUNIDADE', max: 1, editor: 'card', prompt: 'Nome da nova Comunidade:' },
    primary: { prefix: 'wea', label: 'Arma', title: 'Arma Principal', max: 1, editor: 'weapon', prompt: 'Nome da nova Arma:' },
    secondary: { prefix: 'wea', label: 'Arma', title: 'Arma Secundária', max: 1, editor: 'weapon', prompt: 'Nome da nova Arma:' },
    dom: { prefix: 'dom', label: 'Dom', title: 'Carta de Domínio', max: 2, editor: 'domain', prompt: 'Nome da nova Carta de Domínio:' }
};

function createWizardState() {
    return {
        step: 0,
        name: '',
        domain1: '',
        domain2: '',
        evasion: '',
        hp: '',
        classItem: '',
        spellcast: '',
        stressMax: '6',
        cards: Object.fromEntries(Object.keys(WIZARD_CARD_SLOTS).map(key => [key, []])),
        primaryHands: 'one',
        traits: Object.fromEntries(WIZARD_TRAITS.map(t => [t, null])),
        armor: { name: '', score: '', minor: '', major: '', evasionMod: '', agilityMod: '', feature: '' },
        potion: 'vida',
        experiences: ['', '']
    };
}

// Nome da carta, lido do {{name=...}} da macro
function getWizardCardName(macro) {
    return formatTextWithNewlines(extractMacroFields(macro || '').name || '');
}

// Põe (ou tira, com valor vazio) o campo Conjuração na macro da subclasse, logo depois do nome
function setWizardSpellcastField(macro, trait) {
    const regex = /\s*\{\{\s*(?:conjura[çc][ãa]o|spellcast)\s*=[\s\S]*?\}\}/i;
    const fieldText = ` {{Conjuração=${trait}\n}}`;
    if (regex.test(macro)) return macro.replace(regex, () => (trait ? fieldText : ''));
    if (!trait) return macro;
    const nameRegex = /\{\{\s*name\s*=[\s\S]*?\}\}/i;
    return nameRegex.test(macro) ? macro.replace(nameRegex, (nameField) => `${nameField}${fieldText}`) : `${macro}${fieldText}`;
}

function getWizardSpellcastFromMacro(macro) {
    const key = getMacroSpellcastTraitKey(macro);
    return WIZARD_TRAITS.find(t => t.toLowerCase() === key) || '';
}

function wizardInt(value, fallback = 0) {
    const n = parseInt(String(value ?? '').replace('−', '-').trim(), 10);
    return Number.isNaN(n) ? fallback : n;
}

function formatWizardModifier(value) {
    if (value > 0) return `+${value}`;
    if (value < 0) return `−${Math.abs(value)}`;
    return '0';
}

function getWizardPath(obj, path) {
    return path.split('.').reduce((o, key) => (o == null ? undefined : o[key]), obj);
}

function setWizardPath(obj, path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    const target = keys.reduce((o, key) => (o == null ? undefined : o[key]), obj);
    if (target != null) target[last] = value;
}

// Quantas vezes cada valor da distribuição ainda pode ser usado
function getWizardPoolRemaining(traits) {
    const remaining = {};
    WIZARD_TRAIT_POOL.forEach(v => { remaining[v] = (remaining[v] || 0) + 1; });
    Object.values(traits).forEach(v => { if (v !== null) remaining[v]--; });
    return remaining;
}

// Valores finais (já com o nível 1 nos limiares e os modificadores da armadura)
function getWizardFinalNumbers(state) {
    const evasionMod = wizardInt(state.armor.evasionMod);
    const agilityMod = wizardInt(state.armor.agilityMod);
    return {
        evasion: wizardInt(state.evasion, 10) + evasionMod,
        agility: (state.traits.Agilidade ?? 0) + agilityMod,
        minor: state.armor.minor === '' ? null : wizardInt(state.armor.minor) + 1,
        major: state.armor.major === '' ? null : wizardInt(state.armor.major) + 1,
        evasionMod,
        agilityMod
    };
}

// Patamares do livro: cada um vira uma macro lvl_ com caixinhas ( ) para marcar ao subir de nível
const WIZARD_LEVEL_TIERS = [
    { name: 'Segundo Patamar', first: 2, last: 4, clearsTraits: false, maxCardLevel: 4, advanced: false },
    { name: 'Terceiro Patamar', first: 5, last: 7, clearsTraits: true, maxCardLevel: 7, advanced: true },
    { name: 'Quarto Patamar', first: 8, last: 10, clearsTraits: true, maxCardLevel: null, advanced: true }
];

function buildLevelTierMacro(tier) {
    const firstLevel = ['+1 Proficiência', 'Nova Experiência +2'];
    if (tier.clearsTraits) firstLevel.push('Remova as marcações dos atributos');
    const options = [
        '( )( )( ) +1 em dois atributos',
        '( )( ) +1 PV',
        '( )( ) +1 PF',
        '( ) +1 em duas experiências',
        `( ) +1 carta de domínio${tier.maxCardLevel ? ` (nível máx.: ${tier.maxCardLevel})` : ''}`,
        '( ) +1 evasão'
    ];
    if (tier.advanced) {
        options.push(
            '( ) Subclasse aprimorada (corta a multiclasse)',
            '( )( ) +1 Proficiência (gasta as 2)',
            '( )( ) Multiclasse (gasta as 2; corta a subclasse aprimorada)'
        );
    }
    const traits = WIZARD_TRAITS.map(name => `( ) ${name.toUpperCase()}`);
    return `&{template:default} {{name=${tier.name}\n}}`
        + ` {{Nível ${tier.first}=${firstLevel.join('\n')}\n}}`
        + ` {{Nível ${tier.first}~${tier.last}=+1 limiares de dano\n+1 carta de domínio\n}}`
        + ` {{Pega 2=${options.join('\n')}\n}}`
        + ` {{Atributo=${traits.join('\n')}\n}}`;
}

// Patamares que a ficha ainda não tem (pelo nome da macro, ex.: lvl_terceiro patamar)
function getMissingLevelTiers(existingLevelNames) {
    return WIZARD_LEVEL_TIERS.filter(tier => !existingLevelNames.has(`lvl_${tier.name}`.toLowerCase()));
}

// Botão "+ Patamares" da ficha: cria só os que faltam, pelo mesmo caminho da criação do personagem
async function addMissingLevelTiersToRoll20(doc, tiers) {
    if (!tiers.length) return;
    const macros = tiers.map(tier => ({ name: `lvl_${tier.name}`, action: buildLevelTierMacro(tier) }));
    try {
        await importCharacterToRoll20(doc, { name: '', attributes: [], macros });
    } catch (err) {
        console.error('Erro ao criar os patamares:', err);
        populateDaggerheartData(doc);
    }
}

// Monta os atributos e macros a partir do formulário, no mesmo formato de buildCharacterFromPdfFields
function buildCharacterFromWizard(state) {
    const attributes = [];
    const macros = [];
    const addAttr = (name, current, max = null) => attributes.push({ name, current: String(current), max: max === null ? null : String(max) });
    const final = getWizardFinalNumbers(state);

    // --- Atributos ---
    addAttr('pinkdagger_pc', 1);
    addAttr('Nível', 1);
    addAttr('Proficiência', 1);
    WIZARD_TRAITS.forEach(trait => {
        addAttr(trait, trait === 'Agilidade' ? final.agility : (state.traits[trait] ?? 0));
    });
    addAttr('Evasão', final.evasion);

    const hpMax = Math.max(wizardInt(state.hp, 6), 1);
    addAttr('Vida', hpMax, hpMax);
    addAttr('Fadiga', 0, Math.max(wizardInt(state.stressMax, 6), 1));
    // A armadura começa cheia (ex.: 3/3)
    const armorScore = Math.max(wizardInt(state.armor.score), 0);
    addAttr('Armadura', armorScore, armorScore);
    addAttr('Esperança', 2, 6);
    if (final.minor !== null) addAttr('Limiar-Menor', final.minor);
    if (final.major !== null) addAttr('Limiar-Maior', final.major);

    [state.domain1, state.domain2].map(d => cleanPdfMacroKey(d)).filter(Boolean)
        .forEach((domain, i) => addAttr(`Dominio${i + 1}`, domain));

    // Ouro do kit inicial: um punhado
    addAttr('moeda_punhado', 1);
    addAttr('moeda_bolsa', 0);
    addAttr('moeda_bau', 0);

    // --- Cartas: Classe, Subclasse, Esperança, Herança, Armas e Domínio (já no formato da macro) ---
    const slotOrder = ['cla', 'sub', 'esp', 'anc', 'com', 'primary', 'secondary'];
    slotOrder.forEach(slotKey => {
        if (slotKey === 'secondary' && state.primaryHands === 'two') return;
        state.cards[slotKey].forEach(macro => {
            const name = cleanPdfMacroKey(getWizardCardName(macro));
            if (name) macros.push({ name: `${WIZARD_CARD_SLOTS[slotKey].prefix}_${name}`, action: macro });
        });
    });

    // --- Experiências (sempre +2) ---
    state.experiences.map(cleanPdfMacroKey).filter(Boolean).forEach(name => {
        macros.push({ name: `exp_${name}`, action: `&{template:default} {{name=${name}\n}} {{Modificador=+2\n}}` });
    });

    state.cards.dom.forEach(macro => {
        const name = cleanPdfMacroKey(getWizardCardName(macro));
        if (name) macros.push({ name: `dom_${name}`, action: macro });
    });

    // --- Inventário: kit inicial, item de classe, poção e armadura ---
    const inventoryLines = ['Itens:', ...WIZARD_STARTING_KIT];
    const classItem = cleanPdfMacroText(state.classItem);
    if (classItem) inventoryLines.push(classItem);
    inventoryLines.push(WIZARD_POTIONS[state.potion] || WIZARD_POTIONS.vida);
    macros.push({ name: 'inventario', action: inventoryLines.join('\n') });

    // --- Armadura: macro própria (armor_), mostrada no recurso Armadura da ficha ---
    const armorName = cleanArmorText(cleanPdfMacroText(state.armor.name));
    if (armorName) {
        macros.push({
            name: `${ARMOR_PREFIX}${armorName}`,
            action: buildArmorMacro({
                name: armorName,
                score: state.armor.score,
                minor: state.armor.minor,
                major: state.armor.major,
                evasionMod: final.evasionMod,
                agilityMod: final.agilityMod,
                feature: cleanPdfMacroText(state.armor.feature)
            })
        });
    }

    // Cartões de Passando de Nível (lvl_), um por patamar, todos desmarcados
    WIZARD_LEVEL_TIERS.forEach(tier => macros.push({ name: `lvl_${tier.name}`, action: buildLevelTierMacro(tier) }));

    // Macros de rolagem dos atributos (as mesmas que a ficha cria no primeiro clique)
    WIZARD_TRAITS.forEach(name => macros.push({ name: name.toLowerCase(), action: `#Atributo-${name}` }));

    // Nomes repetidos gravariam sempre na primeira macro
    const seen = new Set();
    const uniqueMacros = macros.filter(macro => {
        const key = macro.name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });

    return { name: state.name.trim(), attributes, macros: uniqueMacros };
}

// Confere um passo; devolve a mensagem do primeiro problema ou '' se estiver tudo certo
function validateWizardStep(state, step) {
    if (step === 0) {
        if (!state.cards.cla.length) return 'Adicione a classe do personagem (botão + Cla).';
        if (state.evasion.trim() === '' || Number.isNaN(parseInt(state.evasion, 10))) return 'Preencha a Evasão Inicial da classe.';
        if (wizardInt(state.hp, 0) < 1) return 'Preencha os Pontos de Vida Iniciais da classe.';
    }
    if (step === 2) {
        const missing = WIZARD_TRAITS.filter(t => state.traits[t] === null);
        if (missing.length) return `Escolha o valor de ${missing.join(', ')}.`;
    }
    return '';
}

// --- Rascunho: o formulário fica salvo no navegador, por ficha, enquanto é preenchido ---
// Fechar a janela da ficha, dar F5 ou o Roll20 recarregar não perde o que foi escrito.
const WIZARD_DRAFTS_STORAGE_KEY = 'pinkdagger_character_wizard';
const WIZARD_DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function getWizardDraftKey(doc) {
    return getGmRollKey(doc) || '_';
}

function loadWizardDrafts() {
    try {
        return JSON.parse(window.localStorage.getItem(WIZARD_DRAFTS_STORAGE_KEY)) || {};
    } catch (err) {
        return {};
    }
}

function storeWizardDrafts(drafts) {
    try {
        if (Object.keys(drafts).length) window.localStorage.setItem(WIZARD_DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
        else window.localStorage.removeItem(WIZARD_DRAFTS_STORAGE_KEY);
    } catch (err) {}
}

function getCharacterWizardDraft(doc) {
    return loadWizardDrafts()[getWizardDraftKey(doc)]?.state || null;
}

function saveCharacterWizardDraft(key, state) {
    const drafts = loadWizardDrafts();
    const now = Date.now();
    // Rascunhos esquecidos há mais de 30 dias saem
    Object.keys(drafts).forEach(k => { if (!(now - drafts[k]?.savedAt < WIZARD_DRAFT_MAX_AGE_MS)) delete drafts[k]; });
    drafts[key] = { savedAt: now, state };
    storeWizardDrafts(drafts);
}

function deleteCharacterWizardDraft(key) {
    const drafts = loadWizardDrafts();
    if (!(key in drafts)) return;
    delete drafts[key];
    storeWizardDrafts(drafts);
}

// Junta o rascunho salvo com o formulário vazio (campos novos de versões futuras ficam com o padrão)
function restoreWizardState(saved) {
    const state = createWizardState();
    const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
    Object.keys(state).forEach(key => {
        if (!(key in saved) || key === 'cards') return;
        state[key] = isPlainObject(state[key]) && isPlainObject(saved[key]) ? { ...state[key], ...saved[key] } : saved[key];
    });
    // Cartas: só textos de macro, até o máximo de cada espaço
    Object.entries(WIZARD_CARD_SLOTS).forEach(([key, slot]) => {
        const list = Array.isArray(saved.cards?.[key]) ? saved.cards[key] : [];
        state.cards[key] = list.filter(macro => typeof macro === 'string').slice(0, slot.max);
    });
    state.step = Math.max(0, Math.min(wizardInt(state.step), WIZARD_STEPS.length - 1));
    return state;
}

// --- Cartas com o mesmo visual da ficha (sheet.js), usadas no Criar Personagem e no Subir de Nível ---
const wizardAddButton = (slotKey) => {
    const slot = WIZARD_CARD_SLOTS[slotKey];
    return `<button type="button" class="dh-add-btn dh-add-btn--labeled" data-act="add-card" data-type="${slotKey}" title="Adicionar ${slot.title}"><span class="dh-add-btn-plus">+</span><span class="dh-add-btn-label">${slot.label}</span></button>`;
};

const wizardCardButtons = (slotKey, idx, title) => `
    <div style="display: flex; gap: 4px;">
        <button type="button" class="dh-card-edit-btn" data-act="edit-card" data-type="${slotKey}" data-idx="${idx}" title="Editar ${title}">✏️</button>
        <button type="button" class="dh-card-edit-btn" data-act="remove-card" data-type="${slotKey}" data-idx="${idx}" title="Remover ${title}">🗑️</button>
    </div>`;

// Contadores aparecem só como texto: ainda não há o que marcar antes de o personagem existir
const wizardCountersText = (macro) => {
    const counters = getCardCounters(macro);
    return counters.length
        ? `<div class="dh-cw-card-counters">${counters.map(c => `${escapeHtml(c.name)} ${c.current}/${c.max}`).join(' · ')}</div>`
        : '';
};

const renderWizardGeneralCard = (slotKey, macro, idx) => {
    const slot = WIZARD_CARD_SLOTS[slotKey];
    const fields = extractMacroFields(macro);
    const image = getCardImageUrl(macro);
    const counters = getCardCounters(macro);
    let effectsHTML = '';
    Object.keys(fields).forEach(key => {
        const text = stripCardImageLinks(fields[key]);
        if (key === 'name' || !text || parseCardCounter(fields[key])) return;
        if (key === '__raw_desc__') {
            effectsHTML += `<div class="dh-heritage-effect">${formatCardText(text)}</div>`;
        } else {
            effectsHTML += `<div class="dh-heritage-effect"><span class="dh-heritage-effect-name">${escapeHtml(key.charAt(0).toUpperCase() + key.slice(1))}:</span>${formatCardText(text)}</div>`;
        }
    });
    return `
        <div class="dh-heritage-card">
            <div class="dh-card-header">
                <div class="dh-heritage-tag">${slot.tag}</div>
                ${wizardCardButtons(slotKey, idx, slot.title)}
            </div>
            <div class="dh-heritage-title">${escapeHtml(getWizardCardName(macro))}</div>
            ${getCardImageHTML(image)}
            ${effectsHTML || (counters.length || image ? '' : '<div class="dh-heritage-effect">Sem efeitos informados.</div>')}
            ${wizardCountersText(macro)}
        </div>`;
};

// Os dados da arma lidos da macro, do mesmo jeito que o ✏️ da ficha lê
const readWizardWeapon = (macro) => {
    const fields = extractMacroFields(macro);
    const traitMatch = macro.match(/#Atributo-([^\s{]+)/i);
    return {
        macro,
        title: getWizardCardName(macro),
        trait: traitMatch ? traitMatch[1].trim() : 'Agilidade',
        range: getWeaponRange(fields),
        damageRaw: fields['dano'] || fields['damage'] || '',
        desc: fields['desc'] || fields['descrição'] || fields['descricao'] || ''
    };
};

const renderWizardWeaponCard = (slotKey, macro, idx) => {
    const weapon = readWizardWeapon(macro);
    return `
        <div class="dh-weapon-card">
            <div class="dh-weapon-header">
                <div class="dh-weapon-tags">
                    <span class="dh-weapon-trait-tag">${escapeHtml(weapon.trait)}</span>
                    ${weapon.range ? `<span class="dh-weapon-trait-tag dh-weapon-range-tag">${escapeHtml(weapon.range)}</span>` : ''}
                </div>
                <div style="display: flex; gap: 6px; align-items: center;">
                    <span class="dh-weapon-damage-tag">${escapeHtml(formatDamageFormula(weapon.damageRaw, '1'))}</span>
                    ${wizardCardButtons(slotKey, idx, 'Arma')}
                </div>
            </div>
            <div class="dh-weapon-title">${escapeHtml(weapon.title)}</div>
            ${weapon.desc ? `<div class="dh-weapon-desc">${formatCardText(weapon.desc)}</div>` : ''}
        </div>`;
};

// Os dados da carta de domínio lidos da macro, do mesmo jeito que a ficha lê
const readWizardDomainCard = (macro) => {
    const card = parseDomainCardMacro(macro);
    return { ...card, name: getWizardCardName(macro), nivel: card.nivel || '1', custo: card.custo || '0' };
};

const renderWizardDomainCard = (slotKey, macro, idx) => {
    const card = readWizardDomainCard(macro);
    const desc = formatCardText(card.desc) || (card.image ? '' : 'Sem descrição.');
    return `
        <div class="dh-domain-card${card.isBook ? ' dh-domain-card--book' : ''}">
            <div class="dh-domain-header">
                <div style="display: flex; gap: 8px; align-items: center;">
                    <span>Nível: ${escapeHtml(card.nivel)}</span>
                    <span>Custo: ${escapeHtml(card.custo)}</span>
                    ${card.isBook ? '<span class="dh-book-tag">📖 Livro</span>' : ''}
                </div>
                ${wizardCardButtons(slotKey, idx, 'Carta de Domínio')}
            </div>
            <div class="dh-domain-name">${escapeHtml(card.name)}</div>
            ${card.isBook ? getDomainBookEffectsHTML(card.effects) : `
                ${getCardImageHTML(card.image)}
                ${desc ? `<div class="dh-domain-desc">${desc}</div>` : ''}
            `}
            ${wizardCountersText(macro)}
        </div>`;
};

const WIZARD_CARD_RENDERERS = { card: renderWizardGeneralCard, weapon: renderWizardWeaponCard, domain: renderWizardDomainCard };

function renderWizardCard(slotKey, macro, idx) {
    return WIZARD_CARD_RENDERERS[WIZARD_CARD_SLOTS[slotKey].editor](slotKey, macro, idx);
}

// "+" das cartas: mesma pergunta e mesmo modelo do "+" da ficha (addNewMacroToRoll20). Devolve a macro ou null.
// extraEntries: nomes que ainda não estão na ficha (as outras cartas do formulário), que também não podem repetir
function createWizardCardMacro(doc, slotKey, extraEntries = []) {
    const slot = WIZARD_CARD_SLOTS[slotKey];
    const cardName = cleanPdfMacroKey(promptUniqueName(doc, slot.prompt, { extraEntries }) || '');
    if (!cardName) return null;
    return MACRO_TEMPLATES[slot.prefix].replace(/\{\{name=[^\n}]*/, () => `{{name=${cardName}`);
}

// ✏️ das cartas: abre o editor original daquele tipo, que devolve a macro nova em onSave em vez de gravar no Roll20
function editWizardCardMacro(doc, slotKey, macro, onSave, extraEntries = []) {
    const slot = WIZARD_CARD_SLOTS[slotKey];
    const rawName = `${slot.prefix}_${getWizardCardName(macro)}`;
    if (slot.editor === 'weapon') openEditWeaponModal(doc, -1, rawName, readWizardWeapon(macro), onSave, extraEntries);
    else if (slot.editor === 'domain') openEditDomainModal(doc, -1, rawName, readWizardDomainCard(macro), onSave, extraEntries);
    else openGeneralCardEditorForMacro(doc, -1, rawName, slot.tag, macro, onSave, extraEntries);
}

// Nomes das cartas guardadas num formulário (cards: { slotKey: [macro...] }), menos a carta `skip`
// ("slotKey:idx"). ownerPrefix separa um formulário do outro.
function getPendingCardNameEntries(cards, ownerPrefix, skip = '') {
    const entries = [];
    Object.entries(cards).forEach(([slotKey, list]) => list.forEach((macro, idx) => {
        if (`${slotKey}:${idx}` === skip) return;
        const name = getWizardCardName(macro);
        if (!name) return;
        entries.push(...getMacroUniqueNameEntries(`${WIZARD_CARD_SLOTS[slotKey].prefix}_${name}`, macro, `${ownerPrefix}:${slotKey}:${idx}`));
    }));
    return entries;
}

function getPendingExperienceNameEntry(name, owner) {
    const clean = cleanPdfMacroKey(name || '');
    return clean ? [{ type: 'macro', base: normalizeUniqueName(clean), label: `a experiência "${clean}"`, owner }] : [];
}

// Atributos e macros fixos que o Criar Personagem grava: nenhuma carta ou experiência pode ter esses nomes
function getWizardFixedNameEntries() {
    const attrs = ['Nível', 'Proficiência', 'Evasão', 'Vida', 'Fadiga', 'Armadura', 'Esperança', 'Limiar-Menor', 'Limiar-Maior', 'Dominio1', 'Dominio2', ...WIZARD_TRAITS];
    return [
        ...attrs.map(name => ({ type: 'attr', base: normalizeUniqueName(name), label: `o atributo "${name}"`, owner: `attr:${name.toLowerCase()}` })),
        { type: 'macro', base: 'inventario', label: 'o inventário', owner: 'inventario' },
        ...WIZARD_LEVEL_TIERS.map(tier => ({ type: 'macro', base: normalizeUniqueName(tier.name), label: `o patamar "${tier.name}"`, owner: `lvl_${tier.name}`.toLowerCase() }))
    ];
}

// Todos os nomes do formulário do Criar Personagem, menos a carta `skip`
function getWizardStateNameEntries(state, skip = '') {
    const cards = { ...state.cards };
    if (state.primaryHands === 'two') cards.secondary = [];
    const armorName = cleanPdfMacroKey(state.armor.name || '');
    return [
        ...getPendingCardNameEntries(cards, 'wizard', skip),
        ...state.experiences.flatMap((name, i) => (skip === `exp:${i}` ? [] : getPendingExperienceNameEntry(name, `wizard:exp:${i}`))),
        ...(armorName ? [{ type: 'macro', base: normalizeUniqueName(armorName), label: `a armadura "${armorName}"`, owner: 'wizard:armor' }] : [])
    ];
}

// Primeiro nome repetido do formulário inteiro, ou ''
function findWizardNameProblem(doc, state) {
    return findPendingUniqueNameProblem([...getWizardFixedNameEntries(), ...getSheetUniqueNameEntries(doc)], getWizardStateNameEntries(state));
}

function openCharacterWizardModal(doc) {
    doc.getElementById('dh-char-wizard-modal')?.remove();

    const draftKey = getWizardDraftKey(doc);
    const savedDraft = getCharacterWizardDraft(doc);
    const state = savedDraft ? restoreWizardState(savedDraft) : createWizardState();

    const overlay = doc.createElement('div');
    overlay.id = 'dh-char-wizard-modal';
    overlay.className = 'dh-modal-overlay';
    overlay.innerHTML = `
        <div class="dh-modal-box dh-cw-box">
            <h3 class="dh-modal-title">🧙 Criar Personagem</h3>
            <div class="dh-cw-steps" id="dh-cw-steps"></div>
            <div class="dh-cw-body" id="dh-cw-body"></div>
            <div class="dh-import-pdf-status" id="dh-cw-status"></div>
            <div class="dh-modal-actions dh-cw-actions" id="dh-cw-actions"></div>
        </div>
    `;
    doc.body.appendChild(overlay);

    const stepsElem = overlay.querySelector('#dh-cw-steps');
    const bodyElem = overlay.querySelector('#dh-cw-body');
    const statusElem = overlay.querySelector('#dh-cw-status');
    const actionsElem = overlay.querySelector('#dh-cw-actions');
    let busy = false;

    const setStatus = (text, isError = false) => {
        statusElem.textContent = text;
        statusElem.classList.toggle('dh-import-pdf-status--error', isError);
    };

    // --- Pedaços de HTML ---
    const val = (path) => escapeHtml(getWizardPath(state, path) ?? '');
    const field = (label, inner, hint = '') => `
        <div class="dh-modal-field">
            <label>${label}</label>
            ${inner}
            ${hint ? `<small class="dh-cw-hint">${hint}</small>` : ''}
        </div>`;
    const input = (path, placeholder = '', extra = '') =>
        `<input type="text" class="dh-modal-input" data-k="${path}" value="${val(path)}" placeholder="${escapeHtml(placeholder)}" ${extra}>`;
    const numberInput = (path, placeholder = '') =>
        `<input type="number" class="dh-modal-input" data-k="${path}" value="${val(path)}" placeholder="${escapeHtml(placeholder)}" step="1">`;
    const textarea = (path, placeholder = '') =>
        `<textarea class="dh-modal-textarea" data-k="${path}" placeholder="${escapeHtml(placeholder)}">${val(path)}</textarea>`;
    const select = (path, options, rerender = false) => {
        const current = getWizardPath(state, path);
        return `<select class="dh-modal-select" data-k="${path}"${rerender ? ' data-rerender="1"' : ''}>
            ${options.map(([value, label]) => `<option value="${escapeHtml(value)}"${value === current ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}
        </select>`;
    };
    const choice = (path, options) => {
        const current = getWizardPath(state, path);
        return `<div class="dh-cw-choice">
            ${options.map(([value, label]) => `
                <label class="dh-cw-choice-option${value === current ? ' dh-cw-choice-option--on' : ''}">
                    <input type="radio" name="dh-cw-${path}" data-k="${path}" data-rerender="1" value="${escapeHtml(value)}"${value === current ? ' checked' : ''}>
                    <span>${escapeHtml(label)}</span>
                </label>`).join('')}
        </div>`;
    };

    const renderCardOf = (slotKey, idx) => renderWizardCard(slotKey, state.cards[slotKey][idx], idx);

    // Lista de cartas: título, as cartas e o "+" embaixo (some quando chega no máximo)
    const renderCardList = (slotKey, heading, big = false) => `
        <div class="dh-cw-section">
            ${big ? `<div class="dh-cw-section-head"><span>${heading}</span></div>` : `<div class="dh-cw-subhead">${heading}</div>`}
            ${state.cards[slotKey].map((_, i) => renderCardOf(slotKey, i)).join('')}
            ${state.cards[slotKey].length < WIZARD_CARD_SLOTS[slotKey].max ? wizardAddButton(slotKey) : ''}
        </div>`;

    // Espaço com título: a carta, ou o "+" enquanto estiver vazio
    const renderCardSlot = (slotKey, idx, label) => (state.cards[slotKey][idx]
        ? renderCardOf(slotKey, idx)
        : `<div class="dh-cw-slot"><span>${label}</span>${wizardAddButton(slotKey)}</div>`);

    // Os domínios escritos no passo 1, como no topo da ficha ("Domínios: Arcano & Sabedoria")
    const renderDomainNames = () => {
        const names = [state.domain1, state.domain2].map(d => d.trim()).filter(Boolean);
        return `
            <div class="dh-cw-domains">
                Domínios: ${names.length
                    ? `<strong>${names.map(escapeHtml).join(' &amp; ')}</strong>`
                    : '<span class="dh-cw-domains-empty">nenhum</span>'}
                <button type="button" class="dh-cw-domains-edit" data-act="goto" data-step="0" title="Editar os domínios no passo 1">${names.length ? '✏️' : 'Preencher no passo 1'}</button>
            </div>`;
    };

    const renderArmorPreview = () => {
        const final = getWizardFinalNumbers(state);
        const parts = [
            `Limiares <strong>${final.minor ?? '—'} / ${final.major ?? '—'}</strong>`,
            `Evasão <strong>${final.evasion}</strong>`,
            `Agilidade <strong>${state.traits.Agilidade === null ? '—' : formatWizardModifier(final.agility)}</strong>`
        ];
        return `Na ficha: ${parts.join(' · ')}`;
    };

    const STEP_RENDERERS = [
        // Passo 1 - Classe e Subclasse, na mesma ordem em que aparecem no livro
        () => `
            <div class="dh-cw-note">Use o <strong>+</strong> para criar cada carta e o ✏️ para preencher, como na ficha.</div>
            ${field('Nome do personagem (opcional)', input('name', 'Só entra se a ficha estiver sem nome'))}
            <div class="dh-cw-section-head"><span>Classe</span></div>
            <div class="dh-cw-grid">
                ${field('Domínio 1', input('domain1', 'Ex.: Arcano'))}
                ${field('Domínio 2', input('domain2', 'Ex.: Sabedoria'))}
            </div>
            <div class="dh-cw-grid">
                ${field('Evasão Inicial', numberInput('evasion', 'Ex.: 10'))}
                ${field('Pontos de Vida Iniciais', numberInput('hp', 'Ex.: 6'))}
            </div>
            ${field('Item de Classe', input('classItem', 'Escolha um dos itens da sua classe'))}
            ${renderCardList('esp', 'Habilidade de Esperança')}
            ${renderCardList('cla', 'Habilidades de Classe')}
            <div class="dh-cw-section-head"><span>Subclasse</span></div>
            ${field('Atributo de Conjuração', select('spellcast', [['', '— Nenhum —'], ...WIZARD_TRAITS.map(t => [t, t])], true), 'Vai para a carta da Subclasse e fica destacado no atributo, na ficha.')}
            ${renderCardList('sub', 'Habilidades Fundamentais')}
            <div class="dh-cw-section-head"><span>Fadiga e Esperança</span></div>
            <div class="dh-cw-grid">
                ${field('Fadiga máx.', numberInput('stressMax', '6'))}
                <div></div>
            </div>
            <div class="dh-cw-note" id="dh-cw-stress-note">O personagem começa com <strong>0/${escapeHtml(state.stressMax || '6')}</strong> de Fadiga e <strong>2/6</strong> de Esperança.</div>
        `,
        // Passo 2 - Herança
        () => `
            ${renderCardList('anc', 'Ancestralidade', true)}
            ${renderCardList('com', 'Comunidade', true)}
        `,
        // Passo 3 - Atributos
        () => {
            const remaining = getWizardPoolRemaining(state.traits);
            const distinct = [...new Set(WIZARD_TRAIT_POOL)];
            const pool = distinct.map(v => `<span class="dh-cw-pool-chip${remaining[v] ? '' : ' dh-cw-pool-chip--used'}">${formatWizardModifier(v)} <small>×${remaining[v]}</small></span>`).join('');
            const rows = WIZARD_TRAITS.map(trait => {
                const current = state.traits[trait];
                const buttons = distinct.map(v => {
                    const on = current === v;
                    const disabled = !on && remaining[v] <= 0;
                    return `<button type="button" class="dh-cw-trait-btn${on ? ' dh-cw-trait-btn--on' : ''}" data-act="trait" data-trait="${trait}" data-value="${v}"${disabled ? ' disabled' : ''}>${formatWizardModifier(v)}</button>`;
                }).join('');
                return `
                    <div class="dh-cw-trait-row">
                        <div class="dh-cw-trait-info">
                            <span class="dh-cw-trait-name">${trait}</span>
                            <small>${(OFFICIAL_TRAIT_VERBS[trait.toLowerCase()] || []).join(', ')}</small>
                        </div>
                        <div class="dh-cw-trait-values">${buttons}</div>
                    </div>`;
            }).join('');
            return `
                <div class="dh-cw-note">Distribua <strong>+2, +1, +1, 0, 0 e −1</strong> entre os atributos, um valor para cada. Clique de novo num valor para tirar.</div>
                <div class="dh-cw-pool">${pool}</div>
                <div class="dh-cw-traits">${rows}</div>
            `;
        },
        // Passo 4 - Itens
        () => `
            <div class="dh-cw-section-head"><span>Armas</span></div>
            ${field('Empunhadura da Arma Principal', choice('primaryHands', [['one', 'Uma Mão'], ['two', 'Duas Mãos']]))}
            <div class="dh-cw-slots">
                ${renderCardSlot('primary', 0, 'Arma Principal')}
                ${state.primaryHands === 'one'
                    ? renderCardSlot('secondary', 0, 'Arma Secundária')
                    : '<div class="dh-cw-slot dh-cw-slot--off"><span>Arma de duas mãos: sem arma secundária</span></div>'}
            </div>
            <div class="dh-cw-section-head"><span>Armadura</span></div>
            <div class="dh-cw-card">
                <div class="dh-cw-grid">
                    ${field('Nome', input('armor.name', 'Ex.: Gibão'))}
                    ${field('Pontuação de Armadura', numberInput('armor.score', 'Ex.: 3'))}
                </div>
                <div class="dh-cw-grid">
                    ${field('Limiar Menor (base)', numberInput('armor.minor', 'Ex.: 6'))}
                    ${field('Limiar Maior (base)', numberInput('armor.major', 'Ex.: 15'))}
                </div>
                <div class="dh-cw-grid">
                    ${field('Mod. de Evasão (opcional)', numberInput('armor.evasionMod', 'Ex.: -1'))}
                    ${field('Mod. de Agilidade (opcional)', numberInput('armor.agilityMod', 'Ex.: -1'))}
                </div>
                ${field('Característica (opcional)', textarea('armor.feature', 'Ex.: Pesada: −1 na Evasão'))}
                <div class="dh-cw-note" id="dh-cw-armor-preview">${renderArmorPreview()}</div>
                <small class="dh-cw-hint">Os limiares ganham +1 do nível ao criar (6 / 15 viram 7 / 16), e os modificadores já entram na Evasão e na Agilidade.</small>
            </div>
            <div class="dh-cw-section-head"><span>Poção</span></div>
            ${choice('potion', Object.entries(WIZARD_POTIONS))}
        `,
        // Passo 5 - Experiências
        () => `
            <div class="dh-cw-note">Escreva duas experiências do personagem. Cada uma dá <strong>+2</strong>.</div>
            ${state.experiences.map((_, i) => `
                <div class="dh-cw-exp-row">
                    ${input(`experiences.${i}`, i === 0 ? 'Ex.: Criado nas ruas' : 'Ex.: Estudioso de magia antiga')}
                    <span class="dh-cw-exp-bonus">+2</span>
                </div>`).join('')}
        `,
        // Passo 6 - Cartas de Domínio
        () => `
            ${renderDomainNames()}
            <div class="dh-cw-slots">
                ${[0, 1].map(i => renderCardSlot('dom', i, `Carta de Domínio ${i + 1}`)).join('')}
            </div>
        `
    ];

    const render = (focusSelector = null) => {
        stepsElem.innerHTML = WIZARD_STEPS.map((label, i) => `
            <button type="button" class="dh-cw-step${i === state.step ? ' dh-cw-step--on' : ''}${i < state.step ? ' dh-cw-step--done' : ''}" data-act="goto" data-step="${i}">
                <span class="dh-cw-step-num">${i + 1}</span><span class="dh-cw-step-label">${label}</span>
            </button>`).join('');
        const scrollTop = bodyElem.scrollTop;
        bodyElem.innerHTML = STEP_RENDERERS[state.step]();
        bodyElem.scrollTop = scrollTop;
        const isLast = state.step === WIZARD_STEPS.length - 1;
        actionsElem.innerHTML = `
            <button type="button" class="dh-modal-btn dh-modal-btn-cancel" data-act="discard" title="Apaga o que foi preenchido">Descartar</button>
            <button type="button" class="dh-modal-btn dh-modal-btn-cancel" data-act="close" title="Fecha e guarda o que foi preenchido para continuar depois">Continuar depois</button>
            <span class="dh-cw-actions-spacer"></span>
            ${state.step > 0 ? '<button type="button" class="dh-modal-btn dh-modal-btn-cancel" data-act="back">← Voltar</button>' : ''}
            ${isLast
                ? '<button type="button" class="dh-modal-btn dh-modal-btn-save" data-act="create">🪄 Criar Personagem</button>'
                : '<button type="button" class="dh-modal-btn dh-modal-btn-save" data-act="next">Próximo →</button>'}
        `;
        if (focusSelector) bodyElem.querySelector(focusSelector)?.focus();
        saveDraft();
    };

    const goTo = (step) => {
        state.step = Math.max(0, Math.min(step, WIZARD_STEPS.length - 1));
        setStatus('');
        render();
        bodyElem.scrollTop = 0;
    };

    const hasData = () => JSON.stringify(state) !== JSON.stringify({ ...createWizardState(), step: state.step });

    // Formulário vazio não deixa rascunho para trás
    const saveDraft = () => {
        if (busy) return;
        if (hasData()) saveCharacterWizardDraft(draftKey, state);
        else deleteCharacterWizardDraft(draftKey);
    };

    const close = () => {
        overlay.remove();
        // A tela de escolha troca o botão para "Continuar Personagem" quando há rascunho
        populateDaggerheartData(doc);
    };

    const create = async () => {
        for (let step = 0; step < WIZARD_STEPS.length; step++) {
            const problem = validateWizardStep(state, step);
            if (problem) {
                goTo(step);
                setStatus(problem, true);
                return;
            }
        }
        const nameProblem = findWizardNameProblem(doc, state);
        if (nameProblem) {
            setStatus(nameProblem, true);
            return;
        }
        if (!isSheetEmptyForImport(doc)) {
            setStatus('O personagem só pode ser criado em ficha vazia. Use um personagem novo ou apague os atributos e macros em Atributos e Habilidades.', true);
            return;
        }

        busy = true;
        overlay.querySelectorAll('button, input, select, textarea').forEach(el => { el.disabled = true; });
        try {
            await importCharacterToRoll20(doc, buildCharacterFromWizard(state), (message) => setStatus(message));
            deleteCharacterWizardDraft(draftKey);
            overlay.remove();
        } catch (err) {
            console.error('Erro ao criar o personagem:', err);
            busy = false;
            render();
            setStatus('Ocorreu um erro ao criar o personagem. Verifique o console.', true);
        }
    };

    // --- Cartas: "+" e ✏️ iguais aos da ficha ---
    const addCard = (slotKey) => {
        const slot = WIZARD_CARD_SLOTS[slotKey];
        const list = state.cards[slotKey];
        if (list.length >= slot.max) return;
        let macro = createWizardCardMacro(doc, slotKey, [...getWizardFixedNameEntries(), ...getWizardStateNameEntries(state)]);
        if (!macro) return;
        if (slotKey === 'sub') macro = setWizardSpellcastField(macro, state.spellcast);
        list.push(macro);
        render();
    };

    const editCard = (slotKey, idx) => {
        editWizardCardMacro(doc, slotKey, state.cards[slotKey][idx], (newMacro) => {
            state.cards[slotKey][idx] = newMacro;
            if (slotKey === 'sub') state.spellcast = getWizardSpellcastFromMacro(newMacro);
            render();
        }, [...getWizardFixedNameEntries(), ...getWizardStateNameEntries(state, `${slotKey}:${idx}`)]);
    };

    // --- Eventos ---
    const onFieldChange = (e) => {
        const target = e.target;
        const path = target.getAttribute?.('data-k');
        if (!path || busy) return;
        if (target.type === 'radio' && !target.checked) return;
        setWizardPath(state, path, target.value);
        // O Atributo de Conjuração acompanha a carta da Subclasse
        if (path === 'spellcast' && state.cards.sub[0]) {
            state.cards.sub[0] = setWizardSpellcastField(state.cards.sub[0], target.value);
        }
        if (target.hasAttribute('data-rerender') && e.type === 'change') {
            render();
            return;
        }
        const preview = bodyElem.querySelector('#dh-cw-armor-preview');
        if (preview) preview.innerHTML = renderArmorPreview();
        if (path === 'stressMax') {
            const note = bodyElem.querySelector('#dh-cw-stress-note strong');
            if (note) note.textContent = `0/${target.value || '6'}`;
        }
        saveDraft();
    };
    overlay.addEventListener('input', onFieldChange);
    overlay.addEventListener('change', onFieldChange);

    overlay.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn || busy || btn.disabled) return;
        const act = btn.getAttribute('data-act');
        const slotKey = btn.getAttribute('data-type');
        const idx = parseInt(btn.getAttribute('data-idx'), 10);
        if (act !== 'next' && act !== 'create') setStatus('');

        if (act === 'add-card') {
            addCard(slotKey);
        } else if (act === 'edit-card') {
            editCard(slotKey, idx);
        } else if (act === 'remove-card') {
            state.cards[slotKey].splice(idx, 1);
            render();
        } else if (act === 'trait') {
            const trait = btn.getAttribute('data-trait');
            const value = parseInt(btn.getAttribute('data-value'), 10);
            state.traits[trait] = state.traits[trait] === value ? null : value;
            render();
        } else if (act === 'goto') {
            goTo(parseInt(btn.getAttribute('data-step'), 10));
        } else if (act === 'back') {
            goTo(state.step - 1);
        } else if (act === 'next') {
            // As experiências já conferem os nomes ao sair do passo delas
            const problem = validateWizardStep(state, state.step)
                || (WIZARD_STEPS[state.step] === 'Experiências' ? findWizardNameProblem(doc, state) : '');
            if (problem) {
                setStatus(problem, true);
                return;
            }
            goTo(state.step + 1);
        } else if (act === 'discard') {
            if (hasData() && !confirm('Descartar o personagem que você está criando? O que foi preenchido será apagado.')) return;
            deleteCharacterWizardDraft(draftKey);
            close();
        } else if (act === 'close') {
            saveDraft();
            close();
        } else if (act === 'create') {
            create();
        }
    });

    render();
    if (savedDraft) setStatus('Rascunho restaurado: continue de onde parou.');
}
