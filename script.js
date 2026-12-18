'use strict';

function initGrid() {
  const engine = window.SkuEngine;
  const input = document.getElementById('sku-paste');
  const output = document.getElementById('grid-output');
  const errors = document.getElementById('sku-errors');
  const detectButton = document.getElementById('detect-button');
  const exportButton = document.getElementById('export-csv-button');
  const sourceStatus = document.getElementById('source-status');
  const addAttributeElement = document.getElementById('add-attribute-select');
  const addOptionElement = document.getElementById('add-attribute-option-select');
  const addAttributeButton = document.getElementById('add-attribute-button');
  const deleteAttributeElement = document.getElementById('delete-attribute-select');
  const deleteOptionElement = document.getElementById('delete-attribute-option-select');
  const deleteAttributeButton = document.getElementById('delete-attribute-button');
  let addAttributeSelect;
  let addOptionSelect;
  let deleteAttributeSelect;
  let deleteOptionSelect;
  let activeDropdown = null;
  let indexes = null;
  let state = null;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function codeLabel(code) {
    const resolution = indexes.resolutionIndex.get(code);
    const option = resolution && resolution.option;
    if (option) return `${option.value} (${code})`;
    const history = indexes.optionCodeIndex.get(code);
    return history ? `${history[0].value} (${code})` : code;
  }

  function comparison(oldValue, newValue) {
    if (oldValue === newValue) return null;
    const node = el('div', 'change-comparison', `${oldValue} > ${newValue}`);
    node.setAttribute('aria-label', `Original ${oldValue}; changed to ${newValue}`);
    return node;
  }

  function createSearchableDropdown(nativeSelect, label, onChange, cls, clearable, multiSelect) {
    const id = nativeSelect && nativeSelect.id
      ? nativeSelect.id
      : `searchable-select-${createSearchableDropdown.nextId++}`;
    const wrapper = el('div', `searchable-select${clearable ? ' clearable' : ''}`);
    const inputControl = el('input', `searchable-input ${cls || (nativeSelect && nativeSelect.className) || ''}`);
    inputControl.type = 'text';
    inputControl.id = nativeSelect ? nativeSelect.id : id;
    inputControl.setAttribute('role', 'combobox');
    inputControl.setAttribute('aria-label', label);
    inputControl.setAttribute('aria-autocomplete', 'list');
    inputControl.setAttribute('aria-haspopup', 'listbox');
    inputControl.autocomplete = 'off';

    const clearButton = clearable ? el('button', 'searchable-clear', '\u00d7') : null;
    if (clearButton) {
      clearButton.type = 'button';
      clearButton.setAttribute('aria-label', `Clear ${label}`);
      clearButton.title = `Clear ${label}`;
    }

    const list = el('div', 'searchable-options');
    list.id = `${id}-listbox`;
    list.setAttribute('role', 'listbox');
    if (multiSelect) list.setAttribute('aria-multiselectable', 'true');
    list.hidden = true;
    inputControl.setAttribute('aria-controls', list.id);
    wrapper.append(inputControl);
    if (clearButton) wrapper.append(clearButton);
    wrapper.append(list);

    let items = nativeSelect
      ? [...nativeSelect.options]
        .filter(option => !option.hidden && !option.disabled)
        .map(option => ({ value:option.value, label:option.textContent, title:option.title }))
      : [];
    let value = multiSelect ? [] : nativeSelect ? nativeSelect.value : '';
    let placeholder = `Search ${label.toLowerCase()}...`;
    let disabled = Boolean(nativeSelect && nativeSelect.disabled);
    let open = false;
    let activeIndex = -1;
    let visibleItems = [];
    let dropdown;

    function selectedValues() {
      return Array.isArray(value) ? value : value ? [value] : [];
    }

    function restoreDisplay() {
      const selected = items.filter(item => selectedValues().includes(item.value));
      const displayValue = selected.map(item => item.label).join(', ');
      inputControl.value = displayValue;
      inputControl.placeholder = displayValue ? '' : placeholder;
      inputControl.title = displayValue;
      if (clearButton) clearButton.hidden = !selected.length || disabled;
    }

    function clearSelection() {
      const previousValue = value;
      value = multiSelect
        ? []
        : items.some(item => item.value === 'default') ? 'default' : '';
      closeOptions(false);
      restoreDisplay();
      if (multiSelect ? previousValue.length > 0 : previousValue !== value) onChange(value);
    }

    function chooseOption(item) {
      if (multiSelect) {
        const selected = selectedValues();
        value = selected.includes(item.value)
          ? selected.filter(selectedValue => selectedValue !== item.value)
          : [...selected, item.value];
        if (clearButton) clearButton.hidden = value.length === 0 || disabled;
        onChange(value);
        renderOptions();
        return;
      }
      const previousValue = value;
      value = item.value;
      closeOptions(true);
      if (previousValue !== value) onChange(value);
    }

    function renderOptions() {
      list.replaceChildren();
      activeIndex = -1;
      const query = inputControl.value.trim().toLocaleLowerCase();
      const matches = items.filter(item =>
        `${item.label} ${item.value} ${item.title || ''}`.toLocaleLowerCase().includes(query));
      visibleItems = matches;
      if (!matches.length) {
        list.append(el('div', 'searchable-hint', 'No matching options.'));
        return;
      }
      visibleItems.forEach((item, index) => {
        const option = el('div', 'searchable-option', item.label);
        option.id = `${list.id}-option-${index}`;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(selectedValues().includes(item.value)));
        if (item.title) option.title = item.title;
        option.addEventListener('mousedown', event => event.preventDefault());
        option.addEventListener('click', () => chooseOption(item));
        list.append(option);
      });
    }

    function positionOptions() {
      const rect = inputControl.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16);
      const height = Math.min(260, window.innerHeight - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      let top = rect.bottom + 4;
      if (top + height > window.innerHeight && rect.top - height - 4 >= 8) {
        top = rect.top - height - 4;
      }
      list.style.left = `${left}px`;
      list.style.top = `${top}px`;
      list.style.width = `${width}px`;
      list.style.maxHeight = `${height}px`;
    }

    function showOptions() {
      if (disabled) return;
      if (activeDropdown && activeDropdown !== dropdown) activeDropdown.closeOptions(true);
      open = true;
      inputControl.value = '';
      inputControl.placeholder = `Search ${label.toLowerCase()}...`;
      list.hidden = false;
      inputControl.setAttribute('aria-expanded', 'true');
      activeDropdown = dropdown;
      document.body.append(list);
      positionOptions();
      renderOptions();
    }

    function closeOptions(restore) {
      open = false;
      list.hidden = true;
      wrapper.append(list);
      if (activeDropdown === dropdown) activeDropdown = null;
      inputControl.setAttribute('aria-expanded', 'false');
      inputControl.removeAttribute('aria-activedescendant');
      if (restore) restoreDisplay();
    }

    function setActiveOption(index) {
      const options = list.querySelectorAll('[role="option"]');
      if (!options.length) return;
      activeIndex = Math.max(0, Math.min(index, options.length - 1));
      options.forEach((option, optionIndex) => {
        option.classList.toggle('active', optionIndex === activeIndex);
      });
      const activeOption = options[activeIndex];
      inputControl.setAttribute('aria-activedescendant', activeOption.id);
      activeOption.scrollIntoView({ block:'nearest' });
    }

    inputControl.setAttribute('aria-expanded', 'false');
    inputControl.disabled = disabled;
    inputControl.addEventListener('focus', () => {
      if (!open) showOptions();
    });
    inputControl.addEventListener('click', () => {
      if (!open) showOptions();
    });
    inputControl.addEventListener('input', () => {
      if (!open) {
        open = true;
        list.hidden = false;
        inputControl.setAttribute('aria-expanded', 'true');
      }
      renderOptions();
    });
    inputControl.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!open) showOptions();
        setActiveOption(activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!open) showOptions();
        setActiveOption(activeIndex < 0 ? visibleItems.length - 1 : activeIndex - 1);
      } else if (event.key === 'Enter' && open && activeIndex >= 0) {
        event.preventDefault();
        const option = visibleItems[activeIndex];
        if (option) chooseOption(option);
      } else if (event.key === 'Escape' && open) {
        event.preventDefault();
        closeOptions(true);
      }
    });
    inputControl.addEventListener('blur', () => closeOptions(true));
    if (clearButton) {
      clearButton.addEventListener('mousedown', event => event.preventDefault());
      clearButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        clearSelection();
      });
    }
    if (nativeSelect) nativeSelect.replaceWith(wrapper);
    restoreDisplay();

    dropdown = {
      element:wrapper,
      list,
      reposition:positionOptions,
      closeOptions,
      get value() { return value; },
      set value(nextValue) {
        value = multiSelect
          ? Array.isArray(nextValue) ? nextValue : nextValue ? [nextValue] : []
          : nextValue;
        restoreDisplay();
      },
      get disabled() { return disabled; },
      set disabled(nextDisabled) {
        disabled = Boolean(nextDisabled);
        inputControl.disabled = disabled;
        wrapper.classList.toggle('disabled', disabled);
        if (disabled) closeOptions(true);
      },
      setItems(nextItems, nextPlaceholder, valuePlaceholder) {
        const currentValue = value;
        items = [];
        if (nextPlaceholder && !valuePlaceholder) {
          items.push({ value:'default', label:nextPlaceholder });
        }
        items.push(...nextItems);
        placeholder = valuePlaceholder ? nextPlaceholder : `Search ${label.toLowerCase()}...`;
        value = multiSelect
          ? currentValue.filter(selectedValue => items.some(item => item.value === selectedValue))
          : items.some(item => item.value === currentValue)
            ? currentValue
            : valuePlaceholder ? '' : items.length ? items[0].value : '';
        restoreDisplay();
        closeOptions(false);
      }
    };
    return dropdown;
  }
  createSearchableDropdown.nextId = 1;
  window.addEventListener('scroll', () => {
    if (activeDropdown) activeDropdown.reposition();
  }, true);
  window.addEventListener('resize', () => {
    if (activeDropdown) activeDropdown.reposition();
  });

  addAttributeSelect = createSearchableDropdown(addAttributeElement, 'Attribute to add', refreshAddOptionOptions, null, true);
  addOptionSelect = createSearchableDropdown(addOptionElement, 'Option value to add', updateActionButtons, null, true);
  deleteAttributeSelect = createSearchableDropdown(deleteAttributeElement, 'Attribute to delete', refreshDeleteOptionOptions, null, true);
  deleteOptionSelect = createSearchableDropdown(deleteOptionElement, 'Option values to delete', updateActionButtons, null, true, true);

  function select(items, value, label, onChange, cls) {
    const control = createSearchableDropdown(null, label, onChange, cls);
    control.setItems(items);
    control.value = value;
    return control.element;
  }

  function reorientGroup(group) {
    const orientation = engine.getGridOrientation(group.attributesByPosition);
    group.rowPosition = orientation.rowPosition;
    group.columnPosition = orientation.columnPosition;
    group.rowAttribute = group.rowPosition == null ? null : group.attributesByPosition[group.rowPosition];
    group.columnAttribute = group.columnPosition == null ? null : group.attributesByPosition[group.columnPosition];
    group.rowValues = group.rowPosition == null ? [null] : group.valuesByPosition[group.rowPosition];
    group.columnValues = group.columnPosition == null ? [] : group.valuesByPosition[group.columnPosition];
  }

  function populateSelect(control, placeholder, items, valuePlaceholder) {
    control.setItems(items, placeholder, valuePlaceholder);
  }

  function showActionMessage(message) {
    errors.textContent = message;
    errors.hidden = !message;
  }

  function getExportRows() {
    if (!state) return [];
    const rows = [];
    const seen = new Set();
    const addRow = (newSku, oldSku) => {
      if (!newSku || !oldSku || newSku.toUpperCase() === oldSku.toUpperCase()) return;
      const key = `${newSku}\u0000${oldSku}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({ new_sku:newSku, transfer_sku:oldSku, scope:'Create' });
    };
    for (const group of state.groups) {
      group.rowValues.forEach((rowCode, rowIndex) => {
        const columns = group.columnAttribute ? group.columnValues : [null];
        columns.forEach((columnCode, columnIndex) => {
          const cell = getCellState(group, rowIndex, columnIndex);
          addRow(cell.generated.sku, cell.original);
        });
      });
    }
    for (const item of state.items) {
      if (item.proposedSku) addRow(item.proposedSku, item.originalSku.trim());
    }
    return rows;
  }

  function updateExportButton() {
    const currentInput = Boolean(state && state.detectedInput === input.value);
    exportButton.disabled = !indexes || !currentInput || getExportRows().length === 0;
  }

  function updateActionButtons() {
    const canApply = Boolean(indexes && state && !state.hasGridEdits && state.detectedInput === input.value);
    const deleteOptionSelected = Array.isArray(deleteOptionSelect.value)
      ? deleteOptionSelect.value.length > 0
      : Boolean(deleteOptionSelect.value);
    addAttributeButton.disabled = !canApply || addAttributeSelect.value === 'default' || !addOptionSelect.value;
    deleteAttributeButton.disabled = !canApply || deleteAttributeSelect.value === 'default' || !deleteOptionSelected;
  }

  function refreshAddAttributeOptions() {
    const attributes = [...indexes.activeOptionIndex.keys()].sort((a, b) => a.localeCompare(b));
    populateSelect(addAttributeSelect, 'Choose attribute', attributes.map(attribute => ({
      value:attribute, label:attribute
    })), false);
    populateSelect(addOptionSelect, 'Choose value', [], true);
    addAttributeSelect.disabled = attributes.length === 0;
    addOptionSelect.disabled = true;
    updateActionButtons();
  }

  function refreshAddOptionOptions() {
    const attribute = addAttributeSelect.value;
    const options = attribute === 'default' ? [] : engine.getActiveOptions(indexes, attribute)
      .map(option => ({ value:option.code, label:`${option.value} (${option.code})` }));
    populateSelect(addOptionSelect, 'Choose value', options, true);
    addOptionSelect.disabled = options.length === 0;
    updateActionButtons();
  }

  function refreshDeleteAttributeOptions(preferredAttribute) {
    const selectedAttribute = preferredAttribute || deleteAttributeSelect.value;
    const optionsByAttribute = getDeleteOptionsByAttribute();
    const attributes = [...optionsByAttribute.keys()].sort((a, b) => a.localeCompare(b));
    populateSelect(deleteAttributeSelect, 'Choose attribute', attributes.map(attribute => ({
      value:attribute, label:attribute
    })), false);
    if (attributes.includes(selectedAttribute)) deleteAttributeSelect.value = selectedAttribute;
    deleteAttributeSelect.disabled = attributes.length === 0;
    refreshDeleteOptionOptions();
  }

  function getDeleteOptionsByAttribute() {
    const optionsByAttribute = new Map();
    const addOption = (attribute, optionCode, optionValue) => {
      if (!optionsByAttribute.has(attribute)) optionsByAttribute.set(attribute, new Map());
      optionsByAttribute.get(attribute).set(optionCode, { attribute, optionCode, optionValue });
    };
    if (state) {
      for (const item of state.items) {
        for (const option of item.options) {
          addOption(option.attribute, option.optionCode, option.optionValue);
        }
      }
      for (const group of state.groups || []) {
        group.attributesByPosition.forEach((attribute, position) => {
          for (const code of group.valuesByPosition[position]) {
            const resolution = indexes.resolutionIndex.get(code);
            const definitions = indexes.optionCodeIndex.get(code);
            const option = resolution && resolution.option || definitions && definitions[0];
            addOption(attribute, code, option ? option.value : code);
          }
        });
      }
    }
    return optionsByAttribute;
  }

  function refreshDeleteOptionOptions() {
    const attribute = deleteAttributeSelect.value;
    const optionsByAttribute = getDeleteOptionsByAttribute();
    const values = attribute === 'default' ? [] : [...(optionsByAttribute.get(attribute) || new Map()).values()]
        .sort((a, b) => a.optionValue.localeCompare(b.optionValue, undefined, { numeric:true }))
        .map(option => ({ value:option.optionCode, label:`${option.optionValue} (${option.optionCode})` }));
    populateSelect(deleteOptionSelect, 'Choose values', values, true);
    deleteOptionSelect.disabled = values.length === 0;
    updateActionButtons();
  }

  function attrSelect(group, axis, label) {
    const current = axis === 'row' ? group.rowAttribute : group.columnAttribute;
    const position = axis === 'row' ? group.rowPosition : group.columnPosition;
    const otherPosition = axis === 'row' ? group.columnPosition : group.rowPosition;
    const otherAttribute = otherPosition == null ? null : group.attributesByPosition[otherPosition];
    const initial = group.skuOptionOrder[position].attribute;
    const attrs = [...new Set([...indexes.activeOptionIndex.keys(), current])]
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    const wrap = el('div', 'attr-wrap');
    wrap.append(select(attrs.map(attribute => ({ value:attribute, label:attribute })), current, label, value => {
      if (value === otherAttribute && otherPosition != null) {
        [group.attributesByPosition[position], group.attributesByPosition[otherPosition]] =
          [group.attributesByPosition[otherPosition], group.attributesByPosition[position]];
      } else {
        group.attributesByPosition[position] = value;
      }
      reorientGroup(group);
      state.hasGridEdits = true;
      updateActionButtons();
      render();
    }, 'attr'));
    const change = comparison(initial, current);
    if (change) wrap.append(change);
    return wrap;
  }

  function updateAxisOption(group, axis, position, code) {
    const values = axis === 'row' ? group.rowValues : group.columnValues;
    if (!engine.isUniqueAxisOption(values, position, code)) {
      render();
      showActionMessage(`${codeLabel(code)} is already used by another ${axis} option.`);
      return;
    }
    values[position] = code;
    state.hasGridEdits = true;
    updateActionButtons();
    render();
  }

  function optionSelect(attribute, code, initialCode, label, axisValues, axisPosition, onChange) {
    const wrap = el('div', 'option-wrap');
    const controlWrap = el('div', 'option-control');
    const activeOptions = engine.getActiveOptions(indexes, attribute)
      .filter(option => option.code === code ||
        engine.isUniqueAxisOption(axisValues, axisPosition, option.code));
    const options = activeOptions.map(option => ({ value:option.code, label:option.value, title:option.code }));
    const resolution = indexes.resolutionIndex.get(code);
    const resolved = resolution && resolution.option;
    const isValid = Boolean(resolved && !resolution.conflict &&
      resolved.status === 'ACTIVE' && resolved.attribute === attribute);
    if (!isValid) options.unshift({
      value:code,
      label:resolved ? `${resolved.value} (${resolved.status.toLowerCase()})` : `${code} (unresolved)`
    });
    controlWrap.append(select(options, code, label, onChange));
    if (!isValid) {
      const warning = el('span', 'warn-icon', '\u26a0');
      warning.title = resolution && resolution.conflict
        ? `Conflicting definitions exist for ${code}`
        : resolved && resolved.status !== 'ACTIVE'
          ? `${code} is ${resolved.status.toLowerCase()}`
          : `Select a valid ${attribute} option`;
      warning.setAttribute('aria-label', warning.title);
      controlWrap.append(warning);
    }
    wrap.append(controlWrap);
    const change = comparison(codeLabel(initialCode), codeLabel(code));
    if (change) wrap.append(change);
    return wrap;
  }

  function optionsForCell(group, rowIndex, columnIndex, initial) {
    const codes = [];
    const attributes = [];
    if (group.rowPosition != null) {
      const position = group.rowPosition;
      codes[position] = initial ? group.initialValues[position][rowIndex] : group.rowValues[rowIndex];
      attributes[position] = initial ? group.skuOptionOrder[position].attribute : group.rowAttribute;
    }
    if (group.columnPosition != null) {
      const position = group.columnPosition;
      codes[position] = initial ? group.initialValues[position][columnIndex] : group.columnValues[columnIndex];
      attributes[position] = initial ? group.skuOptionOrder[position].attribute : group.columnAttribute;
    }
    return codes.map((optionCode, position) => ({ optionCode, attribute:attributes[position] }));
  }

  function cellKey(options) {
    return options.map(option => option.optionCode).join('|');
  }

  function getCellState(group, rowIndex, columnIndex) {
    const initialOptionsByDimension = optionsForCell(group, rowIndex, columnIndex, true);
    const currentOptionsByDimension = optionsForCell(group, rowIndex, columnIndex, false);
    const originalEntry = group.originals.get(cellKey(initialOptionsByDimension));
    const dimensionOrder = originalEntry
      ? originalEntry.dimensionOrder
      : group.skuOptionOrder.map((_, position) => position);
    const initialOptions = dimensionOrder.map(position => initialOptionsByDimension[position]);
    const currentOptions = dimensionOrder.map(position => currentOptionsByDimension[position]);
    const original = originalEntry ? originalEntry.sku : null;
    const baseline = engine.generateSKU(group.masterCode, initialOptions, {
      skuType:group.skuType,
      attributeOrder:initialOptions.map(option => option.attribute),
      indexes
    });
    const currentAttributes = currentOptions.map(option => option.attribute);
    const selectionChanged = currentOptions.some((option, position) =>
      option.optionCode !== initialOptions[position].optionCode ||
      option.attribute !== initialOptions[position].attribute);
    const generated = engine.generateSKU(group.masterCode, currentOptions, {
      skuType:group.skuType,
      attributeOrder:currentAttributes,
      indexes
    });
    const changed = selectionChanged || Boolean(original && generated.sku &&
      generated.sku.toUpperCase() !== original.toUpperCase());
    return { initialOptions, currentOptions, original, baseline, changed, generated };
  }

  function groupItems(items) {
    const groups = new Map();
    for (const item of items) {
      if (!['VALID', 'INACTIVE_OPTION'].includes(item.validationStatus) ||
          !['SINGLE_ATTRIBUTE', 'TWO_ATTRIBUTES'].includes(item.skuType)) continue;
      const sortedAttributes = item.options.map(option => option.attribute)
        .sort((a, b) => a.localeCompare(b));
      const orientation = engine.getGridOrientation(sortedAttributes);
      const dimensionAttributes = [orientation.rowPosition, orientation.columnPosition]
        .filter(position => position != null)
        .map(position => sortedAttributes[position]);
      const key = JSON.stringify([item.masterCode, item.skuType, dimensionAttributes]);
      if (!groups.has(key)) {
        groups.set(key, {
          masterCode:item.masterCode,
          skuType:item.skuType,
          skuOptionOrder:dimensionAttributes.map(attribute => ({ attribute })),
          attributesByPosition:dimensionAttributes.slice(),
          rowPosition:null,
          columnPosition:null,
          rowAttribute:null,
          columnAttribute:null,
          initialValues:dimensionAttributes.map(() => []),
          valuesByPosition:[],
          rowValues:[],
          columnValues:[],
          originals:new Map()
        });
      }
      const group = groups.get(key);
      const positionsByAttribute = new Map();
      group.skuOptionOrder.forEach((option, position) => {
        if (!positionsByAttribute.has(option.attribute)) positionsByAttribute.set(option.attribute, []);
        positionsByAttribute.get(option.attribute).push(position);
      });
      const usedPositionsByAttribute = new Map();
      const dimensionOrder = [];
      const dimensionOptions = new Array(group.skuOptionOrder.length);
      item.options.forEach((option, position) => {
        const availablePositions = positionsByAttribute.get(option.attribute) || [];
        const nextPosition = usedPositionsByAttribute.get(option.attribute) || 0;
        const dimensionPosition = availablePositions[nextPosition];
        usedPositionsByAttribute.set(option.attribute, nextPosition + 1);
        dimensionOrder[position] = dimensionPosition;
        dimensionOptions[dimensionPosition] = option;
        const values = group.initialValues[dimensionPosition];
        if (!values.includes(option.optionCode)) values.push(option.optionCode);
      });
      const keyForOriginal = cellKey(dimensionOptions);
      if (!group.originals.has(keyForOriginal)) {
        group.originals.set(keyForOriginal, { sku:item.originalSku.trim(), dimensionOrder });
      }
    }
    for (const group of groups.values()) {
      const rowPosition = engine.getGridOrientation(group.attributesByPosition).rowPosition;
      if (rowPosition != null) {
        group.initialValues[rowPosition] =
          engine.sortOptionCodesByValue(group.initialValues[rowPosition], indexes);
      }
      group.valuesByPosition = group.initialValues.map(values => [...values]);
      reorientGroup(group);
    }
    return [...groups.values()];
  }

  function isEditableItem(item) {
    return ['VALID', 'INACTIVE_OPTION'].includes(item.validationStatus) &&
      ['MASTER_ONLY', 'NO_ATTRIBUTE', 'SINGLE_ATTRIBUTE', 'TWO_ATTRIBUTES'].includes(item.skuType);
  }

  function withUpdatedOptions(item, options) {
    const updatedOptions = options.map((option, position) => ({ ...option, position:position + 1 }));
    const skuType = updatedOptions.length === 0
      ? 'NO_ATTRIBUTE'
      : updatedOptions.length === 1
        ? 'SINGLE_ATTRIBUTE'
        : 'TWO_ATTRIBUTES';
    const warnings = [];
    for (const option of updatedOptions) {
      const resolution = indexes.resolutionIndex.get(option.optionCode);
      if (resolution && resolution.hasHistory) {
        warnings.push(`Multiple source records exist for ${option.optionCode}; the ${option.status} definition was selected.`);
      }
      if (option.status !== 'ACTIVE') {
        warnings.push(`Option ${option.optionCode} is ${option.status.toLowerCase()} and cannot be used for new SKUs.`);
      }
    }
    return {
      ...item,
      skuType,
      options:updatedOptions,
      validationStatus:updatedOptions.some(option => option.status !== 'ACTIVE') ? 'INACTIVE_OPTION' : 'VALID',
      warnings,
      errors:[],
      candidates:[],
      proposedSku:null
    };
  }

  function applyAddAttribute() {
    if (!state || state.hasGridEdits || state.detectedInput !== input.value) {
      showActionMessage('Run Detect SKUs again before applying an attribute action after editing the grid.');
      return;
    }
    const attribute = addAttributeSelect.value;
    const code = addOptionSelect.value;
    const activeOptions = indexes.activeOptionIndex.get(attribute);
    const option = activeOptions && activeOptions.get(code) && activeOptions.get(code)[0];
    if (!option) {
      showActionMessage('Choose an active attribute and option value to add.');
      return;
    }
    const targets = state.items.filter(isEditableItem);
    if (!targets.length) {
      showActionMessage('There are no recognized SKUs available for attribute changes.');
      return;
    }
    if (targets.some(item => item.options.length >= 2)) {
      showActionMessage('No changes made: at least one SKU already has two attributes.');
      return;
    }
    if (targets.some(item => item.options.some(current => current.attribute === attribute))) {
      showActionMessage(`No changes made: at least one SKU already has the ${attribute} attribute.`);
      return;
    }

    const targetSet = new Set(targets);
    state.items = state.items.map(item => targetSet.has(item)
      ? withUpdatedOptions(item, [...item.options, {
        optionCode:option.code,
        attribute:option.attribute,
        optionValue:option.value,
        status:option.status,
        definitionConflict:false
      }])
      : item);
    state.groups = groupItems(state.items);
    state.hasGridEdits = false;
    refreshDeleteAttributeOptions();
    render();
    const skipped = state.items.length - targets.length;
    showActionMessage(`Added ${option.value} (${option.code}) to ${targets.length} SKU(s).${skipped ? ` ${skipped} unrecognized or unsupported value(s) were left unchanged.` : ''}`);
  }

  function applyDeleteAttribute() {
    if (!state || state.hasGridEdits || state.detectedInput !== input.value) {
      showActionMessage('Run Detect SKUs again before applying an attribute action after editing the grid.');
      return;
    }
    const attribute = deleteAttributeSelect.value;
    const codes = Array.isArray(deleteOptionSelect.value)
      ? deleteOptionSelect.value
      : deleteOptionSelect.value ? [deleteOptionSelect.value] : [];
    if (attribute === 'default' || !codes.length) {
      showActionMessage('Choose an attribute and at least one option value to delete.');
      return;
    }
    const selectedCodes = new Set(codes);
    const targets = state.items.filter(item => isEditableItem(item) &&
      item.options.some(option => option.attribute === attribute && selectedCodes.has(option.optionCode)));
    const matchingGroups = state.groups.filter(group =>
      group.attributesByPosition.includes(attribute) &&
      group.valuesByPosition[group.attributesByPosition.indexOf(attribute)]
        .some(optionCode => selectedCodes.has(optionCode)));
    if (!targets.length && !matchingGroups.length) {
      showActionMessage('No matching SKU contains that attribute and option value.');
      return;
    }
    state.items = engine.removeSKUsWithOption(state.items, attribute, codes);
    state.groups = engine.removeGridOptions(state.groups, attribute, codes);
    state.hasGridEdits = false;
    refreshDeleteAttributeOptions(attribute);
    render();
    const skuLabel = targets.length === 1 ? 'SKU' : 'SKUs';
    showActionMessage(`Removed ${codes.map(codeLabel).join(', ')} from the grid and removed ${targets.length} matching pasted ${skuLabel}.`);
  }

  function renderGroup(group, groupIndex, collisionStatuses) {
    const wrapper = el('div', 'grid-wrap');
    const table = el('table');
    table.setAttribute('aria-label', 'SKU matrix');
    const thead = el('thead');
    if (group.columnAttribute) {
      const attributeRow = el('tr');
      attributeRow.append(el('th'));
      const heading = el('th');
      heading.colSpan = group.columnValues.length;
      heading.append(attrSelect(group, 'column', 'Column attribute'));
      attributeRow.append(heading);
      thead.append(attributeRow);
    }

    const header = el('tr');
    const rowHeading = el('th', 'axis');
    if (group.rowAttribute) rowHeading.append(attrSelect(group, 'row', 'Row attribute'));
    header.append(rowHeading);
    if (group.columnAttribute) {
      group.columnValues.forEach((code, index) => {
        const th = el('th');
        th.scope = 'col';
        th.append(optionSelect(group.columnAttribute, code,
          group.initialValues[group.columnPosition][index], `Column option ${index + 1}`,
          group.columnValues, index, value => updateAxisOption(group, 'column', index, value)));
        header.append(th);
      });
    } else {
      header.append(el('th'));
    }
    thead.append(header);
    table.append(thead);

    const tbody = el('tbody');
    group.rowValues.forEach((_, rowIndex) => {
      const tr = el('tr');
      const th = el('th', 'axis');
      th.scope = 'row';
      if (group.rowAttribute) {
        th.append(optionSelect(group.rowAttribute, group.rowValues[rowIndex],
          group.initialValues[group.rowPosition][rowIndex], `Row option ${rowIndex + 1}`,
          group.rowValues, rowIndex, value => updateAxisOption(group, 'row', rowIndex, value)));
      }
      tr.append(th);

      const columnCodes = group.columnAttribute ? group.columnValues : [null];
      columnCodes.forEach((_, columnIndex) => {
        const td = el('td', 'cell');
        const cell = getCellState(group, rowIndex, columnIndex);
        const originalDisplay = cell.original || cell.baseline.sku || 'Not generated';
        td.append(el('div', cell.original ? 'sku' : 'sku generated', originalDisplay));
        if (cell.original && !cell.changed) td.append(el('div', 'small available-sku', 'Available SKU'));
        if (!cell.original) td.append(el('div', 'small potential-sku', 'Potential new SKU · unverified'));

        if (cell.changed && cell.generated.sku) {
          const previewId = `${groupIndex}:${rowIndex}:${columnIndex}`;
          const collisionStatus = collisionStatuses.get(previewId) || cell.generated.collisionStatus;
          td.append(el('div', 'small', '\u2193'));
          td.append(el('div', collisionStatus === 'DUPLICATE_GENERATED_SKU' ? 'sku new duplicate-generated' : 'sku new', cell.generated.sku));
          td.append(el('div', collisionStatus === 'DUPLICATE_GENERATED_SKU' ? 'small warning' : 'small', collisionStatus));
        } else if (cell.changed || !cell.generated.sku) {
          const warning = el('span', 'warn-icon', '\u26a0');
          warning.title = cell.generated.errors.join(' ');
          warning.setAttribute('aria-label', warning.title);
          td.append(warning);
        }
        tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(tbody);
    wrapper.append(table);
    output.append(wrapper);
  }

  function renderReview(items, duplicates) {
    const reviewItems = items.map((item, index) => ({ item, index })).filter(({item}) =>
      !['SINGLE_ATTRIBUTE', 'TWO_ATTRIBUTES'].includes(item.skuType) ||
      !['VALID', 'INACTIVE_OPTION'].includes(item.validationStatus));
    if (reviewItems.length) {
      const section = el('section', 'review-section');
      section.append(el('h2', '', 'Other pasted SKUs and items needing review'));
      const list = el('ul', 'review-list');
      reviewItems.forEach(({item, index}) => {
        const entry = el('li', 'review-item');
        entry.append(el('div', 'sku', item.originalSku));
        entry.append(el('div', 'small', `${item.skuType} · ${item.validationStatus}`));
        if (item.masterCode) entry.append(el('div', 'small', `Master: ${item.masterCode}`));
        if (item.suffix !== null) entry.append(el('div', 'small', `Suffix: ${item.suffix}`));
        item.errors.concat(item.warnings).forEach(message => entry.append(el('div', 'review-detail', message)));
        item.candidates.forEach(candidate => {
          entry.append(el('div', 'review-detail', `Candidate: ${candidate.optionCodes.join(' + ')}`));
        });
        if (item.proposedSku) {
          entry.append(el('div', 'review-detail', `Generated SKU: ${item.proposedSku} · NOT_CHECKED`));
        }
        if (item.validationStatus === 'AMBIGUOUS_FORMAT') {
          const candidates = item.candidates
            .map((candidate, candidateIndex) => ({ candidate, candidateIndex }))
            .filter(({candidate}) => candidate.options.every(option => option.attribute && !option.definitionConflict));
          if (candidates.length) {
            entry.append(select([
              { value:'', label:'Choose the intended option order…' },
              ...candidates.map(({candidate, candidateIndex}) => ({
                value:String(candidateIndex),
                label:`${candidate.optionCodes.join(' + ')} (${candidate.options.map(option => option.attribute).join(' + ')})`
              }))
            ], '', `Resolve interpretation for ${item.originalSku}`, value => {
              if (!value) return;
              state.items[index] = engine.resolveSKUCandidate(item, Number(value), indexes);
              state.groups = groupItems(state.items);
              refreshDeleteAttributeOptions();
              render();
            }));
          }
        }
        list.append(entry);
      });
      section.append(list);
      output.append(section);
    }
    if (duplicates.length) {
      const section = el('section', 'review-section');
      section.append(el('h2', '', 'Duplicate pasted SKUs'));
      const list = el('ul', 'review-list');
      duplicates.forEach(item => list.append(el('li', 'review-item', `${item.sku} · pasted ${item.count} times`)));
      section.append(list);
      output.append(section);
    }
  }

  function render() {
    output.replaceChildren();
    if (!state) {
      updateExportButton();
      return;
    }
    const groups = state.groups;
    const previews = [];
    groups.forEach((group, groupIndex) => {
      group.rowValues.forEach((rowCode, rowIndex) => {
        const columns = group.columnAttribute ? group.columnValues : [null];
        columns.forEach((columnCode, columnIndex) => {
          const cell = getCellState(group, rowIndex, columnIndex);
          if (cell.changed && cell.generated.sku) {
            previews.push({
              id:`${groupIndex}:${rowIndex}:${columnIndex}`,
              sku:cell.generated.sku
            });
          }
        });
      });
    });
    const collisionStatuses = new Map(engine.classifyGeneratedSKUs(previews)
      .map(preview => [preview.id, preview.collisionStatus]));
    groups.forEach((group, groupIndex) => renderGroup(group, groupIndex, collisionStatuses));
    renderReview(state.items, state.duplicates);
    updateExportButton();
  }

  function detect() {
    if (!indexes) return;
    state = engine.parseSKUList(input.value, indexes);
    state.detectedInput = input.value;
    state.hasGridEdits = false;
    state.groups = groupItems(state.items);
    errors.textContent = state.empty
      ? 'Paste one or more SKUs to begin.'
      : state.duplicates.length
        ? `${state.duplicates.length} duplicate SKU value${state.duplicates.length === 1 ? '' : 's'} detected and listed below.`
        : '';
    errors.hidden = !errors.textContent;
    refreshDeleteAttributeOptions();
    render();
  }

  function exportCSV() {
    const rows = getExportRows();
    if (!rows.length) {
      showActionMessage('There are no changed original SKUs to export.');
      updateExportButton();
      return;
    }
    try {
      const blob = new Blob([engine.createTransferCSV(rows)], { type:'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sku-transfer-export.csv';
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      showActionMessage(`Exported ${rows.length} SKU mapping(s) to CSV.`);
    } catch (error) {
      showActionMessage(`CSV export failed: ${error.message}`);
    }
  }

  async function loadDefinitions() {
    detectButton.disabled = true;
    sourceStatus.textContent = 'Loading definitions…';
    try {
      const response = await fetch('./Jewelry_Option_Definitions.csv', { cache:'no-store' });
      if (!response.ok) throw new Error(`Definitions file returned HTTP ${response.status}.`);
      indexes = engine.parseDefinitionsCSV(await response.text());
      refreshAddAttributeOptions();
      const activeCount = [...indexes.activeOptionIndex.values()]
        .reduce((sum, byCode) => sum + [...byCode.values()].reduce((count, values) => count + values.length, 0), 0);
      sourceStatus.textContent = `${activeCount} active options · ${indexes.definitionConflicts.size} conflicts`;
      detectButton.disabled = false;
      detect();
    } catch (error) {
      sourceStatus.textContent = 'Definitions unavailable';
      errors.textContent = `SKU generation is disabled: ${error.message} Start this folder with a local web server so the definitions CSV can be loaded.`;
      errors.hidden = false;
    }
  }

  detectButton.addEventListener('click', detect);
  addAttributeButton.addEventListener('click', applyAddAttribute);
  deleteAttributeButton.addEventListener('click', applyDeleteAttribute);
  exportButton.addEventListener('click', exportCSV);
  input.addEventListener('input', () => {
    updateActionButtons();
    updateExportButton();
  });
  input.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      detect();
    }
  });
  loadDefinitions();
}

if (typeof document !== 'undefined') initGrid();
