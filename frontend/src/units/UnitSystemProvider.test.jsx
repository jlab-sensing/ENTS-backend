import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPanelActions from '../pages/dashboard/components/DashboardPanelActions';
import AccountInfo from '../pages/profile/components/AccountInfo';
import UnitToggle from '../components/UnitToggle';
import UnitSystemProvider, { UNIT_SYSTEM_STORAGE_KEY } from './UnitSystemProvider';

const axiosPrivate = vi.hoisted(() => ({ get: () => Promise.resolve({ data: { api_key: null } }) }));
vi.mock('../auth/hooks/useAxiosPrivate', () => ({ default: () => axiosPrivate }));
vi.mock('react-router-dom', () => ({
  useOutletContext: () => [null, null, null, null, { email: 'a@example.com', first_name: 'A', last_name: 'B' }, null],
}));

const renderToggle = () =>
  render(
    <UnitSystemProvider>
      <UnitToggle />
    </UnitSystemProvider>,
  );
const button = (name, root = screen) => root.getByRole('button', { name });
const expectSelected = (name, root) => expect(button(name, root)).toHaveAttribute('aria-pressed', 'true');

describe('unit system preference', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('defaults to metric and remembers a change', () => {
    const { unmount } = renderToggle();
    expect(screen.getByRole('group', { name: 'Unit system' })).toBeInTheDocument();
    expectSelected('Metric');

    fireEvent.click(button('Imperial'));
    expectSelected('Imperial');
    expect(localStorage.getItem(UNIT_SYSTEM_STORAGE_KEY)).toBe('imperial');

    unmount();
    renderToggle();
    expectSelected('Imperial');
  });

  it('keeps the selection when the active option is clicked again', () => {
    renderToggle();
    fireEvent.click(button('Metric'));
    expectSelected('Metric');
  });

  it('falls back to metric for an invalid stored value', () => {
    localStorage.setItem(UNIT_SYSTEM_STORAGE_KEY, '{"bad"');
    renderToggle();
    expectSelected('Metric');
  });

  it('still switches when storage is blocked', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    renderToggle();
    expectSelected('Metric');
    fireEvent.click(button('Imperial'));
    expectSelected('Imperial');
  });

  it('follows changes made in another tab', () => {
    renderToggle();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: UNIT_SYSTEM_STORAGE_KEY, newValue: 'imperial' }));
    });
    expectSelected('Imperial');
  });

  it('is shared by the dashboard controls and the account page', async () => {
    render(
      <UnitSystemProvider>
        <div data-testid='dashboard'>
          <DashboardPanelActions
            onAddChart={vi.fn()}
            onAddEquation={vi.fn()}
            panelColumns={2}
            onPanelColumnsChange={vi.fn()}
          />
        </div>
        <div data-testid='account'>
          <AccountInfo />
        </div>
      </UnitSystemProvider>,
    );
    await screen.findByText('No API key generated');
    const dashboard = within(screen.getByTestId('dashboard'));
    const account = within(screen.getByTestId('account'));

    fireEvent.click(button('Imperial', account));
    expectSelected('Imperial', dashboard);
    fireEvent.click(button('Metric', dashboard));
    expectSelected('Metric', account);
  });
});
