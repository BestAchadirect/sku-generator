'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const engine = require('../sku-engine.js');

const csv = fs.readFileSync(path.join(__dirname, '..', 'Jewelry_Option_Definitions.csv'), 'utf8');
const indexes = engine.parseDefinitionsCSV(csv);

function optionCode(parsed) {
  return parsed.options.map(option => option.optionCode);
}

test('loads the provided definitions and indexes active options and conflicts', () => {
  assert.equal(indexes.records.length, 2089);
  assert.equal(indexes.optionCodeIndex.get('F02')[0].attribute, 'Length');
  assert.ok(indexes.activeOptionIndex.get('Color').has('A07'));
  assert.ok(indexes.definitionConflicts.has('A01'));
});

test('parses master-only and no-attribute SKU representations distinctly', () => {
  const masterOnly = engine.parseSKU('LBB3', indexes);
  const noAttribute = engine.parseSKU('TARET-000000', indexes);
  assert.equal(masterOnly.skuType, 'MASTER_ONLY');
  assert.equal(masterOnly.validationStatus, 'VALID');
  assert.equal(noAttribute.skuType, 'NO_ATTRIBUTE');
  assert.equal(noAttribute.validationStatus, 'VALID');
  assert.equal(engine.generateSKU('TARET', [], { skuType:'MASTER_ONLY', indexes }).sku, 'TARET');
  assert.equal(engine.generateSKU('TARET', [], { skuType:'NO_ATTRIBUTE', indexes }).sku, 'TARET-000000');
});

test('parses three- and four-character single-attribute options with the reserved placeholder', () => {
  const three = engine.parseSKU('LBB3-F02000', indexes);
  const four = engine.parseSKU('PHOD35-Q101000', indexes);
  assert.equal(three.skuType, 'SINGLE_ATTRIBUTE');
  assert.equal(three.validationStatus, 'VALID');
  assert.deepEqual(optionCode(three), ['F02']);
  assert.equal(four.skuType, 'SINGLE_ATTRIBUTE');
  assert.deepEqual(optionCode(four), ['Q101']);
});

test('parses all supported two-option length combinations in original order', () => {
  const examples = [
    ['ERZSQ-L07A99', ['L07', 'A99']],
    ['BCB14-G175P64', ['G175', 'P64']],
    ['PHOD35-O47F179', ['O47', 'F179']],
    ['PHOD35-Q101F179', ['Q101', 'F179']]
  ];
  for (const [sku, codes] of examples) {
    const parsed = engine.parseSKU(sku, indexes);
    assert.equal(parsed.validationStatus, 'VALID', sku);
    assert.equal(parsed.skuType, 'TWO_ATTRIBUTES', sku);
    assert.deepEqual(optionCode(parsed), codes, sku);
    const generated = engine.generateSKU(parsed.masterCode, parsed.options, {
      skuType:parsed.skuType,
      attributeOrder:parsed.options.map(option => option.attribute),
      indexes
    });
    assert.equal(generated.sku, sku);
  }
});

test('flags unknown, inactive, conflicted, legacy, and malformed SKUs', () => {
  assert.equal(engine.parseSKU('SKU-Z99000', indexes).validationStatus, 'UNKNOWN_OPTION');
  assert.equal(engine.parseSKU('SKU-A01000', indexes).validationStatus, 'DEFINITION_CONFLICT');
  assert.equal(engine.parseSKU('BLK301-401A22', indexes).validationStatus, 'LEGACY_FORMAT');
  assert.equal(engine.parseSKU('SKU-', indexes).validationStatus, 'INVALID_FORMAT');
  assert.equal(engine.parseSKU('', indexes).validationStatus, 'INVALID_FORMAT');

  const inactive = [...indexes.resolutionIndex.entries()].find(([, resolution]) =>
    !resolution.conflict && resolution.option.status !== 'ACTIVE');
  assert.ok(inactive, 'fixture should include a uniquely defined retired option');
  const [code, resolution] = inactive;
  const parsed = engine.parseSKU(`SKU-${code}000`, indexes);
  assert.equal(parsed.validationStatus, 'INACTIVE_OPTION');
  const generated = engine.generateSKU('SKU', [{
    attribute:resolution.option.attribute,
    optionCode:code
  }], { skuType:'SINGLE_ATTRIBUTE', indexes });
  assert.equal(generated.validationStatus, 'INACTIVE_OPTION');
  assert.equal(generated.sku, null);
});

test('requires manual resolution when two definition-backed interpretations exist', () => {
  const fixture = engine.createOptionIndexes([
    { code:'A01B', attribute:'Attribute One', value:'First', status:'ACTIVE' },
    { code:'C23', attribute:'Attribute Two', value:'Second', status:'ACTIVE' },
    { code:'A01', attribute:'Attribute Three', value:'Third', status:'ACTIVE' },
    { code:'BC23', attribute:'Attribute Four', value:'Fourth', status:'ACTIVE' }
  ]);
  const parsed = engine.parseSKU('SKU-A01BC23', fixture);
  assert.equal(parsed.validationStatus, 'AMBIGUOUS_FORMAT');
  assert.equal(parsed.candidates.length, 2);
  const resolved = engine.resolveSKUCandidate(parsed, 0, fixture);
  assert.equal(resolved.validationStatus, 'VALID');
  assert.deepEqual(optionCode(resolved), ['A01', 'BC23']);
});

test('rejects invalid mappings and missing generation options', () => {
  const mismatch = engine.generateSKU('SKU', [{ attribute:'Color', optionCode:'F02' }], {
    skuType:'SINGLE_ATTRIBUTE',
    indexes
  });
  const missing = engine.generateSKU('SKU', [], { skuType:'SINGLE_ATTRIBUTE', indexes });
  assert.equal(mismatch.validationStatus, 'ATTRIBUTE_MISMATCH');
  assert.equal(missing.validationStatus, 'INVALID_FORMAT');
});

test('preserves SKU encoding order independent of grid orientation', () => {
  const fromColorRowGrid = engine.generateSKU('MASTER', [
    { attribute:'Length', optionCode:'F02' },
    { attribute:'Color', optionCode:'A09' }
  ], {
    skuType:'TWO_ATTRIBUTES',
    attributeOrder:['Length', 'Color'],
    indexes
  });
  assert.equal(fromColorRowGrid.sku, 'MASTER-F02A09');
  assert.equal(fromColorRowGrid.collisionStatus, 'NOT_CHECKED');
});

test('keeps size attributes vertical and color attributes horizontal', () => {
  assert.deepEqual(engine.getGridOrientation(['Length', 'Color']), {
    rowPosition:0,
    columnPosition:1
  });
  assert.deepEqual(engine.getGridOrientation(['Crystal Color', 'Ring Size']), {
    rowPosition:1,
    columnPosition:0
  });
  assert.deepEqual(engine.getGridOrientation(['Crystal Color']), {
    rowPosition:null,
    columnPosition:0
  });
  assert.deepEqual(engine.getGridOrientation(['Pincher Size']), {
    rowPosition:0,
    columnPosition:null
  });
});

test('sorts grid option values by their natural display order', () => {
  assert.deepEqual(engine.sortOptionCodesByValue(['F03', 'F02'], indexes), ['F02', 'F03']);
});

test('preserves the other grid axis when removing a row or column option', () => {
  const group = {
    attributesByPosition:['Length', 'Color'],
    initialValues:[['F02', 'F03'], ['A08', 'A09']],
    valuesByPosition:[['F02', 'F03'], ['A08', 'A09']],
    originals:new Map([
      ['F02|A08', { sku:'MASTER-F02A08' }],
      ['F03|A09', { sku:'MASTER-F03A09' }]
    ])
  };

  const withoutClear = engine.removeGridOptions([group], 'Color', 'A09')[0];
  assert.deepEqual(withoutClear.rowValues, ['F02', 'F03']);
  assert.deepEqual(withoutClear.columnValues, ['A08']);
  assert.equal(withoutClear.originals.has('F03|A09'), false);

  const withoutSixMillimeter = engine.removeGridOptions([group], 'Length', 'F02')[0];
  assert.deepEqual(withoutSixMillimeter.rowValues, ['F03']);
  assert.deepEqual(withoutSixMillimeter.columnValues, ['A08', 'A09']);
  assert.equal(withoutSixMillimeter.originals.has('F02|A08'), false);
});

test('collapses to a vertical single-attribute grid when one axis is emptied', () => {
  const group = {
    skuType:'TWO_ATTRIBUTES',
    skuOptionOrder:[{ attribute:'Length' }, { attribute:'Color' }],
    attributesByPosition:['Length', 'Color'],
    initialValues:[['F02', 'F03'], ['A08', 'A09']],
    valuesByPosition:[['F02', 'F03'], ['A08', 'A09']],
    originals:new Map([
      ['F02|A08', { sku:'MASTER-F02A08' }],
      ['F03|A09', { sku:'MASTER-F03A09' }]
    ])
  };

  const withoutLength = engine.removeGridOptions([group], 'Length', ['F02', 'F03'])[0];
  assert.equal(withoutLength.skuType, 'SINGLE_ATTRIBUTE');
  assert.deepEqual(withoutLength.attributesByPosition, ['Color']);
  assert.equal(withoutLength.rowPosition, 0);
  assert.equal(withoutLength.columnPosition, null);
  assert.deepEqual(withoutLength.rowValues, ['A08', 'A09']);
  assert.deepEqual(withoutLength.columnValues, []);
  assert.equal(withoutLength.originals.size, 0);

  const withoutOneColor = engine.removeGridOptions([withoutLength], 'Color', 'A08')[0];
  assert.equal(withoutOneColor.rowPosition, 0);
  assert.equal(withoutOneColor.columnPosition, null);
  assert.deepEqual(withoutOneColor.rowValues, ['A09']);

  const withoutColor = engine.removeGridOptions([group], 'Color', ['A08', 'A09'])[0];
  assert.equal(withoutColor.skuType, 'SINGLE_ATTRIBUTE');
  assert.deepEqual(withoutColor.attributesByPosition, ['Length']);
  assert.equal(withoutColor.rowPosition, 0);
  assert.equal(withoutColor.columnPosition, null);
  assert.deepEqual(withoutColor.rowValues, ['F02', 'F03']);
});

test('prevents an axis from reusing an option code at another position', () => {
  const values = ['F02', 'F03', 'F04'];
  assert.equal(engine.isUniqueAxisOption(values, 0, 'F02'), true);
  assert.equal(engine.isUniqueAxisOption(values, 0, 'F04'), false);
  assert.equal(engine.isUniqueAxisOption(values, 1, 'F05'), true);
});

test('removes all SKU combinations containing the selected row or column option', () => {
  const items = [
    { originalSku:'MASTER-F02A07', options:[
      { attribute:'Length', optionCode:'F02' },
      { attribute:'Color', optionCode:'A07' }
    ] },
    { originalSku:'MASTER-F02A08', options:[
      { attribute:'Length', optionCode:'F02' },
      { attribute:'Color', optionCode:'A08' }
    ] },
    { originalSku:'MASTER-F03A07', options:[
      { attribute:'Length', optionCode:'F03' },
      { attribute:'Color', optionCode:'A07' }
    ] },
    { originalSku:'MASTER-F03A09', options:[
      { attribute:'Length', optionCode:'F03' },
      { attribute:'Color', optionCode:'A09' }
    ] }
  ];

  assert.deepEqual(
    engine.removeSKUsWithOption(items, 'Length', 'F02').map(item => item.originalSku),
    ['MASTER-F03A07', 'MASTER-F03A09']
  );
  assert.deepEqual(
    engine.removeSKUsWithOption(items, 'Color', 'A07').map(item => item.originalSku),
    ['MASTER-F02A08', 'MASTER-F03A09']
  );
  assert.deepEqual(
    engine.removeSKUsWithOption(items, 'Color', ['A07', 'A08']).map(item => item.originalSku),
    ['MASTER-F03A09']
  );
});

test('reports duplicate pasted SKUs without dropping them', () => {
  const batch = engine.parseSKUList('LBB3-F02A07\nLBB3-F02A07\ncustom pasted value', indexes);
  assert.equal(batch.items.length, 3);
  assert.deepEqual(batch.duplicates, [{ sku:'LBB3-F02A07', count:2 }]);
  assert.equal(batch.items[2].originalSku, 'custom pasted value');
});

test('parses all four sample SKUs into recognized option combinations', () => {
  const batch = engine.parseSKUList('LBB3-F02A07\nLBB3-F03A09\nLBB3-F02A08\nLBB3-F03A10', indexes);
  assert.equal(batch.items.length, 4);
  assert.ok(batch.items.every(item => item.validationStatus === 'VALID'));
  assert.equal(batch.duplicates.length, 0);
});

test('marks repeated generated SKUs separately from unchecked database collisions', () => {
  const results = engine.classifyGeneratedSKUs([
    { id:'first', sku:'MASTER-F02A09' },
    { id:'second', sku:'MASTER-F02A09' },
    { id:'third', sku:'MASTER-F03A09' },
    { id:'original', sku:'MASTER-F02A09', unchanged:true }
  ]);
  assert.deepEqual(results.map(item => item.collisionStatus), [
    'DUPLICATE_GENERATED_SKU',
    'DUPLICATE_GENERATED_SKU',
    'NOT_CHECKED',
    'UNCHANGED'
  ]);
});

test('exports transfer rows with the required headers and Create scope', () => {
  const csv = engine.createTransferCSV([
    { new_sku:'NEW-01', transfer_sku:'OLD-01' },
    { new_sku:'NEW,"02"', transfer_sku:'OLD-02' }
  ]);
  assert.equal(csv, 'new_sku,transfer_sku,scope\r\nNEW-01,OLD-01,Create\r\n"NEW,""02""",OLD-02,Create\r\n');
});

test('round-trips every active option as a single-attribute SKU', () => {
  for (const optionsByCode of indexes.activeOptionIndex.values()) {
    for (const [code, records] of optionsByCode) {
      const option = records[0];
      const sku = `ROUNDTRIP-${code}000`;
      const parsed = engine.parseSKU(sku, indexes);
      assert.equal(parsed.validationStatus, 'VALID', sku);
      const generated = engine.generateSKU(parsed.masterCode, parsed.options, {
        skuType:parsed.skuType,
        attributeOrder:[option.attribute],
        indexes
      });
      assert.equal(generated.sku, sku);
    }
  }
});
