import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';
import { assignCellTags, addTagToCell, removeTagFromCell } from '../services/tag';

vi.mock('axios');

const auth = { headers: { Authorization: 'Bearer token-123' } };

describe('cell tag services send the access token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('assignCellTags posts the tag ids with a bearer token', async () => {
    axios.post.mockResolvedValue({ data: { tags: [] } });
    await expect(assignCellTags(7, [1, 2], 'token-123')).resolves.toEqual({ tags: [] });
    expect(axios.post).toHaveBeenCalledWith(`${process.env.PUBLIC_URL}/api/cell/7/tags`, { tag_ids: [1, 2] }, auth);
  });

  it('addTagToCell puts with a bearer token', async () => {
    axios.put.mockResolvedValue({ data: { ok: true } });
    await expect(addTagToCell(7, 3, 'token-123')).resolves.toEqual({ ok: true });
    expect(axios.put).toHaveBeenCalledWith(`${process.env.PUBLIC_URL}/api/cell/7/tags/3`, null, auth);
  });

  it('removeTagFromCell deletes with a bearer token', async () => {
    axios.delete.mockResolvedValue({ data: { ok: true } });
    await expect(removeTagFromCell(7, 3, 'token-123')).resolves.toEqual({ ok: true });
    expect(axios.delete).toHaveBeenCalledWith(`${process.env.PUBLIC_URL}/api/cell/7/tags/3`, auth);
  });
});
