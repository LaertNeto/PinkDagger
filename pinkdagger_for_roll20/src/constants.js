// Templates de macros padrão para novos itens
const MACRO_TEMPLATES = {
    anc: `&{template:default} {{name=Nome da Ancestralidade\n}} {{Nome do Efeito 1=Efeito ou bônus concedido.\n}} {{Nome do Efeito 2=Efeito ou bônus concedido.\n}}`,
    com: `&{template:default} {{name=Nome da Comunidade\n}} {{Nome do Efeito=Efeito ou bônus concedido.\n}}`,
    cla: `&{template:default} {{name=Nome da Classe\n}} {{Nome da habilidade=O que a habilidade faz.\n}}`,
    sub: `&{template:default} {{name=Nome da Subclasse\n}} {{Conjuração=Atributo\n}} {{Nome do Efeito=O que a habilidade faz.\n}}`,
    esp: `&{template:default} {{name=Nome da Habilidade\n}} {{O que a habilidade faz.\n}}`,
    wea: `${buildTraitRollMacro('Agilidade')} &{template:default} {{name=Nome da Arma\n}} {{alcance=Corpo a Corpo\n}} {{dano=[[@{proficiência}d8 + 0]]\n}} {{desc=<OPCIONAL> Característica da arma.\n}}`,
    dom: `&{template:default} {{name=Nome da Carta\n}} {{Nível=1\n}} {{Custo=0\n}} {{Descrição=O que a carta de domínio faz.\n}}`,
    exp: `&{template:default} {{name=Nome da Experiência\n}} {{Modificador=+2\n}}`,
    inv: `Itens:`,
    item: `&{template:default} {{name=Nome do Item\n}} {{Quantidade=1\n}} {{Descrição=O que o item faz.\n}}`,
    txt: ``,
    ataque: `&{template:default} {{name=Ataque\n}} {{Ataque=[[d20+@{atq}]]\n}} {{Dano=[[@{dano}]] @{tipo_dano}\n}}`,
    hab: `&{template:default} {{name=Nome da Habilidade\n}} {{Efeito=O que a habilidade faz.\n}}`,
    companion_attack: `&{template:default} {{name=Nome do Ataque\n}} {{Ataque=[[d20+@{atq}]]\n}} {{dano=[[@{proficiência}d6]]\n}}`
};

// Macros da ficha de Medo (executadas após alterar o atributo, por isso o valor antigo é calculado a partir do novo)
const FEAR_MACROS = {
    menos: {
        name: 'Menos-Medo',
        action: (attr) => `&{template:default} {{name=😱 O Mestre gastou Medo\n}} {{Medo=[[@{${attr}}+1]] → [[@{${attr}}]]\n}}`
    },
    mais: {
        name: 'Mais-Medo',
        action: (attr) => `&{template:default} {{name=💀 O Mestre ganhou Medo\n}} {{Medo=[[@{${attr}}-1]] → [[@{${attr}}]]\n}}`
    }
};
const FEAR_DEFAULT_MAX = 12;

// Configurações do usuário (salvas no navegador, valem para todas as fichas)
const SETTINGS_STORAGE_KEY = 'pinkdagger_settings';
const SETTINGS_DEFAULTS = {
    cardView: 'detailed' // 'detailed' (Clássico) | 'simple' (Simplificado) | 'official' (Oficial)
};

// Opções da página de configurações da extensão (chrome.storage: o localStorage do Roll20 não é visível nessa página)
const EXTENSION_OPTIONS_DEFAULTS = {
    autoOpenTab: true
};

// Atributos que marcam a ficha como já configurada para o PinkDagger
const SHEET_TYPE_MARKERS = ['pinkdagger_pc', 'pinkdagger_npc', 'pinkdagger_fear', 'pinkdagger_companion'];

// Altura das caixas de texto de macro (salva no navegador, por personagem e macro)
const TEXTAREA_HEIGHTS_STORAGE_KEY = 'pinkdagger_textarea_heights';

// Alcances sugeridos no modal de arma (o campo aceita qualquer texto)
const WEAPON_RANGES = ['Corpo a Corpo', 'Muito Próximo', 'Próximo', 'Longe', 'Muito Longe'];
const WEAPON_DAMAGE_TYPES = ['fis', 'mag'];

// Atributos principais e recursos/trackers fixos do sistema Daggerheart
const FIXED_TRAITS = ['agilidade', 'força', 'acuidade', 'instinto', 'presença', 'conhecimento'];
const FIXED_TRACKERS = ['vida', 'fadiga', 'armadura', 'esperança'];


// Rolagem de atributo do Daggerheart (Esperança e Medo + atributo), lida da própria ficha:
// @{atributo} e @{character_name} dentro de uma habilidade do personagem leem os dados dele,
// sem depender de macros do jogo (#Atributo-Nome) nem de token selecionado.
// As armas começam com essa mesma rolagem, na mesma linha, antes do cartão da arma.
function buildTraitRollMacro(trait) {
    const name = String(trait || '').trim();
    const attr = name.toLowerCase();
    // Como nas outras macros, cada campo fecha com uma quebra de linha antes do }} para facilitar a leitura
    return `&{template:default} {{name=${name}\n}} {{Personagem=@{character_name} \n}} {{Esperança=$[[0.computed]] \n}} {{Medo=$[[1.computed]]\n}} {{${name}= @{${attr}} \n}} {{Total=[[ [[1d12[Esperança] ]] + [[1d12[Medo] ]] + @{${attr}} ]] \n}}`;
}

// A rolagem de atributo no começo da macro, no formato de buildTraitRollMacro
const TRAIT_ROLL_PREFIX_REGEX = /^\s*&\{template:default\}\s*\{\{\s*name\s*=\s*([^{}]+?)\s*\}\}\s*\{\{\s*Personagem\s*=\s*@\{character_name\}\s*\}\}[\s\S]*?\{\{\s*Total\s*=\s*\[\[\s*\[\[\s*1d12\[Esperança\]\s*\]\]\s*\+\s*\[\[\s*1d12\[Medo\]\s*\]\]\s*\+\s*@\{[^{}]+\}\s*\]\]\s*\}\}[ \t]*/i;
// Formato antigo: chamada da macro do jogo
const LEGACY_TRAIT_ROLL_REGEX = /#Atributo-([^\s{]+)[ \t]*/i;

// Separa a rolagem de atributo do resto da macro: { trait, body, legacy }
function splitTraitRollMacro(macro) {
    const text = String(macro || '');
    const current = text.match(TRAIT_ROLL_PREFIX_REGEX);
    if (current) return { trait: current[1].trim(), body: text.slice(current[0].length).trim(), legacy: false };
    const legacy = text.match(LEGACY_TRAIT_ROLL_REGEX);
    if (legacy) return { trait: legacy[1].trim(), body: text.replace(LEGACY_TRAIT_ROLL_REGEX, '').trim(), legacy: true };
    return { trait: '', body: text.trim(), legacy: false };
}

// Põe a rolagem do atributo no começo da macro (sem atributo, fica só o corpo)
function joinTraitRollMacro(trait, body) {
    const cleanBody = String(body || '').trim();
    if (!trait) return cleanBody;
    return cleanBody ? `${buildTraitRollMacro(trait)} ${cleanBody}` : buildTraitRollMacro(trait);
}

// Converte uma macro do formato antigo (#Atributo-Nome) para a rolagem própria; sem #Atributo- devolve igual
function upgradeLegacyTraitRollMacro(macro) {
    const parts = splitTraitRollMacro(macro);
    return parts.legacy ? joinTraitRollMacro(parts.trait, parts.body) : macro;
}
