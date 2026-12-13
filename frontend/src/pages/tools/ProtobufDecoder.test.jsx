import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProtobufDecoder from './ProtobufDecoder';
import * as protoService from '../../services/proto';

vi.mock('../../components/TopNav.jsx', () => ({
  default: () => <div data-testid='top-nav' />,
}));

vi.mock('../../components/LandingFooter.jsx', () => ({
  default: () => <div data-testid='landing-footer' />,
}));

describe('ProtobufDecoder', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows validation error when submitted with empty payload', async () => {
    render(<ProtobufDecoder />);

    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));

    expect(
      await screen.findByText('Please paste a hex/base64 payload or upload a binary file.'),
    ).toBeInTheDocument();
  });

  it('decodes hex payload and renders summary table and JSON', async () => {
    const decodeSpy = vi.spyOn(protoService, 'decodeProtobufPayload').mockResolvedValue({
      messageType: 'measurement_v2',
      byteLength: 25,
      decoded: {
        measurements: [
          {
            type: 1,
            name: 'Voltage',
            unit: 'mV',
            decimal: 3.31,
            meta: { cellId: 12, loggerId: 3, ts: 1705176162 },
          },
        ],
      },
    });

    render(<ProtobufDecoder />);

    fireEvent.change(screen.getByLabelText('Encoded Protobuf Payload'), {
      target: { value: '1a170a0a080c100318e2d88bad061001297b14ae47e17a0a40' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));

    await waitFor(() => {
      expect(decodeSpy).toHaveBeenCalledWith({
        payload: '1a170a0a080c100318e2d88bad061001297b14ae47e17a0a40',
        encoding: 'hex',
        messageType: 'auto',
      });
    });

    expect(await screen.findByText('Voltage')).toBeInTheDocument();
    expect(screen.getByText('3.31')).toBeInTheDocument();
    expect(screen.getByText('mV')).toBeInTheDocument();
    expect(screen.getAllByText('25 B').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }));
    expect(screen.getByLabelText('Decoded JSON')).toHaveTextContent('"Voltage"');
  });

  it('displays API errors cleanly', async () => {
    vi.spyOn(protoService, 'decodeProtobufPayload').mockRejectedValue(
      new Error('Invalid hex payload: non-hexadecimal number found'),
    );

    render(<ProtobufDecoder />);

    fireEvent.change(screen.getByLabelText('Encoded Protobuf Payload'), {
      target: { value: 'zzzz' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));

    expect(
      await screen.findByText('Invalid hex payload: non-hexadecimal number found'),
    ).toBeInTheDocument();
  });

  it('ignores stale decode response after Clear is clicked', async () => {
    let resolveDecode;
    vi.spyOn(protoService, 'decodeProtobufPayload').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDecode = resolve;
        }),
    );

    render(<ProtobufDecoder />);

    fireEvent.change(screen.getByLabelText('Encoded Protobuf Payload'), {
      target: { value: '1a170a0a080c100318e2d88bad061001297b14ae47e17a0a40' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    resolveDecode({
      messageType: 'measurement_v2',
      byteLength: 25,
      decoded: { measurements: [{ type: 1, name: 'Voltage', unit: 'mV', decimal: 3.31 }] },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Decode' })).toBeEnabled();
    });
    expect(screen.queryByText('Voltage')).not.toBeInTheDocument();
  });
});
