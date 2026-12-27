import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useOutletContext } from 'react-router-dom';
import AddCellModal from '../pages/profile/components/AddCellModal';
import { addCell } from '../services/cell';

const { mutateAsync } = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual('react-router-dom')),
  useOutletContext: vi.fn(),
}));

vi.mock('../services/cell', () => ({
  addCell: vi.fn(),
}));

vi.mock('../services/tag', () => ({
  useAssignCellTags: () => ({ mutateAsync }),
}));

vi.mock('../components/TagSelector', () => ({
  default: ({ onTagsChange }) => (
    <button type='button' onClick={() => onTagsChange([{ id: 7, name: 'field' }])}>
      Pick tag
    </button>
  ),
}));

vi.mock('../auth/hooks/useAuth', () => ({
  default: () => ({ auth: { accessToken: 'test-token' } }),
}));

describe('AddCellModal success screen endpoints', () => {
  const axiosPrivate = { post: vi.fn() };

  beforeEach(() => {
    addCell.mockResolvedValue({ id: 42, name: 'Test Cell' });
    useOutletContext.mockReturnValue([
      [],
      false,
      false,
      vi.fn(),
      { id: 1, email: 'test@example.com' },
      vi.fn(),
      [],
      false,
      false,
      vi.fn(),
      axiosPrivate,
    ]);
  });

  it('shows the sensor upload endpoint without a sensor id', async () => {
    render(<AddCellModal />);

    fireEvent.click(screen.getByRole('button'));

    fireEvent.change(screen.getByLabelText(/Cell Name/i), { target: { value: 'Test Cell' } });
    fireEvent.change(screen.getByLabelText(/Location/i), { target: { value: 'North Field' } });
    fireEvent.change(screen.getByLabelText(/Latitude/i), { target: { value: '36.9741' } });
    fireEvent.change(screen.getByLabelText(/Longitude/i), { target: { value: '-122.0308' } });

    fireEvent.click(screen.getByRole('button', { name: 'Add Cell' }));

    await waitFor(() => expect(screen.getByText('Cell Created Successfully!')).toBeInTheDocument());

    expect(screen.getByText('Endpoint for uploading power data:')).toBeInTheDocument();

    const endpoints = Array.from(document.querySelectorAll('p'))
      .map((el) => el.textContent.trim())
      .filter((t) => t.includes('dirtviz.jlab.ucsc.edu/api/sensor'));
    expect(endpoints).toHaveLength(1);

    endpoints.forEach((url) => {
      expect(url).toMatch(/\/api\/sensor\/$/);
      expect(url).not.toMatch(/\/api\/sensor\/\d/);
    });
    expect(addCell).toHaveBeenCalledWith('Test Cell', 'North Field', '-122.0308', '36.9741', false, {}, axiosPrivate);
  });

  it('links to the hardware guide in a new tab so the form is kept', () => {
    render(<AddCellModal />);

    fireEvent.click(screen.getByRole('button'));

    const link = screen.getByRole('link', { name: 'See the hardware guide' });
    expect(link).toHaveAttribute('href', '/docs#hardware');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it.each([
    [401, /session has expired/i],
    [403, /session has expired/i],
    [400, /duplicate cell names/i],
    [500, /something went wrong/i],
  ])('shows an accurate message when creating a cell fails with %s', async (status, message) => {
    addCell.mockRejectedValue({ response: { status } });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<AddCellModal />);

    fireEvent.click(screen.getByRole('button'));
    fireEvent.change(screen.getByLabelText(/Cell Name/i), { target: { value: 'Test Cell' } });
    fireEvent.change(screen.getByLabelText(/Location/i), { target: { value: 'North Field' } });
    fireEvent.change(screen.getByLabelText(/Latitude/i), { target: { value: '36.9741' } });
    fireEvent.change(screen.getByLabelText(/Longitude/i), { target: { value: '-122.0308' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Cell' }));

    await waitFor(() => expect(screen.getByText(message)).toBeInTheDocument());
    if (status !== 400) {
      expect(screen.queryByText(/duplicate cell names/i)).not.toBeInTheDocument();
    }
  });

  it('keeps the created cell when saving its tags fails', async () => {
    mutateAsync.mockRejectedValueOnce(new Error('Request failed with status code 401'));
    render(<AddCellModal />);

    fireEvent.click(screen.getByRole('button'));

    fireEvent.change(screen.getByLabelText(/Cell Name/i), { target: { value: 'Test Cell' } });
    fireEvent.change(screen.getByLabelText(/Location/i), { target: { value: 'North Field' } });
    fireEvent.change(screen.getByLabelText(/Latitude/i), { target: { value: '36.9741' } });
    fireEvent.change(screen.getByLabelText(/Longitude/i), { target: { value: '-122.0308' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pick tag' }));

    fireEvent.click(screen.getByRole('button', { name: 'Add Cell' }));

    await waitFor(() => expect(screen.getByText('Cell Created Successfully!')).toBeInTheDocument());
    expect(mutateAsync).toHaveBeenCalledWith({ cellId: 42, tagIds: [7], accessToken: 'test-token' });
    expect(screen.getByText(/its tags were not saved/)).toBeInTheDocument();
    expect(screen.queryByText(/Duplicate cell names/)).not.toBeInTheDocument();
  });
});
