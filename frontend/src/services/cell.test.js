import { describe, expect, it, vi } from 'vitest';
import { setCellArchive } from './cell';

describe('setCellArchive', () => {
  it('sends PUT /cell/:id through axiosPrivate with the archive payload', async () => {
    const axiosPrivate = {
      put: vi.fn().mockResolvedValue({ data: { message: 'Successfully updated cell' } }),
    };

    const result = await setCellArchive(42, true, axiosPrivate);

    expect(axiosPrivate.put).toHaveBeenCalledWith('/cell/42', { archive: true });
    expect(result).toEqual({ message: 'Successfully updated cell' });
  });

  it('rethrows errors from axiosPrivate', async () => {
    const error = { response: { status: 403, data: { message: 'Forbidden' } } };
    const axiosPrivate = {
      put: vi.fn().mockRejectedValue(error),
    };

    await expect(setCellArchive(42, true, axiosPrivate)).rejects.toBe(error);
  });
});
