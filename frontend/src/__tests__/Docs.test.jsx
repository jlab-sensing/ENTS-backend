import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import Docs from '../pages/docs/Docs';

vi.mock('../components/TopNav.jsx', () => ({ default: () => <div /> }));
vi.mock('../components/LandingFooter.jsx', () => ({ default: () => <div /> }));

function OtherPage() {
  const navigate = useNavigate();
  return <button onClick={() => navigate('/docs#hardware')}>Go to guide</button>;
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/docs' element={<Docs />} />
        <Route path='/other' element={<OtherPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('Docs hardware guide', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('shows the key steps', () => {
    renderAt('/docs');

    const guide = document.getElementById('hardware');
    expect(within(guide).getByText('Getting started with the hardware')).toBeInTheDocument();
    [
      'Sign in.',
      'Register the logger.',
      'Create a cell.',
      'Configure the board.',
      'Save and reset.',
      'Check the data.',
    ].forEach((step) => expect(within(guide).getByText(step)).toBeInTheDocument());
    expect(within(guide).getByRole('link', { name: 'Loggers' })).toHaveAttribute('href', '/profile/loggers');
    expect(within(guide).getByRole('link', { name: 'Cells' })).toHaveAttribute('href', '/profile/cells');
  });

  it('gives an http upload URL when the site is served over https', () => {
    vi.stubGlobal('location', new URL('https://dirtviz.example.com/docs'));
    renderAt('/docs');

    expect(screen.getByText('http://dirtviz.example.com/api/sensor/')).toBeInTheDocument();
  });

  it('has a target for every quick link and keeps the setup anchor in the guide', () => {
    renderAt('/docs');

    expect(screen.getByRole('link', { name: 'Hardware Guide' })).toHaveAttribute('href', '#hardware');
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      expect(document.getElementById(link.getAttribute('href').slice(1))).not.toBeNull();
    });
    expect(document.getElementById('hardware')).toContainElement(document.getElementById('setup'));
  });

  it('scrolls to the section when arriving from another route', () => {
    renderAt('/other');
    fireEvent.click(screen.getByRole('button', { name: 'Go to guide' }));

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('hardware'));
  });

  it('scrolls again when the same link is used twice', () => {
    render(
      <MemoryRouter initialEntries={['/docs']}>
        <OtherPage />
        <Docs />
      </MemoryRouter>,
    );
    const button = screen.getByRole('button', { name: 'Go to guide' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('scrolls to the setup step when loaded with the old anchor', () => {
    renderAt('/docs#setup');

    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('setup'));
  });

  it('does not scroll without a hash', () => {
    renderAt('/docs');

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
