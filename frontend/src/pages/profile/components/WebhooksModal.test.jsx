import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import WebhooksModal from './WebhooksModal';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useOutletContext: vi.fn() };
});

import { useOutletContext } from 'react-router-dom';

const cell = { id: 7, name: 'Field A' };
const hook = { id: 1, cell_id: 7, url: 'https://example.com/hook', enabled: true, created_at: '2026-12-17T10:00:00' };

const axiosPrivate = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };

function renderModal() {
  // silence React Query's console output for the failing requests these tests use
  const queryClient = new QueryClient({ logger: { log: () => {}, warn: () => {}, error: () => {} } });
  return render(
    <QueryClientProvider client={queryClient}>
      <WebhooksModal cell={cell} />
    </QueryClientProvider>,
  );
}

async function open() {
  const user = userEvent.setup({ delay: null });
  renderModal();
  await user.click(screen.getByRole('button', { name: 'Webhooks' }));
  return user;
}

describe('WebhooksModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useOutletContext.mockReturnValue([[], false, false, vi.fn(), {}, vi.fn(), [], false, false, vi.fn(), axiosPrivate]);
    axiosPrivate.get.mockResolvedValue({ data: [hook] });
  });

  it('does not load webhooks until it is opened', async () => {
    renderModal();
    expect(axiosPrivate.get).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Webhooks' }));
    expect(await screen.findByText('https://example.com/hook')).toBeInTheDocument();
    expect(axiosPrivate.get).toHaveBeenCalledWith('/cell/7/webhooks');
    expect(screen.getByText(/Field A/)).toBeInTheDocument();
  });

  it('does not select the table row when the button is clicked', async () => {
    const rowClick = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        {/* stands in for the DataGrid row, which selects itself on click */}
        <div onClick={rowClick} role='presentation'>
          <WebhooksModal cell={cell} />
        </div>
      </QueryClientProvider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Webhooks' }));
    expect(rowClick).not.toHaveBeenCalled();
  });

  it('shows an empty state when the cell has no webhooks', async () => {
    axiosPrivate.get.mockResolvedValue({ data: [] });
    await open();
    expect(await screen.findByText('No webhooks yet')).toBeInTheDocument();
  });

  it('adds a webhook, shows its secret once and copies it', async () => {
    axiosPrivate.get.mockResolvedValue({ data: [] });
    axiosPrivate.post.mockResolvedValue({ data: { ...hook, secret: 'abc123' } });
    const user = await open();
    // userEvent.setup puts in its own clipboard, so spy on it afterwards
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await screen.findByText('No webhooks yet');

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    axiosPrivate.get.mockResolvedValue({ data: [hook] });
    await user.type(screen.getByLabelText('Webhook URL'), '  https://example.com/hook {Enter}');

    await waitFor(() =>
      expect(axiosPrivate.post).toHaveBeenCalledWith('/cell/7/webhooks', { url: 'https://example.com/hook' }),
    );
    expect(await screen.findByText('abc123')).toBeInTheDocument();
    expect(screen.getByLabelText('Webhook URL')).toHaveValue('');
    // the list is reloaded from the server instead of being edited by hand
    expect(await screen.findByText('https://example.com/hook', { selector: 'div' })).toBeInTheDocument();
    expect(axiosPrivate.get).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith('abc123');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shows the server message when a url is rejected and clears it on edit', async () => {
    axiosPrivate.post.mockRejectedValue({ response: { data: { message: 'url must point to a public host' } } });
    const user = await open();
    await screen.findByText('https://example.com/hook');

    await user.type(screen.getByLabelText('Webhook URL'), 'http://localhost/x');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('url must point to a public host')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Webhook URL'), 'y');
    expect(screen.queryByText('url must point to a public host')).not.toBeInTheDocument();
  });

  it('turns a webhook off with the switch', async () => {
    axiosPrivate.put.mockResolvedValue({ data: { ...hook, enabled: false } });
    const user = await open();

    await user.click(await screen.findByRole('checkbox', { name: 'Send uploads to https://example.com/hook' }));
    await waitFor(() => expect(axiosPrivate.put).toHaveBeenCalledWith('/cell/7/webhooks/1', { enabled: false }));
  });

  it('asks before deleting and can be cancelled', async () => {
    axiosPrivate.delete.mockResolvedValue({ data: {} });
    const user = await open();

    await user.click(await screen.findByRole('button', { name: 'Delete https://example.com/hook' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(axiosPrivate.delete).not.toHaveBeenCalled();
    expect(screen.getByText('https://example.com/hook')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete https://example.com/hook' }));
    expect(screen.getByText('Delete this webhook?')).toBeInTheDocument();
    axiosPrivate.get.mockResolvedValue({ data: [] });
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(axiosPrivate.delete).toHaveBeenCalledWith('/cell/7/webhooks/1'));
    expect(await screen.findByText('No webhooks yet')).toBeInTheDocument();
  });

  it('shows a webhook that is off', async () => {
    axiosPrivate.get.mockResolvedValue({ data: [{ ...hook, enabled: false, created_at: null }] });
    await open();

    expect(await screen.findByText('Off')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Send uploads to https://example.com/hook' })).not.toBeChecked();
  });

  it('disables the controls while a request is running', async () => {
    axiosPrivate.post.mockReturnValue(new Promise(() => {}));
    axiosPrivate.put.mockReturnValue(new Promise(() => {}));
    const user = await open();

    const toggle = await screen.findByRole('checkbox', { name: 'Send uploads to https://example.com/hook' });
    await user.click(toggle);
    await waitFor(() => expect(toggle).toBeDisabled());

    await user.type(screen.getByLabelText('Webhook URL'), 'https://example.com/2');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('button', { name: 'Adding…' })).toBeDisabled();

    axiosPrivate.delete.mockReturnValue(new Promise(() => {}));
    await user.click(screen.getByRole('button', { name: 'Delete https://example.com/hook' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('button', { name: 'Deleting…' })).toBeDisabled();
  });

  it('shows an error when a change fails', async () => {
    axiosPrivate.put.mockRejectedValue(new Error('network'));
    const user = await open();

    await user.click(await screen.findByRole('checkbox', { name: 'Send uploads to https://example.com/hook' }));
    expect(await screen.findByText('Something went wrong. Try again.')).toBeInTheDocument();
  });

  it('shows the owner only message for a cell shared with you', async () => {
    axiosPrivate.get.mockRejectedValue({
      response: { status: 403, data: { message: 'Only the cell owner can manage webhooks' } },
    });
    await open();

    expect(await screen.findByText('Only the cell owner can manage webhooks')).toBeInTheDocument();
    expect(screen.queryByLabelText('Webhook URL')).not.toBeInTheDocument();
  });

  it('hides the secret when its webhook is deleted', async () => {
    axiosPrivate.get.mockResolvedValue({ data: [] });
    axiosPrivate.post.mockResolvedValue({ data: { ...hook, secret: 'abc123' } });
    axiosPrivate.delete.mockResolvedValue({ data: {} });
    const user = await open();
    await screen.findByText('No webhooks yet');

    axiosPrivate.get.mockResolvedValue({ data: [hook] });
    await user.type(screen.getByLabelText('Webhook URL'), 'https://example.com/hook{Enter}');
    expect(await screen.findByText('abc123')).toBeInTheDocument();

    axiosPrivate.get.mockResolvedValue({ data: [] });
    await user.click(await screen.findByRole('button', { name: 'Delete https://example.com/hook' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('abc123')).not.toBeInTheDocument());
  });

  it('clears the secret when closed', async () => {
    axiosPrivate.post.mockResolvedValue({ data: { ...hook, id: 2, secret: 'abc123' } });
    const user = await open();
    await screen.findByText('https://example.com/hook');

    fireEvent.change(screen.getByLabelText('Webhook URL'), { target: { value: 'https://example.com/2' } });
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('abc123')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'close' }));
    await user.click(screen.getByRole('button', { name: 'Webhooks' }));
    expect(screen.queryByText('abc123')).not.toBeInTheDocument();
  });
});
