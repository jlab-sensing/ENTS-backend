import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import MetadataEditor from '../components/MetadataEditor';
import {
  formatEditorValue,
  formatMetadataSummary,
  formatMetadataValue,
  metadataToRows,
  parseMetadataJson,
  parseMetadataValue,
  rowsToMetadata,
} from '../components/metadataUtils';

describe('metadataUtils', () => {
  it('parses numbers, exponent numbers, booleans, null, JSON, and strings', () => {
    expect(parseMetadataValue('0.4')).toBe(0.4);
    expect(parseMetadataValue('-12')).toBe(-12);
    expect(parseMetadataValue('1e-7')).toBe(1e-7);
    expect(parseMetadataValue('1.5e+4')).toBe(15000);
    expect(parseMetadataValue('1e999')).toBe('1e999');
    expect(parseMetadataValue('true')).toBe(true);
    expect(parseMetadataValue('false')).toBe(false);
    expect(parseMetadataValue('null')).toBeNull();
    expect(parseMetadataValue('{"a": 1}')).toEqual({ a: 1 });
    expect(parseMetadataValue('[1, 2]')).toEqual([1, 2]);
    expect(parseMetadataValue('{bad json')).toBe('{bad json');
    expect(parseMetadataValue('  loam  ')).toBe('loam');
    expect(parseMetadataValue('')).toBe('');
  });

  it('formats values for editor vs summaries cleanly', () => {
    expect(formatEditorValue(null)).toBe('null');
    expect(formatEditorValue(undefined)).toBe('');
    expect(formatEditorValue(0.4)).toBe('0.4');
    expect(formatEditorValue({ nested: true })).toBe('{"nested":true}');

    expect(formatMetadataValue(null)).toBe('');
    expect(formatMetadataValue(undefined)).toBe('');
    expect(formatMetadataValue(0.4)).toBe('0.4');
    expect(formatMetadataValue({ nested: true })).toBe('{"nested":true}');

    expect(formatMetadataSummary(null)).toBe('—');
    expect(formatMetadataSummary({})).toBe('—');
    expect(formatMetadataSummary({ sand: 0.4, silt: 0.2 })).toBe('sand: 0.4, silt: 0.2');
  });

  it('round-trips unchanged values and preserves exact types and keys', () => {
    const original = {
      empty: null,
      numStr: '0.4',
      boolTrueStr: 'true',
      boolFalseStr: 'false',
      nullStr: 'null',
      expNum: 1e-7,
      largeExpNum: 1e25,
      ordinaryNum: 0.4,
      ordinaryStr: 'loam',
      paddedStr: '  spaced  ',
      ' leadingKey': 0.2,
      leadingKey: 0.8,
    };

    const rows = metadataToRows(original);
    const result = rowsToMetadata(rows);

    expect(result.hasError).toBe(false);
    expect(result.metadata).toStrictEqual(original);
    expect(result.metadata.empty).toBeNull();
    expect(typeof result.metadata.numStr).toBe('string');
    expect(typeof result.metadata.boolTrueStr).toBe('string');
    expect(typeof result.metadata.boolFalseStr).toBe('string');
    expect(typeof result.metadata.nullStr).toBe('string');
    expect(result.metadata.expNum).toBe(1e-7);
    expect(result.metadata.largeExpNum).toBe(1e25);
    expect(result.metadata[' leadingKey']).toBe(0.2);
    expect(result.metadata.leadingKey).toBe(0.8);
  });

  it('normalizes new keys and defines __proto__ as an own data property', () => {
    const result = rowsToMetadata([
      { id: 'r1', key: '  sand  ', value: '0.4' },
      { id: 'r2', key: '__proto__', value: '{"admin":true}' },
    ]);

    expect(result.hasError).toBe(false);
    expect(result.metadata.sand).toBe(0.4);
    expect(Object.prototype.hasOwnProperty.call(result.metadata, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(result.metadata, '__proto__').value).toEqual({ admin: true });
    expect(JSON.stringify(result.metadata)).toBe('{"sand":0.4,"__proto__":{"admin":true}}');
  });

  it('converts metadata objects to rows and back with validation', () => {
    expect(metadataToRows(null)).toEqual([]);
    expect(metadataToRows([])).toEqual([]);

    const rows = metadataToRows({ sand: 0.4, notes: 'topsoil' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ key: 'sand', value: '0.4' });
    expect(rows[1]).toMatchObject({ key: 'notes', value: 'topsoil' });

    const valid = rowsToMetadata([
      ...rows,
      { id: 'blank', key: '', value: '' },
    ]);
    expect(valid).toEqual({
      metadata: { sand: 0.4, notes: 'topsoil' },
      rowErrors: {},
      hasError: false,
    });

    const invalid = rowsToMetadata([
      { id: 'r1', key: '', value: '0.5' },
      { id: 'r2', key: 'sand', value: '0.4' },
      { id: 'r3', key: 'sand', value: '0.6' },
    ]);
    expect(invalid.hasError).toBe(true);
    expect(invalid.rowErrors).toEqual({
      r1: 'Key is required',
      r3: 'Duplicate key',
    });
  });

  it('parses raw JSON metadata strings and rejects invalid or non-object JSON', () => {
    expect(parseMetadataJson('')).toEqual({ metadata: {}, error: null });
    expect(parseMetadataJson('   ')).toEqual({ metadata: {}, error: null });
    expect(parseMetadataJson('{"sand": 0.4, "nested": {"a": true}}')).toEqual({
      metadata: { sand: 0.4, nested: { a: true } },
      error: null,
    });
    expect(parseMetadataJson('{bad json')).toEqual({
      metadata: null,
      error: 'Invalid JSON syntax',
    });
    expect(parseMetadataJson('[1, 2, 3]')).toEqual({
      metadata: null,
      error: 'Metadata must be a JSON object (e.g., {"sand": 0.4})',
    });
    expect(parseMetadataJson('null')).toEqual({
      metadata: null,
      error: 'Metadata must be a JSON object (e.g., {"sand": 0.4})',
    });
    expect(parseMetadataJson('{}')).toEqual({ metadata: {}, error: null });
    expect(parseMetadataJson('{"": ""}')).toEqual({
      metadata: null,
      error: 'Metadata keys cannot be empty',
    });
    expect(parseMetadataJson('{"  ": 1}')).toEqual({
      metadata: null,
      error: 'Metadata keys cannot be empty',
    });
    expect(parseMetadataJson('{"tooBig": 1e999}')).toEqual({
      metadata: null,
      error: 'Metadata numbers must be finite',
    });
    expect(parseMetadataJson('{"nested": [-1e999]}')).toEqual({
      metadata: null,
      error: 'Metadata numbers must be finite',
    });
    expect(parseMetadataJson('{"exp": 1e-7}')).toEqual({
      metadata: { exp: 1e-7 },
      error: null,
    });
  });
});

describe('MetadataEditor', () => {
  it('renders empty state and adds a new row', async () => {
    const user = userEvent.setup();
    const onRowsChange = vi.fn();

    render(<MetadataEditor rows={[]} onRowsChange={onRowsChange} />);

    expect(screen.getByText(/optional key-value properties/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add field/i }));

    expect(onRowsChange).toHaveBeenCalledWith([
      expect.objectContaining({ key: '', value: '' }),
    ]);
  });

  it('updates, validates, and removes metadata rows', async () => {
    const user = userEvent.setup();
    const onRowsChange = vi.fn();

    render(
      <MetadataEditor
        rows={[
          { id: 'row-1', key: 'sand', value: '0.4' },
          { id: 'row-2', key: 'sand', value: '0.2' },
        ]}
        rowErrors={{ 'row-2': 'Duplicate key' }}
        onRowsChange={onRowsChange}
      />,
    );

    expect(screen.getByText('Duplicate key')).toBeInTheDocument();

    const keyInput = screen.getByLabelText('Key 1');
    await user.type(keyInput, 'y');
    expect(onRowsChange).toHaveBeenCalledWith([
      { id: 'row-1', key: 'sandy', value: '0.4' },
      { id: 'row-2', key: 'sand', value: '0.2' },
    ]);

    const valueInput = screen.getByLabelText('Value 1');
    await user.type(valueInput, '5');
    expect(onRowsChange).toHaveBeenCalledWith([
      { id: 'row-1', key: 'sand', value: '0.45' },
      { id: 'row-2', key: 'sand', value: '0.2' },
    ]);

    await user.click(screen.getByRole('button', { name: 'Remove metadata field 2' }));
    expect(onRowsChange).toHaveBeenCalledWith([{ id: 'row-1', key: 'sand', value: '0.4' }]);
  });

  it('switches to JSON mode, parses pasted JSON, and reports invalid JSON errors', async () => {
    const user = userEvent.setup();
    const onRowsChange = vi.fn();
    const onErrorChange = vi.fn();

    render(
      <MetadataEditor
        rows={[{ id: 'row-1', key: 'sand', value: '0.4' }]}
        onRowsChange={onRowsChange}
        onErrorChange={onErrorChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'JSON' }));

    const jsonInput = screen.getByLabelText('Metadata JSON');
    expect(jsonInput.value).toBe('{\n  "sand": 0.4\n}');
    expect(screen.queryByRole('button', { name: /add field/i })).not.toBeInTheDocument();

    fireEvent.change(jsonInput, { target: { value: '{invalid' } });
    expect(screen.getByText('Invalid JSON syntax')).toBeInTheDocument();
    expect(onErrorChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('button', { name: 'Key / Value' })).toBeDisabled();

    fireEvent.change(jsonInput, { target: { value: '{"sand": 0.4, "silt": 0.2}' } });
    expect(screen.queryByText('Invalid JSON syntax')).not.toBeInTheDocument();
    expect(onErrorChange).toHaveBeenLastCalledWith(false);
    expect(onRowsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ key: 'sand', value: '0.4' }),
      expect.objectContaining({ key: 'silt', value: '0.2' }),
    ]);

    await user.click(screen.getByRole('button', { name: 'Key / Value' }));
    expect(screen.getByRole('button', { name: /add field/i })).toBeInTheDocument();
  });

  it('prevents switching to JSON mode when key-value rows have errors', () => {
    render(
      <MetadataEditor
        rows={[{ id: 'row-1', key: '', value: '0.4' }]}
        rowErrors={{ 'row-1': 'Key is required' }}
        onRowsChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'JSON' })).toBeDisabled();
  });

  it('inserts two spaces on Tab in JSON mode and leaves Shift+Tab for focus navigation', async () => {
    const user = userEvent.setup();

    render(<MetadataEditor rows={[]} onRowsChange={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'JSON' }));
    expect(screen.getByText(/press shift\+tab to leave field/i)).toBeInTheDocument();

    const jsonInput = screen.getByLabelText('Metadata JSON');
    fireEvent.change(jsonInput, { target: { value: '{\n}' } });
    jsonInput.setSelectionRange(2, 2);
    fireEvent.keyDown(jsonInput, { key: 'Tab' });

    expect(jsonInput.value).toBe('{\n  }');

    fireEvent.keyDown(jsonInput, { key: 'Tab', shiftKey: true });
    expect(jsonInput.value).toBe('{\n  }');
  });
});
