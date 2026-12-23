import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AppProvider } from '@/context/AppContext';
import { ClassroomProvider } from './ClassroomContext';
import { ClassroomHeader } from './ClassroomHeader';
import { PackageClientError, type PackageClient } from './packageClient';
import { mockLocalStorage } from '@/test/helpers';

// Phase 8A focused test: a denied package request must be disclosed as local records,
// not as confirmed package content, and the course view tabs must stay fully reachable.
function deniedPackageClient(): PackageClient {
  const denied = () => Promise.reject(new PackageClientError('forbidden', 'Package access was denied.', 403));
  return { listPackages: denied, listCourses: denied, getStructure: denied };
}

describe('ClassroomHeader access-denied presentation (Phase 8A)', () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it('states that shown records are local and not confirmed package content', async () => {
    render(
      <AppProvider>
        <ClassroomProvider packageClient={deniedPackageClient()}>
          <ClassroomHeader />
        </ClassroomProvider>
      </AppProvider>,
    );
    const notice = await waitFor(() => {
      const el = screen.getByText(/Package access was denied/);
      return el;
    });
    expect(notice.textContent).toContain('Showing local classroom records, not confirmed package content.');
    expect(notice.textContent).toContain('Nothing was replaced with substitute data.');
    expect(notice.textContent).not.toContain('Local classroom records are shown');
  });

  it('renders every course view tab without a horizontal scroll container', () => {
    render(
      <AppProvider>
        <ClassroomProvider packageClient={deniedPackageClient()}>
          <ClassroomHeader />
        </ClassroomProvider>
      </AppProvider>,
    );
    const tablist = screen.getByRole('tablist', { name: 'Classroom views' });
    expect(tablist.className).toContain('flex-wrap');
    expect(tablist.className).not.toContain('overflow-x-auto');
    expect(screen.getAllByRole('tab')).toHaveLength(8);
  });
});
