import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeProtobufPayload } from './proto';

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

describe('decodeProtobufPayload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('posts payload options to /api/proto/decode', async () => {
    axios.post.mockResolvedValue({
      data: {
        messageType: 'measurement_v2',
        byteLength: 25,
        decoded: { measurements: [] },
      },
    });

    const result = await decodeProtobufPayload({
      payload: '1a170a0a',
      encoding: 'hex',
      messageType: 'auto',
    });

    const baseUrl = process.env.PUBLIC_URL || '';
    expect(axios.post).toHaveBeenCalledWith(`${baseUrl}/api/proto/decode`, {
      payload: '1a170a0a',
      encoding: 'hex',
      message_type: 'auto',
    });
    expect(result.messageType).toBe('measurement_v2');
  });

  it('throws server error message when request fails with error payload', async () => {
    axios.post.mockRejectedValue({
      response: { data: { error: 'Invalid hex payload' } },
    });

    await expect(
      decodeProtobufPayload({
        payload: 'zzzz',
      }),
    ).rejects.toThrow('Invalid hex payload');
  });
});
