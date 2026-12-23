import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { AppProvider } from '@/context/AppContext';
import { ClassroomProvider } from './ClassroomContext';
import { ClassroomWorkspace } from './ClassroomWorkspace';
import { PackageClientError, type PackageClient } from './packageClient';
import { mockLocalStorage } from '@/test/helpers';

// Phase 8A-01 (approved UI access-state correction): when package access is
// refused, Class must show one access-unavailable screen and no local or sample
// course content. Stored records are not deleted; they are hidden while refused.

const SAMPLE_COURSE_TITLE = 'Biology 101';

function refusing(kind: 'forbidden' | 'not-found' | 'unauthorized'): PackageClient {
  const fail = () => Promise.reject(new PackageClientError(kind, 'Package access was refused.', kind === 'not-found' ? 404 : kind === 'forbidden' ? 403 : 401));
  return { listPackages: fail, listCourses: fail, getStructure: fail };
}

// Starts with a delayed refusal so the first render shows the pre-sync state, then the refusal arrives.
function delayedRefusal(): PackageClient {
  const later = <T,>(value: () => Promise<T>) => new Promise<T>((resolve, reject) => setTimeout(() => value().then(resolve, reject), 30));
  const fail = () => Promise.reject(new PackageClientError('forbidden', 'Package access was refused.', 403));
  return {
    listPackages: () => later(fail),
    listCourses: () => later(fail),
    getStructure: () => later(fail),
  };
}

function renderWorkspace(client: PackageClient) {
  return render(
    <AppProvider>
      <ClassroomProvider packageClient={client}>
        <ClassroomWorkspace />
      </ClassroomProvider>
    </AppProvider>,
  );
}

describe('Class access-unavailable state (Phase 8A-01)', () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it('denied access (403): shows one access-unavailable screen and no local course content', async () => {
    renderWorkspace(refusing('forbidden'));
    await screen.findByRole('heading', { name: 'Course access is unavailable' });
    expect(screen.queryByText(SAMPLE_COURSE_TITLE)).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Classroom views' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connection Help' })).toBeInTheDocument();
  });

  it('not found (404) is treated the same way', async () => {
    renderWorkspace(refusing('not-found'));
    await screen.findByRole('heading', { name: 'Course access is unavailable' });
    expect(screen.queryByText(SAMPLE_COURSE_TITLE)).not.toBeInTheDocument();
  });

  it('removes sample course content that was already on screen when the refusal arrives', async () => {
    renderWorkspace(delayedRefusal());
    // Before the refusal arrives, the pre-sync course view is shown.
    expect(screen.getByText(SAMPLE_COURSE_TITLE)).toBeInTheDocument();
    await screen.findByRole('heading', { name: 'Course access is unavailable' });
    expect(screen.queryByText(SAMPLE_COURSE_TITLE)).not.toBeInTheDocument();
  });

  it('Connection Help opens and lists what to check', async () => {
    renderWorkspace(refusing('forbidden'));
    await screen.findByRole('heading', { name: 'Course access is unavailable' });
    const help = screen.getByRole('button', { name: 'Connection Help' });
    expect(help).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(help);
    expect(help).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/contact your institution's support desk/)).toBeInTheDocument();
  });

  it('Retry after recovery restores the course view (successful recovery)', async () => {
    let refusals = 1;
    const recovering: PackageClient = {
      listPackages: async () => [],
      // The first sync is refused. The retry succeeds with no packages assigned.
      listCourses: async () => {
        if (refusals > 0) { refusals -= 1; throw new PackageClientError('forbidden', 'Package access was refused.', 403); }
        return [];
      },
      getStructure: async () => { throw new Error('not reached'); },
    };
    renderWorkspace(recovering);
    await screen.findByRole('heading', { name: 'Course access is unavailable' });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Course access is unavailable' })).not.toBeInTheDocument());
    expect(screen.getByRole('tablist', { name: 'Classroom views' })).toBeInTheDocument();
  });

  it('Back leaves the course sections for Home without showing course data', async () => {
    renderWorkspace(refusing('forbidden'));
    await screen.findByRole('heading', { name: 'Course access is unavailable' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Course access is unavailable' })).not.toBeInTheDocument());
    expect(screen.queryByText(SAMPLE_COURSE_TITLE)).not.toBeInTheDocument();
  });
});
