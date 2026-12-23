function updateOriginalInput(originalInput, newValue) {
    if (!originalInput) return;
    // O campo fica numa aba oculta e nunca recebe foco, então .blur() sozinho não dispara nada;
    // os eventos de perda de foco são disparados manualmente para o Roll20 salvar o valor
    originalInput.focus();
    originalInput.value = newValue;
    originalInput.dispatchEvent(new Event('input', { bubbles: true }));
    originalInput.dispatchEvent(new Event('change', { bubbles: true }));
    originalInput.dispatchEvent(new FocusEvent('blur'));
    originalInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    originalInput.blur();
}

// Macros antigas chamavam a macro do jogo (#Atributo-Nome), que só existe em mesas preparadas para isso.
// Antes de rolar, a macro é convertida para a rolagem própria da ficha. Devolve true se mudou algo.
function upgradeLegacyTraitRollInAbility(abil) {
    const textarea = abil?.querySelector('textarea, input[name*="action"]');
    if (!textarea) return false;
    const upgraded = upgradeLegacyTraitRollMacro(textarea.value || '');
    if (upgraded === textarea.value) return false;
    updateOriginalInput(textarea, upgraded);
    abil.querySelector('.saveabil')?.click();
    return true;
}

function triggerRollForAbilityName(doc, targetName) {
    const target = findAbilityElementByName(doc, targetName);
    if (target && upgradeLegacyTraitRollInAbility(target)) {
        // O Roll20 precisa de um instante para gravar a macro nova antes do clique de rolar
        setTimeout(() => rollAbilityByName(doc, targetName), 250);
        return;
    }
    rollAbilityByName(doc, targetName);
}

function rollAbilityByName(doc, targetName) {
    const abilityElements = doc.querySelectorAll('.attributesabilities .abilities .abil');
    let targetFound = false;
    const normalizedTarget = targetName.trim().toLowerCase();
    const gmRoll = isGmRollEnabled(doc);

    abilityElements.forEach(abil => {
        if (gmRoll && targetFound) return;

        const nameElem = abil.querySelector('.abilname');
        const originalName = nameElem?.innerText?.trim() || (abil.querySelector('input.abilname')?.value?.trim() || '');
        const name = originalName.toLowerCase();

        if (name === normalizedTarget) {
            // GM Roll: em vez do botão da macro (que rola para todos), sussurra a macro para o mestre
            if (gmRoll) {
                sendGmRoll(doc, originalName);
                targetFound = true;
                return;
            }
            const rollBtn = abil.querySelector('button[type="roll"], .btn, a, [role="button"]') || nameElem;
            if (rollBtn) {
                rollBtn.click();
                targetFound = true;
            }
        }
    });

    if (!targetFound) {
        console.warn(`Habilidade/Rolagem "${targetName}" não foi encontrada na aba nativa de Habilidades.`);
    }
}

function createAttributeMacroInRoll20(doc, attrName, callback) {
    const addAbilBtn = doc.querySelector('.attributesabilities .addabil') || doc.querySelector('.addabil');
    if (!addAbilBtn) {
        if (callback) callback();
        return;
    }

    addAbilBtn.click();

    setTimeout(() => {
        const abils = doc.querySelectorAll('.attributesabilities .abilities .abil');
        const newAbil = abils[abils.length - 1];

        if (newAbil) {
            const editBtn = newAbil.querySelector('.editabil');
            if (editBtn) editBtn.click();

            setTimeout(() => {
                const nameInput = newAbil.querySelector('.abilname input') || newAbil.querySelector('input.abilname');
                const macroTextarea = newAbil.querySelector('textarea.action') || newAbil.querySelector('textarea');

                if (nameInput) {
                    nameInput.value = attrName.toLowerCase();
                    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                    nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                    nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
                }

                if (macroTextarea) {
                    macroTextarea.value = buildTraitRollMacro(attrName);
                    macroTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                    macroTextarea.dispatchEvent(new Event('change', { bubbles: true }));
                    macroTextarea.dispatchEvent(new Event('blur', { bubbles: true }));
                }

                const saveBtn = newAbil.querySelector('.saveabil');
                if (saveBtn) saveBtn.click();

                setTimeout(() => {
                    if (callback) callback();
                }, 150);
            }, 150);
        } else {
            if (callback) callback();
        }
    }, 150);
}

// Rola o atributo principal; se o macro dele não existir na ficha, cria antes de rolar
function rollTraitOrCreateMacro(doc, traitKey) {
    if (abilityExistsInRoll20(doc, traitKey)) {
        triggerRollForAbilityName(doc, traitKey);
        return;
    }

    // Um segundo clique durante a criação ainda não veria o macro e criaria outro igual
    if (doc._pdCreatingTraitMacro) return;

    const navTabs = doc.querySelector('.nav.nav-tabs');
    const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    doc._pdCreatingTraitMacro = true;
    attrTabNav.click();

    setTimeout(() => {
        const properName = traitKey.charAt(0).toUpperCase() + traitKey.slice(1);
        createAttributeMacroInRoll20(doc, properName, () => {
            doc._pdCreatingTraitMacro = false;
            if (pinkDaggerNav) pinkDaggerNav.click();
            populateDaggerheartData(doc);
            setTimeout(() => triggerRollForAbilityName(doc, traitKey), 150);
        });
    }, 150);
}

function addNewMacroToRoll20(doc, prefix, promptMessage, customFullName = null, templateKey = prefix) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    if (!navTabs) return;

    const attrTabNav = navTabs.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    attrTabNav.click();

    setTimeout(() => {
        let fullMacroName = customFullName;
        let cleanName = '';

        if (!fullMacroName) {
            // Nome repetido (em qualquer carta, macro, contador ou atributo) pede outro
            const itemName = promptUniqueName(doc, promptMessage);
            if (!itemName) {
                if (pinkDaggerNav) pinkDaggerNav.click();
                return;
            }
            cleanName = itemName;
            fullMacroName = `${prefix}_${cleanName}`;
        } else {
            cleanName = customFullName;
        }

        const addAbilBtn = doc.querySelector('.attributesabilities .addabil') || doc.querySelector('.addabil');
        if (!addAbilBtn) {
            if (pinkDaggerNav) pinkDaggerNav.click();
            return;
        }

        addAbilBtn.click();

        setTimeout(() => {
            const abils = doc.querySelectorAll('.attributesabilities .abilities .abil');
            const newAbil = abils[abils.length - 1];

            if (newAbil) {
                const editBtn = newAbil.querySelector('.editabil');
                if (editBtn) editBtn.click();

                setTimeout(() => {
                    const nameInput = newAbil.querySelector('.abilname input') || newAbil.querySelector('input.abilname');
                    const macroTextarea = newAbil.querySelector('textarea.action') || newAbil.querySelector('textarea');

                    if (nameInput) {
                        nameInput.value = fullMacroName;
                        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                        nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
                    }

                    if (macroTextarea) {
                        let defaultTemplate = MACRO_TEMPLATES[templateKey] ?? MACRO_TEMPLATES.exp;
                        let customizedTemplate = defaultTemplate.replace(/\{\{name=[^\n\}]*/, `{{name=${cleanName}`);

                        macroTextarea.value = customizedTemplate;
                        macroTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                        macroTextarea.dispatchEvent(new Event('change', { bubbles: true }));
                        macroTextarea.dispatchEvent(new Event('blur', { bubbles: true }));
                    }

                    const saveBtn = newAbil.querySelector('.saveabil');
                    if (saveBtn) saveBtn.click();

                    setTimeout(() => {
                        if (pinkDaggerNav) pinkDaggerNav.click();
                        populateDaggerheartData(doc);
                    }, 200);
                }, 150);
            } else {
                if (pinkDaggerNav) pinkDaggerNav.click();
                populateDaggerheartData(doc);
            }
        }, 200);
    }, 150);
}

// Limiares de monstro: "19/33" vira atual 19 e máximo 33 no atributo Limiares (o menor no atual, o maior no máximo).
// Sem barra (ex.: "Nenhum"), fica tudo no atual.
function splitNpcThresholds(value) {
    const text = String(value ?? '').trim();
    const match = text.match(/^\s*([^/]+?)\s*\/\s*([^/]+?)\s*$/);
    return match ? { current: match[1], max: match[2] } : { current: text, max: null };
}

function isNpcThresholdsAttribute(name) {
    const lower = String(name ?? '').trim().toLowerCase();
    return lower === 'limiares' || lower === 'limiar';
}

function addNewAttributeToRoll20(doc, attrName, promptMessage, defaultVal = "0", hasMax = false, isPrincipalTrait = false, skipPrompt = false) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    if (!navTabs) return;

    const attrTabNav = navTabs.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    attrTabNav.click();

    setTimeout(() => {
        // Se attrName não foi informado, pede o nome ao usuário
        let resolvedAttrName = attrName;
        if (!resolvedAttrName) {
            resolvedAttrName = promptUniqueName(doc, promptMessage);
            if (!resolvedAttrName) {
                if (pinkDaggerNav) pinkDaggerNav.click();
                return;
            }
        }

        let cleanVal = defaultVal;
        if (!skipPrompt) {
            const userVal = prompt(`Valor inicial para ${resolvedAttrName}:`, defaultVal);
            if (userVal === null) {
                if (pinkDaggerNav) pinkDaggerNav.click();
                return;
            }
            cleanVal = userVal.trim() || defaultVal;
        }

        let maxVal = cleanVal;
        if (isNpcThresholdsAttribute(resolvedAttrName)) {
            const thresholds = splitNpcThresholds(cleanVal);
            cleanVal = thresholds.current;
            maxVal = thresholds.max;
            hasMax = maxVal !== null;
        }

        const addAttribBtn = doc.querySelector('.attributesabilities .addattrib') || doc.querySelector('.addattrib');
        if (!addAttribBtn) {
            if (pinkDaggerNav) pinkDaggerNav.click();
            return;
        }

        addAttribBtn.click();

        setTimeout(() => {
            const attribs = doc.querySelectorAll('.attributesabilities .attributes .attrib');
            const newAttrib = attribs[attribs.length - 1];

            if (newAttrib) {
                const nameInput = newAttrib.querySelector('.attrname input') || newAttrib.querySelector('.attrname');
                const currentInput = newAttrib.querySelector('.current input');
                const maxInput = newAttrib.querySelector('.max input');

                if (nameInput) {
                    if (nameInput.tagName.toLowerCase() === 'input') {
                        nameInput.value = resolvedAttrName;
                    } else {
                        nameInput.innerText = resolvedAttrName;
                    }
                    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                    nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                    nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
                }

                if (currentInput) {
                    currentInput.value = cleanVal;
                    currentInput.dispatchEvent(new Event('input', { bubbles: true }));
                    currentInput.dispatchEvent(new Event('change', { bubbles: true }));
                    currentInput.dispatchEvent(new Event('blur', { bubbles: true }));
                }

                if (maxInput && hasMax) {
                    maxInput.value = maxVal;
                    maxInput.dispatchEvent(new Event('input', { bubbles: true }));
                    maxInput.dispatchEvent(new Event('change', { bubbles: true }));
                    maxInput.dispatchEvent(new Event('blur', { bubbles: true }));
                }
            }

            // Se for um Atributo Principal, adiciona a macro de rolagem dele
            if (isPrincipalTrait) {
                createAttributeMacroInRoll20(doc, resolvedAttrName, () => {
                    if (pinkDaggerNav) pinkDaggerNav.click();
                    populateDaggerheartData(doc);
                });
            } else {
                if (pinkDaggerNav) pinkDaggerNav.click();
                populateDaggerheartData(doc);
            }
        }, 200);
    }, 150);
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Nome do personagem: texto do título da janela do Roll20 (ignorando os botões dentro dele),
// ou o campo de nome da ficha quando ela está em pop-out
function getSheetCharacterName(doc) {
    const titleElem = getSheetDialog(doc)?.querySelector('.ui-dialog-title');
    if (titleElem) {
        const titleText = Array.from(titleElem.childNodes)
            .filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent)
            .join('')
            .trim();
        if (titleText) return titleText;
    }
    return doc.querySelector('input.name')?.value?.trim() || '';
}

function isPinkDaggerSheet(doc) {
    return Array.from(doc.querySelectorAll('.attributesabilities .attributes .attrib')).some(attr => {
        const name = attr.querySelector('.attrname')?.innerText?.trim() || (attr.querySelector('.attrname input')?.value?.trim() || '');
        return SHEET_TYPE_MARKERS.includes(name.toLowerCase());
    });
}

function findAbilityElementByName(doc, abilName) {
    const target = abilName.trim().toLowerCase();
    return Array.from(doc.querySelectorAll('.attributesabilities .abilities .abil')).find(abil => {
        const name = abil.querySelector('.abilname')?.innerText?.trim() || (abil.querySelector('.abilname input')?.value?.trim() || '');
        return name.toLowerCase() === target;
    }) || null;
}

// Renomeia um macro na aba nativa (ex.: dom_X -> vau_X). Retorna true se conseguiu.
async function renameAbilityInRoll20(doc, oldName, newName) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return false;

    attrTabNav.click();
    await delay(150);

    let renamed = false;
    const abil = findAbilityElementByName(doc, oldName);
    if (abil) {
        const editBtn = abil.querySelector('.editabil');
        if (editBtn) editBtn.click();
        await delay(150);

        const nameInput = abil.querySelector('.abilname input') || abil.querySelector('input.abilname');
        if (nameInput) {
            nameInput.value = newName;
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
            nameInput.dispatchEvent(new Event('change', { bubbles: true }));
            nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
            renamed = true;
        }

        const saveBtn = abil.querySelector('.saveabil');
        if (saveBtn) saveBtn.click();
        await delay(150);
    }

    if (pinkDaggerNav) pinkDaggerNav.click();
    populateDaggerheartData(doc);
    return renamed;
}

// Apaga um macro na aba nativa, pelo botão de excluir do modo de edição. Retorna true se ele sumiu.
async function deleteAbilityInRoll20(doc, abilName) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return false;

    attrTabNav.click();
    await delay(150);

    const abil = findAbilityElementByName(doc, abilName);
    if (abil) {
        abil.querySelector('.editabil')?.click();
        await delay(150);

        const deleteBtn = abil.querySelector('.deleteabil')
            || Array.from(abil.querySelectorAll('button, a')).find(btn =>
                /delete/i.test(btn.className) || /^\s*(delete|excluir|apagar)\b/i.test(btn.textContent || ''));
        if (deleteBtn) deleteBtn.click();
        await delay(250);
    }

    const deleted = !findAbilityElementByName(doc, abilName);
    if (pinkDaggerNav) pinkDaggerNav.click();
    populateDaggerheartData(doc);
    return deleted;
}

async function createAttributeRowInRoll20(doc, attrName, value) {
    const addAttribBtn = doc.querySelector('.attributesabilities .addattrib') || doc.querySelector('.addattrib');
    if (!addAttribBtn) return;
    addAttribBtn.click();
    await delay(150);

    const attribs = doc.querySelectorAll('.attributesabilities .attributes .attrib');
    const newAttrib = attribs[attribs.length - 1];
    if (!newAttrib) return;

    const nameInput = newAttrib.querySelector('.attrname input') || newAttrib.querySelector('.attrname');
    if (nameInput) {
        if (nameInput.tagName.toLowerCase() === 'input') nameInput.value = attrName;
        else nameInput.innerText = attrName;
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        nameInput.dispatchEvent(new Event('change', { bubbles: true }));
        nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
    }
    const currentInput = newAttrib.querySelector('.current input');
    if (currentInput) updateOriginalInput(currentInput, value);
}

// Ataque do NPC: grava os valores nos atributos (criando os que faltam) e reescreve a macro
// de ataque para referenciá-los, mantendo os campos extras que já existiam nela
// Nomes aceitos para os atributos de domínio do personagem (Dominio1, Domínio 2, dominio_1...)
function getDomainAttributeNames(slot) {
    return ['dominio', 'domínio'].flatMap(base => ['', ' ', '_', '-'].map(sep => `${base}${sep}${slot}`));
}

const DOMAIN_MULTI_PLACEHOLDER = { on: 'Ex.: Lâmina', off: 'Marque Multiclasse para liberar' };

// Menu para escrever os domínios (usado nas visualizações Clássica, Simplificada e Oficial).
// O terceiro (Dominio3) é o da multiclasse e só fica liberado com a caixa Multiclasse marcada.
function promptCharacterDomains(doc, domains) {
    doc.getElementById('dh-domains-modal')?.remove();
    const current = [0, 1, 2].map(i => domains[i]?.val || '');
    const hasMulti = !!current[2];

    const overlay = doc.createElement('div');
    overlay.id = 'dh-domains-modal';
    overlay.className = 'dh-modal-overlay';
    overlay.innerHTML = `
        <div class="dh-modal-box dh-domains-box">
            <h3 class="dh-modal-title">Domínios</h3>
            <div class="dh-modal-field">
                <label for="dh-domain-1">Domínio 1:</label>
                <input type="text" class="dh-modal-input" id="dh-domain-1" value="${escapeHtml(current[0])}" placeholder="Ex.: Arcano">
            </div>
            <div class="dh-modal-field">
                <label for="dh-domain-2">Domínio 2:</label>
                <input type="text" class="dh-modal-input" id="dh-domain-2" value="${escapeHtml(current[1])}" placeholder="Ex.: Meia-Noite">
            </div>
            <label class="dh-domains-multi">
                <input type="checkbox" id="dh-domain-multi"${hasMulti ? ' checked' : ''}>
                <span>Multiclasse</span>
            </label>
            <div class="dh-modal-field">
                <label for="dh-domain-3">Domínio da multiclasse:</label>
                <input type="text" class="dh-modal-input" id="dh-domain-3" value="${escapeHtml(current[2])}" placeholder="${hasMulti ? DOMAIN_MULTI_PLACEHOLDER.on : DOMAIN_MULTI_PLACEHOLDER.off}"${hasMulti ? '' : ' disabled'}>
            </div>
            <div class="dh-modal-actions">
                <button type="button" class="dh-modal-btn dh-modal-btn-cancel" data-act="cancel">Cancelar</button>
                <button type="button" class="dh-modal-btn dh-modal-btn-save" data-act="save">Salvar</button>
            </div>
        </div>
    `;
    doc.body.appendChild(overlay);

    const inputs = [1, 2, 3].map(i => overlay.querySelector(`#dh-domain-${i}`));
    const multiBox = overlay.querySelector('#dh-domain-multi');
    const close = () => overlay.remove();

    multiBox.addEventListener('change', () => {
        inputs[2].disabled = !multiBox.checked;
        inputs[2].placeholder = multiBox.checked ? DOMAIN_MULTI_PLACEHOLDER.on : DOMAIN_MULTI_PLACEHOLDER.off;
        if (multiBox.checked) inputs[2].focus();
    });

    const save = () => {
        const names = inputs.map(input => input.value.replace(/\s+/g, ' ').trim());
        if (!multiBox.checked) names[2] = '';
        const filled = names.filter(Boolean).map(n => n.toLowerCase());
        if (new Set(filled).size !== filled.length) {
            alert('O mesmo domínio foi escrito duas vezes.');
            return;
        }
        close();
        if (names.every((name, i) => name === current[i])) return;
        saveCharacterDomainsToRoll20(doc, names);
    };

    overlay.querySelector('[data-act="cancel"]').addEventListener('click', close);
    overlay.querySelector('[data-act="save"]').addEventListener('click', save);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type === 'text') save();
        else if (e.key === 'Escape') close();
    });
    inputs[0].focus();
}

// Grava os domínios do personagem nos atributos Dominio1, Dominio2 e Dominio3 (multiclasse), criando os que faltam.
// names: [domínio 1, domínio 2, domínio 3]; texto vazio deixa o atributo vazio.
async function saveCharacterDomainsToRoll20(doc, names) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    attrTabNav.click();
    await delay(200);

    for (let i = 0; i < names.length; i++) {
        const input = findAttributeInput(doc, getDomainAttributeNames(i + 1));
        if (input) {
            if (input.value !== names[i]) updateOriginalInput(input, names[i]);
        } else if (names[i]) {
            await createAttributeRowInRoll20(doc, `Dominio${i + 1}`, names[i]);
        }
    }

    if (pinkDaggerNav) pinkDaggerNav.click();
    populateDaggerheartData(doc);
}

async function saveNpcAttackToRoll20(doc, attackMacroName, attackData) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    attrTabNav.click();
    await delay(200);

    const refs = {};
    for (const key of ['nome_ataque', 'atq', 'alcance', 'dano', 'tipo_dano']) {
        const field = attackData[key];
        const input = findAttributeInput(doc, [field.attrName.toLowerCase()]);
        if (input) {
            updateOriginalInput(input, field.value);
        } else {
            await createAttributeRowInRoll20(doc, field.attrName, field.value);
        }
        refs[key] = field.attrName;
    }

    const abil = findAbilityElementByName(doc, attackMacroName);
    if (abil) {
        const editBtn = abil.querySelector('.editabil');
        if (editBtn) editBtn.click();
        await delay(150);

        const macroTextarea = abil.querySelector('textarea.action') || abil.querySelector('textarea');
        if (macroTextarea) {
            const replacedKeys = ['ataque', 'alcance', 'dano', 'damage'];
            const extraFields = extractMacroFieldsList(macroTextarea.value)
                .filter(f => !f.isName && !replacedKeys.includes(f.key.toLowerCase()));

            let action = `&{template:default} {{name=@{${refs.nome_ataque}}\n}} {{Ataque=[[d20+@{${refs.atq}}]]\n}} {{Alcance=@{${refs.alcance}}\n}} {{Dano=[[@{${refs.dano}}]] @{${refs.tipo_dano}}\n}}`;
            extraFields.forEach(f => {
                action += ` {{${f.key}=${f.value}\n}}`;
            });
            updateOriginalInput(macroTextarea, action);
        }

        const saveBtn = abil.querySelector('.saveabil');
        if (saveBtn) saveBtn.click();
        await delay(150);
    }

    if (pinkDaggerNav) pinkDaggerNav.click();
    populateDaggerheartData(doc);
}

// Ataque do companheiro: grava o bônus no atributo Atq (criando se faltar) e reescreve a macro wea_,
// mantendo os campos extras que já existiam nela
async function saveCompanionAttackToRoll20(doc, attackMacroName, attackData) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    attrTabNav.click();
    await delay(200);

    const atqInput = findAttributeInput(doc, [attackData.atqAttrName.toLowerCase()]);
    if (atqInput) {
        updateOriginalInput(atqInput, attackData.atq);
    } else {
        await createAttributeRowInRoll20(doc, attackData.atqAttrName, attackData.atq);
    }

    const abil = findAbilityElementByName(doc, attackMacroName);
    if (abil) {
        const editBtn = abil.querySelector('.editabil');
        if (editBtn) editBtn.click();
        await delay(150);

        const macroTextarea = abil.querySelector('textarea.action') || abil.querySelector('textarea');
        if (macroTextarea) {
            const replacedKeys = ['ataque', 'dano', 'damage', 'desc', 'descrição', 'descricao'];
            const extraFields = extractMacroFieldsList(macroTextarea.value)
                .filter(f => !f.isName && !replacedKeys.includes(f.key.toLowerCase()));

            let action = `&{template:default} {{name=${attackData.title}\n}} {{Ataque=[[d20+@{${attackData.atqAttrName}}]]\n}} {{dano=${attackData.damageRaw}\n}}`;
            if (attackData.desc) action += ` {{desc=${attackData.desc}\n}}`;
            extraFields.forEach(f => {
                action += ` {{${f.key}=${f.value}\n}}`;
            });
            updateOriginalInput(macroTextarea, action);
        }

        const saveBtn = abil.querySelector('.saveabil');
        if (saveBtn) saveBtn.click();
        await delay(150);
    }

    if (pinkDaggerNav) pinkDaggerNav.click();
    populateDaggerheartData(doc);
}

// Renomeia a macro de uma carta (ex.: dom_Livro -> dom_Livro de Korvax) para acompanhar o
// nome editado na ficha. Só vale para macros com prefixo de 3 letras; o prefixo é mantido.
// Retorna true se renomeou (a renomeação já redesenha a ficha).
// Soma delta no contador {{Nome=atual/máximo}} da macro (entre 0 e o máximo) e salva.
// Retorna o valor novo, ou null se a macro ou o contador não foram achados.
function updateCardCounterInRoll20(doc, rawName, counterName, delta) {
    // Busca a macro novamente: o Roll20 recria a linha ao salvar e a referência antiga fica solta
    const abil = findAbilityElementByName(doc, rawName);
    const field = abil?.querySelector('textarea, input[name*="action"]');
    if (!field) return null;

    const escapedName = counterName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const counterRegex = new RegExp(`(\\{\\{\\s*${escapedName}\\s*=\\s*)(\\d+)(\\s*/\\s*)(\\d+)(\\s*\\}\\})`, 'i');
    const match = field.value.match(counterRegex);
    if (!match) return null;

    const max = parseInt(match[4], 10);
    const newValue = Math.min(Math.max(parseInt(match[2], 10) + delta, 0), max);
    updateOriginalInput(field, field.value.replace(counterRegex, (all, start, current, slash, maxText, end) => `${start}${newValue}${slash}${maxText}${end}`));
    abil.querySelector('.saveabil')?.click();
    return newValue;
}

// Soma delta na quantidade do item (nunca abaixo de 0) e salva na macro. Devolve o valor novo ou null.
function updateItemQuantityInRoll20(doc, rawName, delta) {
    // Busca a macro novamente: o Roll20 recria a linha ao salvar e a referência antiga fica solta
    const abil = findAbilityElementByName(doc, rawName);
    const field = abil?.querySelector('textarea, input[name*="action"]');
    if (!field) return null;

    const newValue = Math.max(getItemQuantity(field.value) + delta, 0);
    updateOriginalInput(field, setItemQuantityField(field.value, newValue));
    abil.querySelector('.saveabil')?.click();
    return newValue;
}

// Liga/desliga o "Em mãos" do item e salva na macro. Devolve o estado novo ou null.
function toggleItemInHandInRoll20(doc, rawName) {
    const abil = findAbilityElementByName(doc, rawName);
    const field = abil?.querySelector('textarea, input[name*="action"]');
    if (!field) return null;

    const inHand = !isItemInHand(field.value);
    updateOriginalInput(field, setItemInHandField(field.value, inHand));
    abil.querySelector('.saveabil')?.click();
    return inHand;
}

// itemLabel entra no aviso de nome repetido (ex.: "A carta", "A arma")
async function syncCardMacroName(doc, rawName, newCardName, itemLabel = 'A carta') {
    // Prefixos de 3 letras (dom_, wea_...) e o item_
    const prefixMatch = rawName.match(/^(?:item|[a-z]{3})_/i);
    const cardName = String(newCardName || '').replace(/\s+/g, ' ').trim();
    if (!prefixMatch || !cardName || cardName.toLowerCase() === rawName.toLowerCase()) return false;

    const newRawName = prefixMatch[0] + cardName;
    if (newRawName === rawName) return false;

    // Só a capitalização mudou: a "outra" macro com o mesmo nome é ela mesma
    const onlyCaseChanged = newRawName.toLowerCase() === rawName.toLowerCase();
    if (!onlyCaseChanged && abilityExistsInRoll20(doc, newRawName)) {
        alert(`${itemLabel} foi salva, mas a macro continua como "${rawName}" porque já existe outra chamada "${newRawName}".`);
        return false;
    }

    const renamed = await renameAbilityInRoll20(doc, rawName, newRawName);
    if (!renamed) console.error(`Não foi possível renomear a macro "${rawName}" para "${newRawName}".`);
    return true;
}

// ---------------------------------------------------------------------------
// Nomes únicos: nenhuma carta, macro, contador ou atributo pode repetir o nome de outro,
// ignorando o prefixo (dom_Fogo e cla_Fogo contam como o mesmo nome) e maiúsculas.
// Contadores só precisam ser únicos dentro da própria carta e diferentes de cartas, macros e atributos.
// ---------------------------------------------------------------------------
const UNIQUE_NAME_PREFIXES = {
    dom: 'a carta de domínio', vau: 'a carta de domínio (na Reserva)', cla: 'a classe', sub: 'a subclasse',
    esp: 'a habilidade de esperança', anc: 'a ancestralidade', com: 'a comunidade', wea: 'a arma',
    exp: 'a experiência', item: 'o item', hab: 'a habilidade', lvl: 'o patamar', txt: 'o texto', ataque: 'o ataque',
    armor: 'a armadura'
};
const UNIQUE_NAME_PREFIX_REGEX = new RegExp(`^(${Object.keys(UNIQUE_NAME_PREFIXES).join('|')})_`, 'i');

// Atributos internos da extensão, que a pessoa não nomeia
const UNIQUE_NAME_IGNORED_ATTRIBUTES = /^(pinkdagger_|moeda_)/i;

// "por" + "a classe" -> "pela classe"; "de" + "o atributo" -> "do atributo"
function contractUniqueNameLabel(preposition, label) {
    const forms = { por: { a: 'pela', o: 'pelo' }, de: { a: 'da', o: 'do' } };
    const match = label.match(/^([ao]) /);
    return match ? `${forms[preposition][match[1]]} ${label.slice(2)}` : `${preposition} ${label}`;
}

function normalizeUniqueName(name) {
    return String(name ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// "dom_Fogo" -> { base: "fogo", label: 'a carta de domínio "Fogo"' }
function describeMacroName(fullName) {
    const match = fullName.match(UNIQUE_NAME_PREFIX_REGEX);
    const display = (match ? fullName.slice(match[0].length) : fullName).replace(/\s+/g, ' ').trim();
    const kind = match ? UNIQUE_NAME_PREFIXES[match[1].toLowerCase()] : 'a macro';
    return { base: normalizeUniqueName(display), label: `${kind} "${display}"` };
}

// O nome de uma macro e os contadores dela. owner padrão: o nome completo da macro.
function getMacroUniqueNameEntries(fullName, macro, owner = fullName.toLowerCase()) {
    const { base, label } = describeMacroName(fullName);
    const entries = base ? [{ type: 'macro', base, label, owner }] : [];
    getCardCounters(macro).forEach(counter => entries.push({
        type: 'counter',
        base: normalizeUniqueName(counter.name),
        label: `o contador "${counter.name}" ${contractUniqueNameLabel('de', label)}`,
        owner
    }));
    return entries;
}

// Entrada da lista de nomes: type 'macro' | 'counter' | 'attr'; owner identifica a carta dona
// (o nome completo da macro), para a própria carta não contar como repetida ao ser editada
function getSheetUniqueNameEntries(doc) {
    const entries = [];
    doc.querySelectorAll('.attributesabilities .abilities .abil').forEach(abil => {
        const fullName = abil.querySelector('.abilname')?.innerText?.trim() || abil.querySelector('.abilname input')?.value?.trim() || '';
        if (!fullName || fullName.startsWith('=====')) return;
        entries.push(...getMacroUniqueNameEntries(fullName, abil.querySelector('textarea, input[name*="action"]')?.value || ''));
    });
    doc.querySelectorAll('.attributesabilities .attributes .attrib').forEach(attr => {
        const name = attr.querySelector('.attrname')?.innerText?.trim() || attr.querySelector('.attrname input')?.value?.trim() || '';
        if (!name || UNIQUE_NAME_IGNORED_ATTRIBUTES.test(name)) return;
        entries.push({ type: 'attr', base: normalizeUniqueName(name), label: `o atributo "${name}"`, owner: `attr:${name.toLowerCase()}` });
    });
    return entries;
}

// Devolve a mensagem de nome repetido ou '' se estiver livre.
// isCounter: contadores não se comparam com contadores de outras cartas.
function findUniqueNameConflict(entries, name, { ignoreOwners = [], isCounter = false } = {}) {
    const base = normalizeUniqueName(name);
    if (!base) return '';
    const ignored = ignoreOwners.map(o => String(o).toLowerCase());
    const hit = entries.find(entry => entry.base === base
        && !ignored.includes(entry.owner)
        && !(isCounter && entry.type === 'counter'));
    return hit ? `O nome "${String(name).trim()}" já é usado ${contractUniqueNameLabel('por', hit.label)}. Escolha outro nome.` : '';
}

// Confere nomes que ainda vão ser criados (Criar Personagem, Subir de Nível): cada um contra os
// fixos (a ficha) e contra os outros pendentes de outra carta. Devolve a primeira mensagem ou ''.
function findPendingUniqueNameProblem(fixedEntries, pendingEntries) {
    for (const entry of pendingEntries) {
        const others = [...fixedEntries, ...pendingEntries.filter(other => other.owner !== entry.owner)];
        const isCounter = entry.type === 'counter';
        const hit = others.find(other => other.base === entry.base && !(isCounter && other.type === 'counter'));
        if (hit) return `${entry.label.charAt(0).toUpperCase()}${entry.label.slice(1)} tem o mesmo nome ${contractUniqueNameLabel('de', hit.label)}. Troque um dos dois.`;
    }
    return '';
}

// Confere o nome de uma carta e dos contadores dela antes de salvar. fieldNames: os outros campos da
// carta (efeitos, Nível, Custo...), que não podem ter o nome de um contador. extraEntries: nomes que ainda
// não estão na ficha (cartas do Criar Personagem ou do Subir de Nível). Devolve a mensagem ou ''.
function checkCardUniqueNames(doc, { rawName = '', newName = '', counters = [], fieldNames = [], extraEntries = [] }) {
    const entries = [...getSheetUniqueNameEntries(doc), ...extraEntries];
    const ignoreOwners = rawName ? [rawName] : [];
    // Nome que não mudou não é conferido: fichas antigas podem já ter repetidos, e editar outra coisa
    // da carta (dano, descrição...) não deve ser bloqueado por isso
    const nameChanged = !rawName || describeMacroName(rawName).base !== normalizeUniqueName(newName);
    const nameProblem = newName && nameChanged ? findUniqueNameConflict(entries, newName, { ignoreOwners }) : '';
    if (nameProblem) return nameProblem;

    const seen = new Set();
    const cardBase = normalizeUniqueName(newName);
    const fieldBases = new Set(fieldNames.map(normalizeUniqueName).filter(Boolean));
    for (const counter of counters) {
        const base = normalizeUniqueName(counter.name);
        if (!base) continue;
        if (seen.has(base)) return `Há dois contadores chamados "${counter.name}" nesta carta. Use nomes diferentes.`;
        seen.add(base);
        if (base === cardBase) return `O contador "${counter.name}" tem o mesmo nome da carta. Escolha outro nome.`;
        if (fieldBases.has(base)) return `O contador "${counter.name}" tem o mesmo nome de um campo da carta. Escolha outro nome.`;
        const problem = findUniqueNameConflict(entries, counter.name, { ignoreOwners, isCounter: true });
        if (problem) return problem;
    }
    return '';
}

// Pede um nome até ele estar livre (ou a pessoa cancelar). Devolve o nome ou null.
function promptUniqueName(doc, message, { extraEntries = [], defaultValue = '' } = {}) {
    let value = defaultValue;
    while (true) {
        const answer = prompt(message, value);
        if (answer === null) return null;
        const name = answer.replace(/\s+/g, ' ').trim();
        if (!name) return null;
        const problem = findUniqueNameConflict([...getSheetUniqueNameEntries(doc), ...extraEntries], name);
        if (!problem) return name;
        alert(problem);
        value = name;
    }
}

function abilityExistsInRoll20(doc, abilName) {
    const target = abilName.trim().toLowerCase();
    return Array.from(doc.querySelectorAll('.attributesabilities .abilities .abil')).some(abil => {
        const name = abil.querySelector('.abilname')?.innerText?.trim() || (abil.querySelector('.abilname input')?.value?.trim() || '');
        return name.toLowerCase() === target;
    });
}

// Executa o macro; se ele ainda não existir na aba nativa, cria antes de executar
async function ensureMacroAndTrigger(doc, abilName, abilAction) {
    if (!abilityExistsInRoll20(doc, abilName)) {
        const navTabs = doc.querySelector('.nav.nav-tabs');
        const attrTabNav = navTabs?.querySelector('a[data-tab="attributesabilities"]');
        const pinkDaggerNav = navTabs?.querySelector('a[data-tab="daggerheart"]');
        const addAbilBtn = doc.querySelector('.attributesabilities .addabil') || doc.querySelector('.addabil');
        if (!attrTabNav || !addAbilBtn) return;

        attrTabNav.click();
        await delay(150);
        addAbilBtn.click();
        await delay(200);

        const abils = doc.querySelectorAll('.attributesabilities .abilities .abil');
        const newAbil = abils[abils.length - 1];
        if (newAbil) {
            const editBtn = newAbil.querySelector('.editabil');
            if (editBtn) editBtn.click();
            await delay(150);

            const nameInput = newAbil.querySelector('.abilname input') || newAbil.querySelector('input.abilname');
            const macroTextarea = newAbil.querySelector('textarea.action') || newAbil.querySelector('textarea');

            if (nameInput) {
                nameInput.value = abilName;
                nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
            }
            if (macroTextarea) {
                macroTextarea.value = abilAction;
                macroTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                macroTextarea.dispatchEvent(new Event('change', { bubbles: true }));
                macroTextarea.dispatchEvent(new Event('blur', { bubbles: true }));
            }

            const saveBtn = newAbil.querySelector('.saveabil');
            if (saveBtn) saveBtn.click();
            await delay(200);
        }

        if (pinkDaggerNav) pinkDaggerNav.click();
        await delay(150);
    }

    triggerRollForAbilityName(doc, abilName);
}

async function importNpcBatchToRoll20(doc, parsedData, onProgress) {
    const navTabs = doc.querySelector('.nav.nav-tabs');
    if (!navTabs) return;

    const attrTabNav = navTabs.querySelector('a[data-tab="attributesabilities"]');
    const pinkDaggerNav = navTabs.querySelector('a[data-tab="daggerheart"]');
    if (!attrTabNav) return;

    // Atualiza o nome do personagem se detectado no livro
    if (parsedData.name) {
        const charNameInput = doc.querySelector('input.name');
        if (charNameInput && (!charNameInput.value || charNameInput.value.trim() === '' || charNameInput.value.trim().toLowerCase() === 'personagem sem nome')) {
            charNameInput.value = parsedData.name;
            charNameInput.dispatchEvent(new Event('input', { bubbles: true }));
            charNameInput.dispatchEvent(new Event('change', { bubbles: true }));
            charNameInput.dispatchEvent(new Event('blur', { bubbles: true }));
        }
    }

    if (onProgress) onProgress('Acessando dados no Roll20...');
    attrTabNav.click();
    await delay(200);

    // Lista de atributos a criar
    const attributesToCreate = [
        { name: 'pinkdagger_npc', current: '1', hasMax: false },
        { name: 'Tipo', current: parsedData.tipo || 'Solo', hasMax: false },
        { name: 'Tier', current: parsedData.tier || '1', hasMax: false },
        { name: 'Flavor', current: parsedData.flavor || '', hasMax: false },
        { name: 'Motiv_Tatic', current: parsedData.motiv_tatic || '', hasMax: false },
        { name: 'Dificuldade', current: parsedData.dificuldade || '10', hasMax: false },
        // "19/33" fica separado: menor no atual, maior no máximo
        (() => {
            const thresholds = splitNpcThresholds(parsedData.limiares || 'Nenhum');
            return { name: 'Limiares', current: thresholds.current, max: thresholds.max, hasMax: thresholds.max !== null };
        })(),
        { name: 'Vida', current: parsedData.vida || '1', max: parsedData.vida || '1', hasMax: true },
        { name: 'Fadiga', current: parsedData.fadiga || '1', max: parsedData.fadiga || '1', hasMax: true },
        { name: 'Atq', current: parsedData.atq || '0', hasMax: false },
        { name: 'Nome_Ataque', current: parsedData.nome_ataque || 'Ataque', hasMax: false },
        { name: 'Alcance', current: parsedData.alcance || 'corpo a corpo', hasMax: false },
        { name: 'Dano', current: parsedData.dano || '1d6', hasMax: false },
        { name: 'Tipo_Dano', current: parsedData.tipo_dano || 'fís', hasMax: false }
    ];

    // Se limiares vier no formato 29/55, também grava limiar-menor e limiar-maior para compatibilidade
    if (parsedData.limiares && parsedData.limiares.includes('/')) {
        const parts = parsedData.limiares.split('/');
        attributesToCreate.push({ name: 'Limiar-Menor', current: parts[0].trim(), hasMax: false });
        attributesToCreate.push({ name: 'Limiar-Maior', current: parts[1].trim(), hasMax: false });
    }

    // 1. Criar atributos
    for (let i = 0; i < attributesToCreate.length; i++) {
        const attr = attributesToCreate[i];
        if (onProgress) onProgress(`Cadastrando atributo ${attr.name} (${i + 1}/${attributesToCreate.length})...`);

        const addAttribBtn = doc.querySelector('.attributesabilities .addattrib') || doc.querySelector('.addattrib');
        if (!addAttribBtn) continue;
        addAttribBtn.click();
        await delay(120);

        const attribs = doc.querySelectorAll('.attributesabilities .attributes .attrib');
        const newAttrib = attribs[attribs.length - 1];
        if (newAttrib) {
            const nameInput = newAttrib.querySelector('.attrname input') || newAttrib.querySelector('.attrname');
            const currentInput = newAttrib.querySelector('.current input');
            const maxInput = newAttrib.querySelector('.max input');

            if (nameInput) {
                if (nameInput.tagName.toLowerCase() === 'input') nameInput.value = attr.name;
                else nameInput.innerText = attr.name;
                nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
            }
            if (currentInput) {
                currentInput.value = attr.current;
                currentInput.dispatchEvent(new Event('input', { bubbles: true }));
                currentInput.dispatchEvent(new Event('change', { bubbles: true }));
                currentInput.dispatchEvent(new Event('blur', { bubbles: true }));
            }
            if (maxInput && attr.hasMax) {
                maxInput.value = attr.max || attr.current;
                maxInput.dispatchEvent(new Event('input', { bubbles: true }));
                maxInput.dispatchEvent(new Event('change', { bubbles: true }));
                maxInput.dispatchEvent(new Event('blur', { bubbles: true }));
            }
        }
    }

    // 2. Lista de macros a criar
    const abilitiesToCreate = [];

    // Macro de Ataque
    abilitiesToCreate.push({
        name: 'Ataque',
        action: `&{template:default} {{name=@{nome_ataque}\n}} {{Ataque=[[d20+@{atq}]]\n}} {{Alcance=@{alcance}\n}} {{Dano=[[@{dano}]] @{tipo_dano}\n}}`
    });

    // Macros de Experiências
    if (parsedData.experiencias && parsedData.experiencias.length > 0) {
        parsedData.experiencias.forEach(exp => {
            abilitiesToCreate.push({
                name: `exp_${exp.name}`,
                action: `&{template:default} {{name=${exp.name}\n}} {{Modificador=${exp.mod}\n}}`
            });
        });
    }

    // Macros de Habilidades
    if (parsedData.habilidades && parsedData.habilidades.length > 0) {
        parsedData.habilidades.forEach(hab => {
            abilitiesToCreate.push({
                name: `hab_${hab.name}`,
                action: `&{template:default} {{name=${hab.name}\n}} {{Efeito=${hab.desc}\n}}`
            });
        });
    }

    // Criar macros
    for (let i = 0; i < abilitiesToCreate.length; i++) {
        const abil = abilitiesToCreate[i];
        if (onProgress) onProgress(`Cadastrando macro ${abil.name} (${i + 1}/${abilitiesToCreate.length})...`);

        const addAbilBtn = doc.querySelector('.attributesabilities .addabil') || doc.querySelector('.addabil');
        if (!addAbilBtn) continue;
        addAbilBtn.click();
        await delay(150);

        const abils = doc.querySelectorAll('.attributesabilities .abilities .abil');
        const newAbil = abils[abils.length - 1];
        if (newAbil) {
            const editBtn = newAbil.querySelector('.editabil');
            if (editBtn) editBtn.click();
            await delay(120);

            const nameInput = newAbil.querySelector('.abilname input') || newAbil.querySelector('input.abilname');
            const macroTextarea = newAbil.querySelector('textarea.action') || newAbil.querySelector('textarea');

            if (nameInput) {
                nameInput.value = abil.name;
                nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                nameInput.dispatchEvent(new Event('blur', { bubbles: true }));
            }
            if (macroTextarea) {
                macroTextarea.value = abil.action;
                macroTextarea.dispatchEvent(new Event('input', { bubbles: true }));
                macroTextarea.dispatchEvent(new Event('change', { bubbles: true }));
                macroTextarea.dispatchEvent(new Event('blur', { bubbles: true }));
            }

            const saveBtn = newAbil.querySelector('.saveabil');
            if (saveBtn) saveBtn.click();
            await delay(120);
        }
    }

    if (onProgress) onProgress('Finalizando importação...');
    await delay(250);
    if (pinkDaggerNav) pinkDaggerNav.click();
    populateDaggerheartData(doc);
}

