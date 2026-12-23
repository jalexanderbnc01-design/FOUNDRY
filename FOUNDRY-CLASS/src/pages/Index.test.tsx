import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Index from './Index';
import { mockLocalStorage } from '@/test/helpers';

describe('Index page', () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it('renders without crashing', () => {
    const { container } = render(
      <MemoryRouter>
        <Index />
      </MemoryRouter>
    );
    expect(container).toBeTruthy();
  });

  it('renders the classroom sidebar and course overview', () => {
    render(
      <MemoryRouter>
        <Index />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: 'Home' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Biology 101' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Classroom Overview' })).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps existing sample tasks available from Home', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Index />
      </MemoryRouter>
    );
    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByPlaceholderText('Add a task...')).toBeInTheDocument();
    expect(screen.getByText(/Welcome to Taskly/)).toBeInTheDocument();
  });
});
