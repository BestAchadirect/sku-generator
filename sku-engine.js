'use strict';

(function (root) {
  const STANDARD_CODE = /^[A-Z]\d{2,3}$/;
  const ACTIVE = 'ACTIVE';
  const SIZE_ATTRIBUTE = /size|length|gauge|height|diameter|width|thickness|depth|circumference/i;
  const COLOR_ATTRIBUTE = /color/i;

  function parseCSV(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        if (row.some(value => value !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error('Definitions CSV has an unterminated quoted field.');
    if (field !== '' || row.length) {
      row.push(field);
      if (row.some(value => value !== '')) rows.push(row);
    }
    return rows;
  }

  function addToNestedIndex(index, attribute, code, value) {
    if (!index.has(attribute)) index.set(attribute, new Map());
    const byCode = index.get(attribute);
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push(value);
  }

  function createOptionIndexes(records) {
    const optionCodeIndex = new Map();
    const attributeOptionIndex = new Map();
    const activeOptionIndex = new Map();
    const resolutionIndex = new Map();
    const definitionConflicts = new Map();

    for (const raw of records) {
      const option = {
        id: String(raw.id || '').trim(),
        code: String(raw.code || '').trim().toUpperCase(),
        attribute: String(raw.attribute || '').trim(),
        value: String(raw.value || '').trim(),
        source: String(raw.source || '').trim(),
        validFrom: String(raw.validFrom || '').trim(),
        validTo: String(raw.validTo || '').trim(),
        status: String(raw.status || '').trim().toUpperCase()
      };
      if (!option.code || !option.attribute || !option.value || !option.status) {
        throw new Error('Every option definition must include code, attribute, value, and status.');
      }
      if (!optionCodeIndex.has(option.code)) optionCodeIndex.set(option.code, []);
      optionCodeIndex.get(option.code).push(option);
      addToNestedIndex(attributeOptionIndex, option.attribute, option.code, option);
    }

    for (const [code, definitions] of optionCodeIndex) {
      const activeDefinitions = definitions.filter(option => option.status === ACTIVE);
      const semanticDefinitions = new Set(definitions.map(option => `${option.attribute}\u0000${option.value}`));
      const conflict = activeDefinitions.length > 1 || (activeDefinitions.length === 0 && semanticDefinitions.size > 1);
      const option = conflict ? null : activeDefinitions[0] || definitions[0];
      const resolution = { option, definitions, conflict, hasHistory: definitions.length > 1 };
      resolutionIndex.set(code, resolution);
      if (conflict) definitionConflicts.set(code, definitions);
      if (option && option.status === ACTIVE && !conflict) {
        addToNestedIndex(activeOptionIndex, option.attribute, code, option);
      }
    }

    return { records, optionCodeIndex, attributeOptionIndex, activeOptionIndex, resolutionIndex, definitionConflicts };
  }

  function parseDefinitionsCSV(text) {
    const rows = parseCSV(String(text).replace(/^\uFEFF/, ''));
    if (!rows.length) throw new Error('Definitions CSV is empty.');
    const headers = rows[0].map(value => value.trim().toLowerCase());
    const required = ['code', 'attribute', 'value', 'status'];
    const positions = Object.fromEntries(required.map(name => [name, headers.indexOf(name)]));
    const missing = required.filter(name => positions[name] < 0);
    if (missing.length) throw new Error(`Definitions CSV is missing required columns: ${missing.join(', ')}.`);

    const optional = {
      id: headers.indexOf('option_def_id'),
      source: headers.indexOf('source'),
      validFrom: headers.indexOf('valid_from'),
      validTo: headers.indexOf('valid_to')
    };
    const records = [];
    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i];
      if (!cells.some(value => value.trim())) continue;
      const get = index => index < 0 ? '' : (cells[index] || '');
      records.push({
        id: get(optional.id),
        code: get(positions.code),
        attribute: get(positions.attribute),
        value: get(positions.value),
        status: get(positions.status),
        source: get(optional.source),
        validFrom: get(optional.validFrom),
        validTo: get(optional.validTo)
      });
    }
    if (!records.length) throw new Error('Definitions CSV contains no option records.');
    return createOptionIndexes(records);
  }

  function resolveOption(code, indexes) {
    return indexes.resolutionIndex.get(String(code).toUpperCase()) || null;
  }

  function optionDetails(code, resolution) {
    const option = resolution && resolution.option;
    return {
      optionCode: code,
      attribute: option ? option.attribute : null,
      optionValue: option ? option.value : null,
      status: option ? option.status : null,
      definitionConflict: Boolean(resolution && resolution.conflict)
    };
  }

  function createParseResult(originalSku) {
    return {
      originalSku,
      masterCode: null,
      suffix: null,
      skuType: 'UNKNOWN',
      options: [],
      validationStatus: 'INVALID_FORMAT',
      warnings: [],
      errors: [],
      candidates: []
    };
  }

  function parseSKU(originalSku, indexes) {
    const original = String(originalSku == null ? '' : originalSku);
    const result = createParseResult(original);
    const sku = original.trim();
    if (!sku) {
      result.errors.push('SKU is empty.');
      return result;
    }
    if (!indexes || !indexes.resolutionIndex) {
      result.errors.push('Option definitions are unavailable.');
      result.validationStatus = 'DEFINITION_CONFLICT';
      return result;
    }

    const separator = sku.lastIndexOf('-');
    if (separator < 0) {
      if (!/^[A-Z0-9]+$/i.test(sku)) {
        result.errors.push('Master-only SKU must contain letters or digits without whitespace.');
        return result;
      }
      result.masterCode = sku;
      result.skuType = 'MASTER_ONLY';
      result.validationStatus = 'VALID';
      return result;
    }

    result.masterCode = sku.slice(0, separator);
    result.suffix = sku.slice(separator + 1).toUpperCase();
    if (!result.masterCode || !result.suffix) {
      result.errors.push('SKU must include a master code and a non-empty suffix.');
      return result;
    }
    if (result.suffix === '000000') {
      result.skuType = 'NO_ATTRIBUTE';
      result.validationStatus = 'VALID';
      return result;
    }

    const legacy = result.suffix.match(/^(\d{3,4})([A-Z]\d{2,3})$/) ||
      result.suffix.match(/^([A-Z]\d{2,3})(\d{3,4})$/);
    if (legacy && legacy[1] !== '000' && legacy[2] !== '000') {
      result.skuType = 'LEGACY';
      result.validationStatus = 'LEGACY_FORMAT';
      result.candidates.push({ skuType: 'LEGACY', optionCodes: [legacy[1], legacy[2]] });
      result.errors.push('Numeric or non-standard option code detected; manual review is required.');
      return result;
    }

    const shapedCandidates = [];
    const suffix = result.suffix;
    const possibleCode = code => code !== '000' &&
      (indexes.optionCodeIndex.has(code) || STANDARD_CODE.test(code));
    const addCandidate = (skuType, optionCodes) => {
      const key = `${skuType}:${optionCodes.join('|')}`;
      if (shapedCandidates.some(candidate => candidate.key === key)) return;
      const options = optionCodes.map(code => ({
        code,
        resolution: code === '000' ? null : resolveOption(code, indexes)
      }));
      shapedCandidates.push({ key, skuType, optionCodes, options });
    };

    if (suffix.endsWith('000')) {
      const code = suffix.slice(0, -3);
      if ((code.length === 3 || code.length === 4) && possibleCode(code)) {
        addCandidate('SINGLE_ATTRIBUTE', [code]);
      }
    }
    for (const split of [3, 4]) {
      const first = suffix.slice(0, split);
      const second = suffix.slice(split);
      if ((first.length === 3 || first.length === 4) &&
          (second.length === 3 || second.length === 4) &&
          first !== '000' && second !== '000' &&
          possibleCode(first) && possibleCode(second)) {
        addCandidate('TWO_ATTRIBUTES', [first, second]);
      }
    }

    const describedCandidates = shapedCandidates.map(candidate => {
      const options = candidate.options.map(({code, resolution}) => optionDetails(code, resolution));
      const unknownCodes = options.filter(option => !option.attribute && !option.definitionConflict).map(option => option.optionCode);
      const conflicts = options.filter(option => option.definitionConflict).map(option => option.optionCode);
      return {
        skuType: candidate.skuType,
        optionCodes: candidate.optionCodes,
        options,
        unknownCodes,
        definitionConflicts: conflicts
      };
    });
    result.candidates = describedCandidates;

    const fullyDefined = shapedCandidates.filter(candidate =>
      candidate.options.every(({resolution}) => resolution && !resolution.conflict && resolution.option));
    const conflicted = shapedCandidates.filter(candidate =>
      candidate.options.some(({resolution}) => resolution && resolution.conflict));

    if (fullyDefined.length > 1 || (fullyDefined.length && conflicted.length)) {
      result.validationStatus = 'AMBIGUOUS_FORMAT';
      result.errors.push('More than one option-code interpretation is possible; manual resolution is required.');
      return result;
    }
    if (fullyDefined.length === 1) {
      const candidate = fullyDefined[0];
      result.skuType = candidate.skuType;
      result.options = candidate.options.map(({code, resolution}, index) => {
        const detail = optionDetails(code, resolution);
        const option = resolution.option;
        if (resolution.hasHistory) {
          result.warnings.push(`Multiple source records exist for ${code}; the ${option.status} definition was selected.`);
        }
        if (option.status !== ACTIVE) {
          result.warnings.push(`Option ${code} is ${option.status.toLowerCase()} and cannot be used for new SKUs.`);
        }
        return { position: index + 1, ...detail };
      });
      result.validationStatus = result.options.some(option => option.status !== ACTIVE) ? 'INACTIVE_OPTION' : 'VALID';
      return result;
    }
    if (conflicted.length) {
      result.skuType = 'UNKNOWN';
      result.validationStatus = 'DEFINITION_CONFLICT';
      result.errors.push(`Unresolved duplicate definitions exist for: ${[...new Set(conflicted.flatMap(candidate => candidate.options.filter(item => item.resolution && item.resolution.conflict).map(item => item.code)))].join(', ')}.`);
      return result;
    }
    if (shapedCandidates.length) {
      const unknown = [...new Set(describedCandidates.flatMap(candidate => candidate.unknownCodes))];
      result.validationStatus = 'UNKNOWN_OPTION';
      result.errors.push(`Unknown option code${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}.`);
      return result;
    }

    result.errors.push('SKU suffix does not match a supported option-code format.');
    return result;
  }

  function parseSKUList(input, indexes) {
    const lines = String(input == null ? '' : input).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const values = [];
    for (const line of lines) {
      const parts = line.split(/[,\s;]+/).filter(Boolean);
      const canSplit = parts.length > 1 && parts.every(part => {
        if (!part.includes('-')) return false;
        const status = parseSKU(part, indexes).validationStatus;
        return status !== 'INVALID_FORMAT' && status !== 'LEGACY_FORMAT';
      });
      if (canSplit) values.push(...parts);
      else values.push(line);
    }
    const seen = new Map();
    for (const value of values) {
      const key = value.toUpperCase();
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    const duplicates = [...seen.entries()]
      .filter(([, count]) => count > 1)
      .map(([sku, count]) => ({ sku, count }));
    return { items: values.map(value => parseSKU(value, indexes)), duplicates, empty: values.length === 0 };
  }

  function resolveSKUCandidate(parsed, candidateIndex, indexes) {
    if (parsed.validationStatus !== 'AMBIGUOUS_FORMAT') {
      throw new Error('Only ambiguous SKUs can be resolved by selecting a candidate.');
    }
    const candidate = parsed.candidates[candidateIndex];
    if (!candidate) throw new Error('The selected SKU interpretation does not exist.');
    const options = candidate.optionCodes.map((code, index) => {
      const resolution = resolveOption(code, indexes);
      if (!resolution || resolution.conflict || !resolution.option) {
        throw new Error(`Option ${code} is missing or has conflicting definitions.`);
      }
      return { position:index + 1, ...optionDetails(code, resolution) };
    });
    const resolved = {
      ...parsed,
      skuType:candidate.skuType,
      options,
      validationStatus:options.some(option => option.status !== ACTIVE) ? 'INACTIVE_OPTION' : 'VALID',
      warnings:[],
      errors:[]
    };
    for (const option of options) {
      const resolution = resolveOption(option.optionCode, indexes);
      if (resolution.hasHistory) {
        resolved.warnings.push(`Multiple source records exist for ${option.optionCode}; the ${option.status} definition was selected.`);
      }
      if (option.status !== ACTIVE) {
        resolved.warnings.push(`Option ${option.optionCode} is ${option.status.toLowerCase()} and cannot be used for new SKUs.`);
      }
    }
    return resolved;
  }

  function generateSKU(masterCode, selectedOptions, options) {
    const config = options || {};
    const indexes = config.indexes;
    const skuType = config.skuType;
    const result = { sku: null, validationStatus: 'VALID', warnings: [], errors: [], collisionStatus: 'NOT_CHECKED' };
    const reject = (status, message) => {
      result.validationStatus = status;
      result.errors.push(message);
      return result;
    };
    const master = String(masterCode == null ? '' : masterCode).trim();
    if (!master) return reject('INVALID_FORMAT', 'Master code is required.');
    if (!indexes || !indexes.resolutionIndex) return reject('DEFINITION_CONFLICT', 'Option definitions are unavailable.');
    const selected = Array.isArray(selectedOptions) ? selectedOptions : [];

    if (skuType === 'MASTER_ONLY') {
      if (selected.length) return reject('ATTRIBUTE_MISMATCH', 'Master-only SKU cannot contain options.');
      result.sku = master;
      return result;
    }
    if (skuType === 'NO_ATTRIBUTE') {
      if (selected.length) return reject('ATTRIBUTE_MISMATCH', 'No-attribute SKU cannot contain selected options.');
      result.sku = `${master}-000000`;
      return result;
    }
    const required = skuType === 'SINGLE_ATTRIBUTE' ? 1 : skuType === 'TWO_ATTRIBUTES' ? 2 : -1;
    if (required < 0) return reject('INVALID_FORMAT', 'A supported SKU type must be selected explicitly.');
    if (selected.length !== required) return reject('INVALID_FORMAT', `Exactly ${required} selected option${required === 1 ? '' : 's'} required for ${skuType}.`);
    if (config.attributeOrder && (config.attributeOrder.length !== required ||
        config.attributeOrder.some((attribute, index) => selected[index].attribute !== attribute))) {
      return reject('ATTRIBUTE_MISMATCH', 'Selected option order does not match the SKU attribute order.');
    }
    if (required === 2 && selected[0].attribute === selected[1].attribute) {
      return reject('ATTRIBUTE_MISMATCH', 'Two-attribute SKUs require two distinct attributes.');
    }

    const codes = [];
    for (const selectedOption of selected) {
      const code = String(selectedOption.optionCode || '').trim().toUpperCase();
      if (!code) return reject('INVALID_FORMAT', 'A required option is missing.');
      const resolution = resolveOption(code, indexes);
      if (!resolution) return reject('UNKNOWN_OPTION', `Option code ${code} is not defined.`);
      if (resolution.conflict || !resolution.option) return reject('DEFINITION_CONFLICT', `Option code ${code} has unresolved definition conflicts.`);
      const definition = resolution.option;
      if (definition.attribute !== selectedOption.attribute) {
        return reject('ATTRIBUTE_MISMATCH', `Option ${code} belongs to ${definition.attribute}, not ${selectedOption.attribute}.`);
      }
      if (definition.status !== ACTIVE) {
        return reject('INACTIVE_OPTION', `Option ${code} is ${definition.status.toLowerCase()} and cannot be generated.`);
      }
      codes.push(code);
    }
    const suffix = skuType === 'SINGLE_ATTRIBUTE' ? `${codes[0]}000` : codes.join('');
    result.sku = `${master}-${suffix}`;
    return result;
  }

  function getActiveOptions(indexes, attribute) {
    const byCode = indexes.activeOptionIndex.get(attribute);
    if (!byCode) return [];
    return [...byCode.values()].flat().sort((a, b) =>
      a.value.localeCompare(b.value, undefined, { numeric: true }) || a.code.localeCompare(b.code));
  }

  function sortOptionCodesByValue(codes, indexes) {
    const optionValue = code => {
      const resolution = resolveOption(code, indexes);
      return resolution && resolution.option ? resolution.option.value : code;
    };
    return [...codes].sort((a, b) =>
      optionValue(a).localeCompare(optionValue(b), undefined, { numeric:true }) ||
      a.localeCompare(b));
  }

  function getGridOrientation(attributes) {
    if (attributes.length === 1) {
      if (COLOR_ATTRIBUTE.test(attributes[0])) {
        return { rowPosition:null, columnPosition:0 };
      }
      return { rowPosition:0, columnPosition:null };
    }
    if (attributes.length !== 2) throw new Error('Grid orientation requires one or two attributes.');
    const sizePosition = attributes.findIndex(attribute => SIZE_ATTRIBUTE.test(attribute));
    const colorPosition = attributes.findIndex(attribute => COLOR_ATTRIBUTE.test(attribute));
    if (sizePosition >= 0 && colorPosition >= 0 && sizePosition !== colorPosition) {
      return { rowPosition:sizePosition, columnPosition:colorPosition };
    }
    if (sizePosition >= 0) return { rowPosition:sizePosition, columnPosition:1 - sizePosition };
    if (colorPosition >= 0) return { rowPosition:1 - colorPosition, columnPosition:colorPosition };
    return { rowPosition:0, columnPosition:1 };
  }

  function removeGridOptions(groups, attribute, optionCodes) {
    const codes = new Set(Array.isArray(optionCodes) ? optionCodes : [optionCodes]);
    return groups.map(group => {
      const position = group.attributesByPosition.indexOf(attribute);
      if (position < 0) return group;

      const initialValues = group.initialValues.map((values, index) =>
        index === position ? values.filter(code => !codes.has(code)) : values);
      const valuesByPosition = group.valuesByPosition.map((values, index) =>
        index === position ? values.filter(code => !codes.has(code)) : values);
      const originals = new Map([...group.originals].filter(([key]) =>
        !codes.has(key.split('|')[position])));
      if (!valuesByPosition[position].length) {
        const remainingPosition = position === 0 ? 1 : 0;
        if (!group.attributesByPosition[remainingPosition] ||
            !valuesByPosition[remainingPosition].length) return null;

        const remainingAttribute = group.attributesByPosition[remainingPosition];
        const initialValues = [group.initialValues[remainingPosition]];
        const remainingValues = [valuesByPosition[remainingPosition]];
        return {
          ...group,
          skuType:'SINGLE_ATTRIBUTE',
          verticalSingleAttribute:true,
          skuOptionOrder:[{ attribute:remainingAttribute }],
          attributesByPosition:[remainingAttribute],
          initialValues,
          valuesByPosition:remainingValues,
          originals:new Map(),
          rowPosition:0,
          columnPosition:null,
          rowAttribute:remainingAttribute,
          columnAttribute:null,
          rowValues:remainingValues[0],
          columnValues:[]
        };
      }
      const orientation = group.verticalSingleAttribute && group.attributesByPosition.length === 1
        ? { rowPosition:0, columnPosition:null }
        : getGridOrientation(group.attributesByPosition);
      const rowPosition = orientation.rowPosition;
      const columnPosition = orientation.columnPosition;
      return {
        ...group,
        initialValues,
        valuesByPosition,
        originals,
        rowPosition,
        columnPosition,
        rowAttribute:rowPosition == null ? null : group.attributesByPosition[rowPosition],
        columnAttribute:columnPosition == null ? null : group.attributesByPosition[columnPosition],
        rowValues:rowPosition == null ? [null] : valuesByPosition[rowPosition],
        columnValues:columnPosition == null ? [] : valuesByPosition[columnPosition]
      };
    }).filter(group => group &&
      group.valuesByPosition.every(values => values.length > 0));
  }

  function isUniqueAxisOption(values, position, code) {
    return !values.some((value, index) => index !== position && value === code);
  }

  function removeSKUsWithOption(items, attribute, optionCode) {
    const optionCodes = new Set(Array.isArray(optionCode) ? optionCode : [optionCode]);
    return items.filter(item => !item.options.some(option =>
      option.attribute === attribute && optionCodes.has(option.optionCode)));
  }

  function classifyGeneratedSKUs(generated) {
    const counts = new Map();
    for (const item of generated) {
      if (!item.sku) continue;
      const key = item.sku.toUpperCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return generated.map(item => ({
      ...item,
      collisionStatus: item.unchanged
        ? 'UNCHANGED'
        : item.sku && counts.get(item.sku.toUpperCase()) > 1
          ? 'DUPLICATE_GENERATED_SKU'
          : 'NOT_CHECKED'
    }));
  }

  function createTransferCSV(rows) {
    const escape = value => {
      const text = String(value == null ? '' : value);
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const lines = [
      ['new_sku', 'transfer_sku', 'scope'],
      ...rows.map(row => [row.new_sku, row.transfer_sku, 'Create'])
    ];
    return `${lines.map(line => line.map(escape).join(',')).join('\r\n')}\r\n`;
  }

  const api = { parseDefinitionsCSV, createOptionIndexes, parseSKU, parseSKUList, resolveSKUCandidate, generateSKU, getActiveOptions, sortOptionCodesByValue, getGridOrientation, removeGridOptions, isUniqueAxisOption, removeSKUsWithOption, classifyGeneratedSKUs, createTransferCSV };
  root.SkuEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
