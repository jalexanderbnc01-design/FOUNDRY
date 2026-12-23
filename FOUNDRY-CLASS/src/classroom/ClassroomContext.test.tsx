import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ClassroomProvider, useClassroom } from './ClassroomContext';
import { mockLocalStorage } from '@/test/helpers';

let latest: ReturnType<typeof useClassroom>;

function Consumer() {
  latest = useClassroom();
  return <div data-testid="course">{latest.activeCourse.title}</div>;
}

function DispatchButton({ label, action }: { label: string; action: Parameters<typeof latest.dispatch>[0] }) {
  const { dispatch } = useClassroom();
  return <button onClick={() => dispatch(action)}>{label}</button>;
}

function renderClassroom(buttons: React.ReactNode = null) {
  render(<ClassroomProvider><Consumer />{buttons}</ClassroomProvider>);
}

describe('ClassroomContext course configuration', () => {
  beforeEach(() => {
    mockLocalStorage();
  });

  it('creates a course with all 13 configurable modules and opens it', () => {
    renderClassroom(<DispatchButton label="add" action={{ type: 'ADD_COURSE', id: 'science-201', input: { title: 'Environmental Science', code: 'ENV 201', description: '', icon: '🌍', accent: 'ocean' } }} />);
    act(() => { screen.getByText('add').click(); });
    expect(latest.activeCourse.id).toBe('science-201');
    expect(latest.activeCourse.title).toBe('Environmental Science');
    expect(latest.activeCourse.modules).toHaveLength(13);
    expect(latest.state.activeView).toBe('overview');
  });

  it('disables a module only in the selected course', () => {
    renderClassroom(<DispatchButton label="toggle" action={{ type: 'TOGGLE_MODULE', courseId: 'biology-101', moduleId: 'assignment-list' }} />);
    const designBefore = latest.state.courses.find(course => course.id === 'design-history')?.modules.find(module => module.id === 'assignment-list')?.enabled;
    act(() => { screen.getByText('toggle').click(); });
    expect(latest.state.courses.find(course => course.id === 'biology-101')?.modules.find(module => module.id === 'assignment-list')?.enabled).toBe(false);
    expect(latest.state.courses.find(course => course.id === 'design-history')?.modules.find(module => module.id === 'assignment-list')?.enabled).toBe(designBefore);
  });

  it('reorders modules without changing their enabled state', () => {
    renderClassroom(<DispatchButton label="move" action={{ type: 'MOVE_MODULE', courseId: 'biology-101', moduleId: 'continue-learning', direction: -1 }} />);
    const before = latest.activeCourse.modules[1];
    act(() => { screen.getByText('move').click(); });
    expect(latest.activeCourse.modules[0].id).toBe('continue-learning');
    expect(latest.activeCourse.modules[0].enabled).toBe(before.enabled);
  });

  it('configures module width and preserves the prior title when renamed blank', () => {
    renderClassroom(<><DispatchButton label="size" action={{ type: 'CONFIGURE_MODULE', courseId: 'biology-101', moduleId: 'progress-indicator', updates: { size: 'full' } }} /><DispatchButton label="blank" action={{ type: 'CONFIGURE_MODULE', courseId: 'biology-101', moduleId: 'progress-indicator', updates: { title: '   ' } }} /></>);
    act(() => { screen.getByText('size').click(); });
    act(() => { screen.getByText('blank').click(); });
    const module = latest.activeCourse.modules.find(item => item.id === 'progress-indicator');
    expect(module?.size).toBe('full');
    expect(module?.title).toBe('Progress indicator');
  });
});
